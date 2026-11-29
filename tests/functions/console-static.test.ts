// ST-37, ST-38: console static checks. Under test: src/pages/console/**, src/components/console/**, src/pages/login/**
import { describe, expect, test } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPath } from "../../netlify/functions/_lib/allowlist.ts";

const ROOT = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const CONSOLE_DIRS = ["src/pages/console", "src/components/console"];
const ENTRY_DIRS = [...CONSOLE_DIRS, "src/pages/login"];

function walk(dir: string): string[] {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((n) => {
    const p = join(dir, n);
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p];
  });
}

const IMPORT_RES = [
  /\bimport\s+(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/g, // import x from "y"; import "y"
  /\bexport\s+[^"'`;]*?\s+from\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /@import\s+(?:url\()?["']([^"']+)["']/g,
];
const EXTS = ["", ".ts", ".astro", ".css", ".mjs", ".js", "/index.ts"];

/** Every repo-relative file reachable from `entries` through relative imports. Bare specifiers are node_modules. */
export function importGraph(entries: string[], read: (rel: string) => string | null): { files: Set<string>; unresolved: string[] } {
  const files = new Set<string>();
  const unresolved: string[] = [];
  const queue = [...entries];
  while (queue.length) {
    const f = queue.pop()!;
    if (files.has(f)) continue;
    const src = read(f);
    if (src === null) { unresolved.push(f); continue; }
    files.add(f);
    for (const re of IMPORT_RES) for (const m of src.matchAll(re)) {
      const spec = m[1];
      if (!spec.startsWith(".") && !spec.startsWith("/")) continue; // node_modules or virtual
      const base = spec.startsWith("/") ? spec.slice(1) : relative(ROOT, resolve(ROOT, dirname(f), spec));
      const hit = EXTS.map((e) => base + e).find((c) => read(c) !== null);
      if (hit) queue.push(hit); else unresolved.push(`${f} -> ${spec}`);
    }
  }
  return { files, unresolved };
}

/** R10.2: everything reachable must sit in a folder agents can't change (or be generated). */
export function isolationViolations(files: Iterable<string>): string[] {
  return [...files].filter((f) => !f.startsWith("node_modules/") && !f.includes("/_generated/") && checkPath(f) !== "denied path");
}

const readRepo = (rel: string) => {
  const abs = join(ROOT, rel);
  return existsSync(abs) && statSync(abs).isFile() ? readFileSync(abs, "utf8") : null;
};

describe("console static checks (src/pages/console, src/components/console)", () => {
  test("ST-37 no innerHTML, outerHTML, insertAdjacentHTML, document.write, set:html, is:raw, is:inline, eval(, new Function", () => {
    const files = CONSOLE_DIRS.flatMap(walk);
    expect(files.length).toBeGreaterThan(5);
    const SINKS = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|set:html|is:raw|is:inline|\beval\s*\(|new\s+Function\b|\son[a-z]+\s*=\s*["{]/;
    const hits = files.filter((f) => SINKS.test(readFileSync(join(ROOT, f), "utf8")));
    expect(hits).toEqual([]);
  });

  test("ST-38 import graph from console and login pages stays inside denied folders, node_modules or generated files", () => {
    const entries = ENTRY_DIRS.flatMap(walk).filter((f) => f.endsWith(".astro"));
    expect(entries).toEqual(expect.arrayContaining(["src/pages/console/index.astro", "src/pages/login/owner.astro"]));
    const { files, unresolved } = importGraph(entries, readRepo);
    expect(unresolved).toEqual([]);
    expect(files.size).toBeGreaterThan(entries.length);
    expect(isolationViolations(files)).toEqual([]);
  });

  test("ST-38 negative: adding an import of src/layouts/BaseLayout.astro makes the check fail", () => {
    const fake: Record<string, string> = {
      "src/pages/console/index.astro": '---\nimport Shell from "../../components/console/ConsoleShell.astro";\nimport Base from "../../layouts/BaseLayout.astro";\n---',
      "src/components/console/ConsoleShell.astro": '---\nimport "./console.css";\n---',
      "src/components/console/console.css": '@import "../../styles/tokens.css";',
      "src/layouts/BaseLayout.astro": "<html></html>",
      "src/styles/tokens.css": ":root{}",
    };
    const { files } = importGraph(["src/pages/console/index.astro"], (r) => fake[r] ?? null);
    expect(isolationViolations(files).sort()).toEqual(["src/layouts/BaseLayout.astro", "src/styles/tokens.css"]);
  });

  test("console token snapshot matches src/styles/tokens.css (re-copy when Sable changes tokens)", () => {
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();
    const snapshot = readFileSync(join(ROOT, "src/components/console/console-tokens.css"), "utf8");
    const source = readFileSync(join(ROOT, "src/styles/tokens.css"), "utf8");
    expect(strip(snapshot)).toBe(strip(source));
  });
});
