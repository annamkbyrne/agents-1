import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { anySchema, downloadSchema } from "./content-schema.mjs";
import { buildIndexes, search } from "./build-search-index.mjs";

const frontMatter = (path) => parse(/^---\n([\s\S]*?)\n---/.exec(readFileSync(new URL(path, import.meta.url), "utf8"))[1]);

test("the content-editor's example article passes the schema", () => {
  const data = anySchema.parse(frontMatter("../../content-editor/examples/raise-your-prices.md"));
  assert.equal(data.type, "article");
  assert.ok(data.published instanceof Date);
});

test("bad front matter is rejected with a readable reason", () => {
  const r = downloadSchema.safeParse({ title: "Pricing calculator", type: "download", pillar: "offer-pricing",
    summary: "A spreadsheet that works out your new rates.", published: "2026-12-01",
    file: "/downloads/pricing.xlsx", file_type: "Excel", file_size_kb: 48 });
  assert.equal(r.success, false);
  assert.match(JSON.stringify(r.error.issues), /never from public/);
  assert.equal(anySchema.safeParse({ title: "Hello world", type: "article", pillar: "nope", summary: "x".repeat(30), published: "2026-12-01", reading_minutes: 4 }).success, false);
});

test("search indexes: private has everything, public only public items; search matches all words", () => {
  const entries = [
    { slug: "about", public: true, data: { title: "About The Solo Journal", summary: "What this is", pillar: "systems-time", type: "article", tags: [] } },
    { slug: "raise-your-prices", public: false, data: { title: "Raise your prices", summary: "A script for your next price rise", pillar: "offer-pricing", type: "article", tags: ["pricing"] } },
  ];
  const { public: pub, private: priv } = buildIndexes(entries);
  assert.equal(pub.length, 1);
  assert.equal(priv.length, 2);
  assert.deepEqual(search(priv, "price script").map((e) => e.slug), ["raise-your-prices"]);
  assert.deepEqual(search(pub, "price"), []);
});
