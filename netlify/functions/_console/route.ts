// Shared types and helpers for the console route handlers (console-api.mts dispatches here).
import type { Context } from "@netlify/functions";
import type { Deps, ErrorCode } from "../_lib/http.ts";
import { apiError, logEvent } from "../_lib/http.ts";
import { createGitHub, type GitHub } from "../_lib/github.ts";

export interface RouteArgs {
  req: Request;
  ctx: Context;
  deps: Deps;
  params: Record<string, string>;
  requestId: string;
  route: string;
}

export type RouteHandler = (a: RouteArgs) => Promise<Response>;

/**
 * GitHub client, or null when not configured (deploy previews have no GITHUB_TOKEN). Pass the
 * request's deadline so GitHub calls share the function's one time budget (see deadline.ts).
 */
export function githubOrNull(deps: Deps, deadline?: { at: number }): GitHub | null {
  try { return createGitHub(deps, deadline ? { deadlineAt: deadline.at } : {}); } catch { return null; }
}

/** Generic error plus a log line with only requestId, route, status and code (R11). */
export function fail(a: Pick<RouteArgs, "requestId" | "route">, status: number, code: ErrorCode, message: string, headers: Record<string, string> = {}): Response {
  logEvent({ requestId: a.requestId, route: a.route, status, code });
  return apiError(status, code, message, { requestId: a.requestId }, headers);
}
