// Ward M1: secret scan of function and edge sources (threat model R13). Runs in the Netlify build command
// AFTER `npm run build`, so netlify/functions/_generated/agents.json exists.
// Scans every text file under netlify/ (functions, _lib, _console, _generated, edge-functions) for secret
// SHAPES and for the fake test-secret values from tests/helpers/env.ts. Tests and fixtures live outside netlify/,
// so they never trip it. Shapes need characters after the prefix, so the allow-list's own detector regexes
// and prose that merely names a prefix ("sk-ant-") do not match. Prints file:line and a rule name, never the value.
// Usage: node scripts/scan-function-secrets.mjs [repoRoot]
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const SHAPES = [
  ["anthropic-key", /sk-ant-[A-Za-z0-9_-]{8,}/],
  ["github-fine-grained-token", /github_pat_[A-Za-z0-9_]{8,}/],
  ["github-token", /\bgh[pousr]_[A-Za-z0-9]{20,}/],
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["build-hook-url", /api\.netlify\.com\/build_hooks\/[A-Za-z0-9]/],
];

// Fallback if tests/helpers/env.ts cannot be imported; the real list is read from it when possible.
const FALLBACK_FAKES = ["sk-ant-test-FAKE-0001", "github_pat_FAKE_0002", "fake-session-secret-0003-at-least-32-chars"];

async function fakeValues(root) {
  try {
    const mod = await import(pathToFileURL(join(root, "tests/helpers/env.ts")).href);
    const list = [...(mod.FAKE_SECRET_VALUES ?? [])].filter((v) => typeof v === "string" && v.length >= 8);
    return list.length ? list : FALLBACK_FAKES;
  } catch {
    return FALLBACK_FAKES;
  }
}

async function* walk(dir) {
  for (const name of await readdir(dir)) {
    if (name === "node_modules") continue;
    const p = join(dir, name);
    const s = await stat(p);
    if (s.isDirectory()) yield* walk(p);
    else if (s.size <= 5 * 1024 * 1024) yield p;
  }
}

/** Returns [{ file, line, rule }]. Empty means clean. Never returns the matched text. */
export async function scanSecrets(root = ".", { fakes } = {}) {
  const base = resolve(root);
  const fakeList = fakes ?? (await fakeValues(base));
  const findings = [];
  const netlifyDir = join(base, "netlify");
  try { await stat(netlifyDir); } catch { return [{ file: "netlify/", line: 0, rule: "netlify directory missing" }]; }
  for await (const file of walk(netlifyDir)) {
    const buf = await readFile(file);
    if (buf.includes(0)) continue; // binary
    const lines = buf.toString("utf8").split(/\r?\n/);
    lines.forEach((text, i) => {
      for (const [rule, re] of SHAPES) if (re.test(text)) findings.push({ file: relative(base, file), line: i + 1, rule });
      for (const v of fakeList) if (text.includes(v)) findings.push({ file: relative(base, file), line: i + 1, rule: "fake-test-secret-value" });
    });
  }
  return findings;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? ".";
  const findings = await scanSecrets(root);
  const agents = join(resolve(root), "netlify/functions/_generated/agents.json");
  try { await stat(agents); } catch { findings.push({ file: "netlify/functions/_generated/agents.json", line: 0, rule: "missing (run npm run build first)" }); }
  if (findings.length) {
    console.error("Function/edge secret scan failed:");
    for (const f of findings) console.error(`  - ${f.file}:${f.line} ${f.rule}`);
    process.exit(1);
  }
  console.log("Function/edge secret scan: clean.");
}
