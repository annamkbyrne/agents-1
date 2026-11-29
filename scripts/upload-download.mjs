// Owner CLI. Puts a private download into the Netlify Blobs store "files" (key dl_<slug>).
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/upload-download.mjs <slug> <path-to-file> [--dry-run]
// Uses the OWNER's own Netlify token from their shell. It is never stored in the repo or in Netlify env vars.
// Files are served only by /api/download/:slug after a session check. Streaming limit is 20 MB.
// Docs: https://docs.netlify.com/build/data-and-storage/netlify-blobs/
import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";

export const MAX_BYTES = 20 * 1024 * 1024;
export const TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
};

/** Validates and writes one file. `store` needs set(key, data, { metadata }); injected so tests need no network. */
export async function uploadDownload({ slug, path, store, dryRun = false }) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug ?? "")) throw new Error("slug must match ^[a-z0-9-]{1,80}$");
  const ext = extname(path ?? "").slice(1).toLowerCase();
  if (!TYPES[ext]) throw new Error(`file type .${ext || "?"} is not allowed (allowed: ${Object.keys(TYPES).join(", ")})`);
  const info = await stat(path);
  if (!info.isFile()) throw new Error("not a file");
  if (info.size > MAX_BYTES) throw new Error("file is larger than 20 MB (the streaming limit)");
  const metadata = { contentType: TYPES[ext], filename: `${slug}.${ext}`, sizeKb: Math.ceil(info.size / 1024) };
  if (!dryRun) await store.set(`dl_${slug}`, await readFile(path), { metadata });
  return { key: `dl_${slug}`, metadata, dryRun };
}

async function main(argv) {
  const args = argv.filter((a) => !a.startsWith("--"));
  const dryRun = argv.includes("--dry-run");
  const [slug, path] = args;
  if (!slug || !path) { console.error("Usage: node scripts/upload-download.mjs <slug> <file> [--dry-run]"); process.exitCode = 2; return; }
  let store;
  if (!dryRun) {
    const { NETLIFY_SITE_ID: siteID, NETLIFY_AUTH_TOKEN: token } = process.env;
    if (!siteID || !token) { console.error("Set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN in your shell first."); process.exitCode = 2; return; }
    const { getStore } = await import("@netlify/blobs");
    store = getStore({ name: "files", siteID, token });
  }
  const res = await uploadDownload({ slug, path, store, dryRun });
  console.log(`${dryRun ? "Would upload" : "Uploaded"} ${res.key} (${res.metadata.filename}, ${res.metadata.sizeKb} KB)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => { console.error(`Failed: ${e.message}`); process.exitCode = 1; });
}
