// ST-60..ST-65, ST-68: budgets, rate limits, upstream backoff. Under test: netlify/functions/_lib/budget.ts, _lib/claude.ts, _console/{chat,step,jobs,job-runner}.ts, agents-job-background.mts
import { describe, expect, test, vi } from "vitest";
import { makeHandler } from "../../netlify/functions/console-api.mts";
import { makeHandler as makeBackground } from "../../netlify/functions/agents-job-background.mts";
import { budgetKey, checkAndCountMessage, getBudget, recordUsage, secondsToUtcMidnight, tokenLimit, DAILY_MESSAGE_LIMIT } from "../../netlify/functions/_lib/budget.ts";
import { signJobToken, JOB_SIG_HEADER, JOB_BACKGROUND_PATH, JOB_PAUSE_AFTER_MS } from "../../netlify/functions/_console/job-runner.ts";
import { parseSSE } from "../../netlify/functions/_lib/sse.ts";
import { TEST_ORIGIN } from "../helpers/env.ts";
import { asContext, claudeError, claudeSSE, ctxFor, makeWorld, post, sessionCookie, sse, type World } from "./_console-harness.ts";

vi.mock("../../netlify/functions/_lib/agents.ts", async () => {
  const { FIXTURE_AGENTS } = await import("./_console-harness.ts");
  return {
    loadAgents: () => FIXTURE_AGENTS,
    getAgent: (id: string) => FIXTURE_AGENTS.find((a) => a.id === id) ?? null,
    publicView: (a: typeof FIXTURE_AGENTS) => a.map(({ system: _s, ...rest }) => rest),
  };
});

const CID = "conv_" + "3".repeat(32);
const proposeInput = { title: "Fix typo", summary: "One word", files: [{ path: "src/content/articles/hello.md", action: "update", content: "# Hello\n" }] };
const toolReply = (id = "toolu_1") => () => sse(claudeSSE({ text: "Proposing.", toolUse: { id, name: "propose_change", input: proposeInput } }));
const textReply = (text = "Done.") => () => sse(claudeSSE({ text }));

async function setUsed(w: World, rec: { messages?: number; inputTokens?: number; outputTokens?: number }) {
  await w.deps.stores.ratelimits.setJSON(budgetKey(w.deps.now()), { messages: 0, inputTokens: 0, outputTokens: 0, reservations: [], updatedAt: 0, ...rec });
}

async function chat(w: World, message = "Hello") {
  const cookie = await sessionCookie(w, "owner");
  const ctx = ctxFor(cookie);
  const res = await makeHandler(w.deps)(post("/api/agents/chat", { agentId: "content-editor", message }), asContext(ctx));
  const events: { event: string; data: any }[] = [];
  if (res.headers.get("content-type")?.startsWith("text/event-stream")) for await (const e of parseSSE(res.body!)) events.push(e as any);
  await ctx.settled();
  return { res, events };
}

async function seedConversation(w: World) {
  await w.deps.stores.jobs.setJSON(CID, { id: CID, agentId: "content-editor", messages: [], toolRounds: 0, usage: { input: 0, output: 0 }, createdAt: w.deps.now(), updatedAt: w.deps.now() });
}
async function step(w: World, body: Record<string, unknown> = { message: "Go" }) {
  const cookie = await sessionCookie(w, "owner");
  return makeHandler(w.deps)(post("/api/agents/step", { agentId: "content-editor", conversationId: CID, ...body }), asContext(ctxFor(cookie)));
}

