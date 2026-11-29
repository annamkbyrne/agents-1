// The login pages are self-contained (threat model R10), so _login.css copies token values from
// src/styles/tokens.css. This test fails when the copy drifts, in every media block.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** #abc -> #aabbcc, so `#000` and `#000000` compare equal; everything else is whitespace-normalised and lower-cased. */
function normValue(v: string): string {
  const t = norm(v).toLowerCase();
  return /^#[0-9a-f]{3}$/.test(t) ? `#${[...t.slice(1)].map((c) => c + c).join("")}` : t;
}

/** Returns the body of every `{...}` block at nesting depth 0 (selector or at-rule prelude -> body). */
function topLevelBlocks(css: string): { prelude: string; body: string }[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: { prelude: string; body: string }[] = [];
  let depth = 0;
  let start = 0;
  let bodyStart = 0;
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "{") {
      if (depth === 0) { bodyStart = i + 1; }
      depth++;
    } else if (src[i] === "}") {
      depth--;
      if (depth === 0) {
        out.push({ prelude: norm(src.slice(start, bodyStart - 1)), body: src.slice(bodyStart, i) });
        start = i + 1;
      }
    }
  }
  return out;
}

/** `--name: value;` pairs of a declaration list. Values may contain parentheses and commas, not semicolons. */
function customProps(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) map.set(m[1], normValue(m[2]));
  return map;
}

/** The `:root` custom properties for one media condition (null condition = no media query). */
function rootTokens(css: string, media: string | null): Map<string, string> | null {
  for (const b of topLevelBlocks(css)) {
    if (media === null) {
      if (b.prelude === ":root") return customProps(b.body);
    } else if (b.prelude === `@media ${media}`) {
      const inner = topLevelBlocks(b.body).find((x) => x.prelude === ":root");
      if (inner) return customProps(inner.body);
    }
  }
  return null;
}

const tokensCss = read("src/styles/tokens.css");
const loginCss = read("src/pages/login/_login.css");

const blocks: [string, string | null][] = [
  ["light", null],
  ["dark", "(prefers-color-scheme: dark)"],
  ["prefers-contrast: more (light)", "(prefers-contrast: more)"],
  ["prefers-contrast: more (dark)", "(prefers-contrast: more) and (prefers-color-scheme: dark)"],
];

describe("login CSS token values match src/styles/tokens.css", () => {
  const baseLogin = rootTokens(loginCss, null)!;

  for (const [label, media] of blocks) {
    it(`${label}: every token in _login.css equals the one in tokens.css`, () => {
      const source = rootTokens(tokensCss, media);
      expect(source, `tokens.css has no ${label} :root block (test setup problem)`).not.toBeNull();
      const login = rootTokens(loginCss, media);
      expect(
        login,
        `_login.css has no ":root" block under ${media ? `@media ${media}` : "the base :root"}. ` +
          `The login pages must mirror this block from tokens.css (owner: Remy).`,
      ).not.toBeNull();

      const mismatches: string[] = [];
      for (const [name, value] of login!) {
        const expected = source!.get(name);
        if (expected === undefined) mismatches.push(`${name}: set in _login.css (${value}) but not in tokens.css ${label}`);
        else if (expected !== value) mismatches.push(`${name}: _login.css has ${value}, tokens.css has ${expected}`);
      }
      expect(mismatches, `${label} drift`).toEqual([]);

      // Contrast blocks must not silently skip a token the login page actually uses.
      if (media && media.includes("prefers-contrast")) {
        const missing = [...source!.keys()].filter((n) => baseLogin.has(n) && !login!.has(n));
        expect(missing, `${label}: tokens used by _login.css but not overridden for increased contrast`).toEqual([]);
      }
    });
  }
});
