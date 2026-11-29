// GitHub REST client: Git Data API atomic commit, plus Contents reads.
//
// X-GitHub-Api-Version DECISION (Quinn, 2026-11-29): pin "2026-03-10", the version our
// knowledge notes (read Nov 2026) show as the docs default. NOT independently re-verified:
// docs.github.com was unreachable from the build sandbox, so confirm with `GET /versions`
// (https://docs.github.com/en/rest/about-the-rest-api/api-versions) before release. The fallback,
// "2022-11-28", stays supported for 24 months after a newer version ships. One constant: change
// it here only.
//
// Docs: /rest/git/refs, /rest/git/commits, /rest/git/trees, /rest/repos/contents,
//       /rest/using-the-rest-api/rate-limits-for-the-rest-api, /rest/using-the-rest-api/troubleshooting-the-rest-api
import type { Deps } from "./http.ts";
import type { ProposedFile } from "./allowlist.ts";

export const GH_API_VERSION = "2026-03-10";
const API = "https://api.github.com";
const TIMEOUT_MS = 15_000;
/** Retry only secondary rate limits / 5xx, and only when the wait is short enough for 60 s. */
const MAX_RETRY_WAIT_MS = 10_000;
/** Don't start a request with less than this left before the caller's deadline. */
const MIN_CALL_MS = 1_000;
/**
 * Don't send the ref update with less than this left. Skipping it is safe (the tree and commit are
 * unreferenced objects, nothing is published); a PATCH cut off by the 60 s limit leaves the outcome unknown.
 */
export const REF_UPDATE_MIN_MS = 10_000;

export interface GitHub {
  getHeadSha(branch: string): Promise<string>;
  getFile(path: string, ref: string): Promise<string | null>;
  listFiles(dir: string, ref: string): Promise<string[]>;
  commitFiles(a: { branch: string; parentSha: string; files: ProposedFile[]; message: string }):
    Promise<{ ok: true; commitSha: string; commitUrl: string } | { ok: false; reason: "stale" }>;
}

/** Safe error: message never contains upstream text, tokens or URLs with secrets. */
export class GitHubError extends Error {
  status: number;
  requestId: string | null;
  /** Seconds the caller should wait, when GitHub said so. */
  retryAfterSec: number | null;
  constructor(status: number, message: string, requestId: string | null = null, retryAfterSec: number | null = null) {
    super(message);
    this.name = "GitHubError";
    this.status = status;
    this.requestId = requestId;
    this.retryAfterSec = retryAfterSec;
  }
}

/** Is this 403/429 a rate limit (primary or secondary) rather than a permission failure? */
function isRateLimited(status: number, h: Headers, body: { message?: string } | null): boolean {
  if (status === 429) return true;
  if (status !== 403) return false;
  if (h.get("retry-after")) return true;
  if (h.get("x-ratelimit-remaining") === "0") return true;
  return /rate limit/i.test(body?.message ?? "");
}

function waitSeconds(h: Headers, nowMs: number): number | null {
  const ra = Number(h.get("retry-after"));
  if (ra > 0) return ra;
  if (h.get("x-ratelimit-remaining") === "0") {
    const reset = Number(h.get("x-ratelimit-reset"));
    if (reset > 0) return Math.max(1, reset - Math.floor(nowMs / 1000));
  }
  return null;
}

