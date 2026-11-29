// Function time limits (Netlify sync/streaming 60 s): one deadline from request entry shared by
// Claude, tools and GitHub. Stalls use fake timers; tool-time guards move the deps clock.
// Under test: netlify/functions/_console/{chat,step,turn,deadline,approve}.ts, _lib/{tools,github,proposals}.ts.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { makeHandler } from "../../netlify/functions/console-api.mts";
import { parseSSE } from "../../netlify/functions/_lib/sse.ts";
import { estimateTokens } from "../../netlify/functions/_lib/budget.ts";
import { REQUEST_BUDGET_MS } from "../../netlify/functions/_console/deadline.ts";
import {
  asContext, BASE, budgetRecord, claudeSSE, ctxFor, makeWorld, post, sessionCookie, sse, stalledClaude, until, withOwnerPassword, seedProposal, type World,
} from "./_console-harness.ts";

vi.mock("../../netlify/functions/_lib/agents.ts", async () => {
  const { FIXTURE_AGENTS } = await import("./_console-harness.ts");
  return {
    loadAgents: () => FIXTURE_AGENTS,
    getAgent: (id: string) => FIXTURE_AGENTS.find((a) => a.id === id) ?? null,
    publicView: (a: typeof FIXTURE_AGENTS) => a.map(({ system: _s, ...rest }) => rest),
  };
});

const CID = "conv_" + "7".repeat(32);
const proposeInput = { title: "Fix typo", summary: "One word", files: [{ path: "src/content/articles/hello.md", action: "update", content: "# Hello\n" }] };

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(" ")); });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

async function startChat(w: World, body: Record<string, unknown>) {
  const cookie = await sessionCookie(w, "owner");
  const ctx = ctxFor(cookie);
  const res = await makeHandler(w.deps)(post("/api/agents/chat", { agentId: "content-editor", ...body }), asContext(ctx));
  const events: { event: string; data: any }[] = [];
  const done = (async () => {
    if (res.headers.get("content-type")?.startsWith("text/event-stream")) for await (const e of parseSSE(res.body!)) events.push(e as any);
    await ctx.settled();
  })();
  return { res, events, done };
}

async function seedConversation(w: World, messages: unknown[] = []) {
  await w.deps.stores.jobs.setJSON(CID, { id: CID, agentId: "content-editor", messages, toolRounds: 0, usage: { input: 0, output: 0 }, createdAt: 0, updatedAt: 0 });
}
async function step(w: World, body: Record<string, unknown> = {}) {
  const cookie = await sessionCookie(w, "owner");
  return makeHandler(w.deps)(post("/api/agents/step", { agentId: "content-editor", conversationId: CID, ...body }), asContext(ctxFor(cookie)));
}
const conversation = async (w: World) => (await w.deps.stores.jobs.get(CID, { type: "json" })) as any;

/** Fake setTimeout/Date only; setImmediate stays real so I/O can run. The deps clock follows Date. */
function fakeClock(w: World) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(Date.UTC(2026, 10, 29, 12, 0, 0));
  w.deps.now = () => Date.now();
}

