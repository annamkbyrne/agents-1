// ST-10..ST-13: CSRF. Under test: _lib/csrf.ts and the POST handlers login.mts, logout.mts, stats-view.mts
import { describe, expect, test } from "vitest";
import { makeHandler as login } from "../../netlify/functions/login.mts";
import { makeHandler as logout } from "../../netlify/functions/logout.mts";
import { makeHandler as statsView } from "../../netlify/functions/stats-view.mts";
import { allowedOrigins, isSameOriginJsonPost } from "../../netlify/functions/_lib/csrf.ts";
import { Browser, clientLogin, jsonPost, makeWorld, type World } from "../helpers/auth-harness.ts";
import { TEST_CLIENT_CODE, TEST_ORIGIN } from "../helpers/env.ts";

type Variant = { name: string; headers: Record<string, string | undefined>; ok: boolean };
const variants: Variant[] = [
  { name: "evil origin", headers: { origin: "https://evil.example" }, ok: false },
  { name: "no origin", headers: { origin: undefined }, ok: false },
  { name: "Origin: null", headers: { origin: "null" }, ok: false },
  { name: "trailing slash", headers: { origin: TEST_ORIGIN + "/" }, ok: false },
  { name: "http scheme", headers: { origin: TEST_ORIGIN.replace("https", "http") }, ok: false },
  { name: "evil origin with spoofed host headers", headers: { origin: "https://evil.example", host: "evil.example", "x-forwarded-host": "evil.example" }, ok: false },
  { name: "cross-site", headers: { "sec-fetch-site": "cross-site" }, ok: false },
  { name: "same-site", headers: { "sec-fetch-site": "same-site" }, ok: false },
  { name: "none", headers: { "sec-fetch-site": "none" }, ok: false },
  { name: "text/plain", headers: { "content-type": "text/plain" }, ok: false },
  { name: "form urlencoded", headers: { "content-type": "application/x-www-form-urlencoded" }, ok: false },
  { name: "multipart", headers: { "content-type": "multipart/form-data; boundary=x" }, ok: false },
  { name: "no content-type", headers: { "content-type": undefined }, ok: false },
  { name: "json with charset", headers: { "content-type": "application/json; charset=utf-8" }, ok: true },
  { name: "no Sec-Fetch-Site (older browser)", headers: { "sec-fetch-site": undefined }, ok: true },
];

function build(path: string, body: unknown, v: Variant): Request {
  const req = jsonPost(path, body);
  const h = new Headers(req.headers);
  for (const [k, val] of Object.entries(v.headers)) { if (val === undefined) h.delete(k); else h.set(k, val); }
  return new Request(req.url, { method: "POST", headers: h, body: JSON.stringify(body) });
}

async function endpoints(w: World) {
  // Owner and client sessions exist, so a rejected request is rejected because of CSRF alone.
  const client = await clientLogin(w, login(w.deps));
  const client2 = await clientLogin(w, login(w.deps), new Browser("203.0.113.99"));
  return [
    { name: "login", handler: login(w.deps), path: "/api/login", body: { role: "client", code: TEST_CLIENT_CODE }, browser: new Browser() },
    { name: "logout", handler: logout(w.deps), path: "/api/logout", body: {}, browser: client },
    { name: "stats-view", handler: statsView(w.deps), path: "/api/stats/view", body: { slug: "x", type: "article" }, browser: client2 },
  ];
}

describe("CSRF on every POST handler (ST-10..ST-13)", () => {
  for (const v of variants) {
    test(`${v.name} -> ${v.ok ? "allowed" : "403"}`, async () => {
      const w = await makeWorld();
      for (const e of await endpoints(w)) {
        const sessionsBefore = w.stores.sessions.keys().length;
        const jarBefore = { ...e.browser.jar };
        const { res } = await e.browser.run(e.handler, build(e.path, e.body, v));
        if (v.ok) expect(res.status, e.name).toBeLessThan(300);
        else {
          expect(res.status, e.name).toBe(403);
          expect((await res.json()).error.code).toBe("forbidden");
          expect(w.stores.sessions.keys().length).toBe(sessionsBefore); // no state change
          expect(e.browser.jar).toEqual(jarBefore);
        }
        expect(res.headers.get("access-control-allow-origin")).toBeNull();
      }
    });
  }

  test("OPTIONS preflight is never answered with CORS headers", async () => {
    const w = await makeWorld();
    for (const e of await endpoints(w)) {
      const req = new Request(`${TEST_ORIGIN}${e.path}`, { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
      const { res } = await e.browser.run(e.handler, req);
      expect([403, 405]).toContain(res.status);
      expect([...res.headers.keys()].some((k) => k.startsWith("access-control-"))).toBe(false);
    }
  });
});

describe("csrf.ts unit", () => {
  test("allowed origins come from the request URL and SITE_URL only", async () => {
    const w = await makeWorld({}, { SITE_URL: "https://www.example.test/path" });
    const req = new Request(`${TEST_ORIGIN}/api/login`, { method: "POST", headers: { host: "evil.example" } });
    expect(allowedOrigins(req, w.env).sort()).toEqual(["https://solo-journal.test", "https://www.example.test"]);
    expect(isSameOriginJsonPost(req, [TEST_ORIGIN])).toBe(false);
  });
  test("GET is never a same-origin JSON post", () => {
    const req = new Request(`${TEST_ORIGIN}/x`, { headers: { origin: TEST_ORIGIN, "content-type": "application/json" } });
    expect(isSameOriginJsonPost(req, [TEST_ORIGIN])).toBe(false);
  });
});
