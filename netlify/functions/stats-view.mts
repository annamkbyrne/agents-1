// POST /api/stats/view {slug, type}. type is article | training | download; counter key views:<type>:<slug>. Client or owner. Approximate view counter (no personal data) -> 204.
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { defaultDeps, guarded, apiError, noContent, readJson, logEvent, type Deps } from "./_lib/http.ts";
import { allowedOrigins, isSameOriginJsonPost } from "./_lib/csrf.ts";
import { requireRole } from "./_lib/auth.ts";
import { updateJSON } from "./_lib/blobs.ts";

const Body = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/), type: z.enum(["article", "training", "download"]) }).strict();

export function makeHandler(deps: Deps) {
  return guarded("stats-view", async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    const done = (res: Response, code?: string) => { logEvent({ requestId, route: "stats-view", status: res.status, code }); return res; };
    if (req.method !== "POST") return done(apiError(405, "bad_request", "Use POST.", { requestId }));
    if (!isSameOriginJsonPost(req, allowedOrigins(req, deps.env))) return done(apiError(403, "forbidden", "That request wasn't allowed.", { requestId }), "forbidden");
    const auth = await requireRole(req, ctx, deps, ["client", "owner"]);
    if (!auth.ok) return done(auth.response, auth.response.status === 401 ? "unauthorized" : "forbidden");
    const body = await readJson(req, Body, 1024, { requestId });
    if (!body.ok) return done(body.response, "bad_request");
    // Approximate counter: a lost update is fine, so a conflict never becomes an error for the reader.
    await updateJSON<{ count: number }>(deps.stores.stats, `views:${body.data.type}:${body.data.slug}`, (cur) => ({ count: (cur?.count ?? 0) + 1 })).catch(() => undefined);
    return done(noContent());
  });
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = { path: "/api/stats/view", method: "POST" };
