// One-running-job lock, job start ordering, SITE_URL in production, background log codes.
// Under test: netlify/functions/_console/{jobs,job-runner}.ts, agents-job-background.mts, console-api.mts.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { makeHandler, ROUTES } from "../../netlify/functions/console-api.mts";
import { makeHandler as makeBackground } from "../../netlify/functions/agents-job-background.mts";
import { acquireJobLock, JOB_BACKGROUND_PATH, LOCK_MISSING_HOLDER_GRACE_MS } from "../../netlify/functions/_console/job-runner.ts";
import { TEST_ORIGIN } from "../helpers/env.ts";
import { asContext, ctxFor, makeWorld, post, sessionCookie, type World } from "./_console-harness.ts";

vi.mock("../../netlify/functions/_lib/agents.ts", async () => {
  const { FIXTURE_AGENTS } = await import("./_console-harness.ts");
  return {
    loadAgents: () => FIXTURE_AGENTS,
    getAgent: (id: string) => FIXTURE_AGENTS.find((a) => a.id === id) ?? null,
    publicView: (a: typeof FIXTURE_AGENTS) => a.map(({ system: _s, ...rest }) => rest),
  };
});

let logs: string[] = [];
beforeEach(() => { logs = []; vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); }); });
afterEach(() => vi.restoreAllMocks());

async function start(w: World, deployContext?: string) {
  const ctx = ctxFor(await sessionCookie(w, "owner"));
  if (deployContext) (ctx as any).deploy = { id: "d", context: deployContext, published: true };
  return makeHandler(w.deps)(post("/api/agents/jobs", { agentId: "content-editor", task: "Write an article" }), asContext(ctx));
}
const jobKeys = (w: World) => w.stores.jobs.keys().filter((k) => k.startsWith("job_"));
const lock = (w: World) => w.stores.jobs.dump().lock_job as { jobId: string; at: number } | undefined;

describe("job lock (job-runner.ts acquireJobLock, jobs.ts startJobRoute)", () => {
  test("start writes job_<id> before it takes the lock", async () => {
    const w = makeWorld();
    const order: string[] = [];
    const set = w.stores.jobs.setJSON.bind(w.stores.jobs);
    w.stores.jobs.setJSON = async (k: string, v: unknown, o?: any) => { order.push(k.startsWith("job_") ? "job" : k); return set(k, v, o); };
    expect((await start(w)).status).toBe(201);
    expect(order.slice(0, 2)).toEqual(["job", "lock_job"]);
  });

  test("interleaving: B starts while A holds the lock and is still invoking its background function", async () => {
    const w = makeWorld();
    let releaseA!: () => void;
    const gate = new Promise<void>((r) => { releaseA = r; });
    const orig = w.deps.fetch;
    let invocations = 0;
    w.deps.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
      if (String(i).endsWith(JOB_BACKGROUND_PATH) && invocations++ === 0) await gate; // pause A here
      return orig(i, init);
    }) as typeof fetch;
    const a = start(w);
    await vi.waitFor(() => expect(invocations).toBe(1));
    const b = await start(w); // runs fully while A is paused
    releaseA();
    const ra = await a;
    expect([ra.status, b.status]).toEqual([201, 409]);
    expect(jobKeys(w)).toHaveLength(1); // B's record was removed
    expect(lock(w)?.jobId).toBe((await ra.json()).jobId);
    expect(invocations).toBe(1);
  });

  test("interleaving: B runs fully between A's two writes (the old lock-then-record race) and only one job starts", async () => {
    // Under the old order (lock, then job_<id>) B found A's lock with no record behind it, took the
    // lock over and both started. Now A's record exists first, and B can't steal a lock either way.
    const w = makeWorld();
    const set = w.stores.jobs.setJSON.bind(w.stores.jobs);
    let releaseA!: () => void;
    const gate = new Promise<void>((r) => { releaseA = r; });
    let writes = 0;
    let paused = false;
    w.stores.jobs.setJSON = async (k: string, v: unknown, o?: any) => {
      if (++writes === 2) { paused = true; await gate; } // A's second write waits
      return set(k, v, o);
    };
    const a = start(w);
    await vi.waitFor(() => expect(paused).toBe(true));
    const b = await start(w);
    releaseA();
    const ra = await a;
    expect([ra.status, b.status].filter((s) => s === 201)).toHaveLength(1);
    expect([ra.status, b.status].filter((s) => s === 409)).toHaveLength(1);
    const winner = await (ra.status === 201 ? ra : b).json();
    expect(lock(w)?.jobId).toBe(winner.jobId);
    expect(jobKeys(w)).toEqual([winner.jobId]);
    expect(w.calls.filter((c) => c.url.endsWith(JOB_BACKGROUND_PATH))).toHaveLength(1);
  });

  test("two starts at once: exactly one 201 and one 409, one job left, the lock names it", async () => {
    const w = makeWorld();
    const [x, y] = await Promise.all([start(w), start(w)]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect(jobKeys(w)).toHaveLength(1);
    expect(lock(w)?.jobId).toBe(jobKeys(w)[0]);
  });

  test("a lock whose job record is missing counts as held for 2 minutes, then can be taken over", async () => {
    const w = makeWorld();
    const ghost = "job_" + "g".repeat(32);
    await w.deps.stores.jobs.setJSON("lock_job", { jobId: ghost, at: w.deps.now() });
    expect(await acquireJobLock(w.deps, "job_" + "n".repeat(32))).toBe(false);
    w.advance(LOCK_MISSING_HOLDER_GRACE_MS - 1);
    expect(await acquireJobLock(w.deps, "job_" + "n".repeat(32))).toBe(false);
    w.advance(2);
    expect(await acquireJobLock(w.deps, "job_" + "n".repeat(32))).toBe(true);
    expect(lock(w)?.jobId).toBe("job_" + "n".repeat(32));
  });

  test("a lock held by a finished job is taken over at once", async () => {
    const w = makeWorld();
    const old = "job_" + "o".repeat(32);
    await w.deps.stores.jobs.setJSON(old, { id: old, status: "done", updatedAt: w.deps.now() });
    await w.deps.stores.jobs.setJSON("lock_job", { jobId: old, at: w.deps.now() });
    expect((await start(w)).status).toBe(201);
  });
});

