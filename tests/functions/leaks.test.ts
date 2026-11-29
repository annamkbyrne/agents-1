// ST-40..ST-42, ST-47 (route), ST-49: secrets and leaks. Under test: every handler, netlify/functions/_lib/{http,claude,session}.ts, console-api.mts
// Console share implemented here (agent-console-engineer). Login/session parts stay with their owners.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { makeHandler } from "../../netlify/functions/console-api.mts";
import { makeHandler as makeBackground } from "../../netlify/functions/agents-job-background.mts";
import { signJobToken, JOB_SIG_HEADER, JOB_BACKGROUND_PATH } from "../../netlify/functions/_console/job-runner.ts";
import { parseSSE } from "../../netlify/functions/_lib/sse.ts";
import { TEST_ORIGIN, FAKE_ANTHROPIC_API_KEY, FAKE_GITHUB_TOKEN, TEST_OWNER_PASSWORD } from "../helpers/env.ts";
import { assertNoSecrets, asContext, BASE, claudeError, ctxFor, fixtureText, get, makeWorld, post, seedProposal, sessionCookie, sse, withOwnerPassword, type World } from "./_console-harness.ts";

/** Approve needs the owner password (Ward H2): seed the proposal and a real hash. */
const seedWithPassword = async (w: World) => { await withOwnerPassword(w); await seedProposal(w); };

vi.mock("../../netlify/functions/_lib/agents.ts", async () => {
  const { FIXTURE_AGENTS } = await import("./_console-harness.ts");
  return {
    loadAgents: () => FIXTURE_AGENTS,
    getAgent: (id: string) => FIXTURE_AGENTS.find((a) => a.id === id) ?? null,
    publicView: (a: typeof FIXTURE_AGENTS) => a.map(({ system: _s, ...rest }) => rest),
  };
});

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  for (const m of ["log", "error", "warn", "info", "debug"] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); });
  }
});
afterEach(() => vi.restoreAllMocks());

/** Response body (including the whole SSE stream), headers, and everything logged meanwhile. */
async function collect(w: World, req: Request): Promise<string[]> {
  const ctx = ctxFor(await sessionCookie(w, "owner"));
  const res = await makeHandler(w.deps)(req, asContext(ctx));
  const hdrs = [...res.headers.entries()].map(([k, v]) => `${k}: ${v}`).join("\n");
  let body = "";
  if (res.headers.get("content-type")?.startsWith("text/event-stream")) for await (const e of parseSSE(res.body!)) body += JSON.stringify(e) + "\n";
  else body = await res.text();
  await ctx.settled();
  return [hdrs, body, ...logs];
}

const keyEcho = (status: number) => () => claudeError(status, { type: "error", error: { type: "api_error", message: `bad key ${FAKE_ANTHROPIC_API_KEY} prompt SYSTEM-PROMPT-SECRET-TEXT` } });

