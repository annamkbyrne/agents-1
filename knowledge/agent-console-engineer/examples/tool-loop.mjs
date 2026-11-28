// One agent "step" for the Agent Console: call Claude with the propose_change tool,
// run any tool calls on the server, and loop until Claude stops asking for tools.
// Docs: knowledge/agent-console-engineer/docs/claude-api.md (Messages API + tool use).
// The model never touches GitHub: propose_change only validates and stores a proposal.
import { randomUUID } from "node:crypto";
import { checkProposal } from "../../security-expert/examples/allow-list.mjs";

export const PROPOSE_CHANGE_TOOL = {
  name: "propose_change",
  description: "Propose file changes for the owner to review. Nothing is committed until the owner approves.",
  input_schema: {
    type: "object",
    properties: {
      title: { type: "string", maxLength: 100 },
      summary: { type: "string", maxLength: 2000 },
      files: {
        type: "array", maxItems: 20,
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            action: { enum: ["create", "update", "delete"] },
            content: { type: "string" },
          },
          required: ["path", "action"],
        },
      },
    },
    required: ["title", "summary", "files"],
  },
};

const ANTHROPIC_VERSION = "2026-10-21"; // pinned; verify against current docs

async function callClaude({ fetch, apiKey, body }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const e = new Error(`claude ${res.status} ${err?.error?.type ?? ""}`.trim());
    e.status = res.status;
    throw e;
  }
  return res.json();
}

/**
 * Runs tool rounds until end_turn (or the round cap). Returns the new messages,
 * the ids of proposals created, and summed token usage.
 */
export async function runAgentStep({ fetch, apiKey, agent, messages, proposals, baseSha, maxRounds = 10 }) {
  const convo = [...messages];
  const created = [];
  const usage = { input_tokens: 0, output_tokens: 0 };

  for (let round = 0; round < maxRounds; round++) {
    const reply = await callClaude({
      fetch, apiKey,
      body: { model: agent.model, max_tokens: 4096, system: agent.system, tools: [PROPOSE_CHANGE_TOOL], messages: convo },
    });
    usage.input_tokens += reply.usage?.input_tokens ?? 0;
    usage.output_tokens += reply.usage?.output_tokens ?? 0;
    convo.push({ role: "assistant", content: reply.content });

    if (reply.stop_reason !== "tool_use") return { messages: convo, proposals: created, usage, stopReason: reply.stop_reason };

    const results = [];
    for (const block of reply.content) {
      if (block.type !== "tool_use") continue;
      if (block.name !== "propose_change") {
        results.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: `Unknown tool ${block.name}` });
        continue;
      }
      const check = checkProposal(block.input?.files);
      if (!check.ok) {
        results.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: `Rejected: ${check.errors.join("; ")}` });
        continue;
      }
      const id = `prop_${randomUUID()}`;
      await proposals.setJSON(id, {
        id, status: "pending", agentId: agent.id, baseSha,
        title: String(block.input.title).slice(0, 100), summary: String(block.input.summary).slice(0, 2000),
        files: block.input.files, createdAt: new Date().toISOString(),
      }, { onlyIfNew: true });
      created.push(id);
      results.push({ type: "tool_result", tool_use_id: block.id, content: `Proposal ${id} saved. The owner will review it; nothing is committed yet.` });
    }
    convo.push({ role: "user", content: results });
  }
  return { messages: convo, proposals: created, usage, stopReason: "max_rounds" };
}
