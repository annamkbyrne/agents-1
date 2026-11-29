// Build-time search indexes (no search API). Runs after `astro build`.
//   dist/search-index.json          public items (none in v1: every item is members-only)
//   dist/library/search-index.json  everything; served only behind the /library gate
// Ported from knowledge/frontend-engineer/examples/build-search-index.mjs.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { anySchema } from "../src/content/schema.ts";

const meta = (d) => {
  if (d.type === "article") return `${d.reading_minutes} min read`;
  if (d.type === "training") return `${d.lessons.length} ${d.lessons.length === 1 ? "lesson" : "lessons"}`;
  return `${d.file_type}, ${d.file_size_kb >= 1024 ? `${(d.file_size_kb / 1024).toFixed(1).replace(/\.0$/, "")} MB` : `${d.file_size_kb} KB`}`;
};

export function buildIndexes(entries) {
  const toEntry = ({ slug, data }) => ({
    slug, title: data.title, summary: data.summary, pillar: data.pillar, type: data.type, tags: data.tags ?? [],
    published: new Date(data.published).toISOString().slice(0, 10), meta: meta(data),
  });
  const byDate = (a, b) => b.published.localeCompare(a.published);
  return { public: entries.filter((e) => e.public).map(toEntry).sort(byDate), private: entries.map(toEntry).sort(byDate) };
}

export function readEntries(contentDir) {
  const entries = [];
  for (const dir of ["articles", "trainings", "downloads"]) {
    let files = [];
    try { files = readdirSync(join(contentDir, dir)).filter((f) => f.endsWith(".md")); } catch { /* empty collection */ }
    for (const f of files) {
      const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(contentDir, dir, f), "utf8"));
      if (!m) throw new Error(`${dir}/${f}: no front matter`);
      entries.push({ slug: basename(f, ".md"), public: false, data: anySchema.parse(parse(m[1])) });
    }
  }
  return entries;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("..", import.meta.url);
  const { public: pub, private: priv } = buildIndexes(readEntries(fileURLToPath(new URL("src/content", root))));
  const dist = fileURLToPath(new URL("dist", root));
  mkdirSync(join(dist, "library"), { recursive: true });
  writeFileSync(join(dist, "search-index.json"), JSON.stringify(pub));
  writeFileSync(join(dist, "library", "search-index.json"), JSON.stringify(priv));
  console.log(`search index: ${pub.length} public, ${priv.length} private`);
}
