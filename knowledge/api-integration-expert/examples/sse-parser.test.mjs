import { test } from "node:test";
import assert from "node:assert/strict";
import { collectStream } from "./sse-parser.mjs";

// Builds a stream that splits the SSE text into awkward chunks, as real networks do.
function streamOf(text, chunk = 7) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += chunk) c.enqueue(bytes.slice(i, i + chunk)); c.close(); } });
}
const ev = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

test("text stream with ping and unknown events", async () => {
  const sse =
    ev("message_start", { type: "message_start", message: { id: "msg_1", content: [], usage: { input_tokens: 25, output_tokens: 1 } } }) +
    ev("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }) +
    ev("ping", { type: "ping" }) +
    ev("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hello" } }) +
    ev("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: ", world" } }) +
    ev("some_future_event", { type: "some_future_event" }) +
    ev("content_block_stop", { type: "content_block_stop", index: 0 }) +
    ev("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 15 } }) +
    ev("message_stop", { type: "message_stop" });
  const seen = [];
  const out = await collectStream(streamOf(sse), { onText: (t) => seen.push(t) });
  assert.equal(out.text, "Hello, world");
  assert.deepEqual(seen, ["Hello", ", world"]);
  assert.equal(out.stopReason, "end_turn");
  assert.deepEqual(out.usage, { input_tokens: 25, output_tokens: 15 });
});

test("tool_use input arrives as partial JSON and is parsed at block stop", async () => {
  const sse =
    ev("message_start", { type: "message_start", message: { usage: { input_tokens: 5 } } }) +
    ev("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "toolu_1", name: "propose_change", input: {} } }) +
    ev("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"title":"Add a' } }) +
    ev("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: 'rticle","files":[]}' } }) +
    ev("content_block_stop", { type: "content_block_stop", index: 0 }) +
    ev("message_delta", { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 40 } });
  const out = await collectStream(streamOf(sse, 3));
  assert.equal(out.stopReason, "tool_use");
  assert.deepEqual(out.toolUses[0].input, { title: "Add article", files: [] });
});

test("mid-stream error event after HTTP 200 throws with its type", async () => {
  const sse = ev("message_start", { type: "message_start", message: { usage: {} } }) +
    ev("error", { type: "error", error: { type: "overloaded_error", message: "Overloaded" } });
  await assert.rejects(collectStream(streamOf(sse)), (e) => e.type === "overloaded_error");
});
