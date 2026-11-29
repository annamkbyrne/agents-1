// POST /api/agents/jobs, POST /api/agents/jobs/:id/resume, GET /api/agents/jobs/:id
import { z } from "zod";
import { json, readJson } from "../_lib/http.ts";
import { AgentIdSchema, JOB_ID_RE, MAX_MESSAGE_CHARS, lookupAgent } from "./conversation.ts";
import { acquireJobLock, invokeBackground, newJobId, publicJob, releaseJobLock, JOB_STALE_MS, type Job } from "./job-runner.ts";
import { fail, type RouteArgs, type RouteHandler } from "./route.ts";

const StartBody = z.object({ agentId: AgentIdSchema, task: z.string().trim().min(1).max(MAX_MESSAGE_CHARS) }).strict();
const ResumeBody = z.object({}).strict();

/**
 * The background call goes to our configured origin, never one taken from request headers.
 * Production must have SITE_URL: without it we refuse (null) rather than trust the request URL.
 * Production is Netlify's deploy context (context.deploy.context, the runtime twin of the CONTEXT
 * build variable). Previews and `netlify dev` fall back to the request's own origin.
 */
export function siteOrigin(a: Pick<RouteArgs, "deps" | "req" | "ctx">): string | null {
  if (a.deps.env.SITE_URL) return a.deps.env.SITE_URL;
  if (isProduction(a.ctx)) return null;
  return new URL(a.req.url).origin;
}

function isProduction(ctx: RouteArgs["ctx"]): boolean {
  return (ctx as { deploy?: { context?: string } } | undefined)?.deploy?.context === "production";
}

const NOT_CONFIGURED = "Background jobs aren't set up on this site yet.";

export const startJobRoute: RouteHandler = async (a) => {
  const { deps, requestId } = a;
  const body = await readJson(a.req, StartBody, 40 * 1024, { requestId });
  if (!body.ok) return body.response;
  const agent = lookupAgent(body.data.agentId);
  if (!agent) return fail(a, 404, "not_found", "That agent doesn't exist.");
  const origin = siteOrigin(a);
  if (!origin) return fail(a, 503, "upstream_unavailable", NOT_CONFIGURED);

  const id = newJobId();
  const now = deps.now();
  const job: Job = {
    id, agentId: agent.id, task: body.data.task, status: "queued", progress: [{ at: now, text: "Queued." }],
    messages: [{ role: "user", content: body.data.task }], proposalIds: [], usage: { input: 0, output: 0 },
    toolRounds: 0, steps: 0, attempt: 0, createdAt: now, updatedAt: now,
  };
  // Write job_<id> BEFORE taking the lock: a concurrent start that reads our lock must find a live
  // queued job behind it, or it would treat the lock as abandoned and take it over.
  await deps.stores.jobs.setJSON(id, job, { onlyIfNew: true });
  if (!(await acquireJobLock(deps, id))) {
    await deps.stores.jobs.delete(id);
    return fail(a, 409, "job_running", "A job is already running. Wait for it to finish.");
  }
  if (!(await invokeBackground(deps, origin, id))) {
    await deps.stores.jobs.setJSON(id, { ...job, status: "failed", error: { code: "upstream_unavailable", message: "The job couldn't start." } });
    await releaseJobLock(deps, id);
    return fail(a, 503, "upstream_unavailable", "The job couldn't start. Try again.");
  }
  return json(201, { jobId: id }, { requestId });
};

export const resumeJobRoute: RouteHandler = async (a) => {
  const { deps, requestId } = a;
  const body = await readJson(a.req, ResumeBody, 1024, { requestId });
  if (!body.ok) return body.response;
  const id = a.params.id ?? "";
  if (!JOB_ID_RE.test(id)) return fail(a, 404, "not_found", "That job doesn't exist.");
  const cur = await deps.stores.jobs.getWithMetadata(id, { type: "json" });
  if (!cur) return fail(a, 404, "not_found", "That job doesn't exist.");
  const job = cur.data as Job;
  const origin = siteOrigin(a);
  if (!origin) return fail(a, 503, "upstream_unavailable", NOT_CONFIGURED);
  const deadRunning = job.status === "running" && deps.now() - job.updatedAt > JOB_STALE_MS;
  if (job.status !== "paused" && !deadRunning) return fail(a, 409, "job_running", "Only a paused job can be resumed.");
  if (!(await acquireJobLock(deps, id))) return fail(a, 409, "job_running", "Another job is running. Wait for it to finish.");
  if (deadRunning) {
    const r = await deps.stores.jobs.setJSON(id, { ...job, status: "paused", updatedAt: deps.now() }, { onlyIfMatch: cur.etag });
    if (!r.modified) { await releaseJobLock(deps, id); return fail(a, 409, "job_running", "The job changed. Try again."); }
  }
  if (!(await invokeBackground(deps, origin, id))) {
    await releaseJobLock(deps, id);
    return fail(a, 503, "upstream_unavailable", "The job couldn't start. Try again.");
  }
  return json(202, { jobId: id }, { requestId });
};

export const jobStatusRoute: RouteHandler = async (a) => {
  const id = a.params.id ?? "";
  if (!JOB_ID_RE.test(id)) return fail(a, 404, "not_found", "That job doesn't exist.");
  const job = (await a.deps.stores.jobs.get(id, { type: "json" })) as Job | null;
  if (!job) return fail(a, 404, "not_found", "That job doesn't exist.");
  return json(200, publicJob(job, a.deps.now()), { requestId: a.requestId });
};
