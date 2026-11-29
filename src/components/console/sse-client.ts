// Browser-side SSE reader for POST /api/agents/chat. Data is read with JSON.parse only; no code evaluation (R8.6).
// Unknown event types are passed through and ignored by the caller.
export async function* readSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: unknown }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const frame = (raw: string) => {
    let event = "message";
    const data: string[] = [];
    for (const line of raw.split(/\r\n|\n|\r/)) {
      if (!line || line.startsWith(":")) continue;
      const i = line.indexOf(":");
      const field = i === -1 ? line : line.slice(0, i);
      let value = i === -1 ? "" : line.slice(i + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
    if (!data.length) return null;
    try { return { event, data: JSON.parse(data.join("\n")) as unknown }; } catch { return null; }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buf += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let m: RegExpExecArray | null;
      while ((m = /\r\n\r\n|\n\n|\r\r/.exec(buf))) {
        const f = frame(buf.slice(0, m.index));
        buf = buf.slice(m.index + m[0].length);
        if (f) yield f;
      }
      if (done) break;
    }
    if (buf.trim()) { const f = frame(buf); if (f) yield f; }
  } finally {
    reader.releaseLock();
  }
}
