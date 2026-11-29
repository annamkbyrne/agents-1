// Sessions and cookies (threat model R2, R5). node:crypto here; gate.ts re-implements the role-claim
// check with Web Crypto and MUST verify what signRoleClaim produces (tests/unit/gate-session-interop).
// Reference: knowledge/security-expert/examples/session.mjs, knowledge/netlify-engineer/examples/gate.mjs.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Context } from "@netlify/functions";
import type { Deps } from "./http.ts";

export const SESSION_COOKIE = "__Host-sj_session";
export const ROLE_COOKIE = "__Host-sj_role";
export type Role = "client" | "owner";

export interface SessionRecord { role: Role; clientId?: string; createdAt: number; lastSeen: number; expiresAt: number; idleMs: number; }

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const SESSION_ID = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes, base64url

export function newSessionId(): string {
  return randomBytes(32).toString("base64url");
}

function mac(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

function assertSecret(secret: string): void {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** "<id>.<mac>" */
export function signSessionId(id: string, secret: string): string {
  assertSecret(secret);
  return `${id}.${mac(id, secret)}`;
}

/** Returns the session id when the signature is valid (constant time), else null. */
export function verifySessionCookie(value: string | undefined, secret: string): string | null {
  if (typeof value !== "string" || typeof secret !== "string" || secret.length < 32) return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = value.slice(0, dot);
  if (!SESSION_ID.test(id)) return null; // also rejects role-claim-shaped values
  return safeEqual(value.slice(dot + 1), mac(id, secret)) ? id : null;
}

/** "<role>.<expMs>.<mac>" over "<role>.<expMs>". Same format as gate.ts. */
export function signRoleClaim(role: Role, expMs: number, secret: string): string {
  assertSecret(secret);
  const payload = `${role}.${expMs}`;
  return `${payload}.${mac(payload, secret)}`;
}

/** The claim never outlives the session and is capped: owner 30 min, client 24 h (R5.4). */
export function roleClaimExpiry(rec: SessionRecord, now: number): number {
  return Math.min(rec.expiresAt, now + (rec.role === "owner" ? 30 * MIN : DAY));
}

export function newSessionRecord(role: Role, clientId: string | undefined, now: number): SessionRecord {
  const ttl = role === "owner" ? 12 * HOUR : 30 * DAY; // absolute
  const idleMs = role === "owner" ? 30 * MIN : 7 * DAY;
  const rec: SessionRecord = { role, createdAt: now, lastSeen: now, expiresAt: now + ttl, idleMs };
  if (clientId !== undefined) rec.clientId = clientId;
  return rec;
}

export function isSessionAlive(rec: SessionRecord | null, now: number): boolean {
  return !!rec && typeof rec.expiresAt === "number" && now < rec.expiresAt && now - rec.lastSeen < rec.idleMs;
}

/** Blobs key. The raw id is never stored or logged (R5.2, ST-49). */
export function sessionKey(id: string): string {
  return `sess_${createHash("sha256").update(id).digest("base64url")}`;
}

function cookieBase(name: string, value: string) {
  return { name, value, path: "/", secure: true, httpOnly: true, sameSite: "Strict" as const };
}

/** Sets the role claim cookie (read only by the edge gate). Client: 30 d cookie like the session; owner: browser-session cookie. */
export function setRoleCookie(ctx: Context, rec: SessionRecord, now: number, secret: string): void {
  const value = signRoleClaim(rec.role, roleClaimExpiry(rec, now), secret);
  ctx.cookies.set({ ...cookieBase(ROLE_COOKIE, value), ...(rec.role === "client" ? { maxAge: 30 * 24 * 3600 } : {}) });
}

export function clearAuthCookies(ctx: Context): void {
  for (const name of [SESSION_COOKIE, ROLE_COOKIE]) ctx.cookies.set({ ...cookieBase(name, ""), maxAge: 0 });
}

/** Rotation: the old record (if the request carried a valid cookie) is deleted, then a new id is minted (R5.1). */
export async function createSession(deps: Deps, ctx: Context, role: Role, clientId?: string): Promise<void> {
  const { env, stores, now } = deps;
  const oldId = verifySessionCookie(ctx.cookies.get(SESSION_COOKIE), env.SESSION_SECRET);
  if (oldId) await stores.sessions.delete(sessionKey(oldId));
  const t = now();
  const id = newSessionId();
  const rec = newSessionRecord(role, clientId, t);
  await stores.sessions.setJSON(sessionKey(id), rec);
  ctx.cookies.set({ ...cookieBase(SESSION_COOKIE, signSessionId(id, env.SESSION_SECRET)), ...(role === "client" ? { maxAge: 30 * 24 * 3600 } : {}) });
  setRoleCookie(ctx, rec, t, env.SESSION_SECRET);
}

/** Deletes the Blobs record (if the cookie verifies) and clears both cookies. */
export async function destroySession(deps: Deps, ctx: Context): Promise<void> {
  const id = verifySessionCookie(ctx.cookies.get(SESSION_COOKIE), deps.env.SESSION_SECRET);
  if (id) await deps.stores.sessions.delete(sessionKey(id));
  clearAuthCookies(ctx);
}
