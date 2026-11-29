// POST /api/agents/step: one Claude call plus its tools per request (client-driven tool loop).
// The browser calls again while stopReason === "tool_use". At most 10 tool rounds per user turn.
// One deadline is taken at request entry and shared by Claude, tools and GitHub (deadline.ts):
//  - Claude cut off by it: the conversation is saved without the partial reply, usage is charged as
//    an estimate, and stopReason is "time_limit" (the browser offers Continue, which calls /step again).
//  - Claude answered but under TOOL_MIN_MS is left: tools stay unanswered and stopReason is "tool_use";
//    the next /step answers them first (answerPendingTools) and shows their results.
import { z } from "zod";
import { json, logEvent, readJson } from "../_lib/http.ts";
import { CHAT_MAX_TOKENS, createClaude, toPublicError, ClaudeStreamError } from "../_lib/claude.ts";
import { checkAndCountMessage, estimateTokens } from "../_lib/budget.ts";
import { CONSOLE_TOOLS } from "../_lib/tools.ts";
import {
  AgentIdSchema, ConversationIdSchema, MAX_HISTORY_CHARS, MAX_MESSAGE_CHARS, MAX_TOOL_ROUNDS,
  appendUserText, displayFromAssistant, displayFromToolResults, historyChars, loadConversation, lookupAgent, modelFor,
  reservationFor, saveConversation, systemPrompt, usageOf, type DisplayMessage,
} from "./conversation.ts";
import { answerPendingTools, assistantParam, recordUsageSafely, streamUntil } from "./turn.ts";
import { REQUEST_BUDGET_MS, TOOL_MIN_MS, startDeadline } from "./deadline.ts";
import { fail, githubOrNull, type RouteHandler } from "./route.ts";

export const StepBody = z.object({
  agentId: AgentIdSchema,
  conversationId: ConversationIdSchema,
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS).optional(),
}).strict();

export const stepRoute: RouteHandler = async (a) => {
  const { deps, requestId } = a;
  const deadline = startDeadline(deps.now, REQUEST_BUDGET_MS);
  const hasTime = () => deadline.remaining() >= TOOL_MIN_MS;
  const log = { requestId, route: a.route };
  const body = await readJson(a.req, StepBody, 40 * 1024, { requestId });
  if (!body.ok) return body.response;
  const agent = lookupAgent(body.data.agentId);
  if (!agent) return fail(a, 404, "not_found", "That agent doesn't exist.");
  const conv = await loadConversation(deps, body.data.conversationId);
  if (!conv) return fail(a, 404, "not_found", "That conversation doesn't exist. Start a new one.");
  if (conv.agentId !== agent.id) return fail(a, 400, "bad_request", "That conversation belongs to another agent.");

  let model: string;
  let client;
  try { model = modelFor(agent); client = createClaude(deps, { timeoutMs: REQUEST_BUDGET_MS }); }
  catch (e) { return fail(a, 503, "upstream_unavailable", toPublicError(e).message); }
  const gh = githubOrNull(deps, deadline);
  const source = { conversationId: conv.id };
  const display: DisplayMessage[] = [];
  const proposalIds: string[] = [];
  const zero = { input_tokens: 0, output_tokens: 0 };
  const reply = (stopReason: string, usage = zero) => json(200, {
    conversationId: conv.id, stopReason, messages: display, proposalIds,
    usage: { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens },
  }, { requestId });

  // Tools a previous request had no time for (or a crash) are answered first, and shown.
  const pending = await answerPendingTools(deps, gh, agent.id, conv.messages, source, { hasTime });
  if (pending.outOfTime) return reply("time_limit");
  proposalIds.push(...pending.proposalIds);
  display.push(...displayFromToolResults(pending));
  if (body.data.message) { appendUserText(conv.messages, body.data.message); conv.toolRounds = 0; }
  if (conv.messages.at(-1)?.role !== "user") return fail(a, 400, "bad_request", "There's nothing to continue. Send a message.");
  if (conv.toolRounds >= MAX_TOOL_ROUNDS) {
    await saveConversation(deps, conv);
    return reply("tool_round_limit");
  }
  if (historyChars(conv.messages) > MAX_HISTORY_CHARS) return fail(a, 400, "bad_request", "This conversation is too long. Start a new conversation.");

  const budget = await checkAndCountMessage(deps, { reserveTokens: reservationFor(agent, conv.messages, CHAT_MAX_TOKENS), requestId });
  if (!budget.ok) { logEvent({ requestId, route: a.route, status: 429, code: "budget_exhausted" }); return budget.response; }

  let result;
  const abort = new AbortController();
  let deadlineHit = false;
  const timer = setTimeout(() => { deadlineHit = true; abort.abort(); }, deadline.remaining());
  try {
    result = await streamUntil(client, {
      model, max_tokens: CHAT_MAX_TOKENS, system: systemPrompt(agent), tools: CONSOLE_TOOLS, messages: conv.messages,
    }, { signal: abort.signal });
  } catch (e) {
    const partial = e instanceof ClaudeStreamError ? e.partialText : "";
    await recordUsageSafely(deps, { input_tokens: estimateTokens(historyChars(conv.messages)), output_tokens: estimateTokens(partial.length) }, budget.reservationId, log);
    // The partial reply is not stored: the conversation still ends on the user turn, so /step can retry it.
    await saveConversation(deps, conv).catch(() => logEvent({ ...log, status: 500, code: "conversation_save_failed" }));
    if (deadlineHit) return reply("time_limit");
    const pub = toPublicError(e);
    return fail(a, pub.status, pub.code, pub.message);
  } finally {
    clearTimeout(timer);
  }
  const usage = usageOf(result.message);
  await recordUsageSafely(deps, usage, budget.reservationId, log);
  conv.messages.push(assistantParam(result.message));
  conv.usage.input += usage.input_tokens; conv.usage.output += usage.output_tokens;
  display.push(...displayFromAssistant(result.message.content));
  if (result.message.stop_reason === "tool_use") {
    conv.toolRounds += 1;
    const out = await answerPendingTools(deps, gh, agent.id, conv.messages, source, { hasTime });
    // outOfTime: nothing appended; stopReason stays tool_use and the next /step answers them.
    proposalIds.push(...out.proposalIds);
    display.push(...displayFromToolResults(out));
  }
  await saveConversation(deps, conv);
  const stopReason = result.message.stop_reason === "tool_use" && conv.toolRounds >= MAX_TOOL_ROUNDS ? "tool_round_limit" : result.message.stop_reason ?? "end_turn";
  return reply(stopReason, usage);
};
