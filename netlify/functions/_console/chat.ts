// POST /api/agents/chat: streaming reply (docs/04 section 2; architecture section 3).
// SSE events: meta{conversationId,requestId}, delta{text}, proposal{id,title,fileCount,flags},
// blocked{reason} (one per distinct tool error reason: denied | invalid | not_found | failed),
// done{stopReason,usage,proposalIds,canContinue}, error{code,message}, and
// continue{pendingTools} when the request's 50 s budget ran out: pendingTools=false means Claude was
// cut off (the client sends "continue"); pendingTools=true means Claude asked for tools but there
// wasn't time to run them, so they stay unanswered and the client's next /step runs them.
// One deadline is taken at request entry and shared by Claude, tools and GitHub (deadline.ts).
// Errors before the stream starts are JSON. Upstream text never reaches the browser (R8.7, R11).
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { BASE_HEADERS, logEvent, readJson } from "../_lib/http.ts";
import { createSSEStream, SSE_HEADERS } from "../_lib/sse.ts";
import { CHAT_MAX_TOKENS, ClaudeStreamError, createClaude, toPublicError } from "../_lib/claude.ts";
import { checkAndCountMessage, estimateTokens } from "../_lib/budget.ts";
import { CONSOLE_TOOLS } from "../_lib/tools.ts";
import { getProposal } from "../_lib/proposals.ts";
import {
  AgentIdSchema, ConversationIdSchema, MAX_HISTORY_CHARS, MAX_MESSAGE_CHARS, MAX_TOOL_ROUNDS,
  appendUserText, historyChars, loadConversation, lookupAgent, modelFor, newConversation, reservationFor,
  saveConversation, systemPrompt, usageOf,
} from "./conversation.ts";
import { answerPendingTools, assistantParam, recordUsageSafely, streamUntil } from "./turn.ts";
import { REQUEST_BUDGET_MS, TOOL_MIN_MS, startDeadline } from "./deadline.ts";
import { fail, githubOrNull, type RouteHandler } from "./route.ts";

export const ChatBody = z.object({
  agentId: AgentIdSchema,
  conversationId: ConversationIdSchema.optional(),
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
}).strict();

