// ST-47: GET /api/agents must never expose the system prompt. Tests the pure part (publicView)
// in netlify/functions/_lib/agents.ts against the real generated index; the route test follows with console-api.mts.
import { describe, it, expect } from "vitest";
import { loadAgents, publicView, getAgent } from "../../netlify/functions/_lib/agents.ts";

describe("agents publicView (ST-47)", () => {
  const agents = loadAgents();
  const view = publicView(agents);

  it("loads agents with a non-empty system prompt server-side", () => {
    expect(agents.length).toBeGreaterThan(0);
    for (const a of agents) expect(a.system.length).toBeGreaterThan(100);
  });
  it("never includes system, tools or other prompt text in any item", () => {
    for (const item of view) {
      expect(item).not.toHaveProperty("system");
      expect(item).not.toHaveProperty("tools");
      expect(JSON.stringify(item)).not.toContain(agents.find((a) => a.id === item.id)!.system.slice(0, 80));
    }
  });
  it("only exposes keys from the documented set", () => {
    const allowed = new Set(["id", "name", "personality", "description", "model", "skills", "excerpt"]);
    for (const item of view) for (const k of Object.keys(item)) expect(allowed.has(k), `unexpected key ${k}`).toBe(true);
  });
  it("keeps every excerpt short (no body text beyond the excerpt)", () => {
    for (const item of view) expect(item.excerpt.length).toBeLessThanOrEqual(400);
  });
  it("getAgent does not resolve prototype keys", () => {
    expect(getAgent("__proto__")).toBeNull();
    expect(getAgent("constructor")).toBeNull();
  });
});
