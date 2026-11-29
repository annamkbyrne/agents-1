// Shared helpers for the API client tests. Not a test file. No real network is ever used.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Env } from "../../netlify/functions/_lib/env.ts";

const root = fileURLToPath(new URL("../fixtures/", import.meta.url));
export const FAKE_ANTHROPIC_KEY = "sk-ant-test-0000000000000000";
export const FAKE_GITHUB_TOKEN = "github_pat_test_0000000000000000";

export const fixtureText = (rel: string) => readFileSync(root + rel, "utf8");
export const fixtureJson = <T = any>(rel: string): T => JSON.parse(fixtureText(rel));

export const testEnv = (over: Partial<Env> = {}): Env => ({
  ANTHROPIC_API_KEY: FAKE_ANTHROPIC_KEY, GITHUB_TOKEN: FAKE_GITHUB_TOKEN,
  GITHUB_REPO: "annamkbyrne/agents-1", GITHUB_BRANCH: "main",
  SESSION_SECRET: "s".repeat(32), CLIENT_ACCESS_CODES_HASH: {}, AGENT_DAILY_TOKEN_BUDGET: 200000, ...over,
});

/** Response from an error fixture: { status, headers, body }. */
export function errorResponse(rel: string): Response {
  const f = fixtureJson<{ status: number; headers: Record<string, string>; body: unknown }>(rel);
  return new Response(JSON.stringify(f.body), { status: f.status, headers: { "content-type": "application/json", ...f.headers } });
}
export const okJson = (rel: string, status = 200) =>
  new Response(fixtureText(rel), { status, headers: { "content-type": "application/json" } });
export const sseResponse = (rel: string) =>
  new Response(fixtureText(rel), { status: 200, headers: { "content-type": "text/event-stream", "request-id": "req_test_stream" } });

export interface Call { url: string; method: string; headers: Headers; body: any }
/** A fetch that serves scripted responses in order and records every call. */
export function scriptedFetch(script: Array<() => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const i = calls.length;
    calls.push({
      url: String(input), method: init?.method ?? "GET", headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const next = script[Math.min(i, script.length - 1)];
    return next();
  }) as typeof fetch;
  return { fetch: fn, calls };
}
