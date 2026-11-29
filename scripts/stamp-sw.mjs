// Replaces __BUILD_VERSION__ in dist/sw.js so every deploy gets a new service worker and new cache names.
// Uses COMMIT_REF (set by Netlify), else dev-<timestamp>. Usage: node scripts/stamp-sw.mjs [dist-dir]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PLACEHOLDER = "__BUILD_VERSION__";

/** Keep only characters that are safe inside a JS string and a cache name. */
export function versionFrom(env = process.env, now = Date.now()) {
  const ref = (env.COMMIT_REF ?? "").replace(/[^A-Za-z0-9._-]/g, "");
  return ref || `dev-${now}`;
}

export function stamp(source, version) {
  if (!source.includes(PLACEHOLDER)) throw new Error(`${PLACEHOLDER} not found in sw.js (already stamped?)`);
  return source.replaceAll(PLACEHOLDER, version);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = join(process.argv[2] ?? "dist", "sw.js");
  const version = versionFrom();
  writeFileSync(file, stamp(readFileSync(file, "utf8"), version));
  console.log(`sw.js stamped with ${version}`);
}