describe("chat: a stalled Claude stream", () => {
  test("hits the entry deadline: sends continue, saves the conversation with the partial text, records usage against the reservation", async () => {
    const w = makeWorld({ claude: [stalledClaude("Partial")] });
    fakeClock(w);
    const chat = await startChat(w, { message: "Hi" });
    await until(() => w.claudeCalls > 0 && chat.events.some((e) => e.event === "delta"), "the first delta");
    expect(budgetRecord(w).reservations).toHaveLength(1); // reserved before the call

    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS);
    await chat.done;

    const names = chat.events.map((e) => e.event);
    expect(names.at(-1)).toBe("continue");
    expect(chat.events.at(-1)!.data).toEqual({ pendingTools: false });
    expect(names).not.toContain("error");
    expect(names).not.toContain("done");
    const conv = (await w.deps.stores.jobs.get(chat.events[0].data.conversationId, { type: "json" })) as any;
    expect(conv.messages).toEqual([{ role: "user", content: "Hi" }, { role: "assistant", content: [{ type: "text", text: "Partial" }] }]);
    const rec = budgetRecord(w);
    expect(rec.reservations).toEqual([]);
    expect(rec.inputTokens).toBe(estimateTokens(JSON.stringify([{ role: "user", content: "Hi" }]).length));
    expect(rec.outputTokens).toBe(estimateTokens("Partial".length));
  });

  test("the deadline counts from request entry, not from the Claude call", async () => {
    const w = makeWorld({ claude: [stalledClaude("x")] });
    fakeClock(w);
    // Slow Blobs before Claude: the conversation load takes 20 s.
    const get = w.stores.jobs.get.bind(w.stores.jobs);
    w.stores.jobs.get = async (k: string, o?: any) => { vi.setSystemTime(Date.now() + 20_000); return get(k, o); };
    await seedConversation(w);
    const chat = await startChat(w, { message: "Hi", conversationId: CID });
    await until(() => w.claudeCalls > 0 && chat.events.some((e) => e.event === "delta"), "the first delta");
    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS - 20_000);
    await chat.done;
    expect(chat.events.at(-1)?.event).toBe("continue");
  });
});

describe("chat: tool-time guard", () => {
  test("tool_use with under 10 s left: tools stay unanswered, conversation saved, continue{pendingTools}; the next step answers them", async () => {
    let w!: World;
    w = makeWorld({ claude: [
      () => { w.advance(45_000); return sse(claudeSSE({ text: "Drafting.", toolUse: { id: "toolu_late", name: "propose_change", input: proposeInput } })); },
      () => sse(claudeSSE({ text: "Done." })),
    ] });
    await seedConversation(w);
    const chat = await startChat(w, { message: "Fix it", conversationId: CID });
    await chat.done;

    expect(chat.events.at(-1)).toEqual({ event: "continue", data: { pendingTools: true } });
    expect(chat.events.map((e) => e.event)).not.toContain("proposal");
    expect(w.stores.proposals.keys()).toEqual([]);
    expect(w.githubCalls()).toHaveLength(0);
    const saved = await conversation(w);
    expect(saved.messages.at(-1)).toMatchObject({ role: "assistant", content: expect.arrayContaining([expect.objectContaining({ type: "tool_use", id: "toolu_late" })]) });
    expect(budgetRecord(w).reservations).toEqual([]);

    // The browser now calls /step: it runs the pending tool first, shows it, then calls Claude.
    const res = await step(w);
    const body = await res.json();
    expect(body.messages[0]).toMatchObject({ role: "tool", text: "Proposal saved for review.", proposalId: expect.stringMatching(/^prop_/) });
    expect(body).toMatchObject({ stopReason: "end_turn", proposalIds: [body.messages[0].proposalId] });
    const after = await conversation(w);
    expect(after.messages.map((m: any) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(after.messages[2].content[0]).toMatchObject({ type: "tool_result", tool_use_id: "toolu_late" });
  });
});

describe("step: time limits", () => {
  test("a stalled Claude stream returns time_limit, keeps the conversation on the user turn, and records usage against the reservation", async () => {
    const w = makeWorld({ claude: [stalledClaude("half")] });
    fakeClock(w);
    await seedConversation(w);
    const pending = step(w, { message: "Go" });
    await until(() => w.claudeCalls > 0, "the Claude call");
    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS);
    const res = await pending;

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ conversationId: CID, stopReason: "time_limit", messages: [], proposalIds: [] });
    const conv = await conversation(w);
    expect(conv.messages).toEqual([{ role: "user", content: "Go" }]);
    const rec = budgetRecord(w);
    expect(rec.reservations).toEqual([]);
    expect(rec.inputTokens).toBeGreaterThan(0);
  });

  test("tool_use with under 10 s left: no tool_result stored, stopReason tool_use, and the next step answers it", async () => {
    let w!: World;
    w = makeWorld({ claude: [
      () => { w.advance(41_000); return sse(claudeSSE({ toolUse: { id: "toolu_s", name: "read_file", input: { path: "src/content/articles/hello.md" } } })); },
      () => sse(claudeSSE({ text: "Read it." })),
    ] });
    await seedConversation(w);
    const first = await (await step(w, { message: "Read hello" })).json();
    expect(first).toMatchObject({ stopReason: "tool_use", messages: [] });
    expect((await conversation(w)).messages.at(-1).role).toBe("assistant");
    expect(w.githubCalls()).toHaveLength(0);

    const second = await (await step(w)).json();
    expect(second.messages).toEqual([{ role: "tool", text: "Read files from the site." }, { role: "assistant", text: "Read it." }]);
    expect(second.stopReason).toBe("end_turn");
  });

  test("a recordUsage failure is logged and the reply is still returned", async () => {
    let w!: World;
    w = makeWorld({ claude: [() => {
      // The budget check already passed; now the counter store fails.
      w.stores.ratelimits.setJSON = async () => { throw new Error("blobs down"); };
      return sse(claudeSSE({ text: "Here you go." }));
    }] });
    await seedConversation(w);
    const res = await step(w, { message: "Hi" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ stopReason: "end_turn", messages: [{ role: "assistant", text: "Here you go." }] });
    expect((await conversation(w)).messages.at(-1)).toMatchObject({ role: "assistant" });
    expect(logs.some((l) => l.includes('"code":"usage_record_failed"'))).toBe(true);
  });

  test("tool errors carry their reason to the browser", async () => {
    const w = makeWorld({ claude: [
      () => sse(claudeSSE({ toolUse: { id: "t1", name: "read_file", input: { path: "src/content/articles/missing.md" } } })),
      () => sse(claudeSSE({ text: "Not there." })),
    ] });
    await seedConversation(w);
    const body = await (await step(w, { message: "Read" })).json();
    expect(body.messages).toEqual([{ role: "tool", text: "A requested file doesn't exist.", isError: true, reason: "not_found" }]);
  });
});

