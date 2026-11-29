// Console share of ST-01..ST-04, ST-07 (background), ST-10..ST-13, ST-52 and ST-67.
// Under test: netlify/functions/console-api.mts, agents-job-status.mts, agents-job-background.mts.
// Table-driven from the endpoint list in docs/design/v1-architecture.md section 3.
import { describe, expect, test, vi } from "vitest";
import { makeHandler, config as consoleConfig } from "../../netlify/functions/console-api.mts";
import { makeHandler as makeStatus, config as statusConfig } from "../../netlify/functions/agents-job-status.mts";
import { makeHandler as makeBackground, config as bgConfig } from "../../netlify/functions/agents-job-background.mts";
import { signJobToken, JOB_SIG_HEADER, JOB_BACKGROUND_PATH } from "../../netlify/functions/_console/job-runner.ts";
import { sessionKey, verifySessionCookie } from "../../netlify/functions/_lib/session.ts";
import { TEST_ORIGIN } from "../helpers/env.ts";
import { asContext, ctxFor, get, makeWorld, ownerRoleClaim, post, seedProposal, sessionCookie, BASE } from "./_console-harness.ts";

vi.mock("../../netlify/functions/_lib/agents.ts", async () => {
  const { FIXTURE_AGENTS } = await import("./_console-harness.ts");
  return {
    loadAgents: () => FIXTURE_AGENTS,
    getAgent: (id: string) => FIXTURE_AGENTS.find((a) => a.id === id) ?? null,
    publicView: (a: typeof FIXTURE_AGENTS) => a.map(({ system: _s, ...rest }) => rest),
  };
});

const PID = "prop_" + "1".repeat(32);
const JID = "job_" + "2".repeat(32);
const CID = "conv_" + "3".repeat(32);

const ROUTES: Array<{ method: "GET" | "POST"; path: string; body?: unknown }> = [
  { method: "GET", path: "/api/agents" },
  { method: "GET", path: "/api/agents/budget" },
  { method: "POST", path: "/api/agents/chat", body: { agentId: "content-editor", message: "hi" } },
  { method: "POST", path: "/api/agents/step", body: { agentId: "content-editor", conversationId: CID } },
  { method: "POST", path: "/api/agents/jobs", body: { agentId: "content-editor", task: "Do it" } },
  { method: "POST", path: `/api/agents/jobs/${JID}/resume`, body: {} },
  { method: "GET", path: `/api/agents/jobs/${JID}` },
  { method: "GET", path: "/api/proposals" },
  { method: "GET", path: `/api/proposals/${PID}` },
  { method: "POST", path: `/api/proposals/${PID}/approve`, body: { confirmBaseSha: BASE } },
  { method: "POST", path: `/api/proposals/${PID}/reject`, body: {} },
];
const POSTS = ROUTES.filter((r) => r.method === "POST");

const reqFor = (r: (typeof ROUTES)[number], headers: Record<string, string> = {}) =>
  r.method === "GET" ? get(r.path) : post(r.path, r.body, headers);

async function setup() {
  const w = makeWorld();
  await seedProposal(w, { id: PID });
  return w;
}

/** Nothing upstream, and no state change in proposals, jobs or the budget. */
function expectNoSideEffects(w: Awaited<ReturnType<typeof setup>>) {
  expect(w.calls).toHaveLength(0);
  expect(w.claudeCalls).toBe(0);
  expect(w.stores.ratelimits.keys()).toEqual([]);
  expect(w.stores.jobs.keys()).toEqual([]);
}

const R7 = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
};
function expectR7(res: Response) {
  for (const [k, v] of Object.entries(R7)) expect(res.headers.get(k), k).toBe(v);
  expect(res.headers.get("access-control-allow-origin")).toBeNull();
}

describe("ST-01 no session gives 401 on every console route, no upstream call", () => {
  test.each(ROUTES)("$method $path", async (r) => {
    const w = await setup();
    const res = await makeHandler(w.deps)(reqFor(r), asContext(ctxFor()));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
    expectR7(res);
    expectNoSideEffects(w);
  });
});

describe("ST-02 client session gives 403 on every console route", () => {
  test.each(ROUTES)("$method $path", async (r) => {
    const w = await setup();
    const cookie = await sessionCookie(w, "client");
    const res = await makeHandler(w.deps)(reqFor(r), asContext(ctxFor(cookie)));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("forbidden");
    expectNoSideEffects(w);
  });
});

