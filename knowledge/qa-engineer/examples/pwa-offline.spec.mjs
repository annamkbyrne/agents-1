// End-to-end PWA checks: manifest, service worker, offline navigation, never-cache rule.
import { test, expect } from "@playwright/test";

const SITE = "/pwa-mobile-expert/examples/demo-site/";

test("manifest is linked and valid @mobile", async ({ page, request }) => {
  await page.goto(SITE);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const res = await request.get(new URL(href, page.url()).toString());
  expect(res.ok()).toBeTruthy();
  expect(res.headers()["content-type"]).toContain("application/manifest+json");
  const m = await res.json();
  expect(m.display).toBe("standalone");
  expect(m.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
});

test("works offline after the first visit @mobile", async ({ page, context }) => {
  const sw = context.waitForEvent("serviceworker");
  await page.goto(SITE);
  await sw;
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled by the service worker
  await page.getByRole("link", { name: "Raise your prices without losing clients" }).click(); // cache this library page
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Raise your prices without losing clients");

  await context.setOffline(true);
  await page.goto(SITE + "library/raise-your-prices.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Raise your prices without losing clients");
  await page.goto(SITE + "library/never-visited.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're offline");
  await context.setOffline(false);
});

test("API responses never land in Cache Storage", async ({ page, context }) => {
  await context.route("**/api/**", (route) => route.fulfill({ json: { ok: true } })); // mock, per best practices
  const sw = context.waitForEvent("serviceworker");
  await page.goto(SITE);
  await sw;
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => fetch("./api/agents").then((r) => r.json()));
  const cachedUrls = await page.evaluate(async () => {
    const urls = [];
    for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) urls.push(req.url);
    return urls;
  });
  expect(cachedUrls.some((u) => u.includes("/api/"))).toBe(false);
  expect(cachedUrls.some((u) => u.endsWith("/offline.html"))).toBe(true);
});
