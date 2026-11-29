// Long agent jobs (docs/04 section 5; long-job-patterns skill; threat model R2.5, R14.3).
//
//   queued ──CAS──► running ──► done | stopped (10 tool rounds) | paused (13 min, or budget) | failed
//   paused ──resume──► queued? no: resume re-invokes with status paused; the runner CASes paused -> running.
//
// Idempotent: the runner only starts from queued or paused, by compare-and-swap, so a Netlify retry
// or a replayed call exits without calling Claude. It checkpoints after every Claude call and again
// after tools; proposal ids are derived from jobId + tool_use id, so a retried step stores nothing new.
// Jobs only create proposals. They never commit.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { Deps } from "../_lib/http.ts";
import { logEvent } from "../_lib/http.ts";
import { createClaude, JOB_MAX_TOKENS, toPublicError, ClaudeStreamError } from "../_lib/claude.ts";
import { checkAndCountMessage, estimateTokens } from "../_lib/budget.ts";
import { CONSOLE_TOOLS } from "../_lib/tools.ts";
import type { ErrorCode } from "../_lib/http.ts";
import { JOB_ID_RE, MAX_TOOL_ROUNDS, historyChars, lookupAgent, modelFor, reservationFor, systemPrompt, usageOf } from "./conversation.ts";
import { answerPendingTools, assistantParam, recordUsageSafely, streamUntil } from "./turn.ts";
import { TOOL_MIN_MS, startDeadline } from "./deadline.ts";
import { githubOrNull } from "./route.ts";

/** Custom path so the default /.netlify/functions/<name> URL reaches no handler (R2.6). */
export const JOB_BACKGROUND_PATH = "/api/internal/agent-job";
export const JOB_SIG_HEADER = "x-sj-job-sig";
export const JOB_TOKEN_TTL_MS = 60_000;
/** Background functions run up to 15 min; pause at 13 to checkpoint safely. */
export const JOB_PAUSE_AFTER_MS = 13 * 60_000;
/** A lock or "running" job older than this belongs to a function that died. */
export const JOB_STALE_MS = 16 * 60_000;
/**
 * A lock whose job record can't be read yet is treated as held for this long. The start route
 * writes job_<id> before taking the lock, so this only covers a reader racing that write (or an
 * older writer); after it, a lock with no job behind it is abandoned.
 */
export const LOCK_MISSING_HOLDER_GRACE_MS = 2 * 60_000;
const LOCK_KEY = "lock_job";
const MAX_PROGRESS = 60;

export type JobStatus = "queued" | "running" | "paused" | "done" | "stopped" | "failed";

export interface Job {
  id: string;
  agentId: string;
  task: string;
  status: JobStatus;
  progress: { at: number; text: string }[];
  messages: Anthropic.MessageParam[];
  proposalIds: string[];
  usage: { input: number; output: number };
  toolRounds: number;
  steps: number;
  attempt: number;
  startedAt?: number;
  createdAt: number;
  updatedAt: number;
  error?: { code: ErrorCode | "tool_round_limit"; message: string };
}

export function newJobId(): string {
  return `job_${randomUUID().replace(/-/g, "")}`;
}

// ---- R2.5 internal token: HMAC(SESSION_SECRET, "job:" + jobId + "." + expMs), valid 60 s ----------

function jobMac(secret: string, jobId: string, expMs: number): string {
  return createHmac("sha256", secret).update(`job:${jobId}.${expMs}`).digest("base64url");
}

export function signJobToken(secret: string, jobId: string, expMs: number): string {
  return `${expMs}.${jobMac(secret, jobId, expMs)}`;
}

export function verifyJobToken(secret: string, jobId: string, token: string | null, now: number): boolean {
  if (!token || !JOB_ID_RE.test(jobId)) return false;
  const m = /^(\d{10,16})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > now) || exp - now > JOB_TOKEN_TTL_MS) return false;
  const a = Buffer.from(m[2]);
  const b = Buffer.from(jobMac(secret, jobId, exp));
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---- one-running-job lock ---------------------------------------------------------------------

