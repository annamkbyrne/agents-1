import { test } from "node:test";
import assert from "node:assert/strict";
import { runAgentStep } from "./tool-loop.mjs";
import { memoryStore } from "./memory-blobs.mjs";

// Fake Claude: returns queued replies in order and records each request body.
function fakeClaude(replies) {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const next = replies.shift();
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200, headers: { "content-type": "application/json" } });
  };
  return { fetch, requests };
}

const agent = { id: "content-editor", model: "claude-sonnet-5-5", system: "You are the content editor." };
const user = [{ role: "user", content: "Draft an article on raising prices." }];

test("propose_change: valid proposal is stored, tool_result is returned, loop ends on end_turn", async () => {
  const { fetch, requests } = fakeClaude([
    { body: { stop_reason: "tool_use", usage: { input_tokens: 100, output_tokens: 50 }, content: [
      { type: "text", text: "Here's a draft." },
      { type: "tool_use", id: "toolu_1", name: "propose_change", input: {
        title: "Add raise-your-prices article", summary: "New article",
        files: [{ path: "src/content/articles/raise-your-prices.md", action: "create", content: "---\ntitle: Raise your prices\n---\n" }] } },
    ] } },
    { body: { stop_reason: "end_turn", usage: { input_tokens: 120, output_tokens: 10 }, content: [{ type: "text", text: "Saved for your review." }] } },
  ]);
  const proposals = memoryStore();
  const out = await runAgentStep({ fetch, apiKey: "sk-ant-test-key", agent, messages: user, proposals, baseSha: "abc123" });

  assert.equal(out.stopReason, "end_turn");
  assert.equal(out.proposals.length, 1);
  const saved = await proposals.get(out.proposals[0], { type: "json" });
  assert.equal(saved.status, "pending");
  assert.equal(saved.baseSha, "abc123");
  assert.deepEqual(out.usage, { input_tokens: 220, output_tokens: 60 });

  // Request shape follows the Messages API docs
  const first = requests[0];
  assert.equal(first.url, "https://api.anthropic.com/v1/messages");
  assert.equal(first.headers["x-api-key"], "sk-ant-test-key");
  assert.ok(first.headers["anthropic-version"]);
  assert.equal(first.body.max_tokens, 4096);
  assert.equal(first.body.tools[0].name, "propose_change");
  // Second request carries the assistant turn and a matching tool_result
  const second = requests[1].body.messages;
  assert.equal(second.at(-2).role, "assistant");
  assert.equal(second.at(-1).content[0].type, "tool_result");
  assert.equal(second.at(-1).content[0].tool_use_id, "toolu_1");
  assert.equal(second.at(-1).content[0].is_error, undefined);
});

test("a proposal touching a denied path is rejected with is_error and nothing is stored", async () => {
  const { fetch, requests } = fakeClaude([
    { body: { stop_reason: "tool_use", content: [{ type: "tool_use", id: "toolu_9", name: "propose_change", input: {
      title: "x", summary: "x", files: [{ path: "netlify/functions/approve.mts", action: "update", content: "evil" }] } }] } },
    { body: { stop_reason: "end_turn", content: [{ type: "text", text: "Understood." }] } },
  ]);
  const proposals = memoryStore();
  const out = await runAgentStep({ fetch, apiKey: "k", agent, messages: user, proposals, baseSha: "abc" });
  assert.equal(out.proposals.length, 0);
  const tr = requests[1].body.messages.at(-1).content[0];
  assert.equal(tr.is_error, true);
  assert.match(tr.content, /denied path/);
});

test("the loop stops at the round cap", async () => {
  const loopReply = () => ({ body: { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t", name: "unknown_tool", input: {} }] } });
  const { fetch } = fakeClaude([loopReply(), loopReply(), loopReply()]);
  const out = await runAgentStep({ fetch, apiKey: "k", agent, messages: user, proposals: memoryStore(), baseSha: "a", maxRounds: 3 });
  assert.equal(out.stopReason, "max_rounds");
});

test("API errors surface with status for the caller to map", async () => {
  const { fetch } = fakeClaude([{ status: 529, body: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } }]);
  await assert.rejects(runAgentStep({ fetch, apiKey: "k", agent, messages: user, proposals: memoryStore(), baseSha: "a" }), (e) => e.status === 529);
});