describe("leaks (netlify/functions/*.mts, _lib/http.ts, _lib/claude.ts)", () => {
  const chatReq = () => post("/api/agents/chat", { agentId: "content-editor", message: "hello" });
  const stepReq = () => post("/api/agents/step", { agentId: "content-editor", conversationId: "conv_" + "3".repeat(32), message: "go" });
  const seedConv = (w: World) => w.deps.stores.jobs.setJSON("conv_" + "3".repeat(32), { id: "conv_" + "3".repeat(32), agentId: "content-editor", messages: [], toolRounds: 0, usage: { input: 0, output: 0 }, createdAt: 0, updatedAt: 0 });

  const cases: Array<[string, () => World, (w: World) => Promise<unknown>, () => Request]> = [
    ["chat success", () => makeWorld(), async () => {}, chatReq],
    ["chat tool_use", () => makeWorld({ claude: [() => sse(fixtureText("claude/tool-use-propose-change.sse"))] }), async () => {}, chatReq],
    ["chat mid-stream error", () => makeWorld({ claude: [() => sse(fixtureText("claude/mid-stream-error.sse"))] }), async () => {}, chatReq],
    ["chat upstream 401", () => makeWorld({ claude: [keyEcho(401)] }), async () => {}, chatReq],
    ["chat upstream 429", () => makeWorld({ claude: [keyEcho(429)] }), async () => {}, chatReq],
    ["chat upstream 500", () => makeWorld({ claude: [keyEcho(500)] }), async () => {}, chatReq],
    ["step upstream 401", () => makeWorld({ claude: [keyEcho(401)] }), seedConv, stepReq],
    ["step upstream 500", () => makeWorld({ claude: [keyEcho(500)] }), seedConv, stepReq],
    ["agents list", () => makeWorld(), async () => {}, () => get("/api/agents")],
    ["budget", () => makeWorld(), async () => {}, () => get("/api/agents/budget")],
    ["proposals list", () => makeWorld(), seedProposal, () => get("/api/proposals")],
    ["proposal view", () => makeWorld(), seedProposal, () => get(`/api/proposals/prop_${"1".repeat(32)}`)],
    ["approve success", () => makeWorld(), seedWithPassword, () => post(`/api/proposals/prop_${"1".repeat(32)}/approve`, { confirmBaseSha: BASE, password: TEST_OWNER_PASSWORD })],
    ["approve stale", () => makeWorld({ repo: { head: "9".repeat(40) } }), seedWithPassword, () => post(`/api/proposals/prop_${"1".repeat(32)}/approve`, { confirmBaseSha: BASE, password: TEST_OWNER_PASSWORD })],
    ["approve wrong password", () => makeWorld(), seedWithPassword, () => post(`/api/proposals/prop_${"1".repeat(32)}/approve`, { confirmBaseSha: BASE, password: "wrong-password" })],
    ["job start", () => makeWorld(), async () => {}, () => post("/api/agents/jobs", { agentId: "content-editor", task: "x" })],
    ["bad body", () => makeWorld(), async () => {}, () => post("/api/agents/chat", "{not json")],
  ];

  test.each(cases)("ST-40 %s: no secret in body, headers or logs", async (_n, mkWorld, seed, mkReq) => {
    const w = mkWorld();
    await seed(w);
    const out = await collect(w, mkReq());
    assertNoSecrets(out);
    // System prompts never leave the server either (LLM07).
    for (const t of out) expect(t).not.toContain("SYSTEM-PROMPT-SECRET-TEXT");
  });

  test("ST-40 GitHub error text containing the token never reaches the browser or logs", async () => {
    const w = makeWorld();
    await seedWithPassword(w);
    const orig = w.deps.fetch;
    w.deps.fetch = (async (i: RequestInfo | URL, init?: RequestInit) =>
      String(i).includes("/git/trees") ? new Response(JSON.stringify({ message: `token ${FAKE_GITHUB_TOKEN} invalid` }), { status: 500 }) : orig(i, init)) as typeof fetch;
    const out = await collect(w, post(`/api/proposals/prop_${"1".repeat(32)}/approve`, { confirmBaseSha: BASE, password: TEST_OWNER_PASSWORD }));
    assertNoSecrets(out);
    expect(out.join("\n")).not.toContain("invalid");
  });

  test("ST-40 background job errors log nothing secret", async () => {
    const w = makeWorld({ claude: [keyEcho(500)] });
    const id = "job_" + "7".repeat(32);
    await w.deps.stores.jobs.setJSON(id, { id, agentId: "content-editor", task: "t", status: "queued", progress: [], messages: [{ role: "user", content: "t" }], proposalIds: [], usage: { input: 0, output: 0 }, toolRounds: 0, steps: 0, attempt: 0, createdAt: 0, updatedAt: 0 });
    const res = await makeBackground(w.deps)(new Request(TEST_ORIGIN + JOB_BACKGROUND_PATH, {
      method: "POST", headers: { "content-type": "application/json", [JOB_SIG_HEADER]: signJobToken(w.deps.env.SESSION_SECRET, id, w.deps.now() + 30_000) }, body: JSON.stringify({ jobId: id }),
    }), asContext(ctxFor()));
    expect(res.status).toBe(202);
    const job = await w.deps.stores.jobs.get(id, { type: "json" });
    assertNoSecrets([JSON.stringify(job), ...logs]);
    expect(JSON.stringify(job)).not.toContain("bad key");
  });

  test("ST-41 Claude SDK error containing the API key yields a generic body plus requestId, nothing in logs", async () => {
    const w = makeWorld({ claude: [keyEcho(400)] });
    await seedConv(w);
    const ctx = ctxFor(await sessionCookie(w, "owner"));
    const res = await makeHandler(w.deps)(stepReq(), asContext(ctx));
    const body = await res.json();
    expect(body).toEqual({ error: { code: "bad_request", message: expect.any(String) }, requestId: "req-test-0001" });
    expect(JSON.stringify(body)).not.toContain("bad key");
    assertNoSecrets([JSON.stringify(body), ...logs]);
  });

  test("ST-42 (chat) logs hold no cookie, session id, message text or prompt", async () => {
    const w = makeWorld({ claude: [keyEcho(500)] });
    const cookie = await sessionCookie(w, "owner");
    const ctx = ctxFor(cookie);
    const res = await makeHandler(w.deps)(post("/api/agents/chat", { agentId: "content-editor", message: "MY-PRIVATE-MESSAGE" }), asContext(ctx));
    for await (const _ of parseSSE(res.body!)) { /* drain */ }
    await ctx.settled();
    const all = logs.join("\n");
    expect(all).not.toContain(cookie.split(".")[0]);
    expect(all).not.toContain("MY-PRIVATE-MESSAGE");
    expect(all).not.toContain("SYSTEM-PROMPT-SECRET-TEXT");
    for (const line of logs) expect(Object.keys(JSON.parse(line)).every((k) => ["requestId", "route", "status", "code", "kind", "locked", "ms"].includes(k))).toBe(true);
  });

  test("ST-47 GET /api/agents (owner) route response has no system or tools", async () => {
    const w = makeWorld();
    const [, body] = await collect(w, get("/api/agents"));
    const parsed = JSON.parse(body);
    for (const a of parsed.agents) expect(Object.keys(a).sort()).toEqual(["description", "excerpt", "id", "model", "name", "personality"]);
    expect(body).not.toContain("SYSTEM-PROMPT-SECRET-TEXT");
  });

  // ST-42 (login) is in login.test.ts 'ST-42: logs hold no credentials'; ST-49 is in login.test.ts 'ST-49: raw session id is never a Blobs key or value'.
});
