import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// Shared WCAG maths from the knowledge example (untyped .mjs, so we type it here).
// @ts-ignore
import { parseColor, contrast, over } from "../../knowledge/ui-designer-apple-liquid-glass/examples/contrast.mjs";

type RGBA = { r: number; g: number; b: number; a: number };
const parse = parseColor as (s: string) => RGBA;
const ratioOf = contrast as (a: RGBA, b: RGBA) => number;
const composite = over as (top: RGBA, bottom: RGBA) => RGBA;

const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");

// ---- tokens.css reader: light, dark and increased-contrast, with var() resolution ----
type Block = { cond: string | null; decls: Record<string, string> };

function matchBrace(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) return i;
  }
  throw new Error("unbalanced braces in tokens.css");
}
function declarations(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
function parseBlocks(src: string, cond: string | null): Block[] {
  const out: Block[] = [];
  let i = 0;
  for (;;) {
    const open = src.indexOf("{", i);
    if (open < 0) break;
    const head = src.slice(i, open).trim();
    const close = matchBrace(src, open);
    const body = src.slice(open + 1, close);
    if (head === ":root") out.push({ cond, decls: declarations(body) });
    else if (head.startsWith("@media")) out.push(...parseBlocks(body, head));
    i = close + 1;
  }
  return out;
}
const blocks = parseBlocks(css.replace(/\/\*[\s\S]*?\*\//g, ""), null);

type Mode = { name: string; dark: boolean; more: boolean };
const MODES: Mode[] = [
  { name: "light", dark: false, more: false },
  { name: "dark", dark: true, more: false },
  { name: "light + increased contrast", dark: false, more: true },
  { name: "dark + increased contrast", dark: true, more: true },
];

function matches(cond: string | null, mode: Mode): boolean {
  if (cond === null) return true;
  if (/prefers-reduced|min-width|max-width/.test(cond)) return false;
  if (/prefers-color-scheme:\s*dark/.test(cond) && !mode.dark) return false;
  if (/prefers-contrast:\s*more/.test(cond) && !mode.more) return false;
  return true;
}
function tokensFor(mode: Mode): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of blocks) if (matches(b.cond, mode)) Object.assign(out, b.decls);
  return out;
}
function colour(t: Record<string, string>, name: string, depth = 0): RGBA {
  const v = t[name];
  if (v === undefined) throw new Error(`token --${name} is missing`);
  const alias = /^var\(--([\w-]+)\)$/.exec(v);
  if (alias) {
    if (depth > 5) throw new Error(`var() loop at --${name}`);
    return colour(t, alias[1], depth + 1);
  }
  return parse(v);
}

// ---- pairs ----
const TEXT_MIN = 4.5;
const UI_MIN = 3;

const SOLID_BGS = ["color-bg", "color-surface", "color-surface-2"];
const STATUS_BGS = ["color-success-bg", "color-warning-bg", "color-danger-bg", "color-info-bg", "diff-add-bg", "diff-remove-bg"];

/** Text and icons that carry meaning: 4.5:1 (large text and UI parts would be 3:1, we hold everything to 4.5). */
const TEXT_PAIRS: [fg: string, bgs: string[]][] = [
  ["color-text", [...SOLID_BGS, ...STATUS_BGS]],
  ["color-text-muted", [...SOLID_BGS, "diff-add-bg", "diff-remove-bg"]],
  ["color-accent", [...SOLID_BGS, "color-info-bg"]],
  ["color-danger", [...SOLID_BGS, "color-danger-bg", "diff-remove-bg"]],
  ["color-success", [...SOLID_BGS, "color-success-bg", "diff-add-bg"]],
  ["color-warning", [...SOLID_BGS, "color-warning-bg"]],
  ["color-on-accent", ["color-accent", "color-accent-pressed"]],
  ["color-on-danger", ["color-danger", "color-danger-pressed"]],
];

/** UI boundaries and focus ring: 3:1. */
const UI_PAIRS: [fg: string, bgs: string[]][] = [
  ["color-border-strong", ["color-bg", "color-surface"]],
  ["color-focus", [...SOLID_BGS, ...STATUS_BGS]],
];

/** Anything that can scroll under glass: darkest, lightest, mid grey and saturated photo colours. */
const BACKDROPS = ["#000000", "#ffffff", "#808080", "#ff3b30", "#0a84ff", "#34c759", "#ffcc00"].map(parse);
const GLASS_TEXT = ["color-text", "color-accent", "color-danger", "color-success", "color-warning"];

describe("contrast maths", () => {
  it("black on white is 21:1 and a colour on itself is 1:1", () => {
    expect(Math.round(ratioOf(parse("#000000"), parse("#ffffff")))).toBe(21);
    expect(ratioOf(parse("#777777"), parse("#777777"))).toBe(1);
  });
  it("a clear (0.2) tint fails over black, which is why we use the regular 0.85 tint", () => {
    const t = tokensFor(MODES[0]);
    const r = ratioOf(colour(t, "color-text"), composite(parse("rgb(255 255 255 / 0.2)"), parse("#000000")));
    expect(r).toBeLessThan(TEXT_MIN);
  });
});

for (const mode of MODES) {
  describe(`tokens.css, ${mode.name}`, () => {
    const t = tokensFor(mode);

    it(`text pairs meet ${TEXT_MIN}:1`, () => {
      const failures: string[] = [];
      for (const [fg, bgs] of TEXT_PAIRS) {
        for (const bg of bgs) {
          const r = ratioOf(colour(t, fg), colour(t, bg));
          if (r < TEXT_MIN) failures.push(`${fg} on ${bg} = ${r.toFixed(2)}`);
        }
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });

    it(`UI boundaries and the focus ring meet ${UI_MIN}:1`, () => {
      const failures: string[] = [];
      for (const [fg, bgs] of UI_PAIRS) {
        for (const bg of bgs) {
          const r = ratioOf(colour(t, fg), colour(t, bg));
          if (r < UI_MIN) failures.push(`${fg} on ${bg} = ${r.toFixed(2)}`);
        }
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });

    it("glass tint keeps text legible over the worst backdrop", () => {
      const glass = colour(t, "glass-tint");
      expect(glass.a).toBeGreaterThanOrEqual(0.82);
      const failures: string[] = [];
      for (const fg of GLASS_TEXT) {
        for (const [i, backdrop] of BACKDROPS.entries()) {
          const r = ratioOf(colour(t, fg), composite(glass, backdrop));
          if (r < TEXT_MIN) failures.push(`${fg} on glass over backdrop #${i} = ${r.toFixed(2)}`);
        }
      }
      for (const [i, backdrop] of BACKDROPS.entries()) {
        const r = ratioOf(colour(t, "color-focus"), composite(glass, backdrop));
        if (r < UI_MIN) failures.push(`focus ring on glass over backdrop #${i} = ${r.toFixed(2)}`);
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });
  });
}

describe("tokens.css structure", () => {
  it("regular glass tint is 0.85 in light and dark", () => {
    for (const mode of [MODES[0], MODES[1]]) expect(colour(tokensFor(mode), "glass-tint").a).toBe(0.85);
  });

  it("every colour token has a dark value (HIG: light, dark and increased contrast)", () => {
    const light = tokensFor(MODES[0]);
    const darkOnly = blocks.filter((b) => b.cond && /prefers-color-scheme:\s*dark/.test(b.cond) && !/prefers-contrast/.test(b.cond));
    const dark = Object.assign({}, ...darkOnly.map((b) => b.decls)) as Record<string, string>;
    const missing: string[] = [];
    for (const [name, value] of Object.entries(light)) {
      if (value.startsWith("var(")) continue; // an alias follows its target
      try { parse(value); } catch { continue; } // not a colour (sizes, fonts, shadows)
      if (!(name in dark)) missing.push(name);
    }
    expect(missing).toEqual([]);
  });

  it("names the tokens the frontend codes against", () => {
    const t = tokensFor(MODES[0]);
    const required = ["color-bg", "color-surface", "color-text", "color-text-muted", "color-accent", "color-danger",
      "glass-tint", "glass-blur", "glass-border", "radius-sm", "radius-md", "radius-lg", "space-1", "space-2", "space-3",
      "space-4", "space-6", "space-8", "target-min", "font-sans", "text-large-title", "text-title1", "text-headline",
      "text-body", "text-callout", "text-footnote", "tabbar-height", "tabbar-offset", "safe-bottom", "z-bar", "z-sheet",
      "z-dialog", "diff-add-bg", "diff-remove-bg", "color-focus"];
    expect(required.filter((n) => !(n in t))).toEqual([]);
  });
});
