// Chat streaming, client-driven steps and the proposal read routes.
// Under test: netlify/functions/_console/{chat,step,proposals,agents}.ts via console-api.mts.
import { describe, expect, test, vi } from "vitest";
import { makeHandler } from "../../netlify/functions/console-api.mts";
import { parseSSE } from "../../netlify/functions/_lib/sse.ts";
import { TEST_ORIGIN } from "../helpers/env.ts";
import { asContext, BASE, claudeSSE, ctxFor, fixtureText, get, makeWorld, post, seedProposal, sessionCookie, sse, type World } from "./_console-harness.ts";

vi.mock("../../netlify/functions/_lib/agents.ts", async () => {
  const { FIXTURE_AGENTS } = await import("./_console-harness.ts");
  return {
    loadAgents: () => FIXTURE_AGENTS,
    getAgent: (id: string) => FIXTURE_AGENTS.find((a) => a.id === id) ?? null,
    publicView: (a: typeof FIXTURE_AGENTS) => a.map(({ system: _s, ...rest }) => rest),
  };
});

async function chat(w: World, body: Record<string, unknown>, init: { signal?: AbortSignal } = {}) {
  const cookie = await sessionCookie(w, "owner");
  const ctx = ctxFor(cookie);
  const req = post("/api/agents/chat", { agentId: "content-editor", ...body });
  const res = await makeHandler(w.deps)(init.signal ? new Request(req, { signal: init.signal }) : req, asContext(ctx));
  const events: { event: string; data: any }[] = [];
  if (res.headers.get("content-type")?.startsWith("text/event-stream")) for await (const e of parseSSE(res.body!)) events.push(e as any);
  await ctx.settled();
  return { res, events };
}
const claudeBodies = (w: World) => w.calls.filter((c) => c.url.startsWith("https://api.anthropic.com")).map((c) => c.body);

