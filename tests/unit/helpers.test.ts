// The harness must itself be trustworthy: these tests pin the behaviour other tests rely on.
import { describe, it, expect } from "vitest";
import { memoryStore } from "../helpers/memory-blobs.ts";
import { fakeContext } from "../helpers/fake-context.ts";
import { signRoleClaim, signSessionId } from "../helpers/sign-cookie.ts";
import { FAKE_SESSION_SECRET, fakeEnvSource } from "../helpers/env.ts";
import { createHmac } from "node:crypto";

describe("memoryStore", () => {
  it("returns an etag on write and changes it on every write", async () => {
    const s = memoryStore();
    const a = await s.setJSON("k", { n: 1 });
    const b = await s.setJSON("k", { n: 2 });
    expect(a.modified).toBe(true);
    expect(a.etag).not.toBe(b.etag);
  });
  it("onlyIfNew refuses to overwrite an existing key", async () => {
    const s = memoryStore();
    await s.setJSON("lock", { a: 1 }, { onlyIfNew: true });
    expect((await s.setJSON("lock", { a: 2 }, { onlyIfNew: true })).modified).toBe(false);
    expect(await s.get("lock", { type: "json" })).toEqual({ a: 1 });
  });
  it("onlyIfMatch writes only with the current etag (compare-and-swap)", async () => {
    const s = memoryStore();
    const { etag } = await s.setJSON("p", { v: 1 });
    expect((await s.setJSON("p", { v: 2 }, { onlyIfMatch: "stale" })).modified).toBe(false);
    expect((await s.setJSON("p", { v: 2 }, { onlyIfMatch: etag })).modified).toBe(true);
    expect((await s.setJSON("p", { v: 3 }, { onlyIfMatch: etag })).modified).toBe(false);
    expect(s.conflicts).toBe(2);
  });
  it("onlyIfMatch on a missing key does not create it", async () => {
    const s = memoryStore();
    expect((await s.setJSON("nope", {}, { onlyIfMatch: "x" })).modified).toBe(false);
    expect(await s.get("nope")).toBeNull();
  });
  it("getWithMetadata returns data, etag and metadata; null when missing", async () => {
    const s = memoryStore();
    expect(await s.getWithMetadata("x")).toBeNull();
    const { etag } = await s.setJSON("x", { a: 1 }, { metadata: { m: 1 } });
    expect(await s.getWithMetadata("x")).toEqual({ data: { a: 1 }, etag, metadata: { m: 1 } });
  });
  it("list filters by prefix", async () => {
    const s = memoryStore();
    await s.setJSON("sess_a", {}); await s.setJSON("sess_b", {}); await s.setJSON("job_a", {});
    expect((await s.list({ prefix: "sess_" })).blobs.map((b) => b.key).sort()).toEqual(["sess_a", "sess_b"]);
  });
  it("returns copies, so callers cannot mutate stored data", async () => {
    const s = memoryStore();
    await s.setJSON("k", { a: [1] });
    const got = (await s.get("k", { type: "json" })) as { a: number[] };
    got.a.push(2);
    expect(await s.get("k", { type: "json" })).toEqual({ a: [1] });
  });
  it("delete removes the key", async () => {
    const s = memoryStore();
    await s.setJSON("k", {}); await s.delete("k");
    expect(await s.get("k")).toBeNull();
  });
});

describe("fakeContext", () => {
  it("reads cookies and records set and delete calls", () => {
    const c = fakeContext({ cookies: { a: "1" }, ip: "198.51.100.1" });
    expect(c.cookies.get("a")).toBe("1");
    c.cookies.set({ name: "b", value: "2", httpOnly: true });
    c.cookies.delete({ name: "a", path: "/" });
    expect(c.cookies.get("b")).toBe("2");
    expect(c.cookies.get("a")).toBeUndefined();
    expect(c.setCalls).toEqual([{ name: "b", value: "2", httpOnly: true }]);
    expect(c.deleteCalls).toEqual([{ name: "a", path: "/" }]);
    expect(c.ip).toBe("198.51.100.1");
  });
  it("settled() awaits waitUntil work, including work queued while settling", async () => {
    const c = fakeContext();
    const done: string[] = [];
    c.waitUntil((async () => { await Promise.resolve(); c.waitUntil(Promise.resolve().then(() => done.push("inner"))); done.push("outer"); })());
    await c.settled();
    expect(done).toEqual(["outer", "inner"]);
  });
});

describe("sign-cookie", () => {
  it("role claim is <role>.<exp>.<base64url hmac of '<role>.<exp>'>", () => {
    const v = signRoleClaim("owner", 1_800_000_000_000);
    const [role, exp, mac] = v.split(".");
    expect([role, exp]).toEqual(["owner", "1800000000000"]);
    expect(mac).toBe(createHmac("sha256", FAKE_SESSION_SECRET).update("owner.1800000000000").digest("base64url"));
  });
  it("a different secret gives a different claim", () => {
    expect(signRoleClaim("client", 1, "another-secret-another-secret-123456")).not.toBe(signRoleClaim("client", 1));
  });
  it("session id cookie is <id>.<mac>", () => {
    expect(signSessionId("abc")).toMatch(/^abc\.[A-Za-z0-9_-]{43}$/);
  });
});

describe("env", () => {
  it("fake session secret is at least 32 chars", () => {
    expect(fakeEnvSource().SESSION_SECRET!.length).toBeGreaterThanOrEqual(32);
  });
});
