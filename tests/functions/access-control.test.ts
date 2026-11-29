// ST-03, ST-04, ST-07 (download), ST-08, ST-09, ST-05. Under test: session.mts, logout.mts, download.mts, _lib/auth.ts requireRole,
// _lib/session.ts, netlify/edge-functions/gate.ts. Console routes: ST-01, ST-02, ST-03, ST-04 and the ST-07 background part live in console-access.test.ts.
import { describe, expect, test } from "vitest";
import type { Context } from "@netlify/functions";
import { makeHandler as login } from "../../netlify/functions/login.mts";
import { makeHandler as session } from "../../netlify/functions/session.mts";
import { makeHandler as logout } from "../../netlify/functions/logout.mts";
import { makeHandler as download } from "../../netlify/functions/download.mts";
import { requireRole } from "../../netlify/functions/_lib/auth.ts";
import { ROLE_COOKIE, SESSION_COOKIE, sessionKey, signRoleClaim, signSessionId, verifySessionCookie } from "../../netlify/functions/_lib/session.ts";
import gate, { readRoleClaim, signRoleClaim as gateSign, config as gateConfig } from "../../netlify/edge-functions/gate.ts";
import { Browser, clientLogin, get, jsonPost, makeWorld, ownerLogin } from "../helpers/auth-harness.ts";
import { fakeContext } from "../helpers/fake-context.ts";
import { FAKE_SESSION_SECRET } from "../helpers/env.ts";

const asCtx = (c: unknown) => c as Context;

describe("requireRole: 401 vs 403 and the Blobs record is the authority", () => {
  test("no cookie 401; client on owner-only 403; owner ok", async () => {
    const w = await makeWorld();
    const mk = (roles: ("client" | "owner")[]) => async (req: Request, ctx: Context) => {
      const r = await requireRole(req, ctx, w.deps, roles);
      return r.ok ? new Response("ok") : r.response;
    };
    expect((await new Browser().run(mk(["owner"]), get("/x"))).res.status).toBe(401);
    const client = await clientLogin(w, login(w.deps));
    const forbidden = await client.run(mk(["owner"]), get("/x"));
    expect(forbidden.res.status).toBe(403);
    expect((await forbidden.res.json()).error.code).toBe("forbidden");
    const owner = await ownerLogin(w, login(w.deps));
    expect((await owner.run(mk(["owner"]), get("/x"))).res.status).toBe(200);
  });

  test("ST-04: client session plus a validly signed owner role claim is still 403", async () => {
    const w = await makeWorld();
    const client = await clientLogin(w, login(w.deps));
    client.jar[ROLE_COOKIE] = signRoleClaim("owner", w.clock.t + 600_000, FAKE_SESSION_SECRET);
    const h = async (req: Request, ctx: Context) => { const r = await requireRole(req, ctx, w.deps, ["owner"]); return r.ok ? new Response("ok") : r.response; };
    expect((await client.run(h, get("/x"))).res.status).toBe(403);
  });

  test("ST-03: tampered HMAC, deleted record, expired record, idle record all give 401", async () => {
    const w = await makeWorld();
    const s = session(w.deps);
    const fresh = async () => ownerLogin(w, login(w.deps), new Browser());
    let b = await fresh();
    const original = b.jar[SESSION_COOKIE]!;
    b.jar[SESSION_COOKIE] = original.slice(0, -1) + (original.endsWith("A") ? "B" : "A");
    expect((await b.run(s, get("/api/session"))).res.status).toBe(401);

    b = await fresh();
    const id = verifySessionCookie(b.jar[SESSION_COOKIE], FAKE_SESSION_SECRET)!;
    await w.stores.sessions.delete(sessionKey(id));
    expect((await b.run(s, get("/api/session"))).res.status).toBe(401);

    b = await fresh();
    w.clock.t += 12 * 3600_000 + 1;
    expect((await b.run(s, get("/api/session"))).res.status).toBe(401);

    w.clock.t -= 12 * 3600_000 + 1;
    b = await fresh();
    w.clock.t += 31 * 60_000;
    expect((await b.run(s, get("/api/session"))).res.status).toBe(401);
  });

  test("a 401 for a presented cookie clears both cookies", async () => {
    const w = await makeWorld();
    const b = new Browser(); b.jar[SESSION_COOKIE] = "garbage.garbage";
    const { ctx } = await b.run(session(w.deps), get("/api/session"));
    expect(ctx.setCalls.map((c) => [c.name, c.maxAge, c.secure, c.httpOnly, c.sameSite, c.path])).toEqual([
      [SESSION_COOKIE, 0, true, true, "Strict", "/"], [ROLE_COOKIE, 0, true, true, "Strict", "/"],
    ]);
  });

  test("ST-07: a client removed from CLIENT_ACCESS_CODES_HASH is refused at once", async () => {
    const w = await makeWorld({ "dl_a": { body: "x", contentType: "application/pdf", filename: "a.pdf" } });
    const b = await clientLogin(w, login(w.deps));
    w.env.CLIENT_ACCESS_CODES_HASH = {};
    expect((await b.run(download(w.deps), get("/api/download/a"), { slug: "a" })).res.status).toBe(401);
    expect((await b.run(session(w.deps), get("/api/session"))).res.status).toBe(401);
  });

  test("lastSeen is written at most once a minute and never resurrects a deleted record", async () => {
    const w = await makeWorld();
    const b = await ownerLogin(w, login(w.deps));
    const id = verifySessionCookie(b.jar[SESSION_COOKIE], FAKE_SESSION_SECRET)!;
    const key = sessionKey(id);
    const lastSeen = () => (w.stores.sessions.dump()[key] as { lastSeen: number }).lastSeen;
    const t0 = lastSeen();
    w.clock.t += 30_000; await b.run(session(w.deps), get("/api/session"));
    expect(lastSeen()).toBe(t0);
    w.clock.t += 31_000; await b.run(session(w.deps), get("/api/session"));
    expect(lastSeen()).toBe(w.clock.t);
    await w.stores.sessions.delete(key);
    w.clock.t += 61_000; await b.run(session(w.deps), get("/api/session"));
    expect(w.stores.sessions.keys()).toEqual([]);
  });
});

