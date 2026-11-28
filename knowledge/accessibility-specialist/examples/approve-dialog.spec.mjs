// Verifies the APG modal dialog pattern on the Approve confirmation.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const URL_ = "/accessibility-specialist/examples/approve-dialog.html";

test("dialog is labelled, takes focus, wraps Tab, closes on Escape and returns focus @mobile", async ({ page }) => {
  await page.goto(URL_);
  await page.getByRole("button", { name: "Approve and publish" }).click();

  const dialog = page.getByRole("dialog", { name: "Publish this change?" });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeFocused();
  await page.keyboard.press("Tab"); // wraps to first
  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Shift+Tab"); // wraps to last
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Approve and publish" })).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("Not published.");
});

test("open dialog has no axe violations and targets are at least 24x24 (44 preferred)", async ({ page }) => {
  await page.goto(URL_);
  await page.getByRole("button", { name: "Approve and publish" }).click();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations).toEqual([]);
  for (const name of ["Cancel", "Publish"]) {
    const box = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});
