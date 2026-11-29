// Conversation state for chat and step (Blobs `jobs`, key conv_<id>; architecture section 4).
// Plain module, not a function (no index.* or _console.* file in this folder).
import type Anthropic from "@anthropic-ai/sdk";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Deps } from "../_lib/http.ts";
import type { AgentDef } from "../_lib/agents.ts";
import { getAgent } from "../_lib/agents.ts";
import { resolveModel } from "../_lib/claude.ts";
import { TOOL_SAFETY_PROMPT, type ToolErrorReason } from "../_lib/tools.ts";
import { estimateTokens } from "../_lib/budget.ts";

export const MAX_MESSAGE_CHARS = 8000;
/** ADR 0004: refuse a conversation over ~400,000 characters so one call can't eat the day's budget. */
export const MAX_HISTORY_CHARS = 400_000;
export const MAX_TOOL_ROUNDS = 10;

export const CONVERSATION_ID_RE = /^conv_[A-Za-z0-9_-]{20,40}$/;
export const JOB_ID_RE = /^job_[A-Za-z0-9_-]{20,40}$/;
export const AGENT_ID_RE = /^[a-z0-9-]{1,64}$/;

export const AgentIdSchema = z.string().regex(AGENT_ID_RE);
export const ConversationIdSchema = z.string().regex(CONVERSATION_ID_RE);

export interface Conversation {
  id: string;
  agentId: string;
  messages: Anthropic.MessageParam[];
  toolRounds: number;
  usage: { input: number; output: number };
  createdAt: number;
  updatedAt: number;
}

export function newConversationId(): string {
  return `conv_${randomUUID().replace(/-/g, "")}`;
}

export function newConversation(agentId: string, now: number): Conversation {
  return { id: newConversationId(), agentId, messages: [], toolRounds: 0, usage: { input: 0, output: 0 }, createdAt: now, updatedAt: now };
}

export async function loadConversation(deps: Deps, id: string): Promise<Conversation | null> {
  if (!CONVERSATION_ID_RE.test(id)) return null;
  return (await deps.stores.jobs.get(id, { type: "json" })) as Conversation | null;
}

export async function saveConversation(deps: Deps, conv: Conversation): Promise<void> {
  conv.updatedAt = deps.now();
  await deps.stores.jobs.setJSON(conv.id, conv);
}

export function historyChars(messages: Anthropic.MessageParam[]): number {
  return JSON.stringify(messages).length;
}

/**
 * Appends the owner's text while keeping roles alternating: if the last message is a user
 * tool_result turn, the text joins it (tool_result blocks first, then text).
 */
export function appendUserText(messages: Anthropic.MessageParam[], text: string): void {
  const last = messages.at(-1);
  if (last && last.role === "user") {
    const content = typeof last.content === "string" ? [{ type: "text" as const, text: last.content }] : [...last.content];
    content.push({ type: "text", text });
    last.content = content;
    return;
  }
  messages.push({ role: "user", content: text });
}

/** Tool uses in the last assistant message that have no tool_result after them (a crash between steps). */
export function unansweredToolUses(messages: Anthropic.MessageParam[]): Anthropic.ToolUseBlock[] {
  const last = messages.at(-1);
  if (!last || last.role !== "assistant" || typeof last.content === "string") return [];
  return last.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use") as Anthropic.ToolUseBlock[];
}

export function systemPrompt(agent: AgentDef): string {
  return `${agent.system}\n\n---\n${TOOL_SAFETY_PROMPT}`;
}

/** Throws if the bundled model id isn't on the allow-list (R14.3). */
export function modelFor(agent: AgentDef): string {
  return resolveModel(agent.model);
}

export function lookupAgent(id: string): AgentDef | null {
  return AGENT_ID_RE.test(id) ? getAgent(id) : null;
}

/** Worst-case tokens for one call: estimated input (system, history, tools) plus max_tokens. */
export function reservationFor(agent: AgentDef, messages: Anthropic.MessageParam[], maxTokens: number): number {
  return estimateTokens(agent.system.length + TOOL_SAFETY_PROMPT.length + historyChars(messages) + 3000) + maxTokens;
}

/** What the browser shows. Text only; the UI renders it with textContent (R8). */
export interface DisplayMessage {
  role: "assistant" | "tool";
  text: string;
  proposalId?: string;
  isError?: boolean;
  /** Set with isError: why the tool call failed, so the UI can say the right thing. */
  reason?: ToolErrorReason;
}

/** Server-side status lines for a failed tool call, one per reason. */
export const TOOL_ERROR_TEXT: Record<ToolErrorReason, string> = {
  denied: "A change was refused because it touches a protected file.",
  invalid: "A tool request wasn't valid, so nothing was saved.",
  not_found: "A requested file doesn't exist.",
  failed: "A tool couldn't run right now. Nothing was saved.",
};

export function displayFromAssistant(content: Anthropic.ContentBlock[] | Anthropic.ContentBlockParam[]): DisplayMessage[] {
  const text = content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  return text ? [{ role: "assistant", text }] : [];
}

export function displayFromToolResults(
  out: { results: Anthropic.ToolResultBlockParam[]; proposalIds: string[]; reasons?: (ToolErrorReason | null)[] },
): DisplayMessage[] {
  return out.results.map((r, i) => {
    const text = typeof r.content === "string" ? r.content : "";
    if (r.is_error) {
      const reason = out.reasons?.[i] ?? "failed";
      return { role: "tool" as const, text: TOOL_ERROR_TEXT[reason], isError: true, reason };
    }
    const pid = out.proposalIds.find((id) => text.includes(id));
    // Read results carry file text: show a short status line, never the data block.
    return { role: "tool" as const, text: pid ? "Proposal saved for review." : "Read files from the site.", ...(pid ? { proposalId: pid } : {}) };
  });
}

export function usageOf(m: Anthropic.Message | undefined): { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null } {
  const u = m?.usage;
  return {
    input_tokens: u?.input_tokens ?? 0,
    output_tokens: u?.output_tokens ?? 0,
    cache_creation_input_tokens: u?.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: u?.cache_read_input_tokens ?? 0,
  };
}
