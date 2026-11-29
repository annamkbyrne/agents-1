// GET /api/agents/jobs/:id: owner-only job status, polled every 2-3 s. Outside rate-limit rule 2
// (architecture section 3); costs one Blobs read after the session check.
import type { Config, Context } from "@netlify/functions";
import { apiError, defaultDeps, type Deps } from "./_lib/http.ts";
import { requireRole } from "./_lib/auth.ts";
import { jobStatusRoute } from "./_console/jobs.ts";

export function makeHandler(deps: Deps) {
  return async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    if (req.method !== "GET") return apiError(405, "bad_request", "Method not allowed.", { requestId }, { allow: "GET" });
    const auth = await requireRole(req, ctx, deps, ["owner"]);
    if (!auth.ok) return auth.response;
    const id = ctx.params?.id ?? new URL(req.url).pathname.split("/").pop() ?? "";
    try {
      return await jobStatusRoute({ req, ctx, deps, params: { id }, requestId, route: "agents.jobs.status" });
    } catch {
      return apiError(500, "internal", "Something went wrong. Try again.", { requestId });
    }
  };
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = { path: "/api/agents/jobs/:id", method: "GET" };
