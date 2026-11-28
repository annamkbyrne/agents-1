import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPath, checkProposal } from "./allow-list.mjs";

test("accepts normal content and page paths", () => {
  for (const p of [
    "src/content/articles/raise-your-prices.md",
    "src/content/trainings/cash-flow-101.mdx",
    "src/components/TabBar.astro",
    "public/images/pricing/hero.webp",
    "docs/runbook-rotate-token.md",
  ]) assert.equal(checkPath(p), null, p);
});

test("rejects traversal, absolute, backslash and NUL", () => {
  assert.equal(checkPath("src/content/articles/../../netlify.toml"), "dot or empty segment");
  assert.equal(checkPath("/etc/passwd"), "absolute path");
  assert.equal(checkPath("src\\content\\articles\\a.md"), "backslash");
  assert.equal(checkPath("src/content/articles/a.md\0.png"), "NUL byte");
  assert.equal(checkPath("src//content/articles/a.md"), "dot or empty segment");
});

test("deny-list wins over allow-list", () => {
  for (const p of [".github/workflows/ci.yml", ".claude/agents/orchestrator.md", "netlify/functions/approve.mts",
    "netlify.toml", "package.json", "package-lock.json", "scripts/build-agents-index.mjs", "public/sw.js",
    "src/pages/.env"]) {
    assert.notEqual(checkPath(p), null, p);
  }
});

test("rejects paths not on the allow-list", () => {
  assert.equal(checkPath("src/content/articles/Raise Prices.md"), "not on allow-list");
  assert.equal(checkPath("src/content/articles/a.js"), "not on allow-list");
  assert.equal(checkPath("README.md"), "not on allow-list");
});

test("proposal checks: secrets, sizes, actions, duplicates", () => {
  assert.deepEqual(checkProposal([{ path: "src/content/articles/a.md", action: "create", content: "# Hi" }]), { ok: true });
  const bad = checkProposal([
    { path: "src/content/articles/a.md", action: "update", content: "key: sk-ant-api03-abcdefghijkl" },
    { path: "src/content/articles/a.md", action: "update", content: "x" },
    { path: "docs/x.md", action: "rename", content: "x" },
    { path: "docs/big.md", action: "create", content: "x".repeat(200 * 1024 + 1) },
  ]);
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join("\n"), /secret/);
  assert.match(bad.errors.join("\n"), /duplicate/);
  assert.match(bad.errors.join("\n"), /bad action/);
  assert.match(bad.errors.join("\n"), /too large/);
  assert.equal(checkProposal(Array.from({ length: 21 }, (_, i) => ({ path: `docs/f${i}.md`, action: "delete" }))).ok, false);
});
