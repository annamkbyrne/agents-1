import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-ignore plain .mjs script
import { scanSecretValues, secretNeedles } from "../../scripts/scan-secret-values.mjs";
// @ts-ignore plain .mjs script
import { checkBuildEnv } from "../../scripts/check-build-env.mjs";

const SECRET = "sk-ant-test-0123456789abcdefghij";

async function tree(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), "sj-scan-"));
  for (const [p, c] of Object.entries(files)) {
    await mkdir(join(root, p, ".."), { recursive: true });
    await writeFile(join(root, p), c);
  }
  return root;
}

describe("post-build secret value scan", () => {
  it("passes when no secret value is in dist/ or netlify/", async () => {
    const root = await tree({ "dist/index.html": "<h1>Hi</h1>", "netlify/functions/a.mts": "process.env.ANTHROPIC_API_KEY" });
    expect(await scanSecretValues(root, { ANTHROPIC_API_KEY: SECRET })).toEqual([]);
    await rm(root, { recursive: true });
  });

  it("fails on a raw, base64 or URL-encoded value, reporting names only", async () => {
    const b64 = Buffer.from(SECRET).toString("base64");
    const root = await tree({
      "dist/a/index.html": `<p>${SECRET}</p>`,
      "dist/b.js": `x="${b64}"`,
      "netlify/functions/_generated/agents.json": `{"u":"${encodeURIComponent("GITHUB_TOKEN_value_" + SECRET)}"}`,
    });
    const leaks = await scanSecretValues(root, { ANTHROPIC_API_KEY: SECRET, GITHUB_TOKEN: "GITHUB_TOKEN_value_" + SECRET });
    expect(leaks.map((l: { name: string; file: string }) => `${l.name}:${l.file}`).sort()).toEqual(
      expect.arrayContaining(["ANTHROPIC_API_KEY:dist/a/index.html", "ANTHROPIC_API_KEY:dist/b.js"]),
    );
    expect(leaks.some((l: { name: string }) => l.name === "GITHUB_TOKEN")).toBe(true);
    expect(JSON.stringify(leaks)).not.toContain(SECRET);
    await rm(root, { recursive: true });
  });

  it("ignores public-by-design keys and short or non-secret variables", () => {
    const names = secretNeedles({
      PUBLIC_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiJ9.public-anon",
      SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiJ9.public-anon",
      SITE_URL: "https://agents-1.netlify.app",
      SHORT_KEY: "abc",
      SESSION_SECRET: "x".repeat(40),
    }).map((s: { name: string }) => s.name);
    expect(names).toEqual(["SESSION_SECRET"]);
  });
});

describe("build env guard on Netlify's free plan (no scoped variables)", () => {
  it("warns, not fails, when a secret is visible to the build", () => {
    const warnings: string[] = [];
    expect(checkBuildEnv({ ANTHROPIC_API_KEY: SECRET, CONTEXT: "production", SITE_URL: "https://x" }, { warnings })).toEqual([]);
    expect(warnings.join()).toContain("ANTHROPIC_API_KEY");
    expect(warnings.join()).not.toContain(SECRET);
  });
  it("strict mode still fails a visible secret", () => {
    expect(checkBuildEnv({ ANTHROPIC_API_KEY: SECRET }, { strict: true })).toHaveLength(1);
  });
  it("still fails a missing SITE_URL in production and a secret in a PUBLIC_ variable", () => {
    expect(checkBuildEnv({ CONTEXT: "production" })).toHaveLength(1);
    expect(checkBuildEnv({ PUBLIC_X: SECRET, SITE_URL: "https://x" })).toHaveLength(1);
  });
});

describe("site address falls back to Netlify's built-in URL", () => {
  it("a production build passes with only Netlify's URL set", () => {
    expect(checkBuildEnv({ CONTEXT: "production", URL: "https://agents-1.netlify.app" })).toEqual([]);
  });
  it("functions use URL when SITE_URL is not set, and SITE_URL wins when it is", async () => {
    const { readEnv } = await import("../../netlify/functions/_lib/env.ts");
    const base = { SESSION_SECRET: "x".repeat(40) };
    expect(readEnv({ ...base, URL: "https://agents-1.netlify.app" }).SITE_URL).toBe("https://agents-1.netlify.app");
    expect(readEnv({ ...base, URL: "https://agents-1.netlify.app", SITE_URL: "https://journal.example.com" }).SITE_URL).toBe("https://journal.example.com");
  });
});