const b64decode = (s: string) => Buffer.from(s.replace(/\s/g, ""), "base64").toString("utf8");
const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export function createGitHub(
  deps: Pick<Deps, "env" | "fetch"> & Partial<Pick<Deps, "now">>,
  /**
   * deadlineAt: absolute ms (on the same clock as `now`) shared with the caller's other work, so
   * every request, retry wait and the ref update fit inside one function invocation.
   */
  opts: { sleep?: (ms: number) => Promise<void>; now?: () => number; deadlineAt?: number } = {},
): GitHub {
  const { GITHUB_TOKEN: token, GITHUB_REPO: repo } = deps.env;
  if (!token) throw new GitHubError(503, "GitHub is not configured");
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new GitHubError(500, "Invalid GITHUB_REPO");
  const sleep = opts.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? deps.now ?? Date.now;
  const deadlineAt = opts.deadlineAt;
  const timeLeft = () => (deadlineAt === undefined ? Number.POSITIVE_INFINITY : deadlineAt - now());

  async function call<T>(method: string, path: string, body?: unknown, allow: number[] = []): Promise<{ status: number; data: T | null }> {
    for (let attempt = 0; ; attempt++) {
      const left = timeLeft();
      if (left < MIN_CALL_MS) throw new GitHubError(504, "GitHub deadline reached");
      let res: Response;
      let text: string;
      try {
        res = await deps.fetch(`${API}/repos/${repo}${path}`, {
          method,
          signal: AbortSignal.timeout(Math.min(TIMEOUT_MS, left)),
          headers: {
            authorization: `Bearer ${token}`,
            accept: "application/vnd.github+json",
            "x-github-api-version": GH_API_VERSION,
            "user-agent": "the-solo-journal",
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        text = await res.text();
      } catch (e) {
        // Timeout or network failure (the signal also bounds the body read). Generic message: no URL, no upstream text.
        const name = (e as { name?: string })?.name;
        const timedOut = name === "TimeoutError" || name === "AbortError";
        throw new GitHubError(timedOut ? 504 : 502, timedOut ? "GitHub request timed out" : "GitHub request failed");
      }
      const requestId = res.headers.get("x-github-request-id");
      let data: unknown = null;
      try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
      if (res.ok || allow.includes(res.status)) return { status: res.status, data: data as T | null };

      const limited = isRateLimited(res.status, res.headers, data as { message?: string } | null);
      const wait = waitSeconds(res.headers, now());
      // Retry only what is transient, once, and only if the wait fits inside the function budget.
      const transient = (limited && wait !== null) || res.status === 502 || res.status === 503 || res.status === 504;
      // Never auto-retry a write that may have reached the server (5xx): a duplicate tree/commit
      // is harmless, but a repeated ref update must be decided by the caller. Reads and rate-limited
      // calls (rejected before processing) are safe.
      const safeToRepeat = method === "GET" || limited;
      if (transient && safeToRepeat && attempt < 1) {
        const ms = wait !== null ? wait * 1000 : 1000;
        if (ms <= MAX_RETRY_WAIT_MS && ms + MIN_CALL_MS < timeLeft()) { await sleep(ms); continue; }
      }
      throw new GitHubError(
        limited ? 429 : res.status,
        limited ? "GitHub rate limit reached" : `GitHub request failed (${res.status})`,
        requestId,
        limited ? wait : null,
      );
    }
  }

  const branchRef = (branch: string) => `heads/${branch.split("/").map(encodeURIComponent).join("/")}`;

  return {
    async getHeadSha(branch) {
      const { data } = await call<{ object: { sha: string } }>("GET", `/git/ref/${branchRef(branch)}`);
      const sha = data?.object?.sha;
      if (!sha) throw new GitHubError(502, "GitHub returned an unexpected ref");
      return sha;
    },

    async getFile(path, ref) {
      const { status, data } = await call<{ type?: string; encoding?: string; content?: string }>(
        "GET", `/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`, undefined, [404],
      );
      if (status === 404 || !data) return null;
      // Contents API fully supports files up to 1 MB; larger ones come back without inline content.
      if (data.type !== "file" || data.encoding !== "base64" || typeof data.content !== "string") return null;
      return b64decode(data.content);
    },

    async listFiles(dir, ref) {
      const { status, data } = await call<{ type: string; path: string }[]>(
        "GET", `/contents/${encodePath(dir)}?ref=${encodeURIComponent(ref)}`, undefined, [404],
      );
      if (status === 404 || !Array.isArray(data)) return [];
      return data.filter((e) => e.type === "file").map((e) => e.path);
    },

    async commitFiles({ branch, parentSha, files, message }) {
      // 1. parent commit -> its tree
      const parent = await call<{ tree: { sha: string } }>("GET", `/git/commits/${parentSha}`);
      const baseTree = parent.data?.tree?.sha;
      if (!baseTree) throw new GitHubError(502, "GitHub returned an unexpected commit");

      // 2. new tree ON TOP of base_tree. Without base_tree every unlisted file would be deleted.
      const tree = await call<{ sha: string }>("POST", "/git/trees", {
        base_tree: baseTree,
        tree: files.map((f) =>
          f.action === "delete"
            ? { path: f.path, mode: "100644", type: "blob", sha: null }
            : { path: f.path, mode: "100644", type: "blob", content: f.content ?? "" }),
      });
      if (!tree.data?.sha) throw new GitHubError(502, "GitHub returned an unexpected tree");

      // 3. commit
      const commit = await call<{ sha: string; html_url?: string }>("POST", "/git/commits", {
        message, tree: tree.data.sha, parents: [parentSha],
      });
      const commitSha = commit.data?.sha;
      if (!commitSha) throw new GitHubError(502, "GitHub returned an unexpected commit");

      // 4. fast-forward only. 422 means the branch moved since parentSha: report stale.
      // Only send it if it can finish well inside the deadline (see REF_UPDATE_MIN_MS).
      if (timeLeft() < REF_UPDATE_MIN_MS) throw new GitHubError(504, "Not enough time left to update the branch");
      const upd = await call<{ message?: string }>("PATCH", `/git/refs/${branchRef(branch)}`, { sha: commitSha, force: false }, [422]);
      if (upd.status === 422) {
        // Only "not a fast forward" means stale; any other 422 (bad sha, protected ref) is a real error.
        if (/fast.?forward/i.test(upd.data?.message ?? "")) return { ok: false, reason: "stale" };
        throw new GitHubError(422, "GitHub rejected the ref update");
      }
      return { ok: true, commitSha, commitUrl: commit.data?.html_url ?? `https://github.com/${repo}/commit/${commitSha}` };
    },
  };
}
