// Build-env guard (threat model R1.2, R13.1). Runs FIRST in the Netlify build command.
// Agent-approved .astro / src/pages/*.ts files run code at build time, so a secret visible to the build could be
// written into dist/. Secrets must have scope "Functions" only. This fails the build if any is present.
// Prints variable NAMES only, never values.
//   --fake (or SJ_CI_FAKE_SECRETS=1): CI mode. Values that contain "fake" are allowed so the secret scanner
//   can be proven against known fake values; a real-looking value still fails.
import { pathToFileURL } from "node:url";

export const SECRET_NAMES = ["ANTHROPIC_API_KEY", "GITHUB_TOKEN", "SESSION_SECRET", "OWNER_PASSWORD_HASH", "CLIENT_ACCESS_CODES_HASH"];
const SECRET_SHAPES = [/sk-ant-/, /github_pat_/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /-----BEGIN /, /scrypt\$/, /api\.netlify\.com\/build_hooks\//];

/** Returns a list of problems (names only). Empty means the build environment is clean. */
export function checkBuildEnv(env, { fake = false } = {}) {
  const problems = [];
  for (const name of SECRET_NAMES) {
    const v = env[name];
    if (typeof v !== "string" || v === "") continue;
    if (fake && /fake/i.test(v)) continue;
    problems.push(`${name} is set in the build environment (set its scope to Functions only)`);
  }
  for (const [name, v] of Object.entries(env)) {
    if (SECRET_NAMES.includes(name) || typeof v !== "string") continue;
    if (/^(PUBLIC_|VITE_|PUBLIC)/.test(name) && SECRET_SHAPES.some((re) => re.test(v))) {
      problems.push(`${name} looks like a secret in a public-prefixed variable`);
    }
    if (/BUILD_HOOK/i.test(name) && v !== "") problems.push(`${name} (a build hook URL) is set in the build environment`);
  }
  // Production builds need a canonical origin (CSRF allow-list origin, job callbacks). SITE_URL wins; otherwise
  // Netlify's own read-only URL (the site's main address, set by the platform, never from a request) is used.
  // SITE_URL is not a secret: scope Builds + Functions. Set it when you add a custom domain.
  const present = (v) => typeof v === "string" && v.trim() !== "";
  if (env.CONTEXT === "production" && !present(env.SITE_URL) && !present(env.URL)) {
    problems.push("SITE_URL is missing in a production build (set it in the Netlify UI, scopes Builds and Functions)");
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fake = process.argv.includes("--fake") || process.env.SJ_CI_FAKE_SECRETS === "1";
  const problems = checkBuildEnv(process.env, { fake });
  if (problems.length) {
    console.error("Build environment guard failed:");
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log("Build environment guard: no secrets visible to the build.");
}
