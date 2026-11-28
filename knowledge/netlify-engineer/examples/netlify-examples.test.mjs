import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import gate, { config as gateConfig, signRoleClaim, readRoleClaim } from "./gate.mjs";
import { config as loginConfig, makeHandler } from "./login-function.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const SECRET = "edge-test-secret-at-least-32-characters";

function fakeContext(cookies = {}) {
  const set = [];
  return {
    env: { SESSION_SECRET: SECRET }, requestId: "01TEST",
    cookies: { get: (n) => cookies[n], set: (o) => set.push(o) }, _set: set,
    next: async () => new Response("<h1>Library</h1>", { status: 200, headers: { "content-type": "text/html" } }),
  };
}

test("netlify.toml parses and has the required sections", () => {
  const out = execFileSync("python3", ["-I", "-c",
    "import sys,tomllib,json; d=tomllib.load(open(sys.argv[1],'rb')); print(json.dumps(d))", `${here}netlify.toml`]);
  const toml = JSON.parse(out);
  assert.equal(toml.build.publish, "dist");
  assert.equal(toml.functions.directory, "netlify/functions");
  const all = toml.headers.find((h) => h.for === "/*").values;
  assert.match(all["Content-Security-Policy"], /connect-src 'self'/);
  assert.equal(toml.headers.find((h) => h.for === "/sw.js").values["Cache-Control"], "no-cache");
  assert.ok(!/sk-ant-|github_pat_|SECRET\s*=/.test(JSON.stringify(toml)), "no secrets in netlify.toml");
});

test("edge gate: anonymous is redirected to login with next", async () => {
  const res = await gate(new Request("https://sj.example/library/articles/x"), fakeContext());
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "https://sj.example/login?next=%2Flibrary%2Farticles%2Fx");
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("edge gate: client may read the library but not the console", async () => {
  const claim = await signRoleClaim("client", Date.now() + 60_000, SECRET);
  const lib = await gate(new Request("https://sj.example/library/"), fakeContext({ "__Host-sj_role": claim }));
  assert.equal(lib.status, 200);
  assert.equal(await lib.text(), "<h1>Library</h1>");
  assert.equal(lib.headers.get("cache-control"), "private, no-store");
  assert.match(lib.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const con = await gate(new Request("https://sj.example/console/"), fakeContext({ "__Host-sj_role": claim }));
  assert.equal(con.status, 302);
});

test("edge gate: owner reaches the console; forged or expired claims fail", async () => {
  const owner = await signRoleClaim("owner", Date.now() + 60_000, SECRET);
  assert.equal((await gate(new Request("https://sj.example/console/"), fakeContext({ "__Host-sj_role": owner }))).status, 200);
  const forged = owner.replace(/^owner/, "OWNER");
  assert.equal(await readRoleClaim(forged, SECRET), null);
  const expired = await signRoleClaim("owner", Date.now() - 1, SECRET);
  assert.equal(await readRoleClaim(expired, SECRET), null);
  assert.deepEqual(gateConfig.path, ["/library/*", "/console/*"]);
});

test("login function: config, origin check, rate-limit rule shape and cookie flags", async () => {
  assert.deepEqual(loginConfig.rateLimit, { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] });
  assert.ok(loginConfig.rateLimit.windowSize <= 180);
  const handler = makeHandler({
    verifyPassword: async (p) => p === "right", ownerHash: "x", siteOrigin: "https://sj.example",
    createSession: async () => "sessid.mac",
  });
  const post = (origin, body) => new Request("https://sj.example/api/login", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });

  assert.equal((await handler(post("https://evil.example", { password: "right" }), fakeContext())).status, 403);
  assert.equal((await handler(post("https://sj.example", { password: "wrong" }), fakeContext())).status, 401);
  const ctx = fakeContext();
  const ok = await handler(post("https://sj.example", { password: "right" }), ctx);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.deepEqual(ctx._set[0], { name: "__Host-sj_session", value: "sessid.mac", path: "/", httpOnly: true, secure: true, sameSite: "Strict" });
});
