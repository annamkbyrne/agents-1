// Automated accessibility scan with axe (playwright.dev/docs/accessibility-testing).
// Automated checks catch only part of the issues; manual keyboard and screen-reader passes still apply.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const [name, path] of [
  ["home", "/pwa-mobile-expert/examples/demo-site/"],
  ["article", "/pwa-mobile-expert/examples/demo-site/library/raise-your-prices.html"],
  ["offline page", "/pwa-mobile-expert/examples/demo-site/offline.html"],
]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`${name} has no WCAG A/AA violations (${colorScheme}) @mobile`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(results.violations).toEqual([]);
    });
  }
}