describe("budget (netlify/functions/_lib/budget.ts)", () => {
  test("ST-60 tokens at 199,000 then chat gives 429 with retry-after, no Claude call", async () => {
    const w = makeWorld();
    await setUsed(w, { inputTokens: 150_000, outputTokens: 49_000 });
    const { res } = await chat(w);
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toMatchObject({ code: "budget_exhausted", message: expect.stringMatching(/today/) });
    const ra = Number(res.headers.get("retry-after"));
    expect(ra).toBe(secondsToUtcMidnight(w.deps.now()));
    expect(ra).toBeGreaterThan(0);
    expect(w.claudeCalls).toBe(0);
  });

  test("ST-61 messages at 200 then chat gives 429, no Claude call", async () => {
    const w = makeWorld();
    await setUsed(w, { messages: DAILY_MESSAGE_LIMIT });
    const { res } = await chat(w);
    expect(res.status).toBe(429);
    expect(w.claudeCalls).toBe(0);
  });

  test("ST-62 two parallel chats with 7,000 tokens left: at most one reaches Claude", async () => {
    const w = makeWorld();
    await setUsed(w, { inputTokens: 193_000 });
    const [a, b] = await Promise.all([chat(w), chat(w)]);
    expect([a.res.status, b.res.status].sort()).toEqual([200, 429]);
    expect(w.claudeCalls).toBe(1);
  });

  test("a successful chat counts one message, records real usage and releases its reservation", async () => {
    const w = makeWorld();
    const { res, events } = await chat(w);
    expect(res.status).toBe(200);
    expect(events.map((e) => e.event)).toEqual(["meta", "delta", "done"]);
    const rec = (await w.deps.stores.ratelimits.get(budgetKey(w.deps.now()), { type: "json" })) as any;
    expect(rec).toMatchObject({ messages: 1, inputTokens: 100, outputTokens: 20, reservations: [] });
    expect(await getBudget(w.deps)).toEqual({ date: "2026-11-29", messages: 1, messageLimit: 200, tokens: 120, tokenLimit: 200_000 });
  });

  test("GET /api/agents/budget returns the day's counters", async () => {
    const w = makeWorld();
    await setUsed(w, { messages: 3, inputTokens: 10, outputTokens: 5 });
    const res = await makeHandler(w.deps)(new Request(TEST_ORIGIN + "/api/agents/budget"), asContext(ctxFor(await sessionCookie(w, "owner"))));
    expect(await res.json()).toMatchObject({ messages: 3, messageLimit: 200, tokens: 15, tokenLimit: 200_000 });
  });

  test("key is per UTC day; a missing or bad env budget falls back to 200,000, never unlimited", () => {
    expect(budgetKey(Date.UTC(2026, 10, 29, 23, 59, 59))).toBe("owner:agents:2026-11-29");
    expect(budgetKey(Date.UTC(2026, 10, 30, 0, 0, 0))).toBe("owner:agents:2026-11-30");
    const w = makeWorld();
    for (const v of [0, -5, Number.NaN]) expect(tokenLimit({ env: { ...w.deps.env, AGENT_DAILY_TOKEN_BUDGET: v } })).toBe(200_000);
  });

  test("a reservation from a function that died expires instead of freezing the budget", async () => {
    const w = makeWorld();
    const r1 = await checkAndCountMessage(w.deps, { reserveTokens: 199_000 });
    expect(r1.ok).toBe(true);
    expect((await checkAndCountMessage(w.deps, { reserveTokens: 5_000 })).ok).toBe(false);
    w.advance(17 * 60_000);
    expect((await checkAndCountMessage(w.deps, { reserveTokens: 5_000 })).ok).toBe(true);
  });

  test("parallel counting loses no message to CAS conflicts", async () => {
    const w = makeWorld();
    const results = await Promise.all(Array.from({ length: 4 }, () => checkAndCountMessage(w.deps, { reserveTokens: 10 })));
    const ok = results.filter((r) => r.ok) as Array<{ ok: true; reservationId: string }>;
    for (const r of ok) await recordUsage(w.deps, { input_tokens: 1, output_tokens: 1 }, r.reservationId);
    const rec = (await w.deps.stores.ratelimits.get(budgetKey(w.deps.now()), { type: "json" })) as any;
    expect(rec.messages).toBe(ok.length);
    expect(rec.reservations).toEqual([]);
  });
});

// ---- jobs -----------------------------------------------------------------------------------

