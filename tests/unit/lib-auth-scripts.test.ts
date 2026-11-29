import { describe, expect, test } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, truncateSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashSecret, verifySecret, parseClientCode, verifyClientCode, verifyOwnerPassword, ipKey } from "../../netlify/functions/_lib/auth.ts";
import { hashSecret as cliHash, makeClientCode, generateSecret } from "../../scripts/hash-secret.mjs";
import { checkBuildEnv, SECRET_NAMES } from "../../scripts/check-build-env.mjs";
import { uploadDownload } from "../../scripts/upload-download.mjs";
import { readEnv } from "../../netlify/functions/_lib/env.ts";
import { fakeEnvSource } from "../helpers/env.ts";

describe("scrypt secrets", () => {
  test("format, unique salt, verify, and malformed stored values are false", async () => {
    const a = await hashSecret("correct horse battery staple");
    expect(a).toMatch(/^scrypt\$16384\$8\$5\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(a).not.toBe(await hashSecret("correct horse battery staple"));
    expect(await verifySecret("correct horse battery staple", a)).toBe(true);
    expect(await verifySecret("Correct horse battery staple", a)).toBe(false);
    for (const bad of ["", "bcrypt$x", "scrypt$1$1$1$a$b", "scrypt$16384$8$5$", "scrypt$16384$8$5$abc$", "scrypt$99999999$8$5$abc$def", "scrypt$16384$8$99$abc$def"]) {
      expect(await verifySecret("x", bad), bad).toBe(false);
    }
  });
  test("NFKC normalisation is applied on both sides", async () => {
    const h = await hashSecret("ｐａｓｓ-word-1234567");
    expect(await verifySecret("pass-word-1234567", h)).toBe(true);
  });
  test("owner password: missing hash always fails", async () => {
    const env = readEnv({ ...fakeEnvSource(), OWNER_PASSWORD_HASH: undefined });
    expect(await verifyOwnerPassword("anything-anything", env)).toBe(false);
  });
  test("client code parsing and lookup", async () => {
    expect(parseClientCode("acme.ABCDEFGHIJKLMNOPQRST")).toEqual({ clientId: "acme", secret: "ABCDEFGHIJKLMNOPQRST" });
    expect(parseClientCode("big-co-ABCDEFGHIJKLMNOPQRST")).toEqual({ clientId: "big-co", secret: "ABCDEFGHIJKLMNOPQRST" });
    for (const bad of ["nodelimiter", ".x", "A.B", "acme."]) expect(parseClientCode(bad), bad).toBeNull();
    const code = makeClientCode("big-co");
    const env = readEnv({ ...fakeEnvSource({ CLIENT_ACCESS_CODES_HASH: { "big-co": await cliHash(code) } }) });
    expect(await verifyClientCode(code, env)).toEqual({ ok: true, clientId: "big-co" });
    // Change the last character to a different one (appending "A" was a no-op when the code already ended in "A").
    const tampered = code.slice(0, -1) + (code.endsWith("A") ? "B" : "A");
    expect(await verifyClientCode(tampered, env)).toEqual({ ok: false });
    expect(await verifyClientCode("constructor.ABCDEFGHIJKLMNOPQRST", env)).toEqual({ ok: false });
  });
});

describe("login lockout ipKey (R4.2, T13 review)", () => {
  test("IPv6 is keyed by its /64; IPv4 and IPv4-mapped IPv6 by the IPv4 address", () => {
    expect(ipKey("2001:db8:1:2:aaaa::1")).toBe("2001:0db8:0001:0002");
    expect(ipKey("2001:db8:1:2:bbbb:cccc:dddd:eeee")).toBe(ipKey("2001:db8:1:2::9"));
    expect(ipKey("203.0.113.7")).toBe("203.0.113.7");
    expect(ipKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipKey("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipKey("fe80::1%eth0")).toBe(ipKey("fe80::2"));
  });
  test("two different IPv4-mapped clients never share a lockout bucket", () => {
    expect(ipKey("::ffff:198.51.100.1")).not.toBe(ipKey("::ffff:198.51.100.2"));
    expect(ipKey("::ffff:198.51.100.1")).not.toBe("0000:0000:0000:0000");
  });
});

describe("scripts/hash-secret.mjs", () => {
  test("hashes produced by the CLI verify in auth.ts", async () => {
    expect(await verifySecret("owner-test-password", await cliHash("owner-test-password"))).toBe(true);
  });
  test("generated secrets are 20 base32 chars (100 bits) and unique", () => {
    const s = generateSecret();
    expect(s).toMatch(/^[A-Z2-7]{20}$/);
    expect(generateSecret()).not.toBe(s);
    expect(makeClientCode("acme")).toMatch(/^acme\.[A-Z2-7]{20}$/);
    expect(() => makeClientCode("A!")).toThrow();
  });
  test("CLI reads stdin and never takes the secret as an argument", () => {
    const out = execFileSync("node", ["scripts/hash-secret.mjs"], { input: "a-long-enough-password\n" }).toString().trim();
    expect(out).toMatch(/^scrypt\$16384\$8\$5\$/);
    const short = spawnSync("node", ["scripts/hash-secret.mjs"], { input: "short" });
    expect(short.status).toBe(1);
  });
  test("--client prints the code on stderr and a JSON entry on stdout", async () => {
    const r = spawnSync("node", ["scripts/hash-secret.mjs", "--client", "acme"], { encoding: "utf8" });
    const code = /(acme\.[A-Z2-7]{20})/.exec(r.stderr)![1]!;
    const entry = JSON.parse(r.stdout);
    expect(await verifySecret(code, entry.acme)).toBe(true);
    expect(r.stdout).not.toContain(code);
  });
});

describe("scripts/check-build-env.mjs (ST-44)", () => {
  test("clean env passes; each secret name fails; messages carry names, never values", () => {
    expect(checkBuildEnv({ PATH: "/bin", NODE_VERSION: "24" })).toEqual([]);
    for (const name of SECRET_NAMES) {
      const problems = checkBuildEnv({ [name]: "super-real-value-123" }, { strict: true });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(name);
      expect(problems[0]).not.toContain("super-real-value-123");
    }
    expect(checkBuildEnv({ GITHUB_TOKEN: "" })).toEqual([]);
  });
  test("fake mode allows fake values only; public-prefixed secrets and build hooks fail", () => {
    expect(checkBuildEnv({ GITHUB_TOKEN: "github_pat_FAKE_0002" }, { fake: true, strict: true })).toEqual([]);
    expect(checkBuildEnv({ GITHUB_TOKEN: "github_pat_11REAL" }, { fake: true, strict: true })).toHaveLength(1);
    expect(checkBuildEnv({ PUBLIC_KEY: "sk-ant-abc" })).toHaveLength(1);
    expect(checkBuildEnv({ VITE_X: "-----BEGIN PRIVATE KEY-----" })).toHaveLength(1);
    expect(checkBuildEnv({ DEPLOY_BUILD_HOOK_URL: "https://api.netlify.com/build_hooks/abc" }, { strict: true })).toHaveLength(1);
  });
  test("CLI exits non-zero naming the variable, zero when clean", () => {
    const run = (env: Record<string, string>, args: string[] = []) => spawnSync("node", ["scripts/check-build-env.mjs", ...args], { env: { PATH: process.env.PATH!, ...env }, encoding: "utf8" });
    // Strict mode (plans with scoped variables): a visible secret fails the build.
    const bad = run({ GITHUB_TOKEN: "ghp_notarealtokenvalue" }, ["--strict"]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("GITHUB_TOKEN");
    expect(bad.stderr + bad.stdout).not.toContain("ghp_notarealtokenvalue");
    // Default (Netlify free plan, no scopes): a visible secret is a warning, naming it but never its value.
    const warn = run({ GITHUB_TOKEN: "ghp_notarealtokenvalue" });
    expect(warn.status).toBe(0);
    expect(warn.stderr).toContain("GITHUB_TOKEN");
    expect(warn.stderr + warn.stdout).not.toContain("ghp_notarealtokenvalue");
    expect(run({}).status).toBe(0);
    expect(run({ SESSION_SECRET: "fake-session-secret-0003-at-least-32-chars" }, ["--fake"]).status).toBe(0);
  });
});

describe("scripts/upload-download.mjs", () => {
  const dir = mkdtempSync(join(tmpdir(), "sj-upload-"));
  const store = () => { const calls: unknown[][] = []; return { calls, set: async (...a: unknown[]) => { calls.push(a); } }; };
  test("writes dl_<slug> with metadata; dry-run writes nothing", async () => {
    const f = join(dir, "guide.pdf"); writeFileSync(f, "%PDF-1.4 hello");
    const s = store();
    const res = await uploadDownload({ slug: "pricing-guide", path: f, store: s });
    expect(res).toMatchObject({ key: "dl_pricing-guide", metadata: { contentType: "application/pdf", filename: "pricing-guide.pdf", sizeKb: 1 } });
    expect(s.calls[0]![0]).toBe("dl_pricing-guide");
    const s2 = store();
    await uploadDownload({ slug: "pricing-guide", path: f, store: s2, dryRun: true });
    expect(s2.calls).toHaveLength(0);
  });
  test("rejects bad slug, svg/html types and files over 20 MB", async () => {
    const svg = join(dir, "x.svg"); writeFileSync(svg, "<svg/>");
    const big = join(dir, "big.zip"); writeFileSync(big, ""); truncateSync(big, 20 * 1024 * 1024 + 1);
    await expect(uploadDownload({ slug: "Bad Slug", path: svg, store: store() })).rejects.toThrow(/slug/);
    await expect(uploadDownload({ slug: "ok", path: svg, store: store() })).rejects.toThrow(/not allowed/);
    await expect(uploadDownload({ slug: "ok", path: big, store: store() })).rejects.toThrow(/20 MB/);
    rmSync(dir, { recursive: true, force: true });
  });
});
