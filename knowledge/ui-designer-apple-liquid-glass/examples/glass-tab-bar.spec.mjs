// Checks the glass tab bar in a real browser: glass applied, tap targets, focus not obscured, axe.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const URL_ = "/ui-designer-apple-liquid-glass/examples/glass-tab-bar.html";

test("glass tab bar: blur applied, targets >= 44px, labelled tabs @mobile", async ({ page }) => {
  await page.goto(URL_);
  const nav = page.getByRole("navigation", { name: "Main" });
  const filter = await nav.evaluate((el) => getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter);
  expect(filter).toContain("blur(20px)");
  for (const name of ["Home", "Library", "Saved", "Account"]) {
    const box = await nav.getByRole("link", { name }).boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await expect(nav.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
});

test("WCAG 2.4.11: the last card is not hidden under the bar when focused @mobile", async ({ page }) => {
  await page.goto(URL_);
  const last = page.locator("#last-card");
  await last.focus();
  const card = await last.boundingBox();
  const bar = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  expect(card.y + card.height).toBeLessThanOrEqual(bar.y); // fully above the bar
});

for (const colorScheme of ["light", "dark"]) {
  test(`no axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(URL_);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(results.violations).toEqual([]);
  });
}
