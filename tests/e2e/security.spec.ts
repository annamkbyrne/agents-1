// [e2e] ST-06, ST-35/36 (see console.spec.ts), ST-48, ST-51 (browser side), ST-54, ST-56, ST-66.
// Under test: the built site served by `astro preview` (dist/), src/pages/login/**, public/sw.js, netlify.toml headers.
//
// What `astro preview` can and cannot show (docs/security/threat-model.md R6, R7):
//  - It sends NO security headers, runs NO Edge gate and NO Functions. So:
//  - CSP is enforced here by copying the exact Content-Security-Policy value out of netlify.toml onto every
//    document response (`withNetlifyCsp`). The browser then reports any inline script/style/handler as a
//    `securitypolicyviolation`. This tests the pages against the real policy; it does NOT prove Netlify sends
//    the header: that is the @preview checks below (ST-56).
//  - /api/** is mocked per test with page.route. Nothing here calls Claude, GitHub or Netlify.
// Tests tagged @preview need a real Netlify deploy preview (edge gate, real headers, real Functions). They are
// test.fixme unless BASE_URL points at a non-loopback host (or NETLIFY_TARGET=1), so they show as skipped, never as passing. Run them later with:
//   BASE_URL=https://<deploy-preview> npx playwright test --grep @preview --trace off
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";

const ROOT = process.cwd();
// BASE_URL on a loopback host is just another `astro preview` (no gate, no headers), so it does not count.
// Use NETLIFY_TARGET=1 to opt in when BASE_URL points at `netlify dev` on localhost.
const ON_PREVIEW = !!process.env.BASE_URL && (process.env.NETLIFY_TARGET === "1" || !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(process.env.BASE_URL));
const PREVIEW_REASON = "needs a Netlify deploy preview (Edge gate, headers, Functions): set BASE_URL to the preview URL and run `--grep @preview`";

/** The CSP netlify.toml sends on /* (R6). Fails loudly if the file or the header is missing. */
function netlifyCsp(): string {
  const toml = readFileSync(join(ROOT, "netlify.toml"), "utf8");
  const m = /for\s*=\s*"\/\*"[\s\S]*?Content-Security-Policy\s*=\s*"([^"]+)"/.exec(toml);
  if (!m) throw new Error('netlify.toml has no Content-Security-Policy under [[headers]] for = "/*"');
  return m[1];
}

/** Adds the netlify.toml CSP to document responses so the browser enforces it. */
async function withNetlifyCsp(page: Page): Promise<void> {
  const csp = netlifyCsp();
  await page.route("**/*", async (route: Route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": csp } });
  });
}

/** Records every CSP violation and every request to a non-local origin, from the first script on. */
async function watchViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[] };
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => w.__csp.push(`${e.violatedDirective} blocked ${e.blockedURI || "inline"} (${e.sourceFile ?? ""}:${e.lineNumber})`));
  });
  return () => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
}

const DIST = join(ROOT, "dist");
function firstPage(section: string): string | null {
  const dir = join(DIST, "library", section);
  if (!existsSync(dir)) return null;
  const id = readdirSync(dir, { withFileTypes: true }).find((d) => d.isDirectory() && existsSync(join(dir, d.name, "index.html")));
  return id ? `/library/${section}/${id.name}/` : null;
}

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

/** A mocked owner session API for the pages that call it. */
async function mockApi(page: Page, opts: { session?: { status: number; body?: unknown } } = {}): Promise<string[]> {
  const calls: string[] = [];
  await page.route("**/api/**", (route) => {
    const u = new URL(route.request().url());
    calls.push(`${route.request().method()} ${u.pathname}`);
    if (u.pathname === "/api/session") return route.fulfill(json(opts.session?.body ?? { error: { code: "unauthorized", message: "x" } }, opts.session?.status ?? 401));
    if (u.pathname === "/api/login") return route.fulfill(json({ ok: true }));
    if (u.pathname === "/api/logout") return route.fulfill(json({ ok: true }));
    if (u.pathname === "/api/agents") return route.fulfill(json({ agents: [] }));
    if (u.pathname === "/api/proposals") return route.fulfill(json({ proposals: [] }));
    return route.fulfill(json({ error: { code: "not_found", message: "x" } }, 404));
  });
  return calls;
}

