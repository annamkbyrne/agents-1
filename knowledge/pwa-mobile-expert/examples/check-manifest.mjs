// Checks a manifest against MDN/web.dev install criteria and verifies icon pixel sizes.
// Usage: node check-manifest.mjs demo-site/manifest.webmanifest
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function pngSize(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export function checkManifest(manifest, readIcon) {
  const problems = [];
  if (!manifest.name && !manifest.short_name) problems.push("name or short_name is required");
  if (!manifest.start_url) problems.push("start_url is required");
  if (!["fullscreen", "standalone", "minimal-ui", "window-controls-overlay"].includes(manifest.display)) problems.push("display must be fullscreen, standalone, minimal-ui or window-controls-overlay");
  if (manifest.prefer_related_applications === true) problems.push("prefer_related_applications must be false or absent");
  const icons = manifest.icons ?? [];
  for (const need of [192, 512]) {
    const icon = icons.find((i) => i.sizes?.split(" ").includes(`${need}x${need}`) && (i.purpose ?? "any").includes("any"));
    if (!icon) { problems.push(`missing ${need}x${need} icon with purpose any`); continue; }
    const { width, height } = pngSize(readIcon(icon.src));
    if (width !== need || height !== need) problems.push(`${icon.src} is ${width}x${height}, expected ${need}x${need}`);
  }
  if (!icons.some((i) => i.purpose?.includes("maskable"))) problems.push("add a maskable icon for Android launchers");
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2];
  const problems = checkManifest(JSON.parse(readFileSync(file, "utf8")), (src) => readFileSync(join(dirname(file), src)));
  console.log(problems.length ? problems.join("\n") : "manifest OK");
  process.exitCode = problems.length ? 1 : 0;
}
