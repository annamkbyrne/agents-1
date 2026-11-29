import { defineConfig, devices } from "@playwright/test";

// Runs against the built dist/ served by `astro preview`. Preview has no Edge gate and no
// Functions, so static pages are reachable directly and /api/** is mocked per test.
// Set BASE_URL to target `netlify dev` or a deploy preview (then no webServer is started).
const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  use: { baseURL: BASE_URL, trace: "off" },
  webServer: process.env.BASE_URL
    ? undefined
    : // --ignore-lock: astro preview refuses to start (and exits) when another instance holds its lock file.
    // The manifest is a static file in public/, so readiness does not depend on any page existing.
    { command: "npx astro preview --port 4321 --ignore-lock", url: "http://localhost:4321/manifest.webmanifest", reuseExistingServer: !process.env.CI, timeout: 60_000 },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
  ],
});