describe("GET /api/session", () => {
  test("owner and client get role, expiresAt and a refreshed claim; headers are R7", async () => {
    const w = await makeWorld();
    for (const [role, mk] of [["owner", ownerLogin], ["client", clientLogin]] as const) {
      const b = await mk(w, login(w.deps), new Browser());
      w.clock.t += 5 * 60_000;
      const { res, ctx } = await b.run(session(w.deps), get("/api/session"));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ role });
      expect(typeof body.expiresAt).toBe("number");
      expect(role === "client" ? body.clientId : "acme").toBe("acme");
      const claims = ctx.setCalls.filter((c) => c.name === ROLE_COOKIE);
      expect(claims).toHaveLength(1);
      expect(await readRoleClaim(claims[0]!.value, FAKE_SESSION_SECRET, w.clock.t)).toBe(role);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    }
  });
  test("owner claim never outlives the 12 h session", async () => {
    const w = await makeWorld();
    const b = await ownerLogin(w, login(w.deps));
    w.clock.t += 12 * 3600_000 - 60_000;
    // keep the session idle-alive
    const rec = w.stores.sessions.keys()[0]!;
    const cur = w.stores.sessions.dump()[rec] as { lastSeen: number };
    await w.stores.sessions.setJSON(rec, { ...cur, lastSeen: w.clock.t - 1000 });
    const { ctx } = await b.run(session(w.deps), get("/api/session"));
    expect(Number(ctx.setCalls.find((c) => c.name === ROLE_COOKIE)!.value.split(".")[1])).toBe(w.clock.t + 60_000);
  });
});

describe("ST-09 logout", () => {
  test("record deleted, cookies cleared, Clear-Site-Data, old cookie dead", async () => {
    const w = await makeWorld();
    const b = await clientLogin(w, login(w.deps));
    const old = b.jar[SESSION_COOKIE]!;
    const { res, ctx } = await b.run(logout(w.deps), jsonPost("/api/logout", {}));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(res.headers.get("clear-site-data")).toContain('"cache"');
    expect(w.stores.sessions.keys()).toEqual([]);
    for (const name of [SESSION_COOKIE, ROLE_COOKIE]) {
      expect(ctx.setCalls.find((c) => c.name === name)).toMatchObject({ value: "", maxAge: 0, path: "/", secure: true, httpOnly: true, sameSite: "Strict" });
    }
    const replay = new Browser(); replay.jar[SESSION_COOKIE] = old;
    expect((await replay.run(session(w.deps), get("/api/session"))).res.status).toBe(401);
  });
  test("no session 401; non-empty body 400 and the session survives", async () => {
    const w = await makeWorld();
    expect((await new Browser().run(logout(w.deps), jsonPost("/api/logout", {}))).res.status).toBe(401);
    const b = await clientLogin(w, login(w.deps));
    expect((await b.run(logout(w.deps), jsonPost("/api/logout", { a: 1 }))).res.status).toBe(400);
    expect(w.stores.sessions.keys()).toHaveLength(1);
  });
});

