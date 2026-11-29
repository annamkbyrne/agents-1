// Secrets, login lockout and the role check used by every function (threat model R2, R4).
// scrypt N=2^14 r=8 p=5 per the OWASP Password Storage Cheat Sheet; port of
// knowledge/security-expert/examples/password-hash.mjs.
import { scrypt as scryptCb, randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Context } from "@netlify/functions";
import type { Env } from "./env.ts";
import type { Deps } from "./http.ts";
import { apiError } from "./http.ts";
import { sessionKey, verifySessionCookie, isSessionAlive, setRoleCookie, clearAuthCookies, SESSION_COOKIE, type Role, type SessionRecord } from "./session.ts";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, keylen: number, opts: object) => Promise<Buffer>;
const PARAMS = { N: 2 ** 14, r: 8, p: 5 };
const KEYLEN = 32;
const MAXMEM = 64 * 1024 * 1024;

/** Test hook: number of scrypt derivations run (proves "no scrypt while locked", "exactly one per attempt"). */
export const authStats = { scryptCalls: 0 };

async function derive(plain: string, salt: Buffer, keylen: number, N: number, r: number, p: number): Promise<Buffer> {
  authStats.scryptCalls++;
  return scrypt(plain.normalize("NFKC"), salt, keylen, { N, r, p, maxmem: MAXMEM });
}

/** "scrypt$16384$8$5$<salt>$<hash>" (base64url). */
export async function hashSecret(plain: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(plain, salt, KEYLEN, PARAMS.N, PARAMS.r, PARAMS.p);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64url"), hash.toString("base64url")].join("$");
}

