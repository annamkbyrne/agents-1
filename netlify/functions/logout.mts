// POST /api/logout. CSRF, then session (R2 order). Deletes the Blobs record, clears both cookies,
// and asks the browser to drop its HTTP cache (R5.7). The page also deletes its service-worker caches.
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { defaultDeps, guarded, apiError, json, readJson, logEvent, type Deps } from "./_lib/http.ts";
import { allowedOrigins, isSameOriginJsonPost } from "./_lib/csrf.ts";
import { requireRole } from "./_lib/auth.ts";
import { destroySession } from "./_lib/session.ts";

const Body = z.object({}).strict();

export function makeHandler(deps: Deps) {
  return guarded("logout", async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    const done = (res: Response, code?: string) => { logEvent({ requestId, route: "logout", status: res.status, code }); return res; };
    if (req.method !== "POST") return done(apiError(405, "bad_request", "Use POST.", { requestId }));
    if (!isSameOriginJsonPost(req, allowedOrigins(req, deps.env))) return done(apiError(403, "forbidden", "That request wasn't allowed.", { requestId }), "forbidden");
    const auth = await requireRole(req, ctx, deps, ["client", "owner"]);
    if (!auth.ok) return done(auth.response, "unauthorized"); // requireRole already cleared stale cookies
    const body = await readJson(req, Body, 1024, { requestId });
    if (!body.ok) return done(body.response, "bad_request");
    await destroySession(deps, ctx);
    return done(json(200, { ok: true }, { requestId }, { "clear-site-data": '"cache"' }));
  });
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = { path: "/api/logout", method: "POST" };
