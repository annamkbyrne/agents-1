// Claude Messages client for Netlify Functions.
//
// DECISION (Quinn, 2026-11-29): use @anthropic-ai/sdk 1.14.0 rather than hand-rolled fetch.
// Verified in node_modules/@anthropic-ai/sdk/client.js (not from memory):
//  - `fetch` option: used for every request, so recorded fixtures work (ctor option `fetch`).
//  - `anthropic-version`: the SDK sends '2026-10-21' itself, which matches the version in our
//    docs (platform.claude.com/docs/en/api/messages). SDK upgrades are pinned by package-lock.
//  - `timeout` is PER ATTEMPT, and `maxRetries` (default 2) retries 408/409/429/>=500 and obeys
//    `x-should-retry`. It honours `retry-after` / `retry-after-ms` up to ~24 days with NO ceiling,
//    and it does not know about Netlify's 60 s limit, nor that a spend-limit 429 never recovers.
//  So the SDK alone can blow the 60 s budget. We keep its parsing, streaming and types and add
//  `budgetedFetch` below, which enforces a total deadline across attempts and vetoes retries
//  that cannot fit (by setting `x-should-retry: false`, the SDK's own documented override).
//
// Docs: https://platform.claude.com/docs/en/api/messages , /api/errors , /build-with-claude/streaming
import Anthropic from "@anthropic-ai/sdk";
import type { Deps } from "./http.ts";
import type { ErrorCode } from "./http.ts";

export const CHAT_MAX_TOKENS = 4096, JOB_MAX_TOKENS = 16000;

/** Total time for one Claude call including retries. Netlify sync limit is 60 s. */
export const DEFAULT_TIMEOUT_MS = 50_000;
/** Never start a retry that would leave less than this before the deadline. */
const MIN_ATTEMPT_MS = 5_000;

