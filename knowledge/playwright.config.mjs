// Playwright config for the browser examples in knowledge/*/examples/*.spec.mjs.
// Patterns from https://playwright.dev/docs/emulation and /docs/best-practices.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*/examples/**/*.spec.mjs",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", trace: "off" },
  webServer: { command: "node qa-engineer/examples/static-server.mjs", url: "http://localhost:4173/pwa-mobile-expert/examples/demo-site/", reuseExistingServer: true },
  projects: [
    // Service workers are only supported on Chromium-based browsers (playwright.dev/docs/service-workers).
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
});
