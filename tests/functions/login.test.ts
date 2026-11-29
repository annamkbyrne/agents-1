// ST-14..ST-19, ST-48, ST-49: login, lockout, access codes, rotation. Under test: login.mts, _lib/auth.ts, _lib/session.ts
import { describe, expect, test, vi, afterEach } from "vitest";
import { makeHandler as loginHandler, config as loginConfig } from "../../netlify/functions/login.mts";
import { makeHandler as sessionHandler } from "../../netlify/functions/session.mts";
import { authStats, recordLoginFailure, isLoginLocked, clearLoginFailures } from "../../netlify/functions/_lib/auth.ts";
import { sessionKey, verifySessionCookie, ROLE_COOKIE, SESSION_COOKIE } from "../../netlify/functions/_lib/session.ts";
import { readRoleClaim } from "../../netlify/edge-functions/gate.ts";
import { Browser, clientLogin, get, jsonPost, makeWorld } from "../helpers/auth-harness.ts";
import { FAKE_SESSION_SECRET, TEST_CLIENT_CODE, TEST_OWNER_PASSWORD } from "../helpers/env.ts";

afterEach(() => vi.restoreAllMocks());

const bad = (role: "owner" | "client" = "owner") => role === "owner" ? { role, password: "wrong-password" } : { role, code: "acme-WRONGWRONGWRONGWRONG" };

async function setup() {
  const w = await makeWorld();
  return { w, login: loginHandler(w.deps), session: sessionHandler(w.deps) };
}

describe("login success, cookies and storage", () => {
  test("owner: 200, two hardened cookies, claim verifies at the edge, record in Blobs", async () => {
    const { w, login } = await setup();
    const b = new Browser();
    const { res, ctx } = await b.run(login, jsonPost("/api/login", { role: "owner", password: TEST_OWNER_PASSWORD }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, role: "owner", requestId: "req-test-0001" });
    expect(ctx.setCalls).toHaveLength(2);
    const [sess, role] = ctx.setCalls;
    for (const c of [sess!, role!]) {
      expect(c).toMatchObject({ path: "/", secure: true, httpOnly: true, sameSite: "Strict" });
      expect(c.domain).toBeUndefined();
    }
    expect(sess!.name).toBe(SESSION_COOKIE);
    expect(sess!.maxAge).toBeUndefined(); // owner: browser-session cookie
    expect(role!.name).toBe(ROLE_COOKIE);
    expect(await readRoleClaim(role!.value, FAKE_SESSION_SECRET, w.clock.t)).toBe("owner");
    const claimExp = Number(role!.value.split(".")[1]);
    expect(claimExp).toBe(w.clock.t + 30 * 60_000);
    const id = verifySessionCookie(sess!.value, FAKE_SESSION_SECRET)!;
    expect(w.stores.sessions.dump()[sessionKey(id)]).toMatchObject({ role: "owner", expiresAt: w.clock.t + 12 * 3600_000, idleMs: 30 * 60_000 });
  });

  test("client: 30-day cookie, claim capped at 24 h, clientId stored", async () => {
    const { w, login } = await setup();
    const b = await clientLogin(w, login);
    const claim = b.jar[ROLE_COOKIE]!;
    expect(await readRoleClaim(claim, FAKE_SESSION_SECRET, w.clock.t)).toBe("client");
    expect(Number(claim.split(".")[1])).toBe(w.clock.t + 24 * 3600_000);
    const id = verifySessionCookie(b.jar[SESSION_COOKIE], FAKE_SESSION_SECRET)!;
    expect(w.stores.sessions.dump()[sessionKey(id)]).toMatchObject({ role: "client", clientId: "acme", idleMs: 7 * 86400_000 });
  });

  test("client code with a dash separator also works; session cookie has Max-Age 30 d", async () => {
    const { login } = await setup();
    const { ctx, res } = await new Browser().run(login, jsonPost("/api/login", { role: "client", code: TEST_CLIENT_CODE }));
    expect(res.status).toBe(200);
    expect(ctx.setCalls[0]!.maxAge).toBe(2592000);
  });

  test("ST-49: raw session id is never a Blobs key or value", async () => {
    const { w, login } = await setup();
    const b = await clientLogin(w, login);
    const id = verifySessionCookie(b.jar[SESSION_COOKIE], FAKE_SESSION_SECRET)!;
    const dump = JSON.stringify(w.stores.sessions.dump());
    expect(dump).not.toContain(id);
    expect(w.stores.sessions.keys().every((k) => /^sess_[A-Za-z0-9_-]{43}$/.test(k))).toBe(true);
  });

  test("ST-08: login again in the same jar rotates the id and deletes the old record", async () => {
    const { w, login, session } = await setup();
    const b = await clientLogin(w, login);
    const oldCookie = b.jar[SESSION_COOKIE]!;
    const oldId = verifySessionCookie(oldCookie, FAKE_SESSION_SECRET)!;
    await b.run(login, jsonPost("/api/login", { role: "owner", password: TEST_OWNER_PASSWORD }));
    const newId = verifySessionCookie(b.jar[SESSION_COOKIE], FAKE_SESSION_SECRET)!;
    expect(newId).not.toBe(oldId);
    expect(w.stores.sessions.keys()).not.toContain(sessionKey(oldId));
    const stale = new Browser(); stale.jar[SESSION_COOKIE] = oldCookie;
    expect((await stale.run(session, get("/api/session"))).res.status).toBe(401);
  });

  test("the server login response carries no next field (the client validates ?next itself)", async () => {
    const { login } = await setup();
    const { res } = await new Browser().run(login, jsonPost("/api/login", { role: "owner", password: TEST_OWNER_PASSWORD }));
    expect(Object.keys(await res.json()).sort()).toEqual(["ok", "requestId", "role"]);
  });

  test("config: rule 1 shape, custom path, POST only", () => {
    expect(loginConfig.rateLimit).toEqual({ windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] });
    expect(loginConfig).toMatchObject({ path: "/api/login", method: "POST" });
  });
});

