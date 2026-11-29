// GET /api/session. Any live session. Returns the role and re-issues the role claim for the edge gate
// (the login pages call this first, so an expired claim with a live session resumes silently, R5.5).
import type { Config, Context } from "@netlify/functions";
import { defaultDeps, guarded, apiError, json, logEvent, type Deps } from "./_lib/http.ts";
import { requireRole } from "./_lib/auth.ts";
import { setRoleCookie } from "./_lib/session.ts";

export function makeHandler(deps: Deps) {
  return guarded("session", async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    const done = (res: Response, code?: string) => { logEvent({ requestId, route: "session", status: res.status, code }); return res; };
    if (req.method !== "GET") return done(apiError(405, "bad_request", "Use GET.", { requestId }));
    const auth = await requireRole(req, ctx, deps, ["client", "owner"]);
    if (!auth.ok) return done(auth.response, auth.response.status === 401 ? "unauthorized" : "forbidden");
    const { session } = auth;
    // requireRole refreshes the owner's claim; clients get theirs here.
    if (session.role === "client") setRoleCookie(ctx, session, deps.now(), deps.env.SESSION_SECRET);
    const body: Record<string, unknown> = { role: session.role, expiresAt: session.expiresAt };
    if (session.clientId) body.clientId = session.clientId;
    return done(json(200, body, { requestId }));
  });
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = { path: "/api/session", method: "GET" };