test.describe("CSP and inline code (ST-51, browser side)", () => {
  // The service worker would answer navigations itself, bypassing page.route: keep it out of these checks.
  test.use({ serviceWorkers: "block" });

  test("the netlify.toml CSP forbids inline script and style (assumption the tests below rely on)", () => {
    const csp = netlifyCsp();
    expect(csp).toMatch(/script-src 'self'(;|$)/);
    expect(csp).toMatch(/style-src 'self'(;|$)/);
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
  });

  const pages = [
    ["home", "/"],
    ["login", "/login/"],
    ["owner login", "/login/owner/"],
    ["offline", "/offline/"],
    ["library", "/library/"],
    ["saved", "/library/saved/"],
    ["account", "/library/account/"],
    ["article", firstPage("articles")],
    ["training", firstPage("trainings")],
    ["download", firstPage("downloads")],
    ["console", "/console/"],
  ] as const;

  for (const [name, path] of pages) {
    test(`${name}: no inline script, style or handler, and no CSP violation when the page runs`, async ({ page }) => {
      expect(path, `no built page found for "${name}" (is dist/ built?)`).not.toBeNull();
      await withNetlifyCsp(page);
      const violations = await watchViolations(page);
      const consoleCsp: string[] = [];
      page.on("console", (m) => { if (/content security policy/i.test(m.text())) consoleCsp.push(m.text()); });
      await mockApi(page, { session: { status: 200, body: { role: "owner" } } });

      const response = await page.goto(path!);
      expect(response?.status(), `GET ${path}`).toBe(200);
      expect(response?.headers()["content-security-policy"], "CSP header added by the test").toBe(netlifyCsp());
      await page.waitForLoadState("networkidle");

      // The live DOM, after scripts ran: nothing inline may have been added either.
      const inline = await page.evaluate(() => ({
        scripts: [...document.querySelectorAll("script:not([src])")].filter((s) => s.getAttribute("type") !== "application/ld+json").length,
        styles: document.querySelectorAll("style").length,
        styleAttrs: document.querySelectorAll("[style]").length,
        handlers: [...document.querySelectorAll("*")].flatMap((el) => el.getAttributeNames().filter((a) => a.startsWith("on")).map((a) => `${el.tagName}.${a}`)),
        javascriptUrls: document.querySelectorAll('a[href^="javascript:" i], iframe[src^="javascript:" i]').length,
      }));
      expect(inline).toEqual({ scripts: 0, styles: 0, styleAttrs: 0, handlers: [], javascriptUrls: 0 });
      expect(await violations(), "securitypolicyviolation events").toEqual([]);
      expect(consoleCsp).toEqual([]);
    });
  }
});

test.describe("login next= handling (ST-48)", () => {
  test.use({ serviceWorkers: "block" });

  // From docs/security/threat-model.md ST-48. Only "/console/" survives; everything else becomes /library/.
  const evil = [
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "/library/../console",
    "/%2F%2Fevil.example",
    "javascript:alert(1)",
    "/library/%5Cevil.example",
    "/login/",
    "/api/logout",
  ];

  async function watchEvil(page: Page): Promise<string[]> {
    const hits: string[] = [];
    await page.route((url) => url.hostname === "evil.example", (route) => { hits.push(route.request().url()); return route.abort(); });
    return hits;
  }

  for (const next of evil) {
    test(`after sign in, next=${next} lands on /library/ on this origin`, async ({ page, baseURL }) => {
      const hits = await watchEvil(page);
      await mockApi(page);
      const sessionChecked = page.waitForResponse("**/api/session");
      await page.goto(`/login/?next=${encodeURIComponent(next)}`);
      await sessionChecked; // the form's submit handler is attached by now
      await page.getByLabel("Access code").fill("test-code");
      await Promise.all([page.waitForURL(/\/library\/?$/), page.getByRole("button", { name: "Sign in" }).click()]);
      expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
      expect(new URL(page.url()).pathname).toBe("/library/");
      expect(hits).toEqual([]);
    });

    test(`already signed in, next=${next} redirects to /library/ on this origin`, async ({ page, baseURL }) => {
      const hits = await watchEvil(page);
      await mockApi(page, { session: { status: 200, body: { role: "client" } } });
      await page.goto(`/login/?next=${encodeURIComponent(next)}`);
      await page.waitForURL(/\/library\/?$/);
      expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
      expect(hits).toEqual([]);
    });
  }

  test("next=/console/ is kept (owner sign in)", async ({ page }) => {
    const calls = await mockApi(page);
    const sessionChecked = page.waitForResponse("**/api/session");
    await page.goto(`/login/owner/?next=${encodeURIComponent("/console/")}`);
    await sessionChecked;
    await page.getByLabel("Password").fill("test-password");
    await Promise.all([page.waitForURL(/\/console\/?$/), page.getByRole("button", { name: "Sign in" }).click()]);
    expect(calls).toContain("POST /api/login");
  });

  test("the owner-sign-in link carries only the sanitised next value", async ({ page }) => {
    await mockApi(page);
    await page.goto(`/login/?next=${encodeURIComponent("//evil.example")}`);
    await expect(page.getByRole("link", { name: "Owner sign in" })).toHaveAttribute("href", /\?next=%2Flibrary%2F$/);
  });
});

