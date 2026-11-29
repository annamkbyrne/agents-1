import { describe, expect, test } from "vitest";
import { z } from "zod";
import { readEnv } from "../../netlify/functions/_lib/env.ts";
import { apiError, json, noContent, readJson, BASE_HEADERS } from "../../netlify/functions/_lib/http.ts";
import { updateJSON } from "../../netlify/functions/_lib/blobs.ts";
import { memoryStore } from "../helpers/memory-blobs.ts";
import { fakeEnvSource, FAKE_SESSION_SECRET, TEST_ORIGIN } from "../helpers/env.ts";

describe("readEnv", () => {
  test("throws below 32 chars without echoing the value", () => {
    for (const bad of [undefined, "", "short-secret-value"]) {
      try { readEnv({ SESSION_SECRET: bad }); throw new Error("did not throw"); } catch (e) {
        expect(String(e)).toMatch(/SESSION_SECRET/);
        if (bad) expect(String(e)).not.toContain(bad);
      }
    }
  });
  test("defaults and parsing", () => {
    const env = readEnv({ SESSION_SECRET: FAKE_SESSION_SECRET });
    expect(env).toMatchObject({ GITHUB_BRANCH: "main", AGENT_DAILY_TOKEN_BUDGET: 200000, CLIENT_ACCESS_CODES_HASH: {} });
    expect(env.OWNER_PASSWORD_HASH).toBeUndefined();
    expect(readEnv(fakeEnvSource({ AGENT_DAILY_TOKEN_BUDGET: "abc" })).AGENT_DAILY_TOKEN_BUDGET).toBe(200000);
    expect(readEnv(fakeEnvSource({ AGENT_DAILY_TOKEN_BUDGET: "50000" })).AGENT_DAILY_TOKEN_BUDGET).toBe(50000);
    expect(readEnv(fakeEnvSource({ SITE_URL: "https://x.example/some/path" })).SITE_URL).toBe("https://x.example");
    expect(readEnv(fakeEnvSource({ SITE_URL: "http://x.example" })).SITE_URL).toBeUndefined();
    expect(readEnv(fakeEnvSource({ SITE_URL: undefined, URL: "https://y.netlify.app" })).SITE_URL).toBe("https://y.netlify.app");
    expect(readEnv(fakeEnvSource({ SITE_URL: "https://x.example", URL: "https://y.netlify.app" })).SITE_URL).toBe("https://x.example");
  });
  test("a malformed client list fails closed; bad entries are dropped", () => {
    expect(readEnv({ ...fakeEnvSource(), CLIENT_ACCESS_CODES_HASH: "{oops" }).CLIENT_ACCESS_CODES_HASH).toEqual({});
    const good = "scrypt$16384$8$5$a$b";
    const env = readEnv({ ...fakeEnvSource(), CLIENT_ACCESS_CODES_HASH: JSON.stringify({ acme: good, "Bad ID": good, other: "plain", __proto__x: good }) });
    expect(Object.keys(env.CLIENT_ACCESS_CODES_HASH)).toEqual(["acme"]);
  });
});

describe("http helpers", () => {
  test("json merges requestId; errors have the contract shape and base headers", async () => {
    const r = json(200, { ok: true }, { requestId: "r1" });
    expect(await r.json()).toEqual({ ok: true, requestId: "r1" });
    const e = apiError(409, "stale", "msg", { requestId: "r2" });
    expect(await e.json()).toEqual({ error: { code: "stale", message: "msg" }, requestId: "r2" });
    for (const [k, v] of Object.entries(BASE_HEADERS)) expect(e.headers.get(k)).toBe(v);
    expect(noContent().status).toBe(204);
  });
  test("readJson: valid, invalid, oversized (header and body), bad JSON", async () => {
    const schema = z.object({ a: z.string() }).strict();
    const mk = (body: string, h: Record<string, string> = {}) => new Request("https://x.test/", { method: "POST", body, headers: h });
    expect(await readJson(mk('{"a":"x"}'), schema)).toEqual({ ok: true, data: { a: "x" } });
    for (const body of ['{"a":1}', '{"a":"x","b":1}', "{", "[]"]) expect((await readJson(mk(body), schema)).ok).toBe(false);
    const big = await readJson(mk(JSON.stringify({ a: "x".repeat(2000) })), schema, 1024);
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.response.status).toBe(400);
  });
});

describe("updateJSON", () => {
  test("creates, updates, and survives conflicts", async () => {
    const kv = memoryStore();
    await Promise.all(Array.from({ length: 8 }, () => updateJSON<{ n: number }>(kv, "k", (c) => ({ n: (c?.n ?? 0) + 1 }), 20)));
    expect(kv.dump().k).toEqual({ n: 8 });
    expect(kv.conflicts).toBeGreaterThan(0);
  });
  test("throws when retries are exhausted", async () => {
    const kv = memoryStore();
    kv.setJSON = async () => ({ modified: false });
    await expect(updateJSON(kv, "k", () => 1, 2)).rejects.toThrow(/retries/);
  });
});
