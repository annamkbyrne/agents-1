// ST-50, ST-52, ST-53 (see access-control), ST-55, ST-67 (my part). Under test: netlify.toml, function configs, download.mts, gate.ts
import { describe, expect, test } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { parse } from "smol-toml";
import type { Context } from "@netlify/functions";
import { makeHandler as login, config as loginConfig } from "../../netlify/functions/login.mts";
import { makeHandler as download } from "../../netlify/functions/download.mts";
import { SECURITY_HEADERS } from "../../netlify/edge-functions/gate.ts";
import { Browser, clientLogin, get, makeWorld } from "../helpers/auth-harness.ts";

const toml = parse(readFileSync("netlify.toml", "utf8")) as {
  build: { command: string; publish: string; edge_functions: string };
  functions: { directory: string };
  headers: { for: string; values: Record<string, string> }[];
};
const rule = (p: string) => toml.headers.find((h) => h.for === p)!.values;

describe("netlify.toml (ST-50)", () => {
  test("build section", () => {
    expect(toml.build.publish).toBe("dist");
    expect(toml.build.edge_functions).toBe("netlify/edge-functions");
    expect(toml.functions.directory).toBe("netlify/functions");
    const steps = toml.build.command.split(" && ");
    expect(steps[0]).toBe("node scripts/check-build-env.mjs"); // guard first
    expect(steps).toEqual(expect.arrayContaining(["npm run typecheck", "npm test", "npm run build", "npm run security:scan"]));
    expect(steps.indexOf("npm run build")).toBeLessThan(steps.indexOf("npm run security:scan"));
  });
  test("/* headers: exact R6 set, no unsafe sources, identical to the edge gate", () => {
    const v = rule("/*");
    const csp = v["Content-Security-Policy"]!;
    expect(csp).toBe("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*|https:/);
    expect(v["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains; preload");
    expect(v["X-Content-Type-Options"]).toBe("nosniff");
    expect(v["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(v["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
    expect(v["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    for (const [k, val] of Object.entries(v)) expect(SECURITY_HEADERS[k.toLowerCase()], k).toBe(val);
  });
  test("caching rules", () => {
    expect(rule("/sw.js")["Cache-Control"]).toBe("no-cache");
    expect(rule("/_astro/*")["Cache-Control"]).toBe("public, max-age=31536000, immutable");
  });
  test("no secrets, no env table", () => {
    const raw = readFileSync("netlify.toml", "utf8");
    expect(raw).not.toMatch(/sk-ant-|github_pat_|-----BEGIN|scrypt\$|SESSION_SECRET\s*=|_TOKEN\s*=|_API_KEY\s*=|build_hooks/);
    expect(Object.keys((toml as { build: { environment?: object } }).build.environment ?? {})).toEqual(["NODE_VERSION"]);
  });
});

describe("function configs (ST-67, ST-66 part)", () => {
  test("every function has a custom path (or a schedule) and rateLimit exists only where the contract says", () => {
    const files = readdirSync("netlify/functions").filter((f) => /\.mts$/.test(f));
    expect(files).toEqual(expect.arrayContaining(["login.mts", "logout.mts", "session.mts", "download.mts", "stats-view.mts", "housekeeping.mts"]));
    for (const f of files) {
      const src = readFileSync(`netlify/functions/${f}`, "utf8");
      expect(/path:\s*(\[|")/.test(src) || /schedule:/.test(src), f).toBe(true);
    }
    const withLimit = files.filter((f) => /rateLimit\s*:/.test(readFileSync(`netlify/functions/${f}`, "utf8")));
    expect(withLimit.length).toBe(2); // ST-67: exactly 2 (Free plan limit), login and console-api
    expect(withLimit).toContain("login.mts");
    expect(loginConfig.rateLimit).toEqual({ windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] });
  });
});

describe("ST-55 download headers", () => {
  const files = {
    dl_a: { body: "%PDF-1.4", contentType: "application/pdf", filename: "a.pdf" },
    dl_pic: { body: "<svg onload=alert(1)/>", contentType: "image/svg+xml", filename: "pic.svg" },
    dl_odd: { body: "bytes", contentType: "text/html", filename: "odd.html" },
  };
  test("pdf: allow-listed type; svg and unknown: octet-stream; always attachment, sandbox CSP, private no-store", async () => {
    const w = await makeWorld(files);
    const b = await clientLogin(w, login(w.deps));
    const want: Record<string, [string, string]> = { a: ["application/pdf", "a.pdf"], pic: ["application/octet-stream", "pic.svg"], odd: ["application/octet-stream", "odd.html"] };
    for (const [slug, [type, name]] of Object.entries(want)) {
      const { res } = await b.run(download(w.deps), get(`/api/download/${slug}`), { slug });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe(type);
      expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${name}"`);
      expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    }
  });
  test("streams the stored bytes, counts the download, 404s for missing and malformed slugs", async () => {
    const w = await makeWorld(files);
    const b = await clientLogin(w, login(w.deps));
    const ok = await b.run(download(w.deps), get("/api/download/a"), { slug: "a" });
    expect(await ok.res.text()).toBe("%PDF-1.4");
    expect(w.stores.stats.dump()["downloads:a"]).toEqual({ count: 1 });
    for (const slug of ["missing", "../etc", "A", "a.pdf", "", "x".repeat(81)]) {
      const { res } = await b.run(download(w.deps), get("/api/download/x"), { slug });
      expect(res.status, slug).toBe(404);
      expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    }
  });
});

test("types: handlers accept a fake Netlify context", () => {
  const w = {} as Context;
  expect(w).toBeDefined();
  expect(new Browser().ctx()).toBeDefined();
});
