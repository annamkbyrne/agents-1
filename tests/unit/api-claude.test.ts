import { afterEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import {
  budgetedFetch, ClaudeConfigError, ClaudeStreamError, createClaude, resolveModel, streamMessage, toPublicError,
  CHAT_MAX_TOKENS, JOB_MAX_TOKENS,
} from "../../netlify/functions/_lib/claude.ts";
import { errorResponse, FAKE_ANTHROPIC_KEY, fixtureJson, okJson, scriptedFetch, sseResponse, testEnv } from "./_api-fixtures.ts";

afterEach(() => vi.useRealTimers());

const params = { model: "claude-opus-5-5", max_tokens: CHAT_MAX_TOKENS, messages: [{ role: "user" as const, content: "hi" }] };
const make = (script: Parameters<typeof scriptedFetch>[0], opts?: Parameters<typeof createClaude>[1]) => {
  const s = scriptedFetch(script);
  return { ...s, client: createClaude({ env: testEnv(), fetch: s.fetch }, opts) };
};

describe("createClaude request shape", () => {
  it("sends key, pinned version, max_tokens and model; never the key in the body", async () => {
    const { client, calls } = make([() => okJson("claude/message-ok.json")]);
    const msg = await client.messages.create(params);
    expect(msg.id).toBe("msg_test_ok");
    const c = calls[0];
    expect(c.url).toBe("https://api.anthropic.com/v1/messages");
    expect(c.headers.get("x-api-key")).toBe(FAKE_ANTHROPIC_KEY);
    expect(c.headers.get("authorization")).toBeNull();
    expect(c.headers.get("anthropic-version")).toBe("2026-10-21");
    expect(c.body.max_tokens).toBe(4096);
    expect(c.body.model).toBe("claude-opus-5-5");
    expect(JSON.stringify(c.body)).not.toContain(FAKE_ANTHROPIC_KEY);
  });

  it("throws a config error when the key is missing", () => {
    expect(() => createClaude({ env: testEnv({ ANTHROPIC_API_KEY: undefined }), fetch })).toThrow(ClaudeConfigError);
    expect(toPublicError(new ClaudeConfigError("x")).code).toBe("upstream_unavailable");
  });

  it("exports the token caps from the contract", () => {
    expect([CHAT_MAX_TOKENS, JOB_MAX_TOKENS]).toEqual([4096, 16000]);
  });
});

describe("retries fit the budget", () => {
  it("retries a 529 once and then succeeds", async () => {
    vi.useFakeTimers();
    const { client, calls } = make([() => errorResponse("claude/error-529.json"), () => okJson("claude/message-ok.json")]);
    const p = client.messages.create(params);
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await p).id).toBe("msg_test_ok");
    expect(calls).toHaveLength(2);
  });

  it("honours a short retry-after on 429", async () => {
    vi.useFakeTimers();
    const { client, calls } = make([() => errorResponse("claude/error-429-retry-after.json"), () => okJson("claude/message-ok.json")]);
    const p = client.messages.create(params);
    await vi.advanceTimersByTimeAsync(1_900);
    expect(calls).toHaveLength(1); // still waiting out retry-after: 2
    await vi.advanceTimersByTimeAsync(300);
    expect((await p).id).toBe("msg_test_ok");
    expect(calls).toHaveLength(2);
  });

  it("does not retry a spend-limit 429 and maps it to budget_exhausted", async () => {
    const { client, calls } = make([() => errorResponse("claude/error-429-spend-limit.json")]);
    const err = await client.messages.create(params).catch((e) => e);
    expect(calls).toHaveLength(1);
    expect(toPublicError(err)).toMatchObject({ status: 503, code: "budget_exhausted" });
  });

  it("refuses to wait out a retry-after that cannot fit in the 60 s function limit", async () => {
    const long = () => new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "slow" } }),
      { status: 429, headers: { "retry-after": "120", "content-type": "application/json" } });
    const { client, calls } = make([long]);
    const err = await client.messages.create(params).catch((e) => e);
    expect(calls).toHaveLength(1);
    expect(err).toBeInstanceOf(Anthropic.RateLimitError);
    expect(toPublicError(err)).toMatchObject({ status: 429, code: "rate_limited" });
  });

  it("does not retry 400 and never retries more than maxRetries", async () => {
    const bad = () => new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "nope" } }), { status: 400 });
    const a = make([bad]);
    expect(toPublicError(await a.client.messages.create(params).catch((e) => e))).toMatchObject({ status: 400, code: "bad_request" });
    expect(a.calls).toHaveLength(1);

    vi.useFakeTimers();
    const b = make([() => errorResponse("claude/error-529.json")], { maxRetries: 1 });
    const p = b.client.messages.create(params).catch((e) => e);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await p).toBeInstanceOf(Anthropic.APIError);
    expect(b.calls).toHaveLength(2);
  });

  it("stops at the total deadline with a mapped timeout, not a hang", async () => {
    vi.useFakeTimers();
    const hang = ((_u: unknown, init?: RequestInit) => new Promise((_r, rej) => {
      init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
    })) as typeof fetch;
    const client = createClaude({ env: testEnv(), fetch: hang }, { timeoutMs: 1000, maxRetries: 2 });
    const p = client.messages.create(params).catch((e) => e);
    await vi.advanceTimersByTimeAsync(1500);
    const err = await p;
    expect(err).toBeInstanceOf(Anthropic.APIError);
    expect(toPublicError(err).status).toBe(503);
  });

  it("budgetedFetch passes caller aborts through untouched", async () => {
    const inner = ((_u: unknown, init?: RequestInit) => new Promise((_r, rej) => {
      init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
    })) as typeof fetch;
    const ac = new AbortController();
    const p = budgetedFetch(inner, 50_000)("https://x.test", { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("error mapping (safe, never leaks upstream text)", () => {
  it.each([
    ["claude/error-529.json", 503, "upstream_unavailable"],
    ["claude/error-429-retry-after.json", 429, "rate_limited"],
  ])("%s", async (file, status, code) => {
    vi.useFakeTimers();
    const { client } = make([() => errorResponse(file)], { maxRetries: 0 });
    const err = await client.messages.create(params).catch((e) => e);
    const pub = toPublicError(err);
    expect(pub).toMatchObject({ status, code });
    expect(JSON.stringify(pub)).not.toMatch(/Overloaded|per-minute|req_test/);
  });

  it.each([[401, 503], [403, 503], [404, 503], [413, 400], [500, 503]])("HTTP %i -> %i", async (httpStatus, out) => {
    const { client } = make([() => new Response(JSON.stringify({ type: "error", error: { type: "x", message: "secret upstream text" } }), { status: httpStatus, headers: { "x-should-retry": "false" } })]);
    const pub = toPublicError(await client.messages.create(params).catch((e) => e));
    expect(pub.status).toBe(out);
    expect(pub.message).not.toContain("secret upstream text");
  });

  it("maps unknown errors to internal", () => {
    expect(toPublicError(new Error("boom"))).toEqual({ status: 500, code: "internal", message: "Something went wrong." });
  });
});

describe("streaming", () => {
  it("streams text and returns the final message and usage", async () => {
    const { client, calls } = make([() => sseResponse("claude/text-stream.sse")]);
    const deltas: string[] = [];
    const { message, text } = await streamMessage(client, params, { onText: (d) => deltas.push(d) });
    expect(deltas).toEqual(["Hello", ", world."]);
    expect(text).toBe("Hello, world.");
    expect(message.stop_reason).toBe("end_turn");
    expect(message.usage.output_tokens).toBe(6);
    expect(calls[0].body.stream).toBe(true);
    expect(calls[0].body.max_tokens).toBe(4096);
  });

  it("assembles a propose_change tool_use from input_json_delta", async () => {
    const { client } = make([() => sseResponse("claude/tool-use-propose-change.sse")]);
    const { message } = await streamMessage(client, params);
    expect(message.stop_reason).toBe("tool_use");
    const tool = message.content.find((b) => b.type === "tool_use");
    expect(tool).toMatchObject({ id: "toolu_test_1", name: "propose_change" });
    expect((tool as Anthropic.ToolUseBlock).input).toMatchObject({ title: "Fix typo", files: [{ path: "src/content/articles/hello.md", action: "update" }] });
  });

  it("a mid-stream error event keeps the partial text and maps to 503", async () => {
    const { client } = make([() => sseResponse("claude/mid-stream-error.sse")]);
    const err = await streamMessage(client, params).catch((e) => e);
    expect(err).toBeInstanceOf(ClaudeStreamError);
    expect(err.partialText).toBe("Partial answer");
    expect(toPublicError(err)).toMatchObject({ status: 503, code: "upstream_unavailable" });
    expect(toPublicError(err).message).not.toMatch(/Overloaded/);
  });

  it("an HTTP error before the stream starts is a ClaudeStreamError with empty text", async () => {
    const { client } = make([() => errorResponse("claude/error-429-spend-limit.json")]);
    const err = await streamMessage(client, params).catch((e) => e);
    expect(err.partialText).toBe("");
    expect(toPublicError(err).code).toBe("budget_exhausted");
  });

  it("supports the fixture mid-stream error shape", () => {
    expect(fixtureJson("claude/error-529.json").status).toBe(529);
  });
});

describe("model allow-list", () => {
  it("maps aliases, accepts exact ids, rejects the rest", () => {
    expect(resolveModel("sonnet")).toBe("claude-sonnet-5-5");
    expect(resolveModel(undefined)).toBe("claude-opus-5-5");
    expect(resolveModel("claude-fable-5-2")).toBe("claude-fable-5-2");
    expect(() => resolveModel("gpt-9")).toThrow();
    expect(() => resolveModel("__proto__")).toThrow();
  });
});
