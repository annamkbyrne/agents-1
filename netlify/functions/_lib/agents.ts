// Agents index loader. The JSON is produced at build time by scripts/build-agents-index.mjs
// (git-ignored, bundled into the functions by esbuild). Source of the format:
// https://code.claude.com/docs/en/sub-agents
import agentsJson from "../_generated/agents.json" with { type: "json" };

export interface AgentDef {
  id: string;
  /** First name from "## Your name and personality" (e.g. "Quinn"). */
  name: string;
  /** One-line personality, without the "Introduce yourself" instruction. */
  personality: string;
  description: string;
  /** Allow-listed Claude API id, resolved at build time. */
  model: string;
  skills: string[];
  excerpt: string;
  /** Full prompt with skills inlined. Server-only: never leaves a function. */
  system: string;
}

let cache: AgentDef[] | null = null;

export function loadAgents(): AgentDef[] {
  cache ??= agentsJson as AgentDef[];
  return cache;
}

export function getAgent(id: string): AgentDef | null {
  // find() on a plain array: no prototype-key lookups such as "__proto__".
  return loadAgents().find((a) => a.id === id) ?? null;
}

/**
 * What GET /api/agents returns. Built by an explicit pick (not by deleting `system`) so a
 * field added to AgentDef later is private by default.
 */
export function publicView(agents: AgentDef[]): Omit<AgentDef, "system">[] {
  return agents.map(({ id, name, personality, description, model, skills, excerpt }) => ({
    id, name, personality, description, model, skills, excerpt,
  }));
}
