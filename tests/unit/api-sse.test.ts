import { describe, expect, it } from "vitest";
import { createSSEStream, encodeSSE, parseSSE, SSE_HEADERS } from "../../netlify/functions/_lib/sse.ts";
import { fixtureText } from "./_api-fixtures.ts";

const streamOf = (chunks: (string | Uint8Array)[]) =>
  new ReadableStream<Uint8Array>({
    start(c) { for (const x of chunks) c.enqueue(typeof x === "string" ? new TextEncoder().encode(x) : x); c.close(); },
  });
const collect = async (s: ReadableStream<Uint8Array>) => { const out = []; for await (const e of parseSSE(s)) out.push(e); return out; };

describe("encodeSSE / createSSEStream", () => {
  it("encodes one frame and rejects newlines in event names", () => {
    expect(new TextDecoder().decode(encodeSSE("delta", { text: "a\nb" }))).toBe('event: delta\ndata: {"text":"a\\nb"}\n\n');
    expect(() => encodeSSE("x\nevent: error", {})).toThrow();
  });

  it("round-trips through parseSSE and ignores sends after close", async () => {
    const s = createSSEStream();
    s.send("meta", { conversationId: "c1" });
    s.send("delta", { text: "héllo" });
    s.close();
    s.send("delta", { text: "late" });
    s.close();
    expect(await collect(s.stream)).toEqual([
      { event: "meta", data: { conversationId: "c1" } },
      { event: "delta", data: { text: "héllo" } },
    ]);
  });

  it("send after the client cancels is a no-op", async () => {
    const s = createSSEStream();
    await s.stream.cancel();
    expect(() => s.send("delta", {})).not.toThrow();
  });

  it("headers disable caching and sniffing", () => {
    expect(SSE_HEADERS["content-type"]).toMatch(/^text\/event-stream/);
    expect(SSE_HEADERS["cache-control"]).toContain("no-store");
    expect(SSE_HEADERS["x-content-type-options"]).toBe("nosniff");
  });
});

describe("parseSSE", () => {
  it("parses a recorded Claude stream in order, including ping", async () => {
    const ev = await collect(streamOf([fixtureText("claude/text-stream.sse")]));
    expect(ev.map((e) => e.event)).toEqual([
      "message_start", "content_block_start", "ping", "content_block_delta", "content_block_delta",
      "content_block_stop", "message_delta", "message_stop",
    ]);
  });

  it("survives arbitrary chunk boundaries and a multi-byte character split across chunks", async () => {
    const bytes = new TextEncoder().encode('event: delta\ndata: {"t":"€uro"}\n\nevent: done\ndata: {}\n\n');
    for (let size = 1; size <= 7; size++) {
      const chunks: Uint8Array[] = [];
      for (let i = 0; i < bytes.length; i += size) chunks.push(bytes.slice(i, i + size));
      expect(await collect(streamOf(chunks))).toEqual([{ event: "delta", data: { t: "€uro" } }, { event: "done", data: {} }]);
    }
  });

  it("handles CRLF, comments, multi-line data, default event name and a missing final blank line", async () => {
    const ev = await collect(streamOf([": keep-alive\r\n\r\nevent: a\r\ndata: {\"x\":\r\ndata: 1}\r\n\r\ndata: {\"y\":2}"]));
    expect(ev).toEqual([{ event: "a", data: { x: 1 } }, { event: "message", data: { y: 2 } }]);
  });

  it("skips frames that are not JSON instead of throwing", async () => {
    expect(await collect(streamOf(["event: a\ndata: not json\n\nevent: b\ndata: {}\n\n"]))).toEqual([{ event: "b", data: {} }]);
  });

  it("yields the mid-stream error event so callers can handle it", async () => {
    const ev = await collect(streamOf([fixtureText("claude/mid-stream-error.sse")]));
    expect(ev.at(-1)).toMatchObject({ event: "error", data: { error: { type: "overloaded_error" } } });
  });
});
