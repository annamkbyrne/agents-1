// Post-build secret VALUE scan. Fails the build if the actual value of any secret-looking environment
// variable appears in dist/ (the public site) or in netlify/ (function and edge code, including
// _generated/agents.json). Checks the raw value plus base64, base64url, URL-encoded and JSON-escaped forms.
// Needed because Netlify's free plan exposes every variable to the build (no scoped variables).
// Prints variable NAMES and file paths only, never values.
// Usage: node scripts/scan-secret-values.mjs [repoRoot]
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const NAME_RE = /(KEY|TOKEN|SECRET|PASSWORD|HASH|PRIVATE|CREDENTIAL|BUILD_HOOK)/i;
// Values too short or too common to scan safely (avoid false positives on words like "true").
const MIN_LEN = 12;
const SKIP_NAMES = new Set(["NODE_VERSION", "SJ_STRICT_BUILD_ENV", "SJ_CI_FAKE_SECRETS"]);
// Keys that are public by design and meant to be in the browser bundle (Astro PUBLIC_*, Supabase anon/publishable keys).
const PUBLIC_NAME_RE = /^PUBLIC_|ANON|PUBLISHABLE/i;
const TEXT_EXT = /\.(html?|js|mjs|cjs|ts|mts|cts|json|css|txt|xml|svg|webmanifest|map|md)$/i;

/** Secret-looking variables with values long enough to scan: [{ name, needles: string[] }]. */
export function secretNeedles(env) {
  const out = [];
  for (const [name, value] of Object.entries(env)) {
    if (SKIP_NAMES.has(name) || PUBLIC_NAME_RE.test(name) || !NAME_RE.test(name) || typeof value !== "string" || value.length < MIN_LEN) continue;
    const b64 = Buffer.from(value).toString("base64");
    const needles = new Set([
      value,
      b64.replace(/=+$/, ""),
      Buffer.from(value).toString("base64url"),
      encodeURIComponent(value),
      JSON.stringify(value).slice(1, -1),
    ]);
    out.push({ name, needles: [...needles].filter((n) => n.length >= MIN_LEN) });
  }
  return out;
}

async function* walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") yield* walk(p); }
    else if (e.isFile()) yield p;
  }
}

/** Returns [{ name, file }] for every leak found. */
export async function scanSecretValues(root, env) {
  const secrets = secretNeedles(env);
  const leaks = [];
  if (!secrets.length) return leaks;
  for (const dir of ["dist", "netlify"]) {
    for await (const file of walk(join(root, dir))) {
      if (!TEXT_EXT.test(file) || (await stat(file)).size > 20 * 1024 * 1024) continue;
      const text = await readFile(file, "utf8");
      for (const { name, needles } of secrets) {
        if (needles.some((n) => text.includes(n))) leaks.push({ name, file: relative(root, file) });
      }
    }
  }
  return leaks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? ".";
  const leaks = await scanSecretValues(root, process.env);
  if (leaks.length) {
    console.error("Secret value scan FAILED. These secrets' values were found in build output or function code:");
    for (const l of leaks) console.error(`  - ${l.name} in ${l.file}`);
    process.exit(1);
  }
  console.log(`Secret value scan: clean (${secretNeedles(process.env).length} secret variables checked).`);
}
