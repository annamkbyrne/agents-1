import { defineConfig } from "vitest/config";

// `npm test` runs unit and function tests only. Post-build scans (tests/dist) need a built dist/,
// so they run only when asked for: `npm run test:dist` (= vitest run --dir tests/dist).
// The argv check keeps one config file working for both scripts without touching package.json.
const distRun = process.argv.some((a) => a.replace(/\\/g, "/").includes("tests/dist"));

export default defineConfig({
  test: {
    include: distRun ? ["**/*.test.ts"] : ["tests/unit/**/*.test.ts", "tests/functions/**/*.test.ts"],
    exclude: ["tests/e2e/**", ...(distRun ? [] : ["tests/dist/**"]), "node_modules/**", "knowledge/**"],
    environment: "node",
    // netlify/functions/_generated/agents.json is git-ignored; tests that import it need it on a clean checkout.
    globalSetup: ["./tests/global-setup.ts"],
  },
});