describe("chat: tool error reasons", () => {
  test("an invalid propose_change sends blocked{reason: invalid}, not a protected-file message", async () => {
    const w = makeWorld({ claude: [() => sse(claudeSSE({ toolUse: { id: "t1", name: "propose_change", input: { title: "x".repeat(101), summary: "s", files: [] } } }))] });
    const chat = await startChat(w, { message: "Go" });
    await chat.done;
    expect(chat.events.filter((e) => e.event === "blocked").map((e) => e.data)).toEqual([{ reason: "invalid" }]);
  });

  test("a denied path sends blocked{reason: denied}", async () => {
    const w = makeWorld({ claude: [() => sse(claudeSSE({ toolUse: { id: "t1", name: "propose_change", input: { title: "x", summary: "s", files: [{ path: ".claude/agents/x.md", action: "update", content: "x" }] } } }))] });
    const chat = await startChat(w, { message: "Go" });
    await chat.done;
    expect(chat.events.filter((e) => e.event === "blocked").map((e) => e.data)).toEqual([{ reason: "denied" }]);
  });
});

describe("approve: one 45 s deadline", () => {
  test("a slow GitHub leaves under 10 s for the ref update: no PATCH, 503, nothing published, proposal back to pending", async () => {
    const w = makeWorld();
    const password = await withOwnerPassword(w);
    const p = await seedProposal(w);
    const orig = w.deps.fetch;
    w.deps.fetch = (async (i: RequestInfo | URL, init?: RequestInit) => {
      const res = await orig(i, init);
      if (init?.method === "POST" && String(i).endsWith("/git/commits")) w.advance(40_000);
      return res;
    }) as typeof fetch;
    const res = await makeHandler(w.deps)(post(`/api/proposals/${p.id}/approve`, { confirmBaseSha: BASE, password }), asContext(ctxFor(await sessionCookie(w, "owner"))));
    expect(res.status).toBe(503);
    expect((await res.json()).error.message).toMatch(/Nothing was published/);
    expect(w.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
    expect(w.repo.head).toBe(BASE);
    expect((await w.deps.stores.proposals.get(p.id, { type: "json" }) as any)).toMatchObject({ status: "pending", lastError: "GitHub 504" });
  });
});
