import { describe, expect, it } from "vitest";
import { createGitHub, GH_API_VERSION, GitHubError } from "../../netlify/functions/_lib/github.ts";
import { errorResponse, FAKE_GITHUB_TOKEN, fixtureJson, okJson, scriptedFetch, testEnv } from "./_api-fixtures.ts";

const sha = (c: string) => c.repeat(40);
const mk = (script: Parameters<typeof scriptedFetch>[0], env = testEnv()) => {
  const s = scriptedFetch(script);
  const sleeps: number[] = [];
  return { ...s, sleeps, gh: createGitHub({ env, fetch: s.fetch }, { sleep: async (ms) => { sleeps.push(ms); }, now: () => 1_000_000_000_000 }) };
};
const files = [
  { path: "src/content/articles/hello.md", action: "update" as const, content: "# Hello\n" },
  { path: "src/content/articles/old.md", action: "delete" as const },
];
const happy = () => [
  () => okJson("github/commit.json"), () => okJson("github/tree-create.json", 201),
  () => okJson("github/commit-create.json", 201), () => okJson("github/ref-update.json"),
];

describe("request headers", () => {
  it("pins the API version and sends bearer auth", async () => {
    expect(GH_API_VERSION).toBe("2026-03-10");
    const { gh, calls } = mk([() => okJson("github/ref.json")]);
    expect(await gh.getHeadSha("main")).toBe(sha("a"));
    expect(calls[0].url).toBe("https://api.github.com/repos/annamkbyrne/agents-1/git/ref/heads/main");
    expect(calls[0].headers.get("x-github-api-version")).toBe("2026-03-10");
    expect(calls[0].headers.get("accept")).toBe("application/vnd.github+json");
    expect(calls[0].headers.get("authorization")).toBe(`Bearer ${FAKE_GITHUB_TOKEN}`);
  });

  it("refuses to build without a token or with a malformed repo", () => {
    expect(() => createGitHub({ env: testEnv({ GITHUB_TOKEN: undefined }), fetch })).toThrow(GitHubError);
    expect(() => createGitHub({ env: testEnv({ GITHUB_REPO: "a/b/../c" }), fetch })).toThrow(GitHubError);
  });
});

describe("commitFiles", () => {
  it("makes the four Git Data calls with base_tree, parents and force:false", async () => {
    const { gh, calls } = mk(happy());
    const r = await gh.commitFiles({ branch: "main", parentSha: sha("a"), files, message: "Fix typo" });
    expect(r).toEqual({ ok: true, commitSha: sha("d"), commitUrl: `https://github.com/annamkbyrne/agents-1/commit/${sha("d")}` });
    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname.replace("/repos/annamkbyrne/agents-1", "")}`)).toEqual([
      `GET /git/commits/${sha("a")}`, "POST /git/trees", "POST /git/commits", "PATCH /git/refs/heads/main",
    ]);
    expect(calls[1].body.base_tree).toBe(sha("b"));
    expect(calls[1].body.tree).toEqual([
      { path: "src/content/articles/hello.md", mode: "100644", type: "blob", content: "# Hello\n" },
      { path: "src/content/articles/old.md", mode: "100644", type: "blob", sha: null },
    ]);
    expect(calls[2].body).toEqual({ message: "Fix typo", tree: sha("c"), parents: [sha("a")] });
    expect(calls[3].body).toEqual({ sha: sha("d"), force: false });
    for (const c of calls) expect(JSON.stringify(c.body ?? {})).not.toContain(FAKE_GITHUB_TOKEN);
  });

  it("returns stale on a 422 non-fast-forward", async () => {
    const { gh } = mk([...happy().slice(0, 3), () => errorResponse("github/error-422-non-fast-forward.json")]);
    expect(await gh.commitFiles({ branch: "main", parentSha: sha("a"), files, message: "m" })).toEqual({ ok: false, reason: "stale" });
  });

  it("a different 422 on the ref update is an error, not stale", async () => {
    const other = () => new Response(JSON.stringify({ message: "Object does not exist" }), { status: 422 });
    const { gh } = mk([...happy().slice(0, 3), other]);
    await expect(gh.commitFiles({ branch: "main", parentSha: sha("a"), files, message: "m" })).rejects.toMatchObject({ status: 422 });
  });

  it("does not retry writes on 5xx", async () => {
    const boom = () => new Response("{}", { status: 502 });
    const { gh, calls } = mk([() => okJson("github/commit.json"), boom]);
    await expect(gh.commitFiles({ branch: "main", parentSha: sha("a"), files, message: "m" })).rejects.toMatchObject({ status: 502 });
    expect(calls).toHaveLength(2);
  });
});

describe("rate limits and errors", () => {
  it("a 403 secondary rate limit with a long retry-after is not retried and reports the wait", async () => {
    const { gh, calls, sleeps } = mk([() => errorResponse("github/error-403-secondary-rate-limit.json")]);
    const err = await gh.getHeadSha("main").catch((e) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect(err).toMatchObject({ status: 429, retryAfterSec: 60, requestId: "GH-TEST-403" });
    expect(err.message).not.toMatch(/secondary|wait a few minutes/); // no upstream text
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it("a short secondary rate limit is retried once", async () => {
    const { gh, calls, sleeps } = mk([() => errorResponse("github/error-403-short-retry.json"), () => okJson("github/ref.json")]);
    expect(await gh.getHeadSha("main")).toBe(sha("a"));
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([1000]);
  });

  it("a rate-limited write is retried (GitHub rejected it before processing)", async () => {
    const { gh, calls } = mk([() => okJson("github/commit.json"), () => errorResponse("github/error-403-short-retry.json"), () => okJson("github/tree-create.json", 201),
      () => okJson("github/commit-create.json", 201), () => okJson("github/ref-update.json")]);
    expect((await gh.commitFiles({ branch: "main", parentSha: sha("a"), files, message: "m" })).ok).toBe(true);
    expect(calls).toHaveLength(5);
  });

  it("a plain 403 permission error is not treated as a rate limit", async () => {
    const { gh, calls } = mk([() => errorResponse("github/error-403-permission.json")]);
    await expect(gh.getHeadSha("main")).rejects.toMatchObject({ status: 403 });
    expect(calls).toHaveLength(1);
  });

  it("primary limit: x-ratelimit-remaining 0 uses x-ratelimit-reset", async () => {
    const reset = String(1_000_000_000 + 3);
    const lim = () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset } });
    const { gh, sleeps } = mk([lim, () => okJson("github/ref.json")]);
    await gh.getHeadSha("main");
    expect(sleeps).toEqual([3000]);
  });
});

describe("contents", () => {
  it("decodes a file and sends ref", async () => {
    const { gh, calls } = mk([() => okJson("github/contents-file.json")]);
    expect(await gh.getFile("src/content/articles/hello.md", sha("a"))).toBe("# Hello\n");
    expect(calls[0].url).toBe(`https://api.github.com/repos/annamkbyrne/agents-1/contents/src/content/articles/hello.md?ref=${sha("a")}`);
  });

  it("returns null on 404 and for directories", async () => {
    const nf = () => new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
    const { gh } = mk([nf, () => okJson("github/contents-dir.json")]);
    expect(await gh.getFile("nope.md", "main")).toBeNull();
    expect(await gh.getFile("src/content/articles", "main")).toBeNull();
  });

  it("lists only files in a directory, [] on 404", async () => {
    const nf = () => new Response("{}", { status: 404 });
    const { gh } = mk([() => okJson("github/contents-dir.json"), nf]);
    expect(await gh.listFiles("src/content/articles", "main")).toEqual(["src/content/articles/hello.md"]);
    expect(await gh.listFiles("missing", "main")).toEqual([]);
  });

  it("encodes path segments", async () => {
    const { gh, calls } = mk([() => new Response("{}", { status: 404 })]);
    await gh.getFile("src/a b/c#d.md", "main");
    expect(calls[0].url).toContain("/contents/src/a%20b/c%23d.md?");
  });

  it("fixtures are well formed", () => {
    expect(fixtureJson("github/ref.json").object.sha).toHaveLength(40);
  });
});

