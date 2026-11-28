// Parse a Claude streaming response (server-sent events) into typed events, and fold
// them into text + tool calls. Event names and shapes: docs/claude-api.md ("Streaming").
// Works on any ReadableStream<Uint8Array>, e.g. fetch(...).body.

export async function* parseSSE(stream) {
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of stream) {
    buf += decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = buf.search(/\r?\n\r?\n/)) !== -1) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx).replace(/^\r?\n\r?\n/, "");
      let event = "message"; const data = [];
      for (const line of raw.split(/\r?\n/)) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (data.length) yield { event, data: JSON.parse(data.join("\n")) };
    }
  }
}

/** Folds events into { text, toolUses, stopReason, usage }. Throws on a mid-stream error event. */
export async function collectStream(stream, { onText } = {}) {
  const blocks = [];
  let stopReason = null, usage = {};
  for await (const { data } of parseSSE(stream)) {
    switch (data.type) {
      case "message_start": usage = { ...data.message.usage }; break;
      case "content_block_start": blocks[data.index] = { ...data.content_block, _json: "" }; break;
      case "content_block_delta":
        if (data.delta.type === "text_delta") { blocks[data.index].text += data.delta.text; onText?.(data.delta.text); }
        else if (data.delta.type === "input_json_delta") blocks[data.index]._json += data.delta.partial_json;
        break;
      case "content_block_stop": {
        const b = blocks[data.index];
        if (b.type === "tool_use") b.input = b._json ? JSON.parse(b._json) : {};
        delete b._json;
        break;
      }
      case "message_delta": stopReason = data.delta.stop_reason; usage = { ...usage, ...data.usage }; break; // usage is cumulative
      case "error": { const e = new Error(data.error.message); e.type = data.error.type; throw e; }
      default: break; // ping, message_stop, and any future event types are ignored
    }
  }
  return {
    text: blocks.filter((b) => b.type === "text").map((b) => b.text).join(""),
    toolUses: blocks.filter((b) => b.type === "tool_use"),
    content: blocks, stopReason, usage,
  };
}
