// Response helpers. netlify.toml headers do NOT apply to function responses
// (https://docs.netlify.com/manage/routing/headers/), so every response sets its own (threat model R7).
import type { ZodType } from "zod";
import { readEnv, type Env } from "./env.ts";
import { openStores, type Stores } from "./blobs.ts";

export interface Deps { env: Env; stores: Stores; fetch: typeof fetch; now: () => number; }

export function defaultDeps(): Deps {
  return { env: readEnv(), stores: openStores(), fetch: globalThis.fetch.bind(globalThis), now: () => Date.now() };
}

export type ErrorCode = "bad_request" | "unauthorized" | "forbidden" | "not_found" | "already_decided" | "stale" | "job_running"
  | "rejected_paths" | "invalid_login" | "locked" | "rate_limited" | "budget_exhausted" | "upstream_unavailable" | "internal";

/** No-store, nosniff, no referrer, strict function CSP, HSTS. No Access-Control-Allow-* (R3.4, R7). */
export const BASE_HEADERS: Record<string, string> = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
};

function defined(h: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(h).filter((e): e is [string, string] => typeof e[1] === "string"));
}

export function json(status: number, body: unknown, ctx: { requestId?: string }, extraHeaders: Record<string, string | undefined> = {}): Response {
  const payload = body && typeof body === "object" && !Array.isArray(body) && ctx.requestId && !("requestId" in body)
    ? { ...(body as Record<string, unknown>), requestId: ctx.requestId }
    : body;
  return new Response(JSON.stringify(payload), {
    status,
    headers: defined({ ...BASE_HEADERS, "content-type": "application/json; charset=utf-8", ...extraHeaders }),
  });
}

/** 204 has no body; it still carries the base headers. */
export function noContent(extraHeaders: Record<string, string | undefined> = {}): Response {
  return new Response(null, { status: 204, headers: defined({ ...BASE_HEADERS, ...extraHeaders }) });
}

export function apiError(status: number, code: ErrorCode, message: string, ctx: { requestId?: string }, extraHeaders: Record<string, string | undefined> = {}): Response {
  return json(status, { error: { code, message } }, ctx, extraHeaders);
}

/** Reads a JSON body (default cap 16 KB) and validates it. Failure responses are generic. */
export async function readJson<T>(req: Request, schema: ZodType<T>, maxBytes = 16 * 1024, ctx: { requestId?: string } = {}):
  Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const bad = (msg = "That request wasn't valid.") => ({ ok: false as const, response: apiError(400, "bad_request", msg, ctx) });
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return bad("That request was too large.");
  let text: string;
  try {
    text = await req.text();
  } catch {
    return bad();
  }
  if (new TextEncoder().encode(text).length > maxBytes) return bad("That request was too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return bad();
  }
  const parsed = schema.safeParse(raw);
  return parsed.success ? { ok: true, data: parsed.data } : bad();
}

/** Only these ids ever reach logs: requestId, route, status, error code, duration (R11). */
export function logEvent(fields: { requestId?: string; route: string; status: number; code?: string; kind?: string; locked?: boolean; ms?: number }): void {
  console.log(JSON.stringify(fields));
}

/**
 * Wraps a handler so an uncaught error becomes {error:{code:"internal"},requestId} with the base
 * headers (no-store, nosniff). Never a stack trace, env value or upstream body (R11).
 */
export function guarded<C extends { requestId?: string }>(route: string, handler: (req: Request, ctx: C) => Promise<Response>): (req: Request, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch {
      const requestId = ctx?.requestId;
      logEvent({ requestId, route, status: 500, code: "internal" });
      return apiError(500, "internal", "Something went wrong. Try again.", { requestId });
    }
  };
}