describe("deadline (createGitHub deadlineAt)", () => {
  const T0 = 1_000_000_000_000;
  const clocked = (script: Parameters<typeof scriptedFetch>[0], deadlineAt: number, step: Record<number, number> = {}) => {
    const s = scriptedFetch(script);
    let now = T0;
    const fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
      const n = s.calls.length;
      const res = await s.fetch(i, init);
      now += step[n] ?? 0; // simulated time the n-th call took
      return res;
    }) as typeof globalThis.fetch;
    const sleeps: number[] = [];
    const gh = createGitHub({ env: testEnv(), fetch }, { sleep: async (ms) => { sleeps.push(ms); now += ms; }, now: () => now, deadlineAt });
    return { ...s, gh, sleeps };
  };

  it("skips the ref PATCH when under 10 s are left, so nothing is published", async () => {
    // GET commit, POST tree, POST commit; the commit POST takes 40 s of a 45 s budget.
    const { gh, calls } = clocked(happy(), T0 + 45_000, { 2: 40_000 });
    const err = await gh.commitFiles({ branch: "main", parentSha: sha("a"), files, message: "m" }).catch((e) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect(err.status).toBe(504);
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST", "POST"]);
  });

  it("sends the PATCH when at least 10 s are left", async () => {
    const { gh, calls } = clocked(happy(), T0 + 45_000, { 2: 30_000 });
    expect(await gh.commitFiles({ branch: "main", parentSha: sha("a"), files, message: "m" })).toMatchObject({ ok: true });
    expect(calls.map((c) => c.method)).toEqual(["GET", "POST", "POST", "PATCH"]);
  });

  it("starts no request once the deadline has passed", async () => {
    const { gh, calls } = clocked([() => okJson("github/ref.json")], T0 - 1);
    await expect(gh.getHeadSha("main")).rejects.toMatchObject({ status: 504 });
    expect(calls).toHaveLength(0);
  });

  it("doesn't retry when the wait wouldn't fit before the deadline", async () => {
    const { gh, calls, sleeps } = clocked([() => errorResponse("github/error-403-short-retry.json"), () => okJson("github/ref.json")], T0 + 1_500);
    await expect(gh.getHeadSha("main")).rejects.toBeInstanceOf(GitHubError);
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it("a request that times out becomes a generic 504 GitHubError", async () => {
    const fetch = (async () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); }) as typeof globalThis.fetch;
    const gh = createGitHub({ env: testEnv(), fetch }, { now: () => T0, deadlineAt: T0 + 20_000 });
    const err = await gh.getHeadSha("main").catch((e) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect(err).toMatchObject({ status: 504, message: "GitHub request timed out" });
  });
});
