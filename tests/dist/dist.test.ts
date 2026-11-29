// Post-build scans (threat model R13, ST-43/45/46/51; architecture section 8). Run after `npm run build`:
//   npm run test:dist
// These FAIL when dist/ is missing: a skipped scan must never read as a pass.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, extname } from "node:path";
import { describe, it, expect, beforeAll } from "vitest";
import { FAKE_SECRET_VALUES, SECRET_PATTERNS } from "../helpers/env.ts";

const ROOT = process.cwd();
const DIST = join(ROOT, "dist");
const CANARY = "SJ-PRIVATE-CANARY-7f3a";
const PRIVATE_EXT = new Set([".pdf", ".docx", ".xlsx", ".doc", ".xls", ".zip"]);
const TEXT_EXT = new Set([".html", ".js", ".mjs", ".css", ".json", ".xml", ".txt", ".webmanifest", ".svg", ".map", ".rss"]);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}
const rel = (f: string) => relative(DIST, f).split("\\").join("/");

let files: string[] = [];
const text = (f: string) => readFileSync(f, "utf8");
const textFiles = () => files.filter((f) => TEXT_EXT.has(extname(f).toLowerCase()));

beforeAll(() => {
  if (!existsSync(DIST) || !statSync(DIST).isDirectory()) throw new Error("dist/ not found: run `npm run build` first");
  files = walk(DIST);
  if (files.length === 0) throw new Error("dist/ is empty");
});

describe("dist/ secret scan (R13.2, ST-43)", () => {
  it("contains no fake secret value", () => {
    const hits = textFiles().flatMap((f) => FAKE_SECRET_VALUES.filter((s) => text(f).includes(s)).map((s) => `${rel(f)} contains ${s.slice(0, 8)}...`));
    expect(hits).toEqual([]);
  });
  it("contains no secret-like strings (sk-ant-, github_pat_, ghp_, BEGIN KEY, scrypt$, build hooks)", () => {
    const hits = textFiles().flatMap((f) => SECRET_PATTERNS.filter((p) => p.test(text(f))).map((p) => `${rel(f)} matches ${p}`));
    expect(hits).toEqual([]);
  });
  it("scanner detects a planted secret (proves the scan can fail)", () => {
    expect(SECRET_PATTERNS.some((p) => p.test("x sk-ant-test-FAKE-0001 y"))).toBe(true);
    expect(SECRET_PATTERNS.some((p) => p.test("token=github_pat_FAKE_0002"))).toBe(true);
    expect(SECRET_PATTERNS.some((p) => p.test("scrypt$16384$8$5$a$b"))).toBe(true);
  });
});

describe("dist/ prompt leak scan (R13.3, ST-45)", () => {
  it("has no agents.json", () => {
    expect(files.filter((f) => f.endsWith("agents.json")).map(rel)).toEqual([]);
  });
  it("contains no 40+ character line from any .claude/agents/*.md body", () => {
    const agentsDir = join(ROOT, ".claude", "agents");
    expect(existsSync(agentsDir), ".claude/agents missing").toBe(true);
    const lines = new Set<string>();
    for (const f of readdirSync(agentsDir).filter((n) => n.endsWith(".md"))) {
      const body = text(join(agentsDir, f)).replace(/^---\n[\s\S]*?\n---\n/, "");
      for (const l of body.split("\n").map((s) => s.trim())) if (l.length >= 40) lines.add(l);
    }
    expect(lines.size).toBeGreaterThan(0);
    const hits: string[] = [];
    for (const f of textFiles()) { const t = text(f); for (const l of lines) if (t.includes(l)) hits.push(`${rel(f)}: ${l.slice(0, 50)}`); }
    expect(hits).toEqual([]);
  });
});

describe("dist/ private content (R13.4, ST-46, section 8)", () => {
  it("has no private download files (pdf, docx, xlsx ...)", () => {
    expect(files.filter((f) => PRIVATE_EXT.has(extname(f).toLowerCase())).map(rel)).toEqual([]);
  });
  it("keeps the canary string under dist/library/ only", () => {
    const leaked = textFiles().filter((f) => !rel(f).startsWith("library/") && text(f).includes(CANARY)).map(rel);
    expect(leaked).toEqual([]);
  });
  it("has the private search index only under /library/", () => {
    const idx = files.map(rel).filter((p) => p.endsWith("search-index.json"));
    expect(idx).toContain("library/search-index.json");
    // Allowed: library/search-index.json (private) and search-index.json (public, no private entries).
    expect(idx.filter((p) => p !== "library/search-index.json" && p !== "search-index.json")).toEqual([]);
  });
  it("public search index holds no private library entries", () => {
    const pub = join(DIST, "search-index.json");
    if (!existsSync(pub)) return; // optional file; the check above covers the private one
    expect(text(pub)).not.toMatch(/\/library\//);
  });
});

describe("dist/ CSP compliance (R13.5, ST-51)", () => {
  const htmlFiles = () => files.filter((f) => f.endsWith(".html"));
  it("has HTML pages to scan", () => { expect(htmlFiles().length).toBeGreaterThan(0); });
  it("has no inline <script> (JSON-LD excepted)", () => {
    const hits: string[] = [];
    for (const f of htmlFiles()) {
      for (const m of text(f).matchAll(/<script\b([^>]*)>/gi)) {
        const attrs = m[1] ?? "";
        if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) continue;
        hits.push(`${rel(f)}: <script${attrs}>`);
      }
    }
    expect(hits).toEqual([]);
  });
  it("has no <style> element, style= attribute or on*= handler", () => {
    const hits: string[] = [];
    for (const f of htmlFiles()) {
      const html = text(f);
      const tags = [...html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)];
      if (/<style\b/i.test(html)) hits.push(`${rel(f)}: <style>`);
      for (const [, tag, attrs] of tags) {
        if (/\sstyle\s*=/i.test(" " + attrs)) hits.push(`${rel(f)}: style= on <${tag}>`);
        if (/\son[a-z]+\s*=/i.test(" " + attrs)) hits.push(`${rel(f)}: on*= on <${tag}>`);
      }
    }
    expect(hits).toEqual([]);
  });
});
