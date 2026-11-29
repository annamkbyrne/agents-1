// Edge Function gate for /library (clients and owner) and /console (owner only).
// Deno runtime: Netlify.env.get and Web Crypto only; imports nothing from netlify/functions/_lib.
// Budget: 50 ms CPU per request, so this only verifies the signed role claim. Functions re-check Blobs.
// Claim "<role>.<expMs>.<base64url HMAC-SHA256(secret, "<role>.<expMs>")>", issued by session.ts
// (owner 30 min, client 24 h, never past the session). Fails closed. Threat model R5, R6, R7, ST-05, ST-53.
// Docs: https://docs.netlify.com/build/edge-functions/api/ ; env: Netlify.env.get
import type { Config, Context } from "@netlify/edge-functions";

export const ROLE_COOKIE = "__Host-sj_role";

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer): string => {
  let bin = "";
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type GateRole = "client" | "owner";

export async function signRoleClaim(role: GateRole, expMs: number, secret: string): Promise<string> {
  const payload = `${role}.${expMs}`;
  return `${payload}.${await hmac(secret, payload)}`;
}

/** Role if the claim is well formed, correctly signed and not expired; else null. */
export async function readRoleClaim(value: string | undefined, secret: string, now = Date.now()): Promise<GateRole | null> {
  if (!value || !secret) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [role, exp, mac] = parts as [string, string, string];
  if (role !== "client" && role !== "owner") return null;
  if (!/^\d{1,16}$/.test(exp)) return null;
  if (!safeEqual(mac, await hmac(secret, `${role}.${exp}`))) return null;
  if (Number(exp) <= now) return null;
  return role;
}

// The full R6 set; keep identical to the "/*" block in netlify.toml (a unit test compares them).
export const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "cross-origin-opener-policy": "same-origin",
};

function decodedPath(pathname: string): string {
  let p: string;
  try { p = decodeURIComponent(pathname); } catch { p = pathname; }
  return p.toLowerCase().replace(/\\/g, "/").replace(/\/{2,}/g, "/");
}

/** Gated if the normalised (decoded, lowercased) path starts with /library or /console. */
export function isGatedPath(pathname: string): boolean {
  return /^\/(library|console)/.test(decodedPath(pathname));
}

/**
 * The gate is OFF unless the environment variable SJ_GATE is "on". Off by default because the owner
 * protects the site with their own auth (Supabase + Google); with the gate off every page is public.
 * Server functions still check sessions themselves (requireRole), so the Agent Console API stays closed.
 */
export function gateEnabled(): boolean {
  const env = (globalThis as { Netlify?: { env: { get(k: string): string | undefined } } }).Netlify?.env;
  return env?.get("SJ_GATE")?.trim().toLowerCase() === "on";
}

export default async function gate(request: Request, context: Context): Promise<Response> {
  if (!gateEnabled()) return context.next(); // public site: no redirects, no cookie checks
  const url = new URL(request.url);
  // M3: Netlify's path matching case-sensitivity could not be confirmed from the docs (offline), so the
  // function is declared on "/*" and decides itself. Public paths go straight to context.next() (no crypto, no header work).
  if (!isGatedPath(url.pathname)) return context.next();
  const path = decodedPath(url.pathname);
  // Anything that is not clearly /library needs the owner (fail closed on odd casing or encoding).
  const needOwner = !/^\/library(\/|$)/.test(path);
  const secret = (globalThis as { Netlify?: { env: { get(k: string): string | undefined } } }).Netlify?.env.get("SESSION_SECRET");
  const role = secret && secret.length >= 32 ? await readRoleClaim(context.cookies.get(ROLE_COOKIE), secret) : null;
  const allowed = needOwner ? role === "owner" : role === "owner" || role === "client";

  if (!allowed) {
    const login = new URL(needOwner ? "/login/owner" : "/login", url);
    login.searchParams.set("next", url.pathname + url.search);
    return new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, location: login.toString(), "cache-control": "no-store" } });
  }
  const res = await context.next();
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  out.headers.set("cache-control", "private, no-store"); // private pages must not sit in shared caches
  out.headers.append("vary", "Cookie");
  return out;
}

export const config: Config = { path: "/*" };
