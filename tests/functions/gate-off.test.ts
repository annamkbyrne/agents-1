import { afterEach, describe, expect, it } from "vitest";
import gate, { gateEnabled } from "../../netlify/edge-functions/gate.ts";

// Default: the gate is off, so the whole site is public (the owner adds Supabase auth themselves).
afterEach(() => { delete (globalThis as Record<string, unknown>).Netlify; });

const ctx = () => ({ cookies: { get: () => undefined }, next: async () => new Response("page", { status: 200 }) });

describe("edge gate off by default (public site)", () => {
  for (const [label, env] of [["no Netlify env", undefined], ["SJ_GATE unset", {}], ["SJ_GATE=off", { SJ_GATE: "off" }]] as const) {
    it(`serves /library and /console without a session when ${label}`, async () => {
      if (env) (globalThis as Record<string, unknown>).Netlify = { env: { get: (k: string) => (env as Record<string, string>)[k] } };
      expect(gateEnabled()).toBe(false);
      for (const path of ["/library/", "/library/articles/raise-your-prices/", "/console/"]) {
        const res = await gate(new Request(`https://agents-1.netlify.app${path}`), ctx() as never);
        expect(res.status).toBe(200);
        expect(await res.text()).toBe("page");
      }
    });
  }
  it("SJ_GATE=on turns the gate back on (anonymous /library redirects to login)", async () => {
    (globalThis as Record<string, unknown>).Netlify = { env: { get: (k: string) => (k === "SJ_GATE" ? "on" : undefined) } };
    const res = await gate(new Request("https://agents-1.netlify.app/library/"), ctx() as never);
    expect(res.status).toBe(302);
  });
});
