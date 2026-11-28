import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { checkManifest } from "./check-manifest.mjs";

const site = join(fileURLToPath(new URL(".", import.meta.url)), "demo-site");
const manifest = JSON.parse(readFileSync(join(site, "manifest.webmanifest"), "utf8"));
const readIcon = (src) => readFileSync(join(site, src));

test("demo manifest meets the install criteria and icons are real sizes", () => {
  assert.deepEqual(checkManifest(manifest, readIcon), []);
});

test("checker catches common mistakes", () => {
  const bad = { ...manifest, display: "browser", prefer_related_applications: true, icons: manifest.icons.slice(1) };
  const problems = checkManifest(bad, readIcon);
  assert.ok(problems.some((p) => p.includes("display")));
  assert.ok(problems.some((p) => p.includes("prefer_related_applications")));
  assert.ok(problems.some((p) => p.includes("192x192")));
});

test("install mode logic: iOS gets instructions, Chromium gets the button", async () => {
  // install-hint.js touches the DOM at import, so test its pure function by evaluating just that export.
  const src = readFileSync(join(site, "install-hint.js"), "utf8");
  const fn = src.slice(src.indexOf("export function installMode"), src.indexOf("let installPrompt")).replace("export ", "");
  const installMode = new Function(`${fn}; return installMode;`)();
  assert.equal(installMode({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", standalone: false, hasPromptEvent: false }), "ios-instructions");
  assert.equal(installMode({ userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/140", standalone: false, hasPromptEvent: true }), "prompt");
  assert.equal(installMode({ userAgent: "any", standalone: true, hasPromptEvent: true }), "installed");
  assert.equal(installMode({ userAgent: "Firefox", standalone: false, hasPromptEvent: false }), "none");
});
