// CSRF check for every state-changing request (threat model R3):
// Origin present and exactly the site origin; Sec-Fetch-Site same-origin when present;
// Content-Type application/json. Functions never send Access-Control-Allow-*.
import type { Env } from "./env.ts";

export function allowedOrigins(req: Request, env: Env): string[] {
  const out = new Set<string>([new URL(req.url).origin]);
  if (env.SITE_URL) out.add(new URL(env.SITE_URL).origin);
  return [...out];
}

function isJsonContentType(value: string | null): boolean {
  if (!value) return false;
  const [type, ...params] = value.split(";").map((s) => s.trim().toLowerCase());
  if (type !== "application/json") return false;
  return params.every((p) => p === "charset=utf-8");
}

export function isSameOriginJsonPost(req: Request, origins: string[]): boolean {
  if (req.method !== "POST") return false;
  const origin = req.headers.get("origin");
  if (!origin || !origins.includes(origin)) return false; // exact match; "null" and trailing "/" fail
  const site = req.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;
  return isJsonContentType(req.headers.get("content-type"));
}
