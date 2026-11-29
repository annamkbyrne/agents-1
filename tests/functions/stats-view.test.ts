// stats-view.mts: counter, auth, CSRF, validation.
import { describe, expect, test } from "vitest";
import { makeHandler as login } from "../../netlify/functions/login.mts";
import { makeHandler as statsView, config } from "../../netlify/functions/stats-view.mts";
import { Browser, clientLogin, jsonPost, makeWorld } from "../helpers/auth-harness.ts";

describe("POST /api/stats/view", () => {
  test("client: 204 with no body, counter increments", async () => {
    const w = await makeWorld();
    const b = await clientLogin(w, login(w.deps));
    for (let i = 0; i < 3; i++) {
      const { res } = await b.run(statsView(w.deps), jsonPost("/api/stats/view", { slug: "raise-your-prices", type: "article" }));
      expect(res.status).toBe(204);
      expect(await res.text()).toBe("");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(w.stores.stats.dump()["views:article:raise-your-prices"]).toEqual({ count: 3 });
  });
  test("401 without a session, 400 on bad or extra fields, no state written", async () => {
    const w = await makeWorld();
    expect((await new Browser().run(statsView(w.deps), jsonPost("/api/stats/view", { slug: "a", type: "article" }))).res.status).toBe(401);
    const b = await clientLogin(w, login(w.deps));
    for (const body of [{ slug: "A_B", type: "article" }, { slug: 1, type: "article" }, { slug: "a", type: "article", x: 1 }, { slug: "a" }, { slug: "a", type: "page" }, {}, "nope"]) {
      expect((await b.run(statsView(w.deps), jsonPost("/api/stats/view", body))).res.status).toBe(400);
    }
    expect(w.stores.stats.keys()).toEqual([]);
  });
  test("each type gets its own counter", async () => {
    const w = await makeWorld();
    const b = await clientLogin(w, login(w.deps));
    for (const type of ["article", "training", "download"]) await b.run(statsView(w.deps), jsonPost("/api/stats/view", { slug: "x", type }));
    expect(w.stores.stats.keys().sort()).toEqual(["views:article:x", "views:download:x", "views:training:x"]);
  });
  test("config", () => expect(config).toMatchObject({ path: "/api/stats/view", method: "POST" }));
});