describe("ST-03 broken owner sessions give 401", () => {
  const variants: Array<[string, (w: Awaited<ReturnType<typeof setup>>, cookie: string) => Promise<string>]> = [
    ["tampered HMAC", async (_w, c) => c.slice(0, -1) + (c.endsWith("A") ? "B" : "A")],
    ["deleted record", async (w, c) => { await w.deps.stores.sessions.delete(sessionKey(verifySessionCookie(c, w.deps.env.SESSION_SECRET)!)); return c; }],
    ["past expiresAt", async (w, c) => { w.advance(12 * 3600_000 + 1); return c; }],
    ["idle over 30 min", async (w, c) => { w.advance(30 * 60_000 + 1); return c; }],
  ];
  test.each(variants)("%s", async (_name, mutate) => {
    for (const r of ROUTES) {
      const w = await setup();
      const cookie = await mutate(w, await sessionCookie(w, "owner"));
      const res = await makeHandler(w.deps)(reqFor(r), asContext(ctxFor(cookie)));
      expect(res.status, `${r.method} ${r.path}`).toBe(401);
      expect(w.calls).toHaveLength(0);
    }
  });
});

describe("ST-04 client session plus a validly signed owner role claim still gives 403", () => {
  test.each(ROUTES)("$method $path", async (r) => {
    const w = await setup();
    const cookie = await sessionCookie(w, "client");
    const res = await makeHandler(w.deps)(reqFor(r), asContext(ctxFor(cookie, ownerRoleClaim(w))));
    expect(res.status).toBe(403);
    expectNoSideEffects(w);
  });
});

describe("ST-10..ST-13 CSRF on every console POST with a valid owner cookie", () => {
  const bad: Array<[string, Record<string, string>]> = [
    ["evil origin", { origin: "https://evil.example" }],
    ["evil origin plus Host and X-Forwarded-Host", { origin: "https://evil.example", host: "evil.example", "x-forwarded-host": "evil.example" }],
    ["Origin null", { origin: "null" }],
    ["origin with trailing slash", { origin: TEST_ORIGIN + "/" }],
    ["http instead of https", { origin: TEST_ORIGIN.replace("https:", "http:") }],
    ["Sec-Fetch-Site cross-site", { "sec-fetch-site": "cross-site" }],
    ["Sec-Fetch-Site same-site", { "sec-fetch-site": "same-site" }],
    ["Sec-Fetch-Site none", { "sec-fetch-site": "none" }],
    ["text/plain", { "content-type": "text/plain" }],
    ["form encoded", { "content-type": "application/x-www-form-urlencoded" }],
    ["multipart", { "content-type": "multipart/form-data; boundary=x" }],
  ];
  for (const [name, headers] of bad) {
    test.each(POSTS)(`${name}: $path gives 403, no state change`, async (r) => {
      const w = await setup();
      const cookie = await sessionCookie(w, "owner");
      const res = await makeHandler(w.deps)(post(r.path, r.body, headers), asContext(ctxFor(cookie)));
      expect(res.status).toBe(403);
      expectR7(res);
      expectNoSideEffects(w);
      expect(((await w.deps.stores.proposals.get(PID, { type: "json" })) as any).status).toBe("pending");
    });
  }

  test.each(POSTS)("no Origin header: $path gives 403", async (r) => {
    const w = await setup();
    const cookie = await sessionCookie(w, "owner");
    const req = new Request(TEST_ORIGIN + r.path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r.body) });
    expect((await makeHandler(w.deps)(req, asContext(ctxFor(cookie)))).status).toBe(403);
    expectNoSideEffects(w);
  });

  test("missing Sec-Fetch-Site with correct Origin and JSON passes the CSRF check", async () => {
    const w = await setup();
    const cookie = await sessionCookie(w, "owner");
    const req = new Request(TEST_ORIGIN + `/api/proposals/${PID}/reject`, { method: "POST", headers: { origin: TEST_ORIGIN, "content-type": "application/json" }, body: "{}" });
    expect((await makeHandler(w.deps)(req, asContext(ctxFor(cookie)))).status).toBe(200);
  });

  test("OPTIONS preflight gives 403 and no Access-Control-Allow-* header", async () => {
    const w = await setup();
    const req = new Request(TEST_ORIGIN + "/api/agents/chat", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
    const res = await makeHandler(w.deps)(req, asContext(ctxFor()));
    expect(res.status).toBe(403);
    expect([...res.headers.keys()].some((k) => k.startsWith("access-control-"))).toBe(false);
  });
});

describe("routing", () => {
  test("wrong method on a known route gives 405 before any session lookup; unknown path gives 404 after auth", async () => {
    const w = await setup();
    const cookie = await sessionCookie(w, "owner");
    const h = makeHandler(w.deps);
    const del = await h(new Request(TEST_ORIGIN + "/api/agents", { method: "DELETE" }), asContext(ctxFor(cookie)));
    expect(del.status).toBe(405);
    expect((await h(get("/api/agents/nope"), asContext(ctxFor()))).status).toBe(401);
    expect((await h(get("/api/agents/nope"), asContext(ctxFor(cookie)))).status).toBe(404);
  });
});