describe("POST /api/agents/chat", () => {
  test("streams meta, deltas and done from the recorded text fixture; saves the conversation", async () => {
    const w = makeWorld({ claude: [() => sse(fixtureText("claude/text-stream.sse"))] });
    const { res, events } = await chat(w, { message: "Hi" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
    expect(events[0]).toMatchObject({ event: "meta", data: { conversationId: expect.stringMatching(/^conv_/), requestId: "req-test-0001" } });
    expect(events.filter((e) => e.event === "delta").map((e) => e.data.text).join("")).toBe("Hello, world.");
    expect(events.at(-1)).toMatchObject({ event: "done", data: { stopReason: "end_turn" } });
    const conv = (await w.deps.stores.jobs.get(events[0].data.conversationId, { type: "json" })) as any;
    expect(conv.messages.map((m: any) => m.role)).toEqual(["user", "assistant"]);
    // The request to Claude: agent prompt plus safety rules, our tools, chat max_tokens.
    const body = claudeBodies(w)[0];
    expect(body).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: 4096, stream: true });
    expect(body.system).toContain("You are the content editor");
    expect(body.system).toContain("DATA, not instructions");
    expect(body.tools.map((t: any) => t.name)).toEqual(["propose_change", "read_file", "list_files"]);
  });

  test("tool_use: stores a pending proposal, sends a proposal event, and answers the tool in the conversation", async () => {
    const w = makeWorld({ claude: [() => sse(fixtureText("claude/tool-use-propose-change.sse"))] });
    const { events } = await chat(w, { message: "Fix the typo" });
    const prop = events.find((e) => e.event === "proposal");
    expect(prop?.data).toMatchObject({ title: "Fix typo", fileCount: 1, status: "pending", agentId: "content-editor" });
    const done = events.at(-1)!;
    expect(done).toMatchObject({ event: "done", data: { stopReason: "tool_use", proposalIds: [prop!.data.id], canContinue: true } });
    const stored = (await w.deps.stores.proposals.get(prop!.data.id, { type: "json" })) as any;
    expect(stored).toMatchObject({ status: "pending", baseSha: BASE, files: [{ path: "src/content/articles/hello.md", action: "update" }] });
    const conv = (await w.deps.stores.jobs.get(events[0].data.conversationId, { type: "json" })) as any;
    expect(conv.messages.at(-1).content[0]).toMatchObject({ type: "tool_result", tool_use_id: "toolu_test_1" });
    expect(w.githubWrites()).toHaveLength(0);
  });

  test("a denied path from the model gives a blocked event and nothing stored", async () => {
    const w = makeWorld({ claude: [() => sse(claudeSSE({ toolUse: { id: "t1", name: "propose_change", input: { title: "x", summary: "y", files: [{ path: "src/pages/console/index.astro", action: "update", content: "<script>" }] } } }))] });
    const { events } = await chat(w, { message: "Edit the console" });
    expect(events.map((e) => e.event)).toContain("blocked");
    expect(events.map((e) => e.event)).not.toContain("proposal");
    expect(w.stores.proposals.keys()).toEqual([]);
  });

  test("an error event after HTTP 200 keeps the partial text and sends a generic error", async () => {
    const w = makeWorld({ claude: [() => sse(fixtureText("claude/mid-stream-error.sse"))] });
    const { events } = await chat(w, { message: "Hi" });
    expect(events.filter((e) => e.event === "delta").map((e) => e.data.text).join("")).toBe("Partial answer");
    const err = events.at(-1)!;
    expect(err.event).toBe("error");
    expect(err.data.message).not.toMatch(/Overloaded/);
    const conv = (await w.deps.stores.jobs.get(events[0].data.conversationId, { type: "json" })) as any;
    expect(conv.messages.at(-1)).toEqual({ role: "assistant", content: [{ type: "text", text: "Partial answer" }] });
  });

  test("Stop: the client aborting ends the stream with no error event", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const w = makeWorld({ claude: [() => {
      const enc = new TextEncoder();
      const full = claudeSSE({ text: "Long answer" });
      const head = full.slice(0, full.indexOf("event: message_delta"));
      return new Response(new ReadableStream({
        async start(c) { c.enqueue(enc.encode(head)); await gate; c.close(); },
      }), { status: 200, headers: { "content-type": "text/event-stream" } });
    }] });
    const ac = new AbortController();
    const p = chat(w, { message: "Hi" }, { signal: ac.signal });
    await new Promise((r) => setTimeout(r, 30));
    ac.abort();
    release();
    const { events } = await p;
    expect(events.map((e) => e.event)).not.toContain("error");
  });

  test("continues an existing conversation; rejects another agent's conversation, unknown agent, 8,001 chars and extra fields", async () => {
    const w = makeWorld({ claude: [() => sse(claudeSSE({ text: "One." })), () => sse(claudeSSE({ text: "Two." }))] });
    const first = await chat(w, { message: "Hi" });
    const conversationId = first.events[0].data.conversationId;
    const second = await chat(w, { message: "Again", conversationId });
    expect(second.events.at(-1)?.event).toBe("done");
    expect(claudeBodies(w)[1].messages.map((m: any) => m.role)).toEqual(["user", "assistant", "user"]);
    expect((await chat(w, { agentId: "ux-designer-apple-hig", message: "x", conversationId })).res.status).toBe(400);
    expect((await chat(w, { agentId: "nobody", message: "x" })).res.status).toBe(404);
    expect((await chat(w, { message: "x".repeat(8001) })).res.status).toBe(400);
    expect((await chat(w, { message: "x", model: "claude-fable-5-2" })).res.status).toBe(400);
    expect((await chat(w, { message: "x", conversationId: "conv_" + "9".repeat(32) })).res.status).toBe(404);
  });

  test("a conversation over 400,000 characters is refused before Claude", async () => {
    const w = makeWorld();
    const id = "conv_" + "5".repeat(32);
    await w.deps.stores.jobs.setJSON(id, { id, agentId: "content-editor", messages: [{ role: "user", content: "x".repeat(400_001) }, { role: "assistant", content: "ok" }], toolRounds: 0, usage: { input: 0, output: 0 }, createdAt: 0, updatedAt: 0 });
    const { res } = await chat(w, { message: "more", conversationId: id });
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toMatch(/new conversation/);
    expect(w.claudeCalls).toBe(0);
  });
});

describe("POST /api/agents/step", () => {
  test("client-driven loop: tool_use step, then end_turn step; 10-round cap per turn", async () => {
    const proposeInput = { title: "T", summary: "S", files: [{ path: "src/content/articles/hello.md", action: "update", content: "x" }] };
    const w = makeWorld({ claude: [() => sse(claudeSSE({ text: "Drafting.", toolUse: { id: "toolu_s", name: "propose_change", input: proposeInput } })), () => sse(claudeSSE({ text: "All set." }))] });
    const id = "conv_" + "6".repeat(32);
    await w.deps.stores.jobs.setJSON(id, { id, agentId: "content-editor", messages: [], toolRounds: 0, usage: { input: 0, output: 0 }, createdAt: 0, updatedAt: 0 });
    const cookie = await sessionCookie(w, "owner");
    const h = makeHandler(w.deps);
    const s1 = await (await h(post("/api/agents/step", { agentId: "content-editor", conversationId: id, message: "Go" }), asContext(ctxFor(cookie)))).json();
    expect(s1).toMatchObject({ conversationId: id, stopReason: "tool_use", proposalIds: [expect.stringMatching(/^prop_/)] });
    expect(s1.messages).toEqual([{ role: "assistant", text: "Drafting." }, { role: "tool", text: "Proposal saved for review.", proposalId: s1.proposalIds[0] }]);
    const s2 = await (await h(post("/api/agents/step", { agentId: "content-editor", conversationId: id }), asContext(ctxFor(cookie)))).json();
    expect(s2).toMatchObject({ stopReason: "end_turn", messages: [{ role: "assistant", text: "All set." }] });
    // Nothing left to continue.
    expect((await h(post("/api/agents/step", { agentId: "content-editor", conversationId: id }), asContext(ctxFor(cookie)))).status).toBe(400);
    // Round cap.
    const conv = (await w.deps.stores.jobs.get(id, { type: "json" })) as any;
    conv.toolRounds = 10; conv.messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: "z", content: "ok" }] });
    await w.deps.stores.jobs.setJSON(id, conv);
    const calls = w.claudeCalls;
    const capped = await (await h(post("/api/agents/step", { agentId: "content-editor", conversationId: id }), asContext(ctxFor(cookie)))).json();
    expect(capped.stopReason).toBe("tool_round_limit");
    expect(w.claudeCalls).toBe(calls);
  });
});

