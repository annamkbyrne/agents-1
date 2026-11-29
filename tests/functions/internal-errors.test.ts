// Uncaught errors in the non-console functions become a generic 500 with no-store and nosniff.
import { describe, expect, test } from "vitest";
import { makeHandler as login } from "../../netlify/functions/login.mts";
import { makeHandler as logout } from "../../netlify/functions/logout.mts";
import { makeHandler as session } from "../../netlify/functions/session.mts";
import { makeHandler as download } from "../../netlify/functions/download.mts";
import { makeHandler as statsView } from "../../netlify/functions/stats-view.mts";
import { makeHandler as housekeeping } from "../../netlify/functions/housekeeping.mts";
import { makeWorld } from "../helpers/auth-harness.ts";
import { fakeContext } from "../helpers/fake-context.ts";

describe("guarded handlers", () => {
  test("a throwing dependency yields {error:{code:'internal'},requestId} with safe headers", async () => {
    const w = await makeWorld();
    const boom = new Proxy({}, { get() { throw new Error("secret-detail sk-ant-leak"); } });
    const deps = { ...w.deps, stores: boom, env: boom } as unknown as typeof w.deps;
    const cases: [string, (d: typeof deps) => (r: Request, c: never) => Promise<Response>, Request][] = [
      ["login", login as never, new Request("https://solo-journal.test/api/login", { method: "POST", headers: { origin: "https://solo-journal.test", "content-type": "application/json" }, body: "{}" })],
      ["logout", logout as never, new Request("https://solo-journal.test/api/logout", { method: "POST", headers: { origin: "https://solo-journal.test", "content-type": "application/json" }, body: "{}" })],
      ["session", session as never, new Request("https://solo-journal.test/api/session")],
      ["download", download as never, new Request("https://solo-journal.test/api/download/x")],
      ["stats-view", statsView as never, new Request("https://solo-journal.test/api/stats/view", { method: "POST", headers: { origin: "https://solo-journal.test", "content-type": "application/json" }, body: "{}" })],
      ["housekeeping", housekeeping as never, new Request("https://solo-journal.test/", { method: "POST" })],
    ];
    for (const [name, make, req] of cases) {
      const res = await make(deps)(req, fakeContext({}) as never);
      expect(res.status, name).toBe(500);
      expect(res.headers.get("cache-control"), name).toBe("no-store");
      expect(res.headers.get("x-content-type-options"), name).toBe("nosniff");
      const body = await res.json();
      expect(body.error.code, name).toBe("internal");
      expect(body.requestId, name).toBeTruthy();
      expect(JSON.stringify(body), name).not.toMatch(/secret-detail|sk-ant/);
    }
  });
});
