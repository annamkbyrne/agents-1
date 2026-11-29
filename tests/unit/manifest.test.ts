import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkManifest, pngSize } from "../../scripts/check-manifest.mjs";

const publicDir = join(import.meta.dirname, "../../public");
const manifest = JSON.parse(readFileSync(join(publicDir, "manifest.webmanifest"), "utf8"));
const readIcon = (src: string) => readFileSync(join(publicDir, src.replace(/^\//, "")));

describe("manifest.webmanifest", () => {
  it("meets the install criteria and every icon has its declared pixel size", () => {
    expect(checkManifest(manifest, readIcon)).toEqual([]);
  });

  it("uses root paths and the brand colour", () => {
    expect(manifest).toMatchObject({ id: "/", start_url: "/?source=pwa", scope: "/", display: "standalone", theme_color: "#1f2937" });
    for (const icon of manifest.icons) expect(icon.src.startsWith("/icons/")).toBe(true);
  });

  it("has a maskable 512 icon", () => {
    const m = manifest.icons.find((i: { purpose?: string }) => i.purpose === "maskable");
    expect(m?.sizes).toBe("512x512");
  });

  it("ships a 180x180 opaque apple-touch-icon", () => {
    const buf = readIcon("/icons/apple-touch-icon.png");
    expect(pngSize(buf)).toEqual({ width: 180, height: 180 });
    expect(buf[25]).toBe(2); // PNG colour type 2 = RGB, no alpha channel
  });

  it("the checker catches common mistakes", () => {
    const bad = { ...manifest, display: "browser", prefer_related_applications: true, icons: manifest.icons.slice(1) };
    const problems = checkManifest(bad, readIcon);
    expect(problems.some((p) => p.includes("display"))).toBe(true);
    expect(problems.some((p) => p.includes("prefer_related_applications"))).toBe(true);
    expect(problems.some((p) => p.includes("192x192"))).toBe(true);
  });
});
