import { defineConfig } from "astro/config";
// Static output; every script and style in a file so the CSP (no 'unsafe-inline') holds.
export default defineConfig({
  output: "static",
  build: { inlineStylesheets: "never", format: "directory" },
  vite: { build: { assetsInlineLimit: 0 } },
});
