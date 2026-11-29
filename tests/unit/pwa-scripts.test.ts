import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stamp, versionFrom, PLACEHOLDER } from "../../scripts/stamp-sw.mjs";
import { installMode, shouldShowHint } from "../../src/scripts/install-hint.ts";

describe("stamp-sw", () => {
  it("uses COMMIT_REF, sanitised, else dev-<timestamp>", () => {
    expect(versionFrom({ COMMIT_REF: "abc123" }, 1)).toBe("abc123");
    expect(versionFrom({ COMMIT_REF: 'a";b' }, 1)).toBe("ab");
    expect(versionFrom({}, 42)).toBe("dev-42");
  });
  it("replaces every placeholder and refuses a second stamp", () => {
    const src = readFileSync(join(import.meta.dirname, "../../public/sw.js"), "utf8");
    expect(src).toContain(`const VERSION = "${PLACEHOLDER}"`);
    const out = stamp(src, "v9");
    expect(out).not.toContain(PLACEHOLDER);
    expect(out).toContain('const VERSION = "v9"');
    expect(() => stamp(out, "v10")).toThrow();
  });
});

describe("sw.js rules", () => {
  const src = readFileSync(join(import.meta.dirname, "../../public/sw.js"), "utf8");
  it("never caches api, login or console", () => {
    expect(src).toContain("/^\\/(api|login|console)(\\/|$)/");
  });
  it("handles the four messages", () => {
    for (const t of ["SKIP_WAITING", "SAVE", "UNSAVE", "CLEAR_PRIVATE"]) expect(src).toContain(`case "${t}"`);
  });
});

describe("install-hint logic", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)";
  it("picks the mode", () => {
    expect(installMode({ userAgent: iphone, standalone: false, hasPromptEvent: false })).toBe("ios-instructions");
    expect(installMode({ userAgent: "Android Chrome", standalone: false, hasPromptEvent: true })).toBe("prompt");
    expect(installMode({ userAgent: iphone, standalone: true, hasPromptEvent: true })).toBe("installed");
    expect(installMode({ userAgent: "Firefox", standalone: false, hasPromptEvent: false })).toBe("none");
  });
  it("shows only after engagement, until dismissed, never when installed", () => {
    expect(shouldShowHint({ mode: "prompt", engaged: false, dismissed: false })).toBe(false);
    expect(shouldShowHint({ mode: "prompt", engaged: true, dismissed: false })).toBe(true);
    expect(shouldShowHint({ mode: "ios-instructions", engaged: true, dismissed: true })).toBe(false);
    expect(shouldShowHint({ mode: "installed", engaged: true, dismissed: false })).toBe(false);
    expect(shouldShowHint({ mode: "none", engaged: true, dismissed: false })).toBe(false);
  });
});
