import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { buildAgentsIndex, publicView, resolveModel, splitFrontMatter } from "./build-agents-index.mjs";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "../../..");

test("indexes every real agent in this repo with skills inlined", async () => {
  const agents = await buildAgentsIndex(repoRoot);
  assert.equal(agents.length, 17);
  const orch = agents.find((a) => a.id === "orchestrator");
  assert.equal(orch.model, "claude-opus-5-5");
  assert.ok(orch.system.includes('<skill name="task-delegation">'));
  const tw = agents.find((a) => a.id === "technical-writer");
  assert.equal(tw.model, "claude-haiku-5-5");
  for (const a of agents) assert.ok(a.skills.length > 0 && a.excerpt.length > 0, a.id);
});

test("public view never exposes system prompts", async () => {
  const view = publicView(await buildAgentsIndex(repoRoot));
  assert.ok(view.every((a) => !("system" in a)));
});

test("model mapping is an allow-list", () => {
  assert.equal(resolveModel("sonnet"), "claude-sonnet-5-5");
  assert.equal(resolveModel(undefined), "claude-opus-5-5");
  assert.equal(resolveModel("claude-fable-5-2"), "claude-fable-5-2");
  assert.throws(() => resolveModel("gpt-9"));
});

test("front matter parsing", () => {
  const { meta, body } = splitFrontMatter("---\nname: x\nskills:\n  - a\n---\n\n# X\nHello");
  assert.deepEqual(meta, { name: "x", skills: ["a"] });
  assert.equal(body, "# X\nHello");
  assert.throws(() => splitFrontMatter("no front matter"));
});
