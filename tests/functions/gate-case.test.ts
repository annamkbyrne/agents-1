// Ward M3: the edge gate must not be bypassable by path casing or encoding. Under test: gate.ts
import { afterEach, describe, expect, test } from "vitest";
import gate, { isGatedPath, signRoleClaim, config as gateConfig, ROLE_COOKIE } from "../../netlify/edge-functions/gate.ts";
import { fakeContext } from "../helpers/fake-context.ts";
import { FAKE_SESSION_SECRET } from "../helpers/env.ts";

type GateCtx = Parameters<typeof gate>[1];
const stub = (secret: string | undefined) => {
  (globalThis as Record<string, unknown>).Netlify = { env: { get: (k: string) => (k === "SESSION_SECRET" ? secret : k === "SJ_GATE" ? "on" : undefined) } };
};
afterEach(() => { delete (globalThis as Record<string, unknown>).Netlify; });

async function call(path: string, claim?: string) {
  stub(FAKE_SESSION_SECRET);
  const ctx = fakeContext({ cookies: claim ? { [ROLE_COOKIE]: claim } : {} });
  let nextCalls = 0;
  ctx.next = async () => { nextCalls++; return new Response("origin", { headers: { "content-type": "text/html" } }); };
  const res = await gate(new Request(`https://solo-journal.test${path}`), ctx as unknown as GateCtx);
  return { res, nextCalls };
}
const future = () => Date.now() + 600_000;

const GATED = ["/library", "/library/", "/LIBRARY/", "/Library/articles/x/", "/lIbRaRy", "/console", "/CONSOLE", "/Console/", "/console/agents",
  "/%4Cibrary/", "/library%2Fx", "//library/x", "/\\library/x"];
const PUBLIC = ["/", "/login", "/login/owner", "/api/login", "/sw.js", "/_astro/a.js", "/libraries-of-light", "/about"];

describe("gate: case variants and encodings are gated", () => {
  test("config runs the gate on every path (case-sensitivity of Netlify path matching is unconfirmed)", () => {
    expect(gateConfig.path).toBe("/*");
  });
  test("isGatedPath", () => {
    for (const p of GATED) expect(isGatedPath(p), p).toBe(true);
    for (const p of PUBLIC) expect(isGatedPath(p), p).toBe(false);
  });
  test("anonymous requests to any case variant redirect to login and never reach the origin", async () => {
    for (const p of GATED) {
      const { res, nextCalls } = await call(p);
      expect(res.status, p).toBe(302);
      expect(nextCalls, p).toBe(0);
      expect(res.headers.get("location"), p).toMatch(/\/login(\/owner)?\?next=/);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });
  test("console variants need the owner; a client claim is refused", async () => {
    const client = await signRoleClaim("client", future(), FAKE_SESSION_SECRET);
    const owner = await signRoleClaim("owner", future(), FAKE_SESSION_SECRET);
    for (const p of ["/console", "/CONSOLE/", "/Console/agents"]) {
      expect((await call(p, client)).res.status, p).toBe(302);
      expect((await call(p, client)).res.headers.get("location")).toContain("/login/owner");
      const ok = await call(p, owner);
      expect(ok.res.status, p).toBe(200);
      expect(ok.res.headers.get("cache-control")).toBe("private, no-store");
    }
  });
  test("library variants accept client and owner", async () => {
    for (const role of ["client", "owner"] as const) {
      const claim = await signRoleClaim(role, future(), FAKE_SESSION_SECRET);
      for (const p of ["/LIBRARY/", "/Library/articles/x/"]) {
        const r = await call(p, claim);
        expect(r.res.status, `${role} ${p}`).toBe(200);
        expect(r.res.headers.get("x-content-type-options")).toBe("nosniff");
      }
    }
  });
  test("public paths pass straight through to the origin, with no secret lookup needed", async () => {
    for (const p of PUBLIC) {
      const { res, nextCalls } = await call(p);
      expect(res.status, p).toBe(200);
      expect(nextCalls, p).toBe(1);
    }
  });
});
