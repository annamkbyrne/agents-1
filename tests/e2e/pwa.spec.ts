// PWA behaviour in Chromium: offline after the first visit, /api (and login, console) never cached,
// the update banner, save for offline, install hint and sign-out clearing. Service workers and
// offline mode are Chromium-only here (docs/design/v1-architecture.md section 8).
//
// Runs against tests/e2e/pwa-fixture.ts: a small site that serves the REAL public/sw.js, manifest and
// src/scripts/*.ts. Run with:  BASE_URL=http://unused npx playwright test tests/e2e/pwa.spec.ts --project=chromium-desktop --trace off
// (BASE_URL stops the config starting `astro preview`; this spec starts its own server per test.)
import { expect, test as base, type Page } from "@playwright/test";
import { startSite, type Site } from "./pwa-fixture.ts";

const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const site = await startSite();
    await use(site);
    await site.close();
  },
});

/** Waits until the worker is active and controlling this page (after clients.claim()). */
async function controlled(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((r) => navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }));
    }
  });
}
const cacheNames = (page: Page) => page.evaluate(() => caches.keys());
const cachedPaths = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(`${k} ${new URL(r.url).pathname}`);
    return out;
  });

test.beforeEach(({ browserName }) => test.skip(browserName !== "chromium", "service worker + offline checks run on Chromium only"));

test("works offline after the first visit", async ({ page, context, site }) => {
  await page.goto(site.url + "/");
  await controlled(page);
  await page.goto(site.url + "/library/"); // a library page visited while online
  await page.reload(); // now controlled, so the response lands in pages-*

  await context.setOffline(true);

  await page.goto(site.url + "/");
  await expect(page.locator("h1")).toHaveText("Home");

  await page.goto(site.url + "/library/");
  await expect(page.locator("h1")).toHaveText("Library"); // stale copy from the cache

  // A library page never visited: offline fallback, with its precached script still running.
  await page.goto(site.url + "/library/articles/never-visited/");
  await expect(page.locator("h1")).toHaveText("You're offline");
  await expect(page.locator("#offline-body")).toBeVisible();
});

test("library pages are stale-while-revalidate", async ({ page, site }) => {
  await page.goto(site.url + "/");
  await controlled(page);
  await page.goto(site.url + "/library/");
  await page.reload();
  const first = await page.locator("#stamp").textContent();
  await page.reload(); // served from the cache; the network copy refreshes the cache behind it
  await expect.poll(async () => (await page.evaluate(async () => (await (await caches.match("/library/"))?.text())?.match(/build (\d+)/)?.[1]))).not.toBe(first?.replace("build ", ""));
});

test("/api, /login and /console are never cached", async ({ page, context, site }) => {
  await page.goto(site.url + "/");
  await controlled(page);
  const get = () => page.evaluate(async () => (await (await fetch("/api/ping")).json()).n);
  const a = await get();
  const b = await get();
  expect(b).toBeGreaterThan(a); // not served from a cache

  await page.goto(site.url + "/login");
  await page.goto(site.url + "/console/");
  await page.goto(site.url + "/");
  const paths = await cachedPaths(page);
  expect(paths.filter((p) => /\/(api|login|console)(\/|$)/.test(p.split(" ")[1]))).toEqual([]);
  expect(paths.some((p) => p.split(" ")[1] === "/sw.js")).toBe(false);

  await context.setOffline(true);
  await expect(page.evaluate(() => fetch("/api/ping").then((r) => r.status))).rejects.toThrow(); // network error, no stale answer
  await expect(page.goto(site.url + "/login")).rejects.toThrow(); // not answered from a cache
});

test("update banner: none on first install, then only a user tap reloads", async ({ page, site }) => {
  await page.goto(site.url + "/");
  await controlled(page);
  await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1));
  await page.waitForTimeout(500);
  await expect(page.locator("#update-banner")).toHaveCount(0); // first install is not an update
  expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(1); // and no reload happened
  expect(await cacheNames(page)).toContain("shell-v1");

  site.version = "v2"; // a new deploy
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update(); });
  const banner = page.locator("#update-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toHaveAttribute("role", "status");
  await expect(banner).toContainText("A new version is ready.");

  await page.waitForTimeout(500); // still no automatic reload
  expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(1);
  expect(await cacheNames(page)).toContain("shell-v1"); // old worker still in charge

  await Promise.all([page.waitForEvent("load"), banner.getByRole("button", { name: "Refresh" }).click()]);
  await controlled(page);
  expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBeUndefined(); // reloaded
  await expect.poll(() => cacheNames(page)).toEqual(expect.arrayContaining(["shell-v2"]));
  expect(await cacheNames(page)).not.toContain("shell-v1");
  await expect(page.locator("#update-banner")).toHaveCount(0);
});

