// Shared harness for the Agent Console function tests. Not a test file.
// No network: one fake fetch serves Claude (recorded SSE fixtures), GitHub (an in-memory repo) and
// the background-function invocation, and fails the test on any other host.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Context } from "@netlify/functions";
import { readEnv } from "../../netlify/functions/_lib/env.ts";
import type { Deps } from "../../netlify/functions/_lib/http.ts";
import type { Stores } from "../../netlify/functions/_lib/blobs.ts";
import { newSessionId, newSessionRecord, sessionKey, signSessionId, signRoleClaim, SESSION_COOKIE, ROLE_COOKIE } from "../../netlify/functions/_lib/session.ts";
import { memoryStores } from "../helpers/memory-blobs.ts";
import { fakeContext } from "../helpers/fake-context.ts";
import { fakeEnvSource, FAKE_SECRET_VALUES, SECRET_PATTERNS, TEST_ORIGIN, TEST_OWNER_PASSWORD } from "../helpers/env.ts";
import { hashSecret } from "../../netlify/functions/_lib/auth.ts";

export const sha = (c: string) => c.repeat(40);
export const BASE = sha("a");
const fixtures = fileURLToPath(new URL("../fixtures/", import.meta.url));
export const fixtureText = (rel: string) => readFileSync(fixtures + rel, "utf8");

/** Minimal SSE body for a Claude reply. */
export function claudeSSE(opts: { text?: string; toolUse?: { id: string; name: string; input: unknown }; stop?: string; input?: number; output?: number }): string {
  const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  let s = ev("message_start", { message: { id: "msg_t", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: opts.input ?? 100, output_tokens: 1 } } });
  let i = 0;
  if (opts.text) {
    s += ev("content_block_start", { index: i, content_block: { type: "text", text: "" } });
    s += ev("content_block_delta", { index: i, delta: { type: "text_delta", text: opts.text } });
    s += ev("content_block_stop", { index: i++ });
  }
  if (opts.toolUse) {
    s += ev("content_block_start", { index: i, content_block: { type: "tool_use", id: opts.toolUse.id, name: opts.toolUse.name, input: {} } });
    s += ev("content_block_delta", { index: i, delta: { type: "input_json_delta", partial_json: JSON.stringify(opts.toolUse.input) } });
    s += ev("content_block_stop", { index: i++ });
  }
  s += ev("message_delta", { delta: { stop_reason: opts.stop ?? (opts.toolUse ? "tool_use" : "end_turn"), stop_sequence: null }, usage: { output_tokens: opts.output ?? 20 } });
  s += ev("message_stop", {});
  return s;
}

export interface Call { url: string; method: string; body: any; headers: Headers }

export interface FakeRepo {
  head: string;
  files: Record<string, string>;
  refUpdateStatus: number;
  /** Optional hook: runs before the ref PATCH is answered (e.g. to make main move). */
  beforeRefUpdate?: () => void;
}

