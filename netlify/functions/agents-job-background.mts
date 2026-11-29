// Background agent job (up to 15 min; Netlify answers the caller with an empty 202).
// Docs: https://docs.netlify.com/build/functions/background-functions/
// Its URL is public, so it accepts only the R2.5 internal token minted by POST /api/agents/jobs
// after the owner check, then compare-and-swaps the job queued|paused -> running. Anything else
// exits without calling Claude. It never throws, so Netlify's retries can't replay a step.
import type { Config, Context } from "@netlify/functions";
import { z } from "zod";
import { defaultDeps, logEvent, type Deps } from "./_lib/http.ts";
import { JOB_SIG_HEADER, runJob, verifyJobToken, type RunJobOptions } from "./_console/job-runner.ts";
import { JOB_ID_RE } from "./_console/conversation.ts";

const Body = z.object({ jobId: z.string().regex(JOB_ID_RE) }).strict();

export function makeHandler(deps: Deps, opts: RunJobOptions = {}) {
  return async (req: Request, ctx: Context): Promise<Response> => {
    const requestId = ctx.requestId;
    const deny = (status: 400 | 401 | 405) => {
      const code = status === 405 ? "method_not_allowed" : status === 400 ? "bad_request" : "unauthorized";
      logEvent({ requestId, route: "agents-job-background", status, code });
      return new Response(null, { status });
    };
    if (req.method !== "POST") return deny(405);
    let jobId: string;
    try {
      const text = await req.text();
      if (text.length > 1024) return deny(400);
      const parsed = Body.safeParse(JSON.parse(text));
      if (!parsed.success) return deny(400);
      jobId = parsed.data.jobId;
    } catch {
      return deny(400);
    }
    if (!verifyJobToken(deps.env.SESSION_SECRET, jobId, req.headers.get(JOB_SIG_HEADER), deps.now())) return deny(401);
    const outcome = await runJob(deps, jobId, opts);
    logEvent({ requestId, route: "agents-job-background", status: 202, code: outcome });
    return new Response(null, { status: 202 });
  };
}

export default (req: Request, ctx: Context) => makeHandler(defaultDeps())(req, ctx);

// Literal (not JOB_BACKGROUND_PATH) so static config scans can read it; a test asserts they match.
export const config: Config = { path: "/api/internal/agent-job", method: "POST", background: true };
