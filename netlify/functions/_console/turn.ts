// One Claude round for chat, step and jobs: run tools for a tool_use reply and append the results,
// so the stored conversation always alternates user/assistant. It can end on an unanswered tool_use
// only when a request ran out of time; every entry point answers that first.
import Anthropic from "@anthropic-ai/sdk";
import type { Deps } from "../_lib/http.ts";
import type { GitHub } from "../_lib/github.ts";
import { runToolCalls, type ToolRun } from "../_lib/tools.ts";
import { recordUsage } from "../_lib/budget.ts";
import { ClaudeStreamError, streamMessage, type StreamResult } from "../_lib/claude.ts";
import { logEvent } from "../_lib/http.ts";
import { unansweredToolUses } from "./conversation.ts";

/**
 * Answers the last assistant message's tool_use blocks, if any. When `hasTime` says the request is
 * nearly out of time, nothing is appended: the tool_use stays unanswered, the caller saves and the
 * next request (chat, step or job) answers it here.
 */
export async function answerPendingTools(
  deps: Deps, gh: GitHub | null, agentId: string, messages: Anthropic.MessageParam[], source: object,
  opts: { hasTime?: () => boolean } = {},
): Promise<ToolRun> {
  const blocks = unansweredToolUses(messages);
  if (!blocks.length) return { results: [], proposalIds: [], reasons: [], outOfTime: false };
  const out = await runToolCalls(deps, gh, agentId, blocks, source, opts);
  if (out.outOfTime) return { ...out, results: [], reasons: [] };
  messages.push({ role: "user", content: out.results });
  return out;
}

/** The assistant content as a param. Response blocks are valid params (the SDK's documented round trip). */
export function assistantParam(message: Anthropic.Message): Anthropic.MessageParam {
  return { role: "assistant", content: message.content as unknown as Anthropic.ContentBlockParam[] };
}

/**
 * Records usage against the reservation; a failure is logged, never thrown, so a Blobs hiccup
 * can't lose a reply Claude already sent. The reservation then expires on its own (budget.ts TTL).
 */
export async function recordUsageSafely(
  deps: Deps, usage: Parameters<typeof recordUsage>[1], reservationId: string | undefined, log: { requestId?: string; route: string },
): Promise<void> {
  try {
    await recordUsage(deps, usage, reservationId);
  } catch {
    logEvent({ requestId: log.requestId, route: log.route, status: 500, code: "usage_record_failed" });
  }
}

/**
 * streamMessage that settles as soon as `signal` aborts, even if the upstream body has stalled.
 * The SDK only stops when the fetch body errors, and budgetedFetch (claude.ts) unlinks the abort
 * from the body once headers arrive, so on its own an abort can't end a stalled stream. On abort
 * this rejects with a ClaudeStreamError (APIUserAbortError cause) holding the text received so far.
 */
export async function streamUntil(
  client: Anthropic,
  params: Parameters<typeof streamMessage>[1],
  opts: { signal: AbortSignal; onText?: (delta: string) => void },
): Promise<StreamResult> {
  let partial = "";
  const onText = (delta: string) => {
    if (opts.signal.aborted) return; // nothing after the cut-off reaches the browser
    partial += delta;
    opts.onText?.(delta);
  };
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new ClaudeStreamError(new Anthropic.APIUserAbortError(), partial));
  });
  aborted.catch(() => undefined); // may never be awaited once the stream wins
  if (opts.signal.aborted) onAbort();
  else opts.signal.addEventListener("abort", onAbort, { once: true });
  const run = streamMessage(client, params, { onText, signal: opts.signal });
  run.catch(() => undefined); // the race's loser must not become an unhandled rejection
  try {
    return await Promise.race([run, aborted]);
  } finally {
    opts.signal.removeEventListener("abort", onAbort);
  }
}
