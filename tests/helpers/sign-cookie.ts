// TEST-ONLY signer for e2e against `netlify dev` or a preview with the TEST SESSION_SECRET.
// Mints the Edge gate's role claim "<role>.<expMs>.<base64url HMAC-SHA256(secret, "<role>.<expMs>")>",
// the format in knowledge/netlify-engineer/examples/gate.mjs. It cannot mint a Blobs session, so
// it passes the gate but not the Functions (those need a real login). Not shipped; never used on production.
import { createHmac } from "node:crypto";
import { FAKE_SESSION_SECRET } from "./env.ts";

export type Role = "client" | "owner";
export const ROLE_COOKIE = "__Host-sj_role";
export const SESSION_COOKIE = "__Host-sj_session";

export function signRoleClaim(role: Role, expMs: number, secret: string = FAKE_SESSION_SECRET): string {
  const payload = `${role}.${expMs}`;
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

/** "<id>.<base64url HMAC-SHA256(id)>", as security-expert/examples/session.mjs. */
export function signSessionId(id: string, secret: string = FAKE_SESSION_SECRET): string {
  return `${id}.${createHmac("sha256", secret).update(id).digest("base64url")}`;
}

/** Playwright cookie for context.addCookies(). __Host- cookies must be Secure, Path=/ and have no Domain. */
export function roleCookieFor(baseURL: string, role: Role, opts: { secret?: string; expMs?: number } = {}) {
  const u = new URL(baseURL);
  return {
    name: ROLE_COOKIE,
    value: signRoleClaim(role, opts.expMs ?? Date.now() + 10 * 60_000, opts.secret),
    url: u.origin,
    httpOnly: true,
    secure: true,
    sameSite: "Strict" as const,
  };
}
