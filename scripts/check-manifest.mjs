// Checks a manifest against the MDN / web.dev install criteria and verifies icon pixel sizes.
// Sources: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
//          https://web.dev/articles/install-criteria
// Usage: node scripts/check-manifest.mjs public/manifest.webmanifest
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** @param {Buffer} buf */
export function pngSize(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/**
 * @param {Record<string, any>} manifest
 * @param {(src: string) => Buffer} readIcon  reads an icon by its manifest `src`
 * @returns {string[]} problems (empty means OK)
 */
export function checkManifest(manifest, readIcon) {
  const problems = [];
  if (!manifest.name && !manifest.short_name) problems.push("name or short_name is required");
  if (!manifest.start_url) problems.push("start_url is required");
  if (!["fullscreen", "standalone", "minimal-ui", "window-controls-overlay"].includes(manifest.display)) {
    problems.push("display must be fullscreen, standalone, minimal-ui or window-controls-overlay");
  }
  if (manifest.prefer_related_applications === true) problems.push("prefer_related_applications must be false or absent");
  const icons = manifest.icons ?? [];
  for (const need of [192, 512]) {
    const icon = icons.find((i) => i.sizes?.split(" ").includes(`${need}x${need}`) && (i.purpose ?? "any").includes("any"));
    if (!icon) {
      problems.push(`missing ${need}x${need} icon with purpose any`);
      continue;
    }
    const { width, height } = pngSize(readIcon(icon.src));
    if (width !== need || height !== need) problems.push(`${icon.src} is ${width}x${height}, expected ${need}x${need}`);
  }
  if (!icons.some((i) => i.purpose?.includes("maskable"))) problems.push("add a maskable icon for Android launchers");
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2] ?? "public/manifest.webmanifest";
  // Root-relative icon paths ("/icons/x.png") resolve against the manifest's folder (public/).
  const readIcon = (src) => readFileSync(join(dirname(file), src.replace(/^\//, "")));
  const problems = checkManifest(JSON.parse(readFileSync(file, "utf8")), readIcon);
  console.log(problems.length ? problems.join("\n") : "manifest OK");
  process.exitCode = problems.length ? 1 : 0;
}
