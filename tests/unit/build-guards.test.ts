// Ward M1 (function/edge secret scan) and SITE_URL production guard. Under test: scripts/scan-function-secrets.mjs, scripts/check-build-env.mjs
import { describe, expect, test } from "vitest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanSecrets } from "../../scripts/scan-function-secrets.mjs";
import { checkBuildEnv } from "../../scripts/check-build-env.mjs";
import { FAKE_ANTHROPIC_API_KEY, FAKE_GITHUB_TOKEN, FAKE_SESSION_SECRET } from "../helpers/env.ts";

async function repo(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "sj-scan-"));
  for (const [rel, body] of Object.entries(files)) {
    await mkdir(join(root, rel, ".."), { recursive: true });
    await writeFile(join(root, rel), body);
  }
  return root;
}
const CLEAN = {
  "netlify/functions/a.mts": "export default () => new Response('ok');\n",
  "netlify/functions/_generated/agents.json": JSON.stringify({ x: "mentions the prefix sk-ant- and github_pat_ and -----BEGIN only as words" }),
  "netlify/functions/_lib/allowlist.ts": "const re = [/sk-ant-[A-Za-z0-9_-]{8,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];\n",
};

describe("scan-function-secrets (M1)", () => {
  test("clean sources, detector regexes and prefix-only prose do not trip it", async () => {
    const root = await repo(CLEAN);
    try { expect(await scanSecrets(root, { fakes: [] })).toEqual([]); } finally { await rm(root, { recursive: true }); }
  });
  test("test fixtures outside netlify/ never trip it", async () => {
    const root = await repo({ ...CLEAN, "tests/helpers/env.ts": `export const K = "${FAKE_ANTHROPIC_API_KEY}"; // ${FAKE_GITHUB_TOKEN}\n` });
    try { expect(await scanSecrets(root)).toEqual([]); } finally { await rm(root, { recursive: true }); }
  });
  const planted: [string, string, string][] = [
    ["anthropic key shape", "netlify/functions/b.mts", "const k = 'sk-ant-api03-abcdefghijklmnop';"],
    ["github_pat_", "netlify/edge-functions/gate.ts", "const t = 'github_pat_11ABCDEFG0abcdefgh';"],
    ["ghp_", "netlify/functions/_lib/x.ts", "const t = 'ghp_" + "a".repeat(36) + "';"],
    ["private key", "netlify/functions/_lib/k.ts", "const k = `-----BEGIN RSA PRIVATE KEY-----`;"],
    ["fake test value", "netlify/functions/_generated/agents.json", JSON.stringify({ p: `leak ${FAKE_SESSION_SECRET}` })],
  ];
  for (const [name, file, body] of planted) {
    test(`fails on a planted secret: ${name}`, async () => {
      const root = await repo({ ...CLEAN, [file]: body });
      try {
        const found = await scanSecrets(root, { fakes: [FAKE_ANTHROPIC_API_KEY, FAKE_GITHUB_TOKEN, FAKE_SESSION_SECRET] });
        expect(found.length).toBeGreaterThan(0);
        expect(found[0].file.replace(/\\/g, "/")).toBe(file);
        expect(JSON.stringify(found)).not.toMatch(/abcdefgh|FAKE|fake-session/); // reports never echo the value
      } finally { await rm(root, { recursive: true }); }
    });
  }
  test("the real repo's netlify/ sources are clean", async () => {
    expect(await scanSecrets(".")).toEqual([]);
  });
});

describe("check-build-env SITE_URL (production)", () => {
  test("production without SITE_URL fails; empty counts as missing", () => {
    expect(checkBuildEnv({ CONTEXT: "production" }).join()).toMatch(/SITE_URL/);
    expect(checkBuildEnv({ CONTEXT: "production", SITE_URL: " " }).join()).toMatch(/SITE_URL/);
  });
  test("production with SITE_URL passes; previews and local builds do not need it", () => {
    expect(checkBuildEnv({ CONTEXT: "production", SITE_URL: "https://example.test" })).toEqual([]);
    expect(checkBuildEnv({ CONTEXT: "deploy-preview" })).toEqual([]);
    expect(checkBuildEnv({ CONTEXT: "production", URL: "https://site.netlify.app" })).toEqual([]);
    expect(checkBuildEnv({})).toEqual([]);
  });
});