export const chatRoute: RouteHandler = async (a) => {
  const { deps, ctx, requestId } = a;
  const deadline = startDeadline(deps.now, REQUEST_BUDGET_MS);
  const hasTime = () => deadline.remaining() >= TOOL_MIN_MS;
  // 8,000 characters can be up to 32 KB of UTF-8.
  const body = await readJson(a.req, ChatBody, 40 * 1024, { requestId });
  if (!body.ok) return body.response;
  const agent = lookupAgent(body.data.agentId);
  if (!agent) return fail(a, 404, "not_found", "That agent doesn't exist.");

  const conv = body.data.conversationId ? await loadConversation(deps, body.data.conversationId) : newConversation(agent.id, deps.now());
  if (!conv) return fail(a, 404, "not_found", "That conversation doesn't exist. Start a new one.");
  if (conv.agentId !== agent.id) return fail(a, 400, "bad_request", "That conversation belongs to another agent.");

  let model: string;
  let client: Anthropic;
  try {
    model = modelFor(agent);
    client = createClaude(deps, { timeoutMs: REQUEST_BUDGET_MS }); // per request, as the claude.ts contract asks
  } catch (e) {
    const pub = toPublicError(e);
    return fail(a, 503, "upstream_unavailable", pub.message);
  }
  const gh = githubOrNull(deps, deadline);
  const source = { conversationId: conv.id };

  // A request that ran out of time between Claude and its tools leaves tool_use unanswered: answer it first.
  const recovered = await answerPendingTools(deps, gh, agent.id, conv.messages, source, { hasTime });
  if (recovered.outOfTime) return fail(a, 503, "upstream_unavailable", "That took too long. Try again.");
  appendUserText(conv.messages, body.data.message);
  conv.toolRounds = 0;
  if (historyChars(conv.messages) > MAX_HISTORY_CHARS) {
    return fail(a, 400, "bad_request", "This conversation is too long. Start a new conversation.");
  }

  const reserve = reservationFor(agent, conv.messages, CHAT_MAX_TOKENS);
  const budget = await checkAndCountMessage(deps, { reserveTokens: reserve, requestId });
  if (!budget.ok) { logEvent({ requestId, route: a.route, status: 429, code: "budget_exhausted" }); return budget.response; }

  const sse = createSSEStream();
  const run = async () => {
    const abort = new AbortController();
    let deadlineHit = false;
    // Whatever is left of the entry deadline, not a fresh 50 s.
    const timer = setTimeout(() => { deadlineHit = true; abort.abort(); }, deadline.remaining());
    const onClientGone = () => abort.abort();
    a.req.signal?.addEventListener("abort", onClientGone, { once: true });
    let usage: ReturnType<typeof usageOf> | null = null;
    let partial = "";
    try {
      sse.send("meta", { conversationId: conv.id, requestId });
      const result = await streamUntil(client, {
        model, max_tokens: CHAT_MAX_TOKENS, system: systemPrompt(agent), tools: CONSOLE_TOOLS, messages: conv.messages,
      }, { onText: (text) => sse.send("delta", { text }), signal: abort.signal });
      clearTimeout(timer);
      usage = usageOf(result.message);
      conv.messages.push(assistantParam(result.message));
      conv.usage.input += usage.input_tokens; conv.usage.output += usage.output_tokens;

      const proposalIds: string[] = [];
      let toolsPending = false;
      if (result.message.stop_reason === "tool_use") {
        conv.toolRounds += 1;
        const out = await answerPendingTools(deps, gh, agent.id, conv.messages, source, { hasTime });
        if (out.outOfTime) {
          // Not enough time left to run tools safely: leave them unanswered; the next /step runs them.
          toolsPending = true;
        } else {
          proposalIds.push(...out.proposalIds);
          for (const reason of new Set(out.reasons.filter((r) => r !== null))) sse.send("blocked", { reason });
          for (const id of out.proposalIds) {
            const p = await getProposal(deps, id);
            if (p) sse.send("proposal", { id: p.id, title: p.title, agentId: p.agentId, fileCount: p.files.length, flags: p.flags, status: p.status });
          }
        }
      }
      // Save before `done`/`continue`: the browser calls /step straight away on tool_use.
      await saveConversation(deps, conv);
      if (toolsPending) {
        sse.send("continue", { pendingTools: true });
      } else {
        sse.send("done", {
          stopReason: result.message.stop_reason,
          usage: { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens },
          proposalIds,
          canContinue: result.message.stop_reason === "tool_use" && conv.toolRounds < MAX_TOOL_ROUNDS,
        });
      }
    } catch (e) {
      clearTimeout(timer);
      if (!usage) {
        // Claude was cut off or failed. Keep what arrived, and charge an estimate (we can't know the
        // real usage of an aborted call) so the budget errs high.
        partial = e instanceof ClaudeStreamError ? e.partialText : "";
        usage = { input_tokens: estimateTokens(historyChars(conv.messages)), output_tokens: estimateTokens(partial.length) };
        if (partial) conv.messages.push({ role: "assistant", content: [{ type: "text", text: partial }] });
      }
      await saveConversation(deps, conv).catch(() => logEvent({ requestId, route: a.route, status: 500, code: "conversation_save_failed" }));
      if (deadlineHit) sse.send("continue", { pendingTools: false });
      else if (!a.req.signal?.aborted) {
        const pub = toPublicError(e);
        logEvent({ requestId, route: a.route, status: pub.status, code: pub.code });
        sse.send("error", { code: pub.code, message: pub.message });
      }
    } finally {
      clearTimeout(timer);
      a.req.signal?.removeEventListener("abort", onClientGone);
      sse.close();
      await recordUsageSafely(deps, usage ?? { input_tokens: 0, output_tokens: 0 }, budget.reservationId, { requestId, route: a.route });
    }
  };
  ctx.waitUntil(run());
  return new Response(sse.stream, { status: 200, headers: { ...BASE_HEADERS, ...SSE_HEADERS } });
};
