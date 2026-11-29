// Server-sent events helpers: encoding for our own /api/agents/chat stream, and a parser used by
// tests and by anything that must read a recorded Claude stream.
// Format: https://html.spec.whatwg.org/multipage/server-sent-events.html
// Claude event order and shapes: https://platform.claude.com/docs/en/build-with-claude/streaming

const encoder = new TextEncoder();

export const SSE_HEADERS: Record<string, string> = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-store, no-transform",
  "x-content-type-options": "nosniff",
  // Stops proxies buffering the stream.
  "x-accel-buffering": "no",
};

/** One SSE frame. Event names are ours (constants), so a newline in one is a bug: refuse it. */
export function encodeSSE(event: string, data: unknown): Uint8Array {
  if (/[\r\n]/.test(event)) throw new Error("invalid SSE event name");
  // JSON.stringify never emits raw newlines, so a single data: line is always enough.
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function createSSEStream(): {
  stream: ReadableStream<Uint8Array>;
  send(event: string, data: unknown): void;
  close(): void;
} {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(c) { controller = c; },
    cancel() { closed = true; }, // client went away: later sends are no-ops
  });
  return {
    stream,
    send(event, data) {
      if (closed) return;
      controller.enqueue(encodeSSE(event, data));
    },
    close() {
      if (closed) return;
      closed = true;
      controller.close();
    },
  };
}

/**
 * Parses an SSE byte stream into { event, data }. data is JSON-parsed.
 * Handles chunk boundaries anywhere (including inside a multi-byte character), CRLF, comment
 * lines (":"), multi-line data, and a final frame with no trailing blank line.
 * Frames whose data is not valid JSON are skipped rather than aborting the stream.
 */
export async function* parseSSE(stream: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: unknown }> {
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  let buf = "";

  const frame = (raw: string): { event: string; data: unknown } | null => {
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
    try { return { event, data: JSON.parse(data.join("\n")) }; } catch { return null; }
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
    const tail = buf.trim() ? frame(buf) : null;
    if (tail) yield tail;
  } finally {
    reader.releaseLock();
  }
}