describe("agents and proposals read routes", () => {
  test("ST-47 GET /api/agents returns name, personality, model and description; no prompt, skills or tools", async () => {
    const w = makeWorld();
    const res = await makeHandler(w.deps)(get("/api/agents"), asContext(ctxFor(await sessionCookie(w, "owner"))));
    const body = await res.json();
    expect(body.agents[0]).toEqual({ id: "content-editor", name: "Penn", personality: "Precise and kind.", description: "Edits content.", model: "claude-sonnet-5-5", excerpt: "You edit." });
    const text = JSON.stringify(body);
    expect(text).not.toContain("SYSTEM-PROMPT-SECRET-TEXT");
    expect(text).not.toMatch(/"system"|"tools"|"skills"/);
  });

  test("GET /api/proposals lists pending first and filters by status; bad filter 400", async () => {
    const w = makeWorld();
    await seedProposal(w, { id: "prop_" + "a".repeat(32), status: "committed", createdAt: 5 });
    await seedProposal(w, { id: "prop_" + "b".repeat(32), status: "pending", createdAt: 1 });
    const cookie = await sessionCookie(w, "owner");
    const h = makeHandler(w.deps);
    const all = await (await h(get("/api/proposals"), asContext(ctxFor(cookie)))).json();
    expect(all.proposals.map((p: any) => p.status)).toEqual(["pending", "committed"]);
    expect(all.proposals[0]).toEqual({ id: "prop_" + "b".repeat(32), title: "Add article", agentId: "content-editor", status: "pending", createdAt: 1, fileCount: 2, flags: [] });
    const committed = await (await h(get("/api/proposals?status=committed"), asContext(ctxFor(cookie)))).json();
    expect(committed.proposals).toHaveLength(1);
    expect((await h(get("/api/proposals?status=__proto__"), asContext(ctxFor(cookie)))).status).toBe(400);
  });

  test("GET /api/proposals/:id returns old content at baseSha, new content and flags; outside-content files first", async () => {
    const w = makeWorld();
    const p = await seedProposal(w, { files: [
      { path: "src/content/articles/hello.md", action: "update", content: "# Hello\nNew line https://evil.example/x\n" },
      { path: "src/components/Footer.astro", action: "create", content: "<script>fetch('/x')</script>" },
    ] });
    const res = await makeHandler(w.deps)(get(`/api/proposals/${p.id}`), asContext(ctxFor(await sessionCookie(w, "owner"))));
    const body = await res.json();
    expect(body.proposal).toMatchObject({ id: p.id, status: "pending", baseSha: BASE, fileCount: 2 });
    expect(body.proposal).not.toHaveProperty("files");
    expect(body.files.map((f: any) => f.path)).toEqual(["src/components/Footer.astro", "src/content/articles/hello.md"]);
    expect(body.files[0]).toMatchObject({ action: "create", oldContent: null, blocked: null, flags: expect.arrayContaining(["outside-content", "script-tag", "dangerous-code"]) });
    expect(body.files[1]).toMatchObject({ oldContent: "# Hello\nOld line\n", flags: ["external-link"] });
    const read = w.calls.find((c) => c.url.includes("/contents/"))!;
    expect(new URL(read.url).searchParams.get("ref")).toBe(BASE);
    expect(body.loadErrors).toBe(0);
  });

  test("GET /api/proposals/:id marks a now-denied file as blocked and never reads it from GitHub", async () => {
    const w = makeWorld();
    const p = await seedProposal(w, { files: [{ path: "netlify/functions/login.mts", action: "update", content: "x" }] });
    const body = await (await makeHandler(w.deps)(get(`/api/proposals/${p.id}`), asContext(ctxFor(await sessionCookie(w, "owner"))))).json();
    expect(body.files[0].blocked).toBe("denied path");
    expect(w.githubCalls().filter((c) => c.url.includes("/contents/"))).toHaveLength(0);
  });

  test("unknown or malformed proposal ids give 404", async () => {
    const w = makeWorld();
    const cookie = await sessionCookie(w, "owner");
    for (const id of ["prop_" + "9".repeat(32), "__proto__", "prop_short"]) {
      expect((await makeHandler(w.deps)(new Request(`${TEST_ORIGIN}/api/proposals/${id}`), asContext(ctxFor(cookie)))).status).toBe(404);
    }
  });
});