describe("SITE_URL (jobs.ts siteOrigin)", () => {
  test("production without SITE_URL: 503, no job, no lock, no background call", async () => {
    const w = makeWorld({ env: { SITE_URL: undefined } });
    const res = await start(w, "production");
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("upstream_unavailable");
    expect(w.stores.jobs.keys()).toEqual([]);
    expect(w.calls).toHaveLength(0);
  });

  test("production resume without SITE_URL: 503 and the job stays paused", async () => {
    const w = makeWorld({ env: { SITE_URL: undefined } });
    const id = "job_" + "r".repeat(32);
    await w.deps.stores.jobs.setJSON(id, { id, agentId: "content-editor", status: "paused", updatedAt: w.deps.now() });
    const ctx = ctxFor(await sessionCookie(w, "owner")); (ctx as any).deploy = { id: "d", context: "production", published: true };
    const res = await makeHandler(w.deps)(post(`/api/agents/jobs/${id}/resume`, {}), asContext(ctx));
    expect(res.status).toBe(503);
    expect(((await w.deps.stores.jobs.get(id, { type: "json" })) as any).status).toBe("paused");
    expect(lock(w)).toBeUndefined();
  });

  test("a deploy preview without SITE_URL falls back to the request origin", async () => {
    const w = makeWorld({ env: { SITE_URL: undefined } });
    expect((await start(w, "deploy-preview")).status).toBe(201);
    expect(w.calls.find((c) => c.url.endsWith(JOB_BACKGROUND_PATH))?.url).toBe(TEST_ORIGIN + JOB_BACKGROUND_PATH);
  });

  test("production with SITE_URL uses it", async () => {
    const w = makeWorld();
    expect((await start(w, "production")).status).toBe(201);
  });
});

describe("agents-job-background.mts log codes", () => {
  const bg = (w: World, init: RequestInit) => makeBackground(w.deps)(new Request(TEST_ORIGIN + JOB_BACKGROUND_PATH, init), asContext(ctxFor()));
  const lastLog = () => JSON.parse(logs.at(-1)!);

  test("405 logs method_not_allowed, 400 logs bad_request, 401 logs unauthorized", async () => {
    const w = makeWorld();
    expect((await bg(w, { method: "GET" })).status).toBe(405);
    expect(lastLog()).toMatchObject({ status: 405, code: "method_not_allowed" });
    expect((await bg(w, { method: "POST", body: "{nope" })).status).toBe(400);
    expect(lastLog()).toMatchObject({ status: 400, code: "bad_request" });
    expect((await bg(w, { method: "POST", body: JSON.stringify({ jobId: "job_" + "1".repeat(32) }) })).status).toBe(401);
    expect(lastLog()).toMatchObject({ status: 401, code: "unauthorized" });
  });
});

describe("console-api.mts routes", () => {
  test("job status is not duplicated here: agents-job-status.mts serves it", () => {
    expect(ROUTES.map((r) => r.name)).not.toContain("agents.jobs.status");
  });
});