describe("ST-07 download.mts access", () => {
  test("no session 401", async () => {
    const w = await makeWorld({ a: { body: "x", contentType: "application/pdf", filename: "a.pdf" } });
    expect((await new Browser().run(download(w.deps), get("/api/download/a"), { slug: "a" })).res.status).toBe(401);
  });
});

describe("ST-05 edge gate", () => {
  const stub = (secret: string | undefined) => {
    (globalThis as Record<string, unknown>).Netlify = { env: { get: (k: string) => (k === "SESSION_SECRET" ? secret : k === "SJ_GATE" ? "on" : undefined) } };
  };
  const call = async (path: string, claim?: string) => {
    const ctx = fakeContext({ cookies: claim ? { [ROLE_COOKIE]: claim } : {} });
    ctx.next = async () => new Response("<h1>private</h1>", { headers: { "content-type": "text/html" } });
    return gate(new Request(`${"https://solo-journal.test"}${path}`), asCtx(ctx));
  };
  const future = () => Date.now() + 600_000;

  test("anonymous, client, expired and forged claims never reach the console", async () => {
    stub(FAKE_SESSION_SECRET);
    const owner = await gateSign("owner", future(), FAKE_SESSION_SECRET);
    const claims = [undefined, await gateSign("client", future(), FAKE_SESSION_SECRET), await gateSign("owner", Date.now() - 1, FAKE_SESSION_SECRET), owner.replace(/^owner/, "OWNER"), owner.slice(0, -2) + "xx"];
    for (const path of ["/console", "/console/", "/console/index.html", "/console/x", "/CONSOLE/", "/console%2F"]) {
      for (const c of claims) {
        const res = await call(path, c);
        expect(res.status, `${path} ${c?.slice(0, 8)}`).toBe(302);
        expect(res.headers.get("location")).toMatch(/^https:\/\/solo-journal\.test\/login\/owner\?next=/);
        expect(res.headers.get("cache-control")).toBe("no-store");
      }
    }
    expect((await call("/console/", owner)).status).toBe(200);
  });
  test("library: anonymous redirected to /login?next, client and owner allowed with private, no-store", async () => {
    stub(FAKE_SESSION_SECRET);
    for (const path of ["/library", "/library/", "/library/index.html"]) {
      const res = await call(path);
      expect(res.status).toBe(302);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
      expect(new URL(res.headers.get("location")!).searchParams.get("next")).toBe(path);
    }
    for (const role of ["client", "owner"] as const) {
      const res = await call("/library/articles/x?y=1", await gateSign(role, future(), FAKE_SESSION_SECRET));
      expect(res.status).toBe(200);
      expect(await res.text()).toBe("<h1>private</h1>");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
  });
  test("fails closed without a usable SESSION_SECRET", async () => {
    const claim = await gateSign("owner", future(), FAKE_SESSION_SECRET);
    stub(undefined);
    expect((await call("/library/", claim)).status).toBe(302);
    stub("short");
    expect((await call("/library/", await gateSign("owner", future(), "short"))).status).toBe(302);
  });
  test("ST-53 redirect and allowed responses carry the full R6 header set", async () => {
    stub(FAKE_SESSION_SECRET);
    const claim = await gateSign("owner", future(), FAKE_SESSION_SECRET);
    for (const res of [await call("/console/"), await call("/console/", claim)]) {
      for (const h of ["content-security-policy", "strict-transport-security", "x-content-type-options", "referrer-policy", "permissions-policy", "cross-origin-opener-policy"]) {
        expect(res.headers.get(h), h).toBeTruthy();
      }
      expect(res.headers.get("content-security-policy")).not.toMatch(/unsafe-|\*/);
    }
  });
  test("shared test: a claim signed by session.ts verifies in gate.ts, and the other way round", async () => {
    const exp = Date.now() + 60_000;
    expect(await readRoleClaim(signRoleClaim("owner", exp, FAKE_SESSION_SECRET), FAKE_SESSION_SECRET)).toBe("owner");
    expect(await readRoleClaim(signRoleClaim("client", exp, FAKE_SESSION_SECRET), "another-secret-another-secret-another")).toBeNull();
    expect(await gateSign("client", exp, FAKE_SESSION_SECRET)).toBe(signRoleClaim("client", exp, FAKE_SESSION_SECRET));
    // a session cookie is not a role claim and vice versa
    expect(await readRoleClaim(signSessionId("a".repeat(43), FAKE_SESSION_SECRET), FAKE_SESSION_SECRET)).toBeNull();
    expect(verifySessionCookie(signRoleClaim("owner", exp, FAKE_SESSION_SECRET), FAKE_SESSION_SECRET)).toBeNull();
  });
  test("config runs the gate on /* (case rules are in gate-case.test.ts)", () => {
    expect(gateConfig.path).toBe("/*");
  });
});