describe("failures and lockout", () => {
  test("wrong owner password: 401 invalid_login, generic message, no cookies", async () => {
    const { login } = await setup();
    const { res, ctx } = await new Browser().run(login, jsonPost("/api/login", bad()));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "invalid_login", message: "That didn't match." }, requestId: "req-test-0001" });
    expect(ctx.setCalls).toHaveLength(0);
  });

  test("ST-18: unknown id, wrong secret, malformed code give identical 401s and exactly one scrypt each", async () => {
    const { login } = await setup();
    const bodies: string[] = [];
    for (const code of ["nobody-ABCDEFGHIJKLMNOPQRST", "acme-WRONGWRONGWRONGWRONG", "nodelimiter"]) {
      const before = authStats.scryptCalls;
      const { res } = await new Browser(`198.51.100.${bodies.length + 1}`).run(login, jsonPost("/api/login", { role: "client", code }));
      expect(res.status).toBe(401);
      expect(authStats.scryptCalls - before).toBe(1);
      bodies.push(await res.text());
    }
    expect(new Set(bodies).size).toBe(1);
  });

  test("ST-14: 5 wrong passwords, then the correct one gets 429 with retry-after ~900 and no scrypt", async () => {
    const { login } = await setup();
    const b = new Browser();
    for (let i = 0; i < 5; i++) expect((await b.run(login, jsonPost("/api/login", bad()))).res.status).toBe(401);
    const before = authStats.scryptCalls;
    const { res, ctx } = await b.run(login, jsonPost("/api/login", { role: "owner", password: TEST_OWNER_PASSWORD }));
    expect(res.status).toBe(429);
    expect((await res.json()).error.code).toBe("locked");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(890);
    expect(Number(res.headers.get("retry-after"))).toBeLessThanOrEqual(900);
    expect(authStats.scryptCalls).toBe(before);
    expect(ctx.setCalls).toHaveLength(0);
  });

  test("ST-15: a successful client login does not reset the count", async () => {
    const { login } = await setup();
    const b = new Browser();
    for (let i = 0; i < 4; i++) await b.run(login, jsonPost("/api/login", bad()));
    expect((await b.run(login, jsonPost("/api/login", { role: "client", code: TEST_CLIENT_CODE }))).res.status).toBe(200);
    expect((await b.run(login, jsonPost("/api/login", bad()))).res.status).toBe(401); // 5th failure
    expect((await b.run(login, jsonPost("/api/login", { role: "client", code: TEST_CLIENT_CODE }))).res.status).toBe(429);
  });

  test("ST-16: lock expires after 15 min + 1 s", async () => {
    const { w, login } = await setup();
    const b = new Browser();
    for (let i = 0; i < 5; i++) await b.run(login, jsonPost("/api/login", bad()));
    w.clock.t += 15 * 60_000 - 1000;
    expect((await b.run(login, jsonPost("/api/login", { role: "owner", password: TEST_OWNER_PASSWORD }))).res.status).toBe(429);
    w.clock.t += 2000;
    expect((await b.run(login, jsonPost("/api/login", { role: "owner", password: TEST_OWNER_PASSWORD }))).res.status).toBe(200);
  });

  test("ST-17: 10 parallel failures are all counted despite CAS conflicts; the 11th is locked without scrypt", async () => {
    const { w, login } = await setup();
    const b = new Browser();
    await Promise.all(Array.from({ length: 10 }, () => b.run(login, jsonPost("/api/login", bad()))));
    const [key] = w.stores.ratelimits.keys();
    const rec = w.stores.ratelimits.dump()[key!] as { failures: number[]; lockedUntil?: number };
    expect(rec.failures).toHaveLength(10);
    expect(rec.lockedUntil).toBeGreaterThan(w.clock.t);
    const before = authStats.scryptCalls;
    expect((await b.run(login, jsonPost("/api/login", bad()))).res.status).toBe(429);
    expect(authStats.scryptCalls).toBe(before);
  });

  test("recordLoginFailure: parallel writers hit CAS conflicts and still count every failure", async () => {
    const w = await makeWorld();
    await Promise.all(Array.from({ length: 10 }, () => recordLoginFailure(w.deps, "198.51.100.77")));
    const [key] = w.stores.ratelimits.keys();
    expect((w.stores.ratelimits.dump()[key!] as { failures: number[] }).failures).toHaveLength(10);
    expect(w.stores.ratelimits.conflicts).toBeGreaterThan(0);
    expect(await isLoginLocked(w.deps, "198.51.100.77")).toBe(true);
    await clearLoginFailures(w.deps, "198.51.100.77");
    expect(await isLoginLocked(w.deps, "198.51.100.77")).toBe(false);
  });

  test("lock is per IP, and the key holds no raw IP; IPv6 shares a /64", async () => {
    const { w, login } = await setup();
    for (let i = 0; i < 5; i++) await new Browser("2001:db8:1:2::1").run(login, jsonPost("/api/login", bad()));
    expect((await new Browser("2001:db8:1:2:ffff::9").run(login, jsonPost("/api/login", bad()))).res.status).toBe(429);
    expect((await new Browser("2001:db8:1:3::1").run(login, jsonPost("/api/login", bad()))).res.status).toBe(401);
    expect(w.stores.ratelimits.keys().every((k) => /^login:[A-Za-z0-9_-]{22}$/.test(k))).toBe(true);
  });

  test("ST-19: bad bodies give 400 and no scrypt", async () => {
    const { login } = await setup();
    const bodies: unknown[] = [
      { role: "owner", password: "x".repeat(201) }, { role: "owner", password: 12345 }, { role: "owner", password: "pw-pw-pw-pw", extra: 1 },
      { role: "client", password: "x" }, { password: "x" }, "{not json", "", { role: "owner", password: "" },
    ];
    for (const body of bodies) {
      const before = authStats.scryptCalls;
      const { res } = await new Browser().run(login, jsonPost("/api/login", body));
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await res.json()).error.code).toBe("bad_request");
      expect(authStats.scryptCalls).toBe(before);
    }
  });

  test("GET is refused", async () => {
    const { login } = await setup();
    expect((await new Browser().run(login, get("/api/login"))).res.status).toBe(405);
  });
});

describe("ST-42: logs hold no credentials", () => {
  test("success, failure and lockout", async () => {
    const { w, login } = await setup();
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const b = new Browser();
    await b.run(login, jsonPost("/api/login", { role: "client", code: TEST_CLIENT_CODE }));
    for (let i = 0; i < 6; i++) await b.run(login, jsonPost("/api/login", bad()));
    const out = [...spy.mock.calls, ...err.mock.calls].flat().join("\n");
    expect(out.length).toBeGreaterThan(0);
    for (const secret of [TEST_CLIENT_CODE, TEST_OWNER_PASSWORD, "wrong-password", FAKE_SESSION_SECRET, b.jar[SESSION_COOKIE] ?? "", "acme", "203.0.113.7", "scrypt$"]) {
      expect(out).not.toContain(secret);
    }
    expect(w.stores.sessions.keys().length).toBeGreaterThan(0);
  });
});