export function makeWorld(opts: { claude?: Array<(init?: RequestInit) => Response>; repo?: Partial<FakeRepo>; now?: number; env?: Record<string, string | undefined> } = {}) {
  const calls: Call[] = [];
  const repo: FakeRepo = { head: BASE, files: { "src/content/articles/hello.md": "# Hello\nOld line\n" }, refUpdateStatus: 200, ...opts.repo };
  const claudeScript = opts.claude ?? [() => sse(claudeSSE({ text: "Hello there." }))];
  let claudeCalls = 0;
  const logs: string[] = [];
  let clock = opts.now ?? Date.UTC(2026, 10, 29, 12, 0, 0);

  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const rawBody = init?.body ?? (input instanceof Request ? await input.clone().text() : undefined);
    let body: any;
    try { body = typeof rawBody === "string" ? JSON.parse(rawBody) : undefined; } catch { body = rawBody; }
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    calls.push({ url: url.toString(), method, body, headers });
    const j = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

    if (url.hostname === "api.anthropic.com") {
      const next = claudeScript[Math.min(claudeCalls, claudeScript.length - 1)];
      claudeCalls++;
      return next(init);
    }
    if (url.hostname === "api.github.com") {
      const p = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, "");
      if (method === "GET" && p === "/git/ref/heads/main") return j({ ref: "refs/heads/main", object: { sha: repo.head, type: "commit" } });
      if (method === "GET" && p.startsWith("/git/commits/")) return j({ sha: p.split("/").pop(), tree: { sha: sha("e") } });
      if (method === "POST" && p === "/git/trees") return j({ sha: sha("f") }, 201);
      if (method === "POST" && p === "/git/commits") return j({ sha: sha("c"), html_url: `https://github.com/example-owner/example-repo/commit/${sha("c")}` }, 201);
      if (method === "PATCH" && p === "/git/refs/heads/main") {
        repo.beforeRefUpdate?.();
        if (repo.refUpdateStatus !== 200) return j({ message: "Update is not a fast forward" }, repo.refUpdateStatus);
        repo.head = body.sha;
        return j({ object: { sha: body.sha } });
      }
      if (method === "GET" && p.startsWith("/contents/")) {
        const path = decodeURIComponent(p.slice("/contents/".length));
        if (repo.files[path] !== undefined) return j({ type: "file", encoding: "base64", path, content: Buffer.from(repo.files[path]).toString("base64") });
        const entries = Object.keys(repo.files).filter((f) => f.startsWith(path + "/")).map((f) => ({ type: "file", path: f }));
        return entries.length ? j(entries) : j({ message: "Not Found" }, 404);
      }
      return j({ message: "Not Found" }, 404);
    }
    if (url.origin === TEST_ORIGIN && url.pathname === "/api/internal/agent-job") return new Response(null, { status: 202 });
    throw new Error(`unexpected network call: ${url.host}`);
  }) as typeof globalThis.fetch;

  const stores = memoryStores();
  const deps: Deps = {
    env: readEnv(fakeEnvSource(opts.env ?? {})),
    stores: stores as unknown as Stores,
    fetch,
    now: () => clock,
  };
  return {
    deps, stores, calls, repo, logs,
    get claudeCalls() { return claudeCalls; },
    githubCalls: () => calls.filter((c) => c.url.startsWith("https://api.github.com")),
    githubWrites: () => calls.filter((c) => c.url.startsWith("https://api.github.com") && c.method !== "GET"),
    advance: (ms: number) => { clock += ms; },
  };
}
export type World = ReturnType<typeof makeWorld>;

export const sse = (text: string) => new Response(text, { status: 200, headers: { "content-type": "text/event-stream", "request-id": "req_test" } });
export const claudeError = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "req_test_err", "x-should-retry": "false", ...headers } });

/** Writes a live session record and returns its cookie value. */
export async function sessionCookie(w: World, role: "owner" | "client"): Promise<string> {
  const id = newSessionId();
  const rec = newSessionRecord(role, role === "client" ? "acme" : undefined, w.deps.now());
  await w.deps.stores.sessions.setJSON(sessionKey(id), rec);
  return signSessionId(id, w.deps.env.SESSION_SECRET);
}

export function ctxFor(cookie?: string, extra: Record<string, string> = {}) {
  const c = fakeContext({ cookies: { ...(cookie ? { [SESSION_COOKIE]: cookie } : {}), ...extra } });
  return c;
}
export const asContext = (c: ReturnType<typeof fakeContext>) => c as unknown as Context;

export function ownerRoleClaim(w: World): Record<string, string> {
  return { [ROLE_COOKIE]: signRoleClaim("owner", w.deps.now() + 10 * 60_000, w.deps.env.SESSION_SECRET) };
}

