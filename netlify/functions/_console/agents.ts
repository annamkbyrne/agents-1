// GET /api/agents: name, personality, model and description; never prompts or skills text (ST-47).
import { json } from "../_lib/http.ts";
import { loadAgents, publicView } from "../_lib/agents.ts";
import type { RouteHandler } from "./route.ts";

export const listAgents: RouteHandler = async ({ requestId }) => {
  // Explicit pick: a field added to AgentDef later stays private by default.
  const agents = publicView(loadAgents()).map(({ id, name, personality, description, model, excerpt }) => ({
    id, name, personality, description, model, excerpt,
  }));
  return json(200, { agents }, { requestId });
};
