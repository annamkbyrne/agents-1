// Edge Function gate for /library/* (clients and owner) and /console/* (owner only).
// In the repo this lives at netlify/edge-functions/gate.ts. Deno runtime: use Netlify.env.get
// and Web Crypto (no node:crypto). Budget: 50 ms CPU, so only verify the signed cookie here;
// functions re-check the session in Blobs.
// Cookie format matches security-expert/examples/session.mjs: "<id>.<base64url HMAC-SHA256(id)>",
// and the gate also reads a short role claim cookie signed the same way: "<role>.<exp>.<mac>".

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signRoleClaim(role, expMs, secret) {
  const payload = `${role}.${expMs}`;
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function readRoleClaim(value, secret, now = Date.now()) {
  if (!value) return null;
  const [role, exp, mac] = value.split(".");
  if (!role || !exp || !mac) return null;
  if (!safeEqual(mac, await hmac(secret, `${role}.${exp}`))) return null;
  if (Number(exp) <= now) return null;
  return role;
}

const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=63072000; includeSubDomains; preload",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy": "default-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

export default async function gate(request, context) {
  const secret = (globalThis.Netlify?.env.get("SESSION_SECRET")) ?? context.env?.SESSION_SECRET;
  const url = new URL(request.url);
  const needOwner = url.pathname.startsWith("/console");
  const role = await readRoleClaim(context.cookies.get("__Host-sj_role"), secret);
  const allowed = needOwner ? role === "owner" : role === "owner" || role === "client";

  if (!allowed) {
    const login = new URL("/login", url);
    login.searchParams.set("next", url.pathname);
    return new Response(null, { status: 302, headers: { location: login.toString(), "cache-control": "no-store", ...SECURITY_HEADERS } });
  }
  const res = await context.next();
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  out.headers.set("cache-control", "private, no-store"); // private pages must not sit in shared caches
  return out;
}

export const config = { path: ["/library/*", "/console/*"] };
