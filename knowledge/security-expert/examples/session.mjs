// Signed session cookie, following the OWASP Session Management Cheat Sheet:
// >= 64 bits of entropy (we use 256), HttpOnly, Secure, SameSite=Strict, no Domain,
// new id at every login, server-side invalidation on logout (the store delete).
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";

export const COOKIE_NAME = "__Host-sj_session"; // __Host- prefix: requires Secure, Path=/, no Domain

export function newSessionId() {
  return randomBytes(32).toString("base64url");
}

function mac(id, secret) {
  return createHmac("sha256", secret).update(id).digest("base64url");
}

export function signSession(id, secret) {
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return `${id}.${mac(id, secret)}`;
}

/** Returns the session id if the signature is valid, else null. Constant-time compare. */
export function verifySession(cookieValue, secret) {
  if (typeof cookieValue !== "string") return null;
  const dot = cookieValue.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = cookieValue.slice(0, dot);
  const given = Buffer.from(cookieValue.slice(dot + 1));
  const expected = Buffer.from(mac(id, secret));
  if (given.length !== expected.length) return null;
  return timingSafeEqual(given, expected) ? id : null;
}

export function sessionCookieHeader(value, { maxAgeSeconds } = {}) {
  const parts = [`${COOKIE_NAME}=${value}`, "Path=/", "HttpOnly", "Secure", "SameSite=Strict"];
  if (maxAgeSeconds) parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join("; ");
}

/** Session record stored in Netlify Blobs (store "sessions", strong consistency). */
export function newSessionRecord(role, { now = Date.now() } = {}) {
  const ttl = role === "owner" ? 12 * 3600_000 : 30 * 24 * 3600_000; // absolute timeout
  const idle = role === "owner" ? 30 * 60_000 : 7 * 24 * 3600_000;   // idle timeout
  return { role, createdAt: now, lastSeen: now, expiresAt: now + ttl, idleMs: idle };
}

export function isSessionAlive(rec, { now = Date.now() } = {}) {
  return !!rec && now < rec.expiresAt && now - rec.lastSeen < rec.idleMs;
}

/** CSRF check for state-changing requests (OWASP CSRF cheat sheet: Origin + Fetch Metadata + JSON). */
export function isSameOriginPost(request, siteOrigin) {
  if (request.method !== "POST") return false;
  if (request.headers.get("origin") !== siteOrigin) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  return (request.headers.get("content-type") || "").startsWith("application/json");
}