/** Model allow-list; mirrors MODEL_MAP in scripts/build-agents-index.mjs (docs: models/overview). */
export const ALLOWED_MODELS = ["claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
export const MODEL_ALIASES: Record<string, (typeof ALLOWED_MODELS)[number]> = {
  fable: "claude-fable-5-2", opus: "claude-opus-5-5", inherit: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5",
};
export function resolveModel(model: string | undefined): string {
  if (!model) return MODEL_ALIASES.opus;
  if (Object.hasOwn(MODEL_ALIASES, model)) return MODEL_ALIASES[model];
  if ((ALLOWED_MODELS as readonly string[]).includes(model)) return model;
  throw new Error("model not allowed");
}

export class ClaudeConfigError extends Error {}

/** A stream that failed after it started. Carries what had already arrived. */
export class ClaudeStreamError extends Error {
  partialText: string;
  requestId: string | null;
  constructor(cause: unknown, partialText: string) {
    super("Claude stream failed", { cause });
    this.partialText = partialText;
    this.requestId = requestIdOf(cause);
  }
}

function syntheticTimeout(): Response {
  // Instant, non-retryable 504 so the SDK stops without sleeping through another backoff.
  return new Response(
    JSON.stringify({ type: "error", error: { type: "timeout_error", message: "Deadline reached" } }),
    { status: 504, headers: { "content-type": "application/json", "x-should-retry": "false" } },
  );
}

function retryDelayMs(h: Headers, attempt: number): number {
  const ms = Number(h.get("retry-after-ms"));
  if (ms > 0) return ms;
  const raw = h.get("retry-after");
  if (raw) {
    const s = Number(raw);
    if (Number.isFinite(s)) return s * 1000;
    const date = Date.parse(raw);
    if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  }
  return Math.min(8000, 500 * 2 ** attempt); // SDK default backoff upper bound
}

/**
 * Wraps fetch with a total deadline (headers only; a started stream is the caller's to bound).
 * Exported for tests.
 */
export function budgetedFetch(inner: typeof fetch, budgetMs: number, now: () => number = Date.now): typeof fetch {
  const startedAt = now();
  let attempt = 0;
  return async (input, init) => {
    const remaining = budgetMs - (now() - startedAt);
    if (remaining <= 0) return syntheticTimeout();

    const ctrl = new AbortController();
    const callerSignal = init?.signal ?? undefined;
    const onCallerAbort = () => ctrl.abort(callerSignal?.reason);
    if (callerSignal?.aborted) onCallerAbort();
    else callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
    let deadlineHit = false;
    const timer = setTimeout(() => { deadlineHit = true; ctrl.abort(); }, remaining);

    let res: Response;
    try {
      res = await inner(input, { ...init, signal: ctrl.signal });
    } catch (e) {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
      if (deadlineHit && !callerSignal?.aborted) return syntheticTimeout();
      throw e;
    }
    if (!res.ok) {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    } else {
      // Keep the caller's abort and the deadline wired up for the life of the body, so a
      // stalled stream can still be cancelled (Stop button, 50 s deadline). Aborting a
      // finished body is a no-op; unref so the timer never holds the process open.
      (timer as { unref?: () => void }).unref?.();
    }

    if (res.ok) return res;
    const n = attempt++;
    let veto = false;
    // A spend-limit 429 has no retry-after and won't clear until the limit resets.
    if (res.status === 429) {
      const body = await res.clone().json().catch(() => null) as { error?: { details?: { error_code?: string } } } | null;
      if (body?.error?.details?.error_code === "enforced_spend_limit_reached") veto = true;
    }
    // Would the next attempt (after its wait) still leave a usable slice of the budget?
    const wait = retryDelayMs(res.headers, n);
    if (now() - startedAt + wait + MIN_ATTEMPT_MS > budgetMs) veto = true;
    if (!veto) return res;

    const headers = new Headers(res.headers);
    headers.set("x-should-retry", "false");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}

export function createClaude(
  deps: Pick<Deps, "env" | "fetch">,
  opts: { timeoutMs?: number; maxRetries?: number } = {},
): Anthropic {
  const apiKey = deps.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new ClaudeConfigError("ANTHROPIC_API_KEY is not set");
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return new Anthropic({
    apiKey,
    // SDK 1.14.0 sends `apiKey` as `Authorization: Bearer`; the documented header is `x-api-key`
    // (platform.claude.com/docs/en/api/messages). Send the documented one and omit Bearer (the
    // SDK supports this: a null header removes it, see client.js validateHeaders / helper-client).
    defaultHeaders: { "x-api-key": apiKey, Authorization: null },
    fetch: budgetedFetch(deps.fetch, timeoutMs),
    maxRetries: opts.maxRetries ?? 2,
    timeout: timeoutMs,
  });
}

/** Anthropic request id for logs (never the key, never bodies). */
export function requestIdOf(err: unknown): string | null {
  if (err instanceof ClaudeStreamError) return err.requestId;
  if (err instanceof Anthropic.APIError) return err.requestID ?? null;
  return null;
}

/** Maps any Claude failure to our public error. Never includes upstream text. */
export function toPublicError(err: unknown): { status: number; code: ErrorCode; message: string } {
  if (err instanceof ClaudeStreamError) return toPublicError(err.cause);
  if (err instanceof ClaudeConfigError) {
    return { status: 503, code: "upstream_unavailable", message: "The assistant isn't set up yet." };
  }
  if (err instanceof Anthropic.APIUserAbortError) {
    return { status: 503, code: "upstream_unavailable", message: "The assistant took too long. Try again." };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { status: 503, code: "upstream_unavailable", message: "The assistant is temporarily unavailable." };
  }
  if (err instanceof Anthropic.APIError) {
    // status is undefined for an `error` event after HTTP 200, so fall back to the error type.
    const type = err.type;
    if (err.errorCode === "enforced_spend_limit_reached") {
      return { status: 503, code: "budget_exhausted", message: "The monthly AI spending limit has been reached." };
    }
    if (err.status === 429 || type === "rate_limit_error") {
      return { status: 429, code: "rate_limited", message: "Busy right now. Try again in a minute." };
    }
    if (err.status === 400 || err.status === 413 || err.status === 422 || type === "invalid_request_error") {
      return { status: 400, code: "bad_request", message: "That request couldn't be processed." };
    }
    if (err.status === 401 || err.status === 402 || err.status === 403 || err.status === 404) {
      // Our key, billing or model config is wrong; the browser can't fix it.
      return { status: 503, code: "upstream_unavailable", message: "The assistant is unavailable. Check the server setup." };
    }
    return { status: 503, code: "upstream_unavailable", message: "The assistant is temporarily unavailable." };
  }
  return { status: 500, code: "internal", message: "Something went wrong." };
}

export interface StreamResult { message: Anthropic.Message; text: string }

/**
 * Streams one Messages call, forwarding text deltas. Resolves with the final message.
 * On failure (including an `error` event after HTTP 200) throws ClaudeStreamError holding the
 * partial text so the UI can keep it. Pass `signal` to stop at the function's own deadline.
 * Only text is forwarded; tool_use input is assembled by the SDK and returned in `message.content`.
 */
export async function streamMessage(
  client: Anthropic,
  params: Omit<Anthropic.MessageCreateParamsNonStreaming, "stream">,
  hooks: { onText?: (delta: string) => void; signal?: AbortSignal } = {},
): Promise<StreamResult> {
  let text = "";
  try {
    const stream = client.messages.stream(params, hooks.signal ? { signal: hooks.signal } : undefined);
    stream.on("text", (delta) => { text += delta; hooks.onText?.(delta); });
    const message = await stream.finalMessage();
    return { message, text };
  } catch (e) {
    throw new ClaudeStreamError(e, text);
  }
}
