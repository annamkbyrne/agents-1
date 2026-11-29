// GET /api/proposals, GET /api/proposals/:id, POST /api/proposals/:id/reject
import { z } from "zod";
import { json, readJson } from "../_lib/http.ts";
import { getProposal, isStuckApproving, listProposals, proposalView, recoverStuckApproving, rejectProposal, PROPOSAL_ID_RE, type ProposalStatus } from "../_lib/proposals.ts";
import { fail, githubOrNull, type RouteHandler } from "./route.ts";
import { REQUEST_BUDGET_MS, startDeadline } from "./deadline.ts";

const STATUSES = new Set<ProposalStatus>(["pending", "approving", "committed", "rejected", "stale"]);

export const listProposalsRoute: RouteHandler = async (a) => {
  const status = new URL(a.req.url).searchParams.get("status");
  if (status !== null && !STATUSES.has(status as ProposalStatus)) return fail(a, 400, "bad_request", "That filter isn't valid.");
  const proposals = await listProposals(a.deps, (status ?? undefined) as ProposalStatus | undefined);
  return json(200, { proposals }, { requestId: a.requestId });
};

export const getProposalRoute: RouteHandler = async (a) => {
  const id = a.params.id ?? "";
  if (!PROPOSAL_ID_RE.test(id)) return fail(a, 404, "not_found", "That proposal doesn't exist.");
  let p = await getProposal(a.deps, id);
  if (!p) return fail(a, 404, "not_found", "That proposal doesn't exist.");
  const gh = githubOrNull(a.deps, startDeadline(a.deps.now, REQUEST_BUDGET_MS));
  // An approve that died mid-way left it "approving": recover it so the screen offers actions again.
  if (isStuckApproving(p, a.deps.now())) p = (await recoverStuckApproving(a.deps, gh, id))?.proposal ?? p;
  const view = await proposalView(a.deps, gh, p);
  return json(200, view, { requestId: a.requestId });
};

const RejectBody = z.object({ reason: z.string().max(500).optional() }).strict();

export const rejectProposalRoute: RouteHandler = async (a) => {
  const body = await readJson(a.req, RejectBody, 4 * 1024, { requestId: a.requestId });
  if (!body.ok) return body.response;
  const id = a.params.id ?? "";
  const out = await rejectProposal(a.deps, id, body.data.reason);
  if (out.status === "not_found") return fail(a, 404, "not_found", "That proposal doesn't exist.");
  if (out.status === "already_decided") return fail(a, 409, "already_decided", "This proposal was already decided.");
  return json(200, { status: "rejected" }, { requestId: a.requestId });
};