async function startJob(w: World) {
  const cookie = await sessionCookie(w, "owner");
  return makeHandler(w.deps)(post("/api/agents/jobs", { agentId: "content-editor", task: "Write an article" }), asContext(ctxFor(cookie)));
}
const invocations = (w: World) => w.calls.filter((c) => c.url === TEST_ORIGIN + JOB_BACKGROUND_PATH);
async function runBackground(w: World, jobId: string) {
  const req = new Request(TEST_ORIGIN + JOB_BACKGROUND_PATH, {
    method: "POST", headers: { "content-type": "application/json", [JOB_SIG_HEADER]: signJobToken(w.deps.env.SESSION_SECRET, jobId, w.deps.now() + 30_000) },
    body: JSON.stringify({ jobId }),
  });
  return makeBackground(w.deps)(req, asContext(ctxFor()));
}
const jobOf = async (w: World, id: string) => (await w.deps.stores.jobs.get(id, { type: "json" })) as any;

describe("jobs (netlify/functions/_console/jobs.ts, agents-job-background.mts)", () => {
  test("start: 201 jobId, job queued, background invoked once with a valid signed token", async () => {
    const w = makeWorld();
    const res = await startJob(w);
    expect(res.status).toBe(201);
    const { jobId } = await res.json();
    expect(jobId).toMatch(/^job_[A-Za-z0-9_-]{20,40}$/);
    expect((await jobOf(w, jobId)).status).toBe("queued");
    const inv = invocations(w);
    expect(inv).toHaveLength(1);
    expect(inv[0].body).toEqual({ jobId });
    expect(inv[0].headers.get(JOB_SIG_HEADER)).toMatch(/^\d+\.[A-Za-z0-9_-]{43}$/);
    expect(w.claudeCalls).toBe(0);
  });

  test("ST-64 second job while one runs gives 409, no background invocation", async () => {
    const w = makeWorld();
    const first = await (await startJob(w)).json();
    const second = await startJob(w);
    expect(second.status).toBe(409);
    expect((await second.json()).error.code).toBe("job_running");
    expect(invocations(w)).toHaveLength(1);
    expect(w.stores.jobs.keys().filter((k) => k.startsWith("job_"))).toEqual([first.jobId]);
  });

  test("ST-63 always-tool_use Claude stops after 10 rounds with status stopped", async () => {
    const w = makeWorld({ claude: [toolReply()] });
    const { jobId } = await (await startJob(w)).json();
    expect((await runBackground(w, jobId)).status).toBe(202);
    const job = await jobOf(w, jobId);
    expect(job.status).toBe("stopped");
    expect(job.toolRounds).toBe(10);
    expect(w.claudeCalls).toBe(10);
    expect(job.error.code).toBe("tool_round_limit");
    // The lock is released, so a new job can start.
    expect((await startJob(w)).status).toBe(201);
  });

  test("ST-65 background function run twice for one job: Claude once per step, no duplicate proposals", async () => {
    const w = makeWorld({ claude: [toolReply("toolu_A"), textReply()] });
    const { jobId } = await (await startJob(w)).json();
    const [a, b] = await Promise.all([runBackground(w, jobId), runBackground(w, jobId)]);
    expect([a.status, b.status]).toEqual([202, 202]);
    await runBackground(w, jobId); // a later Netlify retry
    const job = await jobOf(w, jobId);
    expect(job.status).toBe("done");
    expect(w.claudeCalls).toBe(2);
    expect(job.proposalIds).toHaveLength(1);
    expect(w.stores.proposals.keys()).toEqual(job.proposalIds);
    expect(w.githubWrites()).toHaveLength(0); // jobs never commit
  });

  test("resume after a crash between Claude and its tools: tools run once (same proposal id), Claude is not re-asked for that step", async () => {
    const w = makeWorld({ claude: [textReply("Finished.")] });
    const id = "job_" + "4".repeat(32);
    const now = w.deps.now();
    const crashed = {
      id, agentId: "content-editor", task: "t", status: "paused", progress: [], proposalIds: [], usage: { input: 0, output: 0 },
      toolRounds: 1, steps: 1, attempt: 1, createdAt: now, updatedAt: now,
      messages: [{ role: "user", content: "t" }, { role: "assistant", content: [{ type: "tool_use", id: "toolu_X", name: "propose_change", input: proposeInput }] }],
    };
    await w.deps.stores.jobs.setJSON(id, crashed);
    await runBackground(w, id);
    const job = await jobOf(w, id);
    expect(job.status).toBe("done");
    expect(w.claudeCalls).toBe(1);
    expect(job.proposalIds).toHaveLength(1);
    // Replaying the same crash state cannot create a second proposal.
    await w.deps.stores.jobs.setJSON(id, crashed);
    await runBackground(w, id);
    expect(w.stores.proposals.keys()).toHaveLength(1);
  });

  test("pauses at 13 minutes, then resume continues; resume of a non-paused job gives 409", async () => {
    const w = makeWorld({ claude: [toolReply("toolu_1"), textReply()] });
    const { jobId } = await (await startJob(w)).json();
    const orig = w.deps.fetch;
    // The first Claude call "takes" 13 minutes.
    w.deps.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
      if (String(i).includes("api.anthropic.com")) w.advance(JOB_PAUSE_AFTER_MS);
      return orig(i, init);
    }) as typeof fetch;
    await runBackground(w, jobId);
    expect((await jobOf(w, jobId)).status).toBe("paused");
    expect(w.claudeCalls).toBe(1);
    w.deps.fetch = orig;
    const cookie = await sessionCookie(w, "owner");
    const res = await makeHandler(w.deps)(post(`/api/agents/jobs/${jobId}/resume`, {}), asContext(ctxFor(cookie)));
    expect(res.status).toBe(202);
    await runBackground(w, jobId);
    expect((await jobOf(w, jobId)).status).toBe("done");
    expect(w.claudeCalls).toBe(2);
    const again = await makeHandler(w.deps)(post(`/api/agents/jobs/${jobId}/resume`, {}), asContext(ctxFor(cookie)));
    expect(again.status).toBe(409);
  });

  test("an exhausted budget pauses the job without calling Claude", async () => {
    const w = makeWorld();
    const { jobId } = await (await startJob(w)).json();
    await setUsed(w, { messages: 200 });
    await runBackground(w, jobId);
    const job = await jobOf(w, jobId);
    expect(job.status).toBe("paused");
    expect(job.error.code).toBe("budget_exhausted");
    expect(w.claudeCalls).toBe(0);
  });
});

