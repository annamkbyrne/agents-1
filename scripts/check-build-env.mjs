// Build-env guard (threat model R1.2, R13.1). Runs FIRST in the Netlify build command.
// Agent-approved .astro / src/pages/*.ts files run code at build time, so a secret visible to the build could be
// written into dist/. On plans with scoped variables, secrets should have scope "Functions" only.
// Netlify's free plan has no scoped variables (every variable is "All scopes"), so by default a visible secret
// is a WARNING, and scripts/scan-secret-values.mjs (run after the build) fails the build if any secret VALUE
// reached dist/ or the function code. Set SJ_STRICT_BUILD_ENV=1 (or pass --strict) on a plan with scopes to
// make a visible secret fail the build again. Prints variable NAMES only, never values.
//   --fake (or SJ_CI_FAKE_SECRETS=1): CI mode. Values that contain "fake" are allowed so the secret scanner
//   can be proven against known fake values; a real-looking value still fails.
import { pathToFileURL } from "node:url";

export const SECRET_NAMES = ["ANTHROPIC_API_KEY", "GITHUB_TOKEN", "SESSION_SECRET", "OWNER_PASSWORD_HASH", "CLIENT_ACCESS_CODES_HASH"];
const SECRET_SHAPES = [/sk-ant-/, /github_pat_/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /-----BEGIN /, /scrypt\$/, /api\.netlify\.com\/build_hooks\//];

/**
 * Returns a list of problems (names only). Empty means the build may continue.
 * @param {Record<string, string | undefined>} env
 * @param {{ fake?: boolean, strict?: boolean, warnings?: string[] }} [opts] warnings collects non-fatal notices
 */
export function checkBuildEnv(env, { fake = false, strict = false, warnings = [] } = {}) {
  const problems = [];
  for (const name of SECRET_NAMES) {
    const v = env[name];
    if (typeof v !== "string" || v === "") continue;
    if (fake && /fake/i.test(v)) continue;
    const msg = `${name} is visible to the build`;
    if (strict) problems.push(`${msg} (set its scope to Functions only)`);
    else warnings.push(`${msg}; the post-build value scan will fail the build if it leaks into dist/ or function code`);
  }
  for (const [name, v] of Object.entries(env)) {
    if (SECRET_NAMES.includes(name) || typeof v !== "string") continue;
    if (/^(PUBLIC_|VITE_|PUBLIC)/.test(name) && SECRET_SHAPES.some((re) => re.test(v))) {
      problems.push(`${name} looks like a secret in a public-prefixed variable`);
    }
    if (/BUILD_HOOK/i.test(name) && v !== "") {
      if (strict) problems.push(`${name} (a build hook URL) is set in the build environment`);
      else warnings.push(`${name} (a build hook URL) is visible to the build; the value scan covers it`);
    }
  }
  // Production builds need the site's address (CSRF allow-list origin, job callbacks). SITE_URL wins if set;
  // otherwise Netlify's built-in URL variable (set automatically on every build) is used.
  const site = [env.SITE_URL, env.URL].find((v) => typeof v === "string" && v.trim() !== "");
  if (env.CONTEXT === "production" && !site) {
    problems.push("SITE_URL is missing in a production build and Netlify's URL is not set (set SITE_URL in the Netlify UI)");
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fake = process.argv.includes("--fake") || process.env.SJ_CI_FAKE_SECRETS === "1";
  const strict = process.argv.includes("--strict") || process.env.SJ_STRICT_BUILD_ENV === "1";
  const warnings = [];
  const problems = checkBuildEnv(process.env, { fake, strict, warnings });
  for (const w of warnings) console.warn(`Build environment guard warning: ${w}`);
  if (problems.length) {
    console.error("Build environment guard failed:");
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(warnings.length ? "Build environment guard: passed with warnings (value scan runs after the build)." : "Build environment guard: no secrets visible to the build.");
}
