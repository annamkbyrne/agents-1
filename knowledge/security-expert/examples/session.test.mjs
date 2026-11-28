import { test } from "node:test";
import assert from "node:assert/strict";
import { newSessionId, signSession, verifySession, sessionCookieHeader, newSessionRecord, isSessionAlive, isSameOriginPost } from "./session.mjs";

const SECRET = "test-secret-that-is-at-least-32-chars-long!!";

test("session ids have 256 bits and are unique", () => {
  const a = newSessionId(), b = newSessionId();
  assert.notEqual(a, b);
  assert.equal(Buffer.from(a, "base64url").length, 32);
});

test("sign and verify round-trip; tampering fails", () => {
  const id = newSessionId();
  const cookie = signSession(id, SECRET);
  assert.equal(verifySession(cookie, SECRET), id);
  assert.equal(verifySession(cookie, SECRET + "x"), null);
  assert.equal(verifySession(cookie.slice(0, -1) + (cookie.endsWith("A") ? "B" : "A"), SECRET), null);
  assert.equal(verifySession("x" + cookie, SECRET), null);
  assert.equal(verifySession("nodot", SECRET), null);
  assert.throws(() => signSession(id, "short"));
});

test("cookie has the OWASP attributes and no Domain", () => {
  const h = sessionCookieHeader("v");
  for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) assert.ok(h.includes(attr), attr);
  assert.ok(!/domain=/i.test(h));
});

test("idle and absolute timeouts", () => {
  const t0 = 1_000_000;
  const owner = newSessionRecord("owner", { now: t0 });
  assert.equal(isSessionAlive(owner, { now: t0 + 29 * 60_000 }), true);
  assert.equal(isSessionAlive(owner, { now: t0 + 31 * 60_000 }), false); // idle
  assert.equal(isSessionAlive({ ...owner, lastSeen: t0 + 12 * 3600_000 - 1 }, { now: t0 + 12 * 3600_000 }), false); // absolute
});

test("CSRF: only same-origin JSON POSTs pass", () => {
  const ok = new Request("https://sj.example/api/proposals/1/approve", {
    method: "POST", headers: { origin: "https://sj.example", "sec-fetch-site": "same-origin", "content-type": "application/json" },
  });
  assert.equal(isSameOriginPost(ok, "https://sj.example"), true);
  const evil = new Request("https://sj.example/api/x", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" } });
  assert.equal(isSameOriginPost(evil, "https://sj.example"), false);
  const form = new Request("https://sj.example/api/x", { method: "POST", headers: { origin: "https://sj.example", "content-type": "application/x-www-form-urlencoded" } });
  assert.equal(isSameOriginPost(form, "https://sj.example"), false);
  const cross = new Request("https://sj.example/api/x", { method: "POST", headers: { origin: "https://sj.example", "sec-fetch-site": "cross-site", "content-type": "application/json" } });
  assert.equal(isSameOriginPost(cross, "https://sj.example"), false);
});