export async function verifySecret(plain: string, stored: string): Promise<boolean> {
  const [alg, N, r, p, saltB64, hashB64] = String(stored).split("$");
  if (alg !== "scrypt" || !saltB64 || !hashB64) return false;
  const n = Number(N), rr = Number(r), pp = Number(p);
  if (![n, rr, pp].every(Number.isInteger) || n < 2 ** 12 || n > 2 ** 16 || (n & (n - 1)) !== 0 || rr < 1 || rr > 16 || pp < 1 || pp > 8) return false;
  const expected = Buffer.from(hashB64, "base64url");
  if (expected.length < 16 || expected.length > 64) return false;
  try {
    const actual = await derive(plain, Buffer.from(saltB64, "base64url"), expected.length, n, rr, pp);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// A well-formed hash of a random value nobody knows. Used so unknown ids cost one scrypt, like known ones.
const DUMMY_HASH = `scrypt$16384$8$5$${Buffer.alloc(16, 7).toString("base64url")}$${Buffer.alloc(32, 9).toString("base64url")}`;

export async function verifyOwnerPassword(password: string, env: Env): Promise<boolean> {
  return verifySecret(password, env.OWNER_PASSWORD_HASH ?? DUMMY_HASH).then((ok) => ok && !!env.OWNER_PASSWORD_HASH);
}

/** Code shape: "<clientId>.<secret>" (ADR 0002); "<clientId>-<secret>" is accepted too. The secret has no "." or "-". */
export function parseClientCode(code: string): { clientId: string; secret: string } | null {
  const i = Math.max(code.lastIndexOf("."), code.lastIndexOf("-"));
  if (i < 2) return null;
  const clientId = code.slice(0, i);
  const secret = code.slice(i + 1);
  if (!/^[a-z0-9-]{2,32}$/.test(clientId) || secret.length < 1) return null;
  return { clientId, secret };
}

export async function verifyClientCode(code: string, env: Env): Promise<{ ok: true; clientId: string } | { ok: false }> {
  const parsed = parseClientCode(code);
  const stored = parsed && Object.hasOwn(env.CLIENT_ACCESS_CODES_HASH, parsed.clientId) ? env.CLIENT_ACCESS_CODES_HASH[parsed.clientId] : undefined;
  // Always exactly one scrypt, whatever the failure (R4.4).
  const ok = await verifySecret(code, stored ?? DUMMY_HASH);
  return ok && parsed && stored ? { ok: true, clientId: parsed.clientId } : { ok: false };
}

// ---- role check -------------------------------------------------------------------------------

const LAST_SEEN_EVERY_MS = 60_000;

/**
 * Order: verify cookie HMAC, load the Blobs record, check it is alive, check a client is still on the list,
 * then the role (401 vs 403). The role comes from the record, never from __Host-sj_role (R2.3).
 * Refreshes lastSeen at most once a minute, and re-issues the role claim for the owner.
 */
export async function requireRole(req: Request, ctx: Context, deps: Deps, roles: Role[]):
  Promise<{ ok: true; sessionId: string; session: SessionRecord } | { ok: false; response: Response }> {
  const requestId = ctx.requestId;
  const deny = (clear: boolean) => {
    if (clear) clearAuthCookies(ctx);
    return { ok: false as const, response: apiError(401, "unauthorized", "Please sign in.", { requestId }) };
  };
  void req; // the session comes from ctx.cookies; the request is part of the contract for callers' symmetry
  const presented = ctx.cookies.get(SESSION_COOKIE);
  const id = verifySessionCookie(presented, deps.env.SESSION_SECRET);
  if (!id) return deny(!!presented);

  const key = sessionKey(id);
  const found = await deps.stores.sessions.getWithMetadata(key, { type: "json" });
  const rec = (found?.data ?? null) as SessionRecord | null;
  const now = deps.now();
  if (!found || !isSessionAlive(rec, now) || (rec!.role !== "client" && rec!.role !== "owner")) return deny(true);
  const session = rec!;
  if (session.role === "client" && (!session.clientId || !Object.hasOwn(deps.env.CLIENT_ACCESS_CODES_HASH, session.clientId))) return deny(true);
  if (!roles.includes(session.role)) {
    return { ok: false, response: apiError(403, "forbidden", "You don't have access to that.", { requestId }) };
  }

  if (now - session.lastSeen >= LAST_SEEN_EVERY_MS) {
    // Compare-and-swap so a concurrent logout is never undone by this write.
    const updated = { ...session, lastSeen: now };
    await deps.stores.sessions.setJSON(key, updated, { onlyIfMatch: found.etag }).catch(() => undefined);
  }
  if (session.role === "owner") setRoleCookie(ctx, session, now, deps.env.SESSION_SECRET);
  return { ok: true, sessionId: id, session };
}

// ---- login lockout (R4) ------------------------------------------------------------------------

export const LOCK_WINDOW_MS = 15 * 60_000;
export const LOCK_THRESHOLD = 5;
const MAX_TRACKED = 50;

interface LoginRecord { failures: number[]; lockedUntil?: number }

/**
 * /64 prefix for IPv6 so one host can't rotate through its range; IPv4 as is.
 * IPv4-mapped / embedded IPv4 (e.g. "::ffff:203.0.113.7") is keyed by the IPv4 address: taking the
 * first four groups would put every such client in one shared "0000:0000:0000:0000" bucket, so one
 * attacker could lock out all of them, the owner included (Ward, T13 review).
 */
export function ipKey(ip: string | undefined): string {
  const v = (ip ?? "unknown").trim().toLowerCase().replace(/%.*$/, ""); // drop an IPv6 zone id
  if (!v.includes(":")) return v;
  const v4 = /^(?:0{0,4}:){0,5}(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(v.replace(/^::/, "0:"));
  if (v4) return v4[1]!;
  const [head, tail = ""] = v.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const groups = v.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return groups.slice(0, 4).map((g) => g.padStart(4, "0")).join(":");
}

function loginKey(deps: Deps, ip: string | undefined): string {
  const h = createHmac("sha256", deps.env.SESSION_SECRET).update(`ip:${ipKey(ip)}`).digest("base64url").slice(0, 22);
  return `login:${h}`;
}

/** Seconds left on the lock, or 0. Reads only; never runs scrypt. */
export async function loginLockRemaining(deps: Deps, ip: string | undefined): Promise<number> {
  const rec = (await deps.stores.ratelimits.get(loginKey(deps, ip), { type: "json" })) as LoginRecord | null;
  const left = (rec?.lockedUntil ?? 0) - deps.now();
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

export async function isLoginLocked(deps: Deps, ip: string): Promise<boolean> {
  return (await loginLockRemaining(deps, ip)) > 0;
}

/** CAS update (onlyIfMatch) so parallel failures are all counted. The 5th failure in 15 min sets lockedUntil. */
export async function recordLoginFailure(deps: Deps, ip: string): Promise<void> {
  const kv = deps.stores.ratelimits;
  const key = loginKey(deps, ip);
  for (let attempt = 0; attempt < 25; attempt++) {
    const cur = await kv.getWithMetadata(key, { type: "json" });
    const now = deps.now();
    const prev = (cur?.data ?? { failures: [] }) as LoginRecord;
    const failures = [...prev.failures.filter((t) => now - t < LOCK_WINDOW_MS), now].slice(-MAX_TRACKED);
    const next: LoginRecord = { failures };
    if (prev.lockedUntil) next.lockedUntil = prev.lockedUntil;
    if (failures.length >= LOCK_THRESHOLD && !(next.lockedUntil && next.lockedUntil > now)) next.lockedUntil = now + LOCK_WINDOW_MS;
    const res = await kv.setJSON(key, next, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (res.modified) return;
  }
  throw new Error("login counter: update conflict, retries exhausted");
}

/** NOT called on successful login (R4.2): a valid client code must not reset owner-password guessing. Kept for admin use and tests. */
export async function clearLoginFailures(deps: Deps, ip: string): Promise<void> {
  await deps.stores.ratelimits.delete(loginKey(deps, ip));
}
