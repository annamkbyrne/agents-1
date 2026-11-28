import { test } from "node:test";
import assert from "node:assert/strict";
import { createClaudeClient, ClaudeError, toPublicError } from "./claude-client.mjs";

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function scripted(responses) {
  let calls = 0;
  return { fetch: async () => responses[calls++](), count: () => calls };
}

test("retries a 529 then succeeds, honouring retry-after", async () => {
  const slept = [];
  const s = scripted([
    () => json({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, 529, { "retry-after": "2" }),
    () => json({ id: "msg_1", content: [{ type: "text", text: "Hi" }], stop_reason: "end_turn" }),
  ]);
  const c = createClaudeClient({ apiKey: "k", fetch: s.fetch, sleep: async (ms) => slept.push(ms) });
  const msg = await c.createMessage({ model: "claude-haiku-5-5", max_tokens: 10, messages: [] });
  assert.equal(msg.id, "msg_1");
  assert.deepEqual(slept, [2000]);
  assert.equal(s.count(), 2);
});

test("does not retry 400 or a spend-limit 429", async () => {
  for (const r of [
    () => json({ type: "error", error: { type: "invalid_request_error", message: "bad" } }, 400),
    () => json({ type: "error", error: { type: "rate_limit_error", message: "limit", details: { error_code: "enforced_spend_limit_reached" } } }, 429),
  ]) {
    const s = scripted([r, r]);
    const c = createClaudeClient({ apiKey: "k", fetch: s.fetch, sleep: async () => {} });
    await assert.rejects(c.createMessage({}), ClaudeError);
    assert.equal(s.count(), 1);
  }
});

test("respects x-should-retry: false", async () => {
  const s = scripted([() => json({ type: "error", error: { type: "api_error" } }, 500, { "x-should-retry": "false" })]);
  const c = createClaudeClient({ apiKey: "k", fetch: s.fetch, sleep: async () => {} });
  await assert.rejects(c.createMessage({}), (e) => e.status === 500 && e.retryable === false);
});

test("gives up when the next wait would break the 60 s function budget", async () => {
  let t = 0;
  const s = scripted([() => json({ type: "error", error: { type: "rate_limit_error" } }, 429, { "retry-after": "50" })]);
  const c = createClaudeClient({ apiKey: "k", fetch: s.fetch, now: () => t, sleep: async (ms) => { t += ms; } });
  await assert.rejects(c.createMessage({}), (e) => e.status === 429);
  assert.equal(s.count(), 1);
});

test("public errors never include upstream text", () => {
  const e = new ClaudeError(529, "overloaded_error", "secret upstream detail", "req_1", true);
  assert.deepEqual(toPublicError(e), { status: 503, code: "upstream_unavailable", message: "The assistant is temporarily unavailable." });
  assert.equal(toPublicError(new ClaudeError(429, "enforced_spend_limit_reached", "x")).code, "budget_exhausted");
  assert.equal(toPublicError(new Error("boom")).code, "internal");
});