describe("agents-job-status.mts", () => {
  test("no session 401, client 403, owner 200 with no messages; unknown 404", async () => {
    const w = await setup();
    await w.deps.stores.jobs.setJSON(JID, { id: JID, agentId: "content-editor", task: "t", status: "running", progress: [], messages: [{ role: "user", content: "PRIVATE TASK" }], proposalIds: [], usage: { input: 1, output: 2 }, toolRounds: 0, steps: 0, attempt: 1, createdAt: w.deps.now(), updatedAt: w.deps.now() });
    const h = makeStatus(w.deps);
    const ctx = (cookie?: string) => { const c = ctxFor(cookie); (c as any).params = { id: JID }; return asContext(c); };
    expect((await h(get(`/api/agents/jobs/${JID}`), ctx())).status).toBe(401);
    expect((await h(get(`/api/agents/jobs/${JID}`), ctx(await sessionCookie(w, "client")))).status).toBe(403);
    const ok = await h(get(`/api/agents/jobs/${JID}`), ctx(await sessionCookie(w, "owner")));
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toMatchObject({ id: JID, status: "running", usage: { input: 1, output: 2 } });
    expect(JSON.stringify(body)).not.toContain("PRIVATE TASK");
    const c404 = ctxFor(await sessionCookie(w, "owner")); (c404 as any).params = { id: "job_" + "9".repeat(32) };
    expect((await h(get("/api/agents/jobs/x"), asContext(c404))).status).toBe(404);
  });
});

describe("ST-07 agents-job-background.mts accepts only a fresh signed token for a queued or paused job", () => {
  async function queued(w: ReturnType<typeof makeWorld>, status = "queued") {
    await w.deps.stores.jobs.setJSON(JID, { id: JID, agentId: "content-editor", task: "t", status, progress: [], messages: [{ role: "user", content: "t" }], proposalIds: [], usage: { input: 0, output: 0 }, toolRounds: 0, steps: 0, attempt: 0, createdAt: w.deps.now(), updatedAt: w.deps.now() });
  }
  const call = (w: ReturnType<typeof makeWorld>, sig: string | null, jobId = JID) =>
    makeBackground(w.deps)(new Request(TEST_ORIGIN + JOB_BACKGROUND_PATH, {
      method: "POST", headers: { "content-type": "application/json", ...(sig ? { [JOB_SIG_HEADER]: sig } : {}) }, body: JSON.stringify({ jobId }),
    }), asContext(ctxFor()));

  test.each([
    ["no token", () => null],
    ["expired token", (now: number, s: string) => signJobToken(s, JID, now - 1)],
    ["expiry too far ahead", (now: number, s: string) => signJobToken(s, JID, now + 10 * 60_000)],
    ["token for another job", (now: number, s: string) => signJobToken(s, "job_" + "8".repeat(32), now + 30_000)],
    ["token signed with another secret", (now: number) => signJobToken("x".repeat(40), JID, now + 30_000)],
    ["garbage", () => "123.abc"],
  ] as const)("%s: 401, job untouched, no Claude call", async (_n, mk) => {
    const w = makeWorld();
    await queued(w);
    const res = await call(w, mk(w.deps.now(), w.deps.env.SESSION_SECRET));
    expect(res.status).toBe(401);
    expect(w.claudeCalls).toBe(0);
    expect(((await w.deps.stores.jobs.get(JID, { type: "json" })) as any).status).toBe("queued");
  });

  test.each(["running", "done", "failed", "stopped"])("valid token but job %s: exits without calling Claude", async (status) => {
    const w = makeWorld();
    await queued(w, status);
    const res = await call(w, signJobToken(w.deps.env.SESSION_SECRET, JID, w.deps.now() + 30_000));
    expect(res.status).toBe(202);
    expect(w.claudeCalls).toBe(0);
  });
});

describe("ST-67 / R14.1 function configs", () => {
  test("console-api serves both globs with rule 2; job status and background have no rateLimit", () => {
    expect(consoleConfig.path).toEqual(expect.arrayContaining(["/api/agents/*", "/api/proposals/*", "/api/agents", "/api/proposals"]));
    expect(consoleConfig.rateLimit).toEqual({ windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] });
    expect((statusConfig as any).rateLimit).toBeUndefined();
    expect((bgConfig as any).rateLimit).toBeUndefined();
    expect(bgConfig.background).toBe(true);
    // R2.6: custom paths, never only the default /.netlify/functions URL.
    expect(statusConfig.path).toBe("/api/agents/jobs/:id");
    expect(bgConfig.path).toBe(JOB_BACKGROUND_PATH);
  });
});
