// The owner API: every /api/agents* and /api/proposals* route except job polling, in ONE function
// so Netlify rate-limit rule 2 covers them all (threat model R14.1; architecture section 3).
// Order in every request (R2.1): method, CSRF for POST (R3), session + owner role (R2), then the
// route's own schema validation, then work. Role comes from the Blobs record, never the role cookie.
import type { Config, Context } from "@netlify/functions";
import { apiError, defaultDeps, logEvent, type Deps } from "./_lib/http.ts";
import { allowedOrigins, isSameOriginJsonPost } from "./_lib/csrf.ts";
import { requireRole } from "./_lib/auth.ts";
import type { RouteHandler } from "./_console/route.ts";
import { listAgents } from "./_console/agents.ts";
import { showBudget } from "./_console/budget.ts";
import { chatRoute } from "./_console/chat.ts";
import { stepRoute } from "./_console/step.ts";
import { resumeJobRoute, startJobRoute } from "./_console/jobs.ts";
import { getProposalRoute, listProposalsRoute, rejectProposalRoute } from "./_console/proposals.ts";
import { approveRoute } from "./_console/approve.ts";

interface Route { method: "GET" | "POST"; pattern: RegExp; name: string; handler: RouteHandler }

const SEG = "([A-Za-z0-9_-]{1,64})";
export const ROUTES: readonly Route[] = [
  { method: "GET", pattern: /^\/api\/agents\/?$/, name: "agents.list", handler: listAgents },
  { method: "GET", pattern: /^\/api\/agents\/budget$/, name: "agents.budget", handler: showBudget },
  { method: "POST", pattern: /^\/api\/agents\/chat$/, name: "agents.chat", handler: chatRoute },
  { method: "POST", pattern: /^\/api\/agents\/step$/, name: "agents.step", handler: stepRoute },
  { method: "POST", pattern: /^\/api\/agents\/jobs$/, name: "agents.jobs.start", handler: startJobRoute },
  { method: "POST", pattern: new RegExp(`^/api/agents/jobs/${SEG}/resume$`), name: "agents.jobs.resume", handler: resumeJobRoute },
  // GET /api/agents/jobs/:id is served by agents-job-status.mts (excludedPath below; outside rule 2).
  { method: "GET", pattern: /^\/api\/proposals\/?$/, name: "proposals.list", handler: listProposalsRoute },
  { method: "GET", pattern: new RegExp(`^/api/proposals/${SEG}$`), name: "proposals.get", handler: getProposalRoute },
  { method: "POST", pattern: new RegExp(`^/api/proposals/${SEG}/approve$`), name: "proposals.approve", handler: approveRoute },
  { method: "POST", pattern: new RegExp(`^/api/proposals/${SEG}/reject$`), name: "proposals.reject", handler: rejectProposalRoute },
];

export function makeHandler(deps: Deps) {
  return async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    const path = new URL(req.url).pathname;
    const matches = ROUTES.filter((r) => r.pattern.test(path));
    const route = matches.find((r) => r.method === req.method);

    // 1. Method. OPTIONS preflights are refused, and we never send Access-Control-Allow-* (R3.4).
    if (req.method === "OPTIONS") return apiError(403, "forbidden", "Not allowed.", { requestId });
    if (!route) {
      if (matches.length) return apiError(405, "bad_request", "Method not allowed.", { requestId }, { allow: matches.map((m) => m.method).join(", ") });
    }
    // 2. CSRF for every state-changing method (unknown paths included, so POST probes learn nothing).
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (!isSameOriginJsonPost(req, allowedOrigins(req, deps.env))) {
        logEvent({ requestId, route: route?.name ?? "unknown", status: 403, code: "forbidden" });
        return apiError(403, "forbidden", "Not allowed.", { requestId });
      }
    }
    // 3. Owner session, before any body parsing (ADR 0003).
    const auth = await requireRole(req, ctx, deps, ["owner"]);
    if (!auth.ok) return auth.response;
    if (!route) return apiError(404, "not_found", "Not found.", { requestId });

    const m = route.pattern.exec(path)!;
    const params: Record<string, string> = m[1] ? { id: m[1] } : {};
    try {
      return await route.handler({ req, ctx, deps, params, requestId, route: route.name });
    } catch {
      // Never a stack trace, env value or upstream body (R11).
      logEvent({ requestId, route: route.name, status: 500, code: "internal" });
      return apiError(500, "internal", "Something went wrong. Try again.", { requestId });
    }
  };
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

export const config: Config = {
  path: ["/api/agents", "/api/agents/*", "/api/proposals", "/api/proposals/*"],
  // Job polling every 3 s would eat rule 2 by itself: agents-job-status.mts serves it.
  excludedPath: ["/api/agents/jobs/:id"],
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
