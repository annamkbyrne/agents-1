// The only file that reads process.env. Values are never logged or put in errors.
// Docs: https://docs.netlify.com/build/functions/environment-variables/ (scope must include Functions;
// variables declared in netlify.toml are not available to functions).

export interface Env {
  ANTHROPIC_API_KEY?: string;
  GITHUB_TOKEN?: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  SESSION_SECRET: string;
  OWNER_PASSWORD_HASH?: string;
  CLIENT_ACCESS_CODES_HASH: Record<string, string>;
  AGENT_DAILY_TOKEN_BUDGET: number;
  SITE_URL?: string;
}

export const DEFAULT_TOKEN_BUDGET = 200_000;
const CLIENT_ID = /^[a-z0-9-]{2,32}$/;

function nonEmpty(v: string | undefined): string | undefined {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
}

/** { clientId: hash }. Anything malformed is dropped, so a bad value fails closed (nobody can log in). */
function parseClientHashes(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  if (!nonEmpty(raw)) return out;
  try {
    const parsed: unknown = JSON.parse(raw as string);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [id, hash] of Object.entries(parsed)) {
        if (CLIENT_ID.test(id) && typeof hash === "string" && hash.startsWith("scrypt$")) out[id] = hash;
      }
    }
  } catch {
    // Deliberately silent: never echo the value.
  }
  return out;
}

/** Throws if SESSION_SECRET is shorter than 32 characters. Never logs values. */
export function readEnv(source: Record<string, string | undefined> = process.env): Env {
  const secret = source.SESSION_SECRET;
  if (typeof secret !== "string" || secret.length < 32) {
    throw new Error("SESSION_SECRET is missing or shorter than 32 characters");
  }
  const budget = Number.parseInt(source.AGENT_DAILY_TOKEN_BUDGET ?? "", 10);
  let siteUrl: string | undefined;
  // SITE_URL wins. Fallback: Netlify's read-only URL (the site's main production address, set by the platform,
  // never taken from a request). Set SITE_URL explicitly when a custom domain is added.
  const rawSite = nonEmpty(source.SITE_URL) ?? nonEmpty(source.URL);
  if (rawSite) {
    try {
      const u = new URL(rawSite);
      if (u.protocol === "https:" || u.hostname === "localhost") siteUrl = u.origin;
    } catch {
      siteUrl = undefined;
    }
  }
  return {
    ANTHROPIC_API_KEY: nonEmpty(source.ANTHROPIC_API_KEY),
    GITHUB_TOKEN: nonEmpty(source.GITHUB_TOKEN),
    GITHUB_REPO: nonEmpty(source.GITHUB_REPO) ?? "annamkbyrne/agents-1",
    GITHUB_BRANCH: nonEmpty(source.GITHUB_BRANCH) ?? "main",
    SESSION_SECRET: secret,
    OWNER_PASSWORD_HASH: nonEmpty(source.OWNER_PASSWORD_HASH),
    CLIENT_ACCESS_CODES_HASH: parseClientHashes(source.CLIENT_ACCESS_CODES_HASH),
    AGENT_DAILY_TOKEN_BUDGET: Number.isFinite(budget) && budget > 0 ? budget : DEFAULT_TOKEN_BUDGET,
    SITE_URL: siteUrl,
  };
}