export async function acquireJobLock(deps: Deps, jobId: string): Promise<boolean> {
  const kv = deps.stores.jobs;
  for (let i = 0; i < 3; i++) {
    const now = deps.now();
    const res = await kv.setJSON(LOCK_KEY, { jobId, at: now }, { onlyIfNew: true });
    if (res.modified) return true;
    const cur = await kv.getWithMetadata(LOCK_KEY, { type: "json" });
    if (!cur) continue;
    const lock = cur.data as { jobId?: string; at?: number };
    if (lock.jobId === jobId) return true;
    const holder = typeof lock.jobId === "string" ? ((await kv.get(lock.jobId, { type: "json" })) as Job | null) : null;
    const lockAge = now - (lock.at ?? 0);
    // No record yet: the holder may be between its own writes. Treat it as active for a grace period.
    const holderActive = holder
      ? (holder.status === "queued" || holder.status === "running") && now - (holder.updatedAt ?? 0) < JOB_STALE_MS && lockAge < JOB_STALE_MS
      : lockAge < LOCK_MISSING_HOLDER_GRACE_MS;
    if (holderActive) return false;
    // Stale lock (dead function or finished job that never released it): take it over by CAS.
    const take = await kv.setJSON(LOCK_KEY, { jobId, at: now }, { onlyIfMatch: cur.etag });
    if (take.modified) return true;
  }
  return false;
}

export async function releaseJobLock(deps: Deps, jobId: string): Promise<void> {
  const cur = (await deps.stores.jobs.get(LOCK_KEY, { type: "json" })) as { jobId?: string } | null;
  if (cur?.jobId === jobId) await deps.stores.jobs.delete(LOCK_KEY);
}