export function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(TEST_ORIGIN + path, {
    method: "POST",
    headers: { origin: TEST_ORIGIN, "content-type": "application/json", "sec-fetch-site": "same-origin", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
export const get = (path: string) => new Request(TEST_ORIGIN + path, { method: "GET" });

/** Body text, headers and captured console output must not contain any secret. */
export function assertNoSecrets(texts: string[]): void {
  for (const t of texts) {
    for (const v of FAKE_SECRET_VALUES) if (t.includes(v)) throw new Error(`secret value leaked: ${t.slice(0, 200)}`);
    for (const re of SECRET_PATTERNS) if (re.test(t)) throw new Error(`secret pattern ${re} leaked: ${t.slice(0, 200)}`);
  }
}

export async function responseText(res: Response): Promise<string> {
  const hdrs = [...res.headers.entries()].map(([k, v]) => `${k}: ${v}`).join("\n");
  return `${hdrs}\n\n${await res.text()}`;
}

/** Seeds a pending proposal directly (as if propose_change had stored it). */
export async function seedProposal(w: World, over: Record<string, unknown> = {}) {
  const id = (over.id as string) ?? "prop_" + "1".repeat(32);
  const p = {
    id, status: "pending", agentId: "content-editor", title: "Add article", summary: "New article",
    files: [
      { path: "src/content/articles/raise-your-prices.md", action: "create", content: "# Raise your prices\n" },
      { path: "src/content/articles/hello.md", action: "delete" },
    ],
    baseSha: BASE, source: {}, createdAt: w.deps.now(), flags: [], audit: [], ...over,
  };
  await w.deps.stores.proposals.setJSON(id, p);
  return p;
}

export const FIXTURE_AGENTS = [
  { id: "content-editor", name: "Penn", personality: "Precise and kind.", description: "Edits content.", model: "claude-sonnet-5-5", skills: ["style"], excerpt: "You edit.", system: "SYSTEM-PROMPT-SECRET-TEXT You are the content editor for The Solo Journal and you edit." },
  { id: "ux-designer-apple-hig", name: "Wren", personality: "Curious, warm and user-first.", description: "UX.", model: "claude-sonnet-5-5", skills: [], excerpt: "You design.", system: "SYSTEM-PROMPT-SECRET-TEXT You are Wren." },
];

let ownerHash: Promise<string> | null = null;
/**
 * Sets a real scrypt hash of TEST_OWNER_PASSWORD as OWNER_PASSWORD_HASH (computed once per file),
 * so Approve's password step-up can succeed. Returns the plaintext to send.
 */
export async function withOwnerPassword(w: World): Promise<string> {
  ownerHash ??= hashSecret(TEST_OWNER_PASSWORD);
  w.deps.env.OWNER_PASSWORD_HASH = await ownerHash;
  return TEST_OWNER_PASSWORD;
}

/**
 * A Claude reply that sends its first text and then stalls until the request is aborted (the
 * function's own deadline), like an upstream that stops sending mid-stream.
 */
export function stalledClaude(text = "Partial") {
  return (init?: RequestInit) => {
    const enc = new TextEncoder();
    const full = claudeSSE({ text });
    const head = full.slice(0, full.indexOf("event: content_block_stop"));
    return new Response(new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(head));
        init?.signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")), { once: true });
      },
    }), { status: 200, headers: { "content-type": "text/event-stream", "request-id": "req_stall" } });
  };
}

/** Lets real I/O and microtasks run (setImmediate is never faked here) until `cond` holds. */
export async function until(cond: () => boolean, what = "condition"): Promise<void> {
  for (let i = 0; i < 2000 && !cond(); i++) await new Promise((r) => setImmediate(r));
  if (!cond()) throw new Error(`timed out waiting for ${what}`);
}

/** The day's budget record in the ratelimits store. */
export function budgetRecord(w: World): { messages: number; inputTokens: number; outputTokens: number; reservations: unknown[] } {
  const dump = w.stores.ratelimits.dump();
  const key = Object.keys(dump).find((k) => k.startsWith("owner:agents:"));
  if (!key) throw new Error("no budget record");
  return dump[key] as never;
}
