// POST /api/proposals/:id/approve. The only code path that writes to GitHub (ADR 0005, R9.3).
// Order: (CSRF, owner session and rule 2 are done by console-api.mts) -> login lockout (no scrypt
// while locked) -> body -> owner password step-up (Ward H2; scrypt against OWNER_PASSWORD_HASH,
// failures count on the same per-IP counter as /api/login) -> CAS pending to approving ->
// allow-list re-check -> head == baseSha -> atomic commit with base_tree and force:false.
// One 45 s deadline from request entry covers every GitHub call; github.ts skips the ref update
// when under 10 s are left, so a slow GitHub can't leave the outcome unknown at Netlify's 60 s cut-off.
import { z } from "zod";
import { json, logEvent, readJson } from "../_lib/http.ts";
import { approveProposal, PROPOSAL_ID_RE } from "../_lib/proposals.ts";
import { GitHubError } from "../_lib/github.ts";
import { loginLockRemaining, recordLoginFailure, verifyOwnerPassword } from "../_lib/auth.ts";
import { fail, githubOrNull, type RouteHandler } from "./route.ts";
import { APPROVE_BUDGET_MS, startDeadline } from "./deadline.ts";

const ApproveBody = z.object({
  confirmBaseSha: z.string().regex(/^[0-9a-f]{40}$|^[0-9a-f]{64}$/),
  // Same bounds as the login form's password.
  password: z.string().min(1).max(200),
}).strict();

export const approveRoute: RouteHandler = async (a) => {
  const deadline = startDeadline(a.deps.now, APPROVE_BUDGET_MS);
  const locked = await loginLockRemaining(a.deps, a.ctx.ip);
  if (locked > 0) {
    return fail(a, 429, "locked", "Too many wrong passwords. Try again in 15 minutes. Nothing was published.", { "retry-after": String(locked) });
  }
  const body = await readJson(a.req, ApproveBody, 2048, { requestId: a.requestId }); // 200 chars can be 800 bytes of UTF-8
  if (!body.ok) return body.response;
  const id = a.params.id ?? "";
  if (!PROPOSAL_ID_RE.test(id)) return fail(a, 404, "not_found", "That proposal doesn't exist.");

  // Step-up: a stolen or left-open owner session alone can't publish.
  if (!(await verifyOwnerPassword(body.data.password, a.deps.env))) {
    await recordLoginFailure(a.deps, a.ctx.ip);
    // 403, not 401: the session is fine; only this confirmation failed.
    return fail(a, 403, "invalid_login", "That password didn't match. Nothing was published.");
  }

  const gh = githubOrNull(a.deps, deadline);
  // No token (deploy previews): refuse before touching the proposal's state.
  if (!gh) return fail(a, 503, "upstream_unavailable", "Publishing isn't available here.");

  try {
    const out = await approveProposal(a.deps, gh, id, body.data.confirmBaseSha);
    switch (out.status) {
      case "committed":
        logEvent({ requestId: a.requestId, route: a.route, status: 200 });
        return json(200, out, { requestId: a.requestId });
      case "not_found": return fail(a, 404, "not_found", "That proposal doesn't exist.");
      case "already_decided": return fail(a, 409, "already_decided", "This proposal was already decided.");
      case "stale": return fail(a, 409, "stale", "The site changed since this proposal was made. Please re-review.");
      case "rejected_paths":
        logEvent({ requestId: a.requestId, route: a.route, status: 400, code: "rejected_paths" });
        return json(400, { error: { code: "rejected_paths", message: "This change touches a protected file, so it can't be approved here.", details: out.errors.slice(0, 20) } }, { requestId: a.requestId });
    }
  } catch (e) {
    // GitHub's text never reaches the browser (ADR 0005). The proposal is back to pending.
    const retry: Record<string, string> = e instanceof GitHubError && e.retryAfterSec ? { "retry-after": String(e.retryAfterSec) } : {};
    return fail(a, 503, "upstream_unavailable", "GitHub didn't respond. Nothing was published. Try again in a minute.", retry);
  }
};