/** Waits until the worker controls this page. */
async function controlled(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
  });
}
const cachedEntries = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(`${k} ${new URL(r.url).pathname}${new URL(r.url).search}`);
    return out;
  });
/** Same message the page script uses to save a library page for offline (public/sw.js SAVE). */
const saveViaWorker = (page: Page, url: string) =>
  page.evaluate(
    (u) =>
      new Promise<{ ok: boolean; code?: string }>((resolve) => {
        const ch = new MessageChannel();
        ch.port1.onmessage = (e) => resolve(e.data);
        navigator.serviceWorker.controller!.postMessage({ type: "SAVE", url: u }, [ch.port2]);
      }),
    url,
  );

test.describe("service worker and private caches (ST-54), real build, Chromium only", () => {
  test.beforeEach(({ browserName }) => test.skip(browserName !== "chromium", "service worker checks run on Chromium only"));

  test("/api, /login and /console are never cached, even when the page fetches them", async ({ page }) => {
    const calls = await mockApi(page, { session: { status: 200, body: { role: "owner" } } });
    await page.goto("/");
    await controlled(page);
    for (const path of ["/login/", "/login/owner/", "/console/", "/library/"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    await page.evaluate(async () => {
      for (const p of ["/api/session", "/api/agents", "/api/proposals", "/api/download/x"]) await fetch(p, { credentials: "same-origin" }).catch(() => undefined);
      await fetch("/api/login", { method: "POST", body: "{}" }).catch(() => undefined);
    });
    expect(calls.length, "the mocked API was actually reached").toBeGreaterThan(0);
    const entries = await cachedEntries(page);
    expect(entries.length, "something was cached, so this check can fail").toBeGreaterThan(0);
    expect(entries.filter((e) => /\s\/(api|login|console)(\/|$|\?)/.test(e))).toEqual([]);
  });

  test("/library/ pages are cached for offline use, and the worker refuses to save an API path", async ({ page, context }) => {
    await mockApi(page);
    const article = firstPage("articles")!;
    await page.goto("/");
    await controlled(page);
    await page.goto("/library/");
    await page.reload(); // controlled now, so the page lands in pages-*
    expect((await cachedEntries(page)).some((e) => e.startsWith("pages-") && e.endsWith(" /library/"))).toBe(true);
    expect(await saveViaWorker(page, article)).toEqual({ ok: true });
    expect(await cachedEntries(page)).toContain(`saved-v1 ${article}`);
    expect(await saveViaWorker(page, "/api/download/some-file")).toMatchObject({ ok: false, code: "not_savable" });
    expect(await saveViaWorker(page, "/console/")).toMatchObject({ ok: false, code: "not_savable" });
    await context.setOffline(true);
    await page.goto(article);
    await expect(page.locator("h1")).toBeVisible(); // served from the saved copy
    await context.setOffline(false);
  });

  test("sign out clears every private cache and keeps the public shell", async ({ page }) => {
    const calls = await mockApi(page);
    const article = firstPage("articles")!;
    await page.goto("/");
    await controlled(page);
    await page.goto("/library/");
    await page.reload();
    expect(await saveViaWorker(page, article)).toEqual({ ok: true });
    const before = await cachedEntries(page);
    expect(before.some((e) => e.startsWith("pages-"))).toBe(true);
    expect(before.some((e) => e.startsWith("saved-"))).toBe(true);

    await page.goto("/library/account/");
    await page.getByRole("button", { name: "Sign out" }).first().click();
    await page.locator("#signout-dialog").getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login?signedout=1");
    expect(calls).toContain("POST /api/logout");

    const after = await cachedEntries(page);
    expect(after.filter((e) => /\s\/library\//.test(e))).toEqual([]);
    expect(after.filter((e) => e.startsWith("pages-") || e.startsWith("saved-"))).toEqual([]);
    expect(after.some((e) => e.startsWith("shell-")), "public shell stays so the offline page still works").toBe(true);
    await expect(page.getByRole("status").filter({ hasText: "signed out" })).toBeVisible();
  });

  test("a failed sign out clears nothing and tells the reader", async ({ page }) => {
    await page.route("**/api/logout", (route) => route.fulfill(json({ error: { code: "internal", message: "x" } }, 500)));
    await page.route("**/api/session", (route) => route.fulfill(json({ role: "client" })));
    const article = firstPage("articles")!;
    await page.goto("/");
    await controlled(page);
    await page.goto("/library/");
    await page.reload();
    expect(await saveViaWorker(page, article)).toEqual({ ok: true });
    await page.goto("/library/account/");
    await page.getByRole("button", { name: "Sign out" }).first().click();
    await page.locator("#signout-dialog").getByRole("button", { name: "Sign out" }).click();
    await expect(page.locator("#signout-error")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/library/account/");
    expect(await cachedEntries(page)).toContain(`saved-v1 ${article}`);
  });
});

test.describe("deploy preview only (@preview)", () => {
  // These bodies were written from docs/security/threat-model.md and have not been run against a real preview.
  // Treat the first run as a check of the test as well as of the site.
  test.fixme(!ON_PREVIEW, PREVIEW_REASON);

  test("ST-06 anonymous GET of gated paths redirects to login or 404, never 200 @preview", { tag: "@preview" }, async ({ request }) => {
    for (const path of ["/console/", "/CONSOLE/", "/console%2F", "/library/", "/library/search-index.json", "/library/articles/"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect([301, 302, 303, 307, 308, 404], `${path} gave ${res.status()}`).toContain(res.status());
      if (res.status() !== 404) expect(res.headers().location ?? "", path).toMatch(/\/login/);
      expect(res.headers()["cache-control"] ?? "", path).toMatch(/no-store/);
    }
  });

  test("ST-56 headers match R6 (static pages) and R7 (functions) @preview", { tag: "@preview" }, async ({ request }) => {
    const home = await request.get("/");
    const h = home.headers();
    expect(h["content-security-policy"]).toBe(netlifyCsp());
    for (const k of ["strict-transport-security", "x-content-type-options", "referrer-policy", "permissions-policy", "cross-origin-opener-policy"]) expect(h[k], k).toBeTruthy();
    expect(h["content-security-policy"]).not.toMatch(/unsafe-/);
    const api = await request.get("/api/session");
    expect([401, 403]).toContain(api.status());
    expect(api.headers()["cache-control"]).toMatch(/no-store/);
    expect(api.headers()["x-content-type-options"]).toBe("nosniff");
    expect(api.headers()["access-control-allow-origin"]).toBeUndefined();
  });

  test("ST-66 /.netlify/functions/<name> is 404 for every function @preview", { tag: "@preview" }, async ({ request }) => {
    const names = readdirSync(join(ROOT, "netlify/functions")).filter((f) => /\.mts$/.test(f)).map((f) => f.replace(/\.mts$/, ""));
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) {
      const res = await request.get(`/.netlify/functions/${n}`);
      expect(res.status(), n).toBe(404);
    }
  });
});