/** Calls the background function with a fresh signed token. The caller already holds the lock. */
export async function invokeBackground(deps: Deps, origin: string, jobId: string): Promise<boolean> {
  const exp = deps.now() + JOB_TOKEN_TTL_MS;
  try {
    const res = await deps.fetch(new URL(JOB_BACKGROUND_PATH, origin).toString(), {
      method: "POST",
      headers: { "content-type": "application/json", [JOB_SIG_HEADER]: signJobToken(deps.env.SESSION_SECRET, jobId, exp) },
      body: JSON.stringify({ jobId }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.status === 202 || res.ok;
  } catch {
    return false;
  }
}

/** Public job view for GET /api/agents/jobs/:id. Messages stay server-side. */
export function publicJob(j: Job, now: number) {
  const status: JobStatus = j.status === "running" && now - j.updatedAt > JOB_STALE_MS ? "paused" : j.status;
  return {
    id: j.id, agentId: j.agentId, status, progress: j.progress, proposalIds: j.proposalIds,
    usage: j.usage, ...(j.error ? { error: j.error } : {}),
  };
}

// ---- the runner -------------------------------------------------------------------------------

export interface RunJobOptions { claude?: Anthropic }

/** Returns what happened. Never throws: a thrown background function would be retried by Netlify. */
export async function runJob(deps: Deps, jobId: string, opts: RunJobOptions = {}): Promise<"skipped" | JobStatus> {
  const kv = deps.stores.jobs;
  const cur = await kv.getWithMetadata(jobId, { type: "json" });
  if (!cur) return "skipped";
  const initial = cur.data as Job;
  if (initial.status !== "queued" && initial.status !== "paused") return "skipped";

  const startedAt = deps.now();
  let job: Job = {
    ...initial, status: "running", attempt: (initial.attempt ?? 0) + 1, startedAt, error: undefined,
    progress: [...initial.progress, { at: startedAt, text: initial.status === "paused" ? "Resumed." : "Started." }].slice(-MAX_PROGRESS),
    updatedAt: startedAt,
  };
  const claim = await kv.setJSON(jobId, job, { onlyIfMatch: cur.etag });
  if (!claim.modified || !claim.etag) return "skipped";
  let etag = claim.etag;

  /** Checkpoint by CAS on our own etag. false means another runner took over: stop at once. */
  const checkpoint = async (): Promise<boolean> => {
    job.updatedAt = deps.now();
    const r = await kv.setJSON(jobId, job, { onlyIfMatch: etag });
    if (!r.modified || !r.etag) return false;
    etag = r.etag;
    return true;
  };
  const note = (text: string) => { job.progress = [...job.progress, { at: deps.now(), text }].slice(-MAX_PROGRESS); };
  const finish = async (status: JobStatus, text: string, error?: Job["error"]) => {
    job.status = status; note(text);
    if (error) job.error = error;
    await checkpoint();
    await releaseJobLock(deps, jobId);
    return status;
  };

  try {
    const agent = lookupAgent(job.agentId);
    if (!agent) return await finish("failed", "The agent no longer exists.", { code: "not_found", message: "Agent not found." });
    const model = modelFor(agent);
    const client = opts.claude ?? createClaude(deps, { timeoutMs: JOB_PAUSE_AFTER_MS });
    // One deadline for this invocation, shared by Claude, tools and GitHub.
    const deadline = startDeadline(deps.now, JOB_PAUSE_AFTER_MS - (deps.now() - startedAt));
    const hasTime = () => deadline.remaining() >= TOOL_MIN_MS;
    const gh = githubOrNull(deps, deadline);
    const source = { jobId };
    const log = { requestId: jobId, route: "agents-job-background" };

    for (;;) {
      // Resume after a crash or a pause between a Claude call and its tools: answer them first (idempotent ids).
      const pending = await answerPendingTools(deps, gh, agent.id, job.messages, source, { hasTime });
      if (pending.outOfTime) return await finish("paused", "Paused to stay within the time limit. Resume to continue.");
      if (pending.results.length) {
        job.proposalIds = [...new Set([...job.proposalIds, ...pending.proposalIds])];
        for (const id of pending.proposalIds) note(`Proposal saved for review (${id}).`);
        if (!(await checkpoint())) return "skipped";
      }
      const last = job.messages.at(-1);
      if (last?.role === "assistant") return await finish("done", "Finished.");
      if (job.toolRounds >= MAX_TOOL_ROUNDS) {
        return await finish("stopped", "Stopped after 10 tool rounds.", { code: "tool_round_limit", message: "The job reached its 10-step limit." });
      }
      if (deadline.remaining() <= 0) return await finish("paused", "Paused to stay within the time limit. Resume to continue.");

      const budget = await checkAndCountMessage(deps, { reserveTokens: reservationFor(agent, job.messages, JOB_MAX_TOKENS) });
      if (!budget.ok) return await finish("paused", "Paused: today's agent limit is reached.", { code: "budget_exhausted", message: "Today's agent limit is reached. Resume tomorrow." });

      note(`Working (step ${job.steps + 1}).`);
      let result;
      try {
        result = await streamUntil(client, {
          model, max_tokens: JOB_MAX_TOKENS, system: systemPrompt(agent), tools: CONSOLE_TOOLS, messages: job.messages,
        }, { signal: AbortSignal.timeout(Math.max(1000, deadline.remaining())) });
      } catch (e) {
        const partial = e instanceof ClaudeStreamError ? e.partialText : "";
        await recordUsageSafely(deps, { input_tokens: estimateTokens(historyChars(job.messages)), output_tokens: estimateTokens(partial.length) }, budget.reservationId, log);
        const pub = toPublicError(e);
        return await finish("paused", "Paused after an error. Resume to try again.", { code: pub.code, message: pub.message });
      }
      const usage = usageOf(result.message);
      await recordUsageSafely(deps, usage, budget.reservationId, log);
      job.usage = { input: job.usage.input + usage.input_tokens, output: job.usage.output + usage.output_tokens };
      job.steps += 1;
      job.messages.push(assistantParam(result.message));
      if (result.message.stop_reason === "tool_use") job.toolRounds += 1;
      // Checkpoint the Claude reply before running tools, so a retry never repeats this call.
      if (!(await checkpoint())) return "skipped";
      if (result.message.stop_reason !== "tool_use") return await finish("done", "Finished.");
    }
  } catch {
    logEvent({ requestId: jobId, route: "agents-job-background", status: 500, code: "internal" });
    return await finish("failed", "The job failed.", { code: "internal", message: "Something went wrong." }).catch(() => "failed" as const);
  }
}