test("save for offline, then sign out clears every private cache and the saved list", async ({ page, context, site }) => {
  const article = "/library/articles/raise-your-prices/";
  await page.goto(site.url + "/");
  await controlled(page);
  await page.goto(site.url + "/library/");
  await page.reload();

  const saved = await page.evaluate(async (url) => {
    const m = await import(("/_astro/" + "saved.js") as string);
    await m.save(url, { title: "Raise your prices", type: "article", sizeKb: 12 });
    return m.list();
  }, article);
  expect(saved).toMatchObject([{ url: article, title: "Raise your prices", type: "article" }]);
  expect(await cachedPaths(page)).toContain(`saved-v1 ${article}`);

  await context.setOffline(true); // the saved copy opens with no network
  await page.goto(site.url + article);
  await expect(page.locator("h1")).toHaveText("Article");
  await context.setOffline(false);

  // unsave removes both the cache entry and the list entry
  expect(await page.evaluate(async (url) => { const m = await import(("/_astro/" + "saved.js") as string); await m.unsave(url); return m.list(); }, article)).toEqual([]);
  expect(await cachedPaths(page)).not.toContain(`saved-v1 ${article}`);

  // refuses anything outside /library/ (never an API download)
  const err = await page.evaluate(async () => {
    const m = await import(("/_astro/" + "saved.js") as string);
    return m.save("/api/download/some-file", { title: "x", type: "download" }).then(() => null, (e: { code: string }) => e.code);
  });
  expect(err).toBe("not_savable");

  await page.evaluate(async (url) => { const m = await import(("/_astro/" + "saved.js") as string); await m.save(url, { title: "Raise your prices", type: "article" }); }, article);
  expect((await cachedPaths(page)).some((p) => p.startsWith("pages-") && p.endsWith("/library/"))).toBe(true);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login?signedout=1");
  expect(site.hits).toContain("POST /api/logout");
  expect((await cacheNames(page)).filter((k) => k.startsWith("pages-") || k.startsWith("saved-"))).toEqual([]);
  expect(await page.evaluate(async () => (await import(("/_astro/" + "saved.js") as string)).list())).toEqual([]);
});

test("the worker itself clears private caches on CLEAR_PRIVATE", async ({ page, site }) => {
  await page.goto(site.url + "/");
  await controlled(page);
  await page.goto(site.url + "/library/");
  await page.reload();
  await page.evaluate(async () => { const m = await import(("/_astro/" + "saved.js") as string); await m.save("/library/articles/a/", { title: "A", type: "article" }); });
  expect((await cacheNames(page)).some((k) => k.startsWith("saved-"))).toBe(true);
  const reply = await page.evaluate(async () => (await import(("/_astro/" + "saved.js") as string)).sendToWorker({ type: "CLEAR_PRIVATE" }));
  expect(reply.ok).toBe(true);
  expect((await cacheNames(page)).filter((k) => k.startsWith("pages-") || k.startsWith("saved-"))).toEqual([]);
  expect((await cacheNames(page)).some((k) => k.startsWith("shell-"))).toBe(true); // public shell stays
});

test.describe("install hint", () => {
  const promptEvent = () => {
    const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<{ outcome: string }> };
    e.prompt = async () => { (window as unknown as { __prompted: boolean }).__prompted = true; return { outcome: "accepted" }; };
    window.dispatchEvent(e);
  };

  test("Android: hidden until engaged, Install button prompts, Not now dismisses for good", async ({ page, site }) => {
    await page.goto(site.url + "/");
    await page.evaluate(promptEvent);
    await expect(page.locator("#install-hint")).toHaveCount(0); // not engaged yet
    await page.evaluate(() => window.dispatchEvent(new Event("sj:item-read")));
    const card = page.locator("#install-hint");
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Install app" }).click();
    expect(await page.evaluate(() => (window as unknown as { __prompted?: boolean }).__prompted)).toBe(true);
    await expect(card).toHaveCount(0);

    await page.evaluate(promptEvent);
    await expect(page.locator("#install-hint")).toBeVisible();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.locator("#install-hint")).toHaveCount(0);
    await page.reload();
    await page.evaluate(promptEvent);
    await expect(page.locator("#install-hint")).toHaveCount(0); // dismissed for good
  });

  test("iPhone: shows Show me how instead of a prompt", async ({ browser, site }) => {
    const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1" });
    const page = await ctx.newPage();
    await page.goto(site.url + "/");
    await page.evaluate(() => window.dispatchEvent(new Event("sj:item-read")));
    const card = page.locator("#install-hint");
    await expect(card).toBeVisible();
    await expect(card.getByRole("link", { name: "Show me how" })).toHaveAttribute("href", "/library/account/#install");
    await expect(card.getByRole("button", { name: "Install app" })).toHaveCount(0);
    await ctx.close();
  });
});