describe("upstream limits (netlify/functions/_lib/claude.ts via step)", () => {
  test("ST-68 a 529 with retry-after backs off and retries", async () => {
    const w = makeWorld({ claude: [
      () => new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }), { status: 529, headers: { "content-type": "application/json", "retry-after-ms": "5" } }),
      textReply("Back."),
    ] });
    await seedConversation(w);
    const res = await step(w);
    expect(res.status).toBe(200);
    expect(w.claudeCalls).toBe(2);
    expect((await res.json()).messages).toEqual([{ role: "assistant", text: "Back." }]);
  });

  test("ST-68 a 429 with retry-after backs off and retries", async () => {
    const w = makeWorld({ claude: [
      () => new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "slow" } }), { status: 429, headers: { "content-type": "application/json", "retry-after-ms": "5" } }),
      textReply("Back."),
    ] });
    await seedConversation(w);
    expect((await step(w)).status).toBe(200);
    expect(w.claudeCalls).toBe(2);
  });

  test("ST-68 enforced_spend_limit_reached: clear message, no retry", async () => {
    const w = makeWorld({ claude: [() => claudeError(429, { type: "error", error: { type: "rate_limit_error", message: "Spend limit reached sk-ant-test-FAKE-0001", details: { error_code: "enforced_spend_limit_reached" } } }, { "x-should-retry": "true" })] });
    await seedConversation(w);
    const res = await step(w);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toMatchObject({ code: "budget_exhausted", message: expect.stringMatching(/spending limit/) });
    expect(JSON.stringify(body)).not.toContain("sk-ant-");
    expect(w.claudeCalls).toBe(1);
  });
});
