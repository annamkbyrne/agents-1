import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { anySchema, downloadSchema } from "../../src/content/schema.ts";
import { matchesQuery, matchesFilters, parseFilterParams } from "../../src/lib/filter.ts";
import { setLessonDone, nextLessonIndex, parseProgress, emptyProgress, progressSummary } from "../../src/lib/progress.ts";
import { itemMeta, lessonTitle, itemHref } from "../../src/lib/site.ts";
import { viewPayload } from "../../src/lib/stats.ts";
import { downloadMessage, filenameFrom } from "../../src/lib/download-text.ts";
import { safeNext } from "../../src/pages/login/_next.ts";
import { buildIndexes, readEntries } from "../../scripts/build-search-index.mjs";

describe("content", () => {
  it("every content file passes the schema", () => {
    const entries = readEntries(fileURLToPath(new URL("../../src/content", import.meta.url)));
    expect(entries.length).toBeGreaterThan(0);
  });
  it("rejects public/ download paths", () => {
    const r = downloadSchema.safeParse({ title: "Pricing calculator", type: "download", pillar: "offer-pricing", summary: "A spreadsheet that works out rates.", published: "2026-12-01", file: "/downloads/p.xlsx", file_type: "Excel", file_size_kb: 48 });
    expect(r.success).toBe(false);
  });
  it("rejects an unknown pillar", () => {
    expect(anySchema.safeParse({ title: "Hello world", type: "article", pillar: "nope", summary: "x".repeat(30), published: "2026-12-01", reading_minutes: 4 }).success).toBe(false);
  });
  it("private index has everything, public only public items", () => {
    const e = (slug: string, pub: boolean) => ({ slug, public: pub, data: { title: slug, summary: "s", pillar: "systems-time", type: "article", reading_minutes: 3, tags: [], published: new Date("2026-12-01") } });
    const { public: pub, private: priv } = buildIndexes([e("a", true), e("b", false)]);
    expect([pub.length, priv.length]).toEqual([1, 2]);
  });
});

describe("filter", () => {
  const e = { slug: "x", title: "Raise your prices", summary: "A script", pillar: "offer-pricing", type: "article", tags: ["pricing"] };
  it("needs every word", () => {
    expect(matchesQuery(e, "price script")).toBe(true);
    expect(matchesQuery(e, "price banana")).toBe(false);
  });
  it("combines type and pillar", () => {
    expect(matchesFilters(e, { type: "download", pillar: "all", query: "" })).toBe(false);
  });
  it("ignores unknown URL values", () => {
    expect(parseFilterParams("?type=evil&pillar=offer-pricing", ["article"], ["offer-pricing"])).toMatchObject({ type: "all", pillar: "offer-pricing" });
  });
});

describe("progress", () => {
  it("marks lessons and finds the next one", () => {
    let p = emptyProgress("T", 3);
    p = setLessonDone(p, 0, true, 1);
    expect(nextLessonIndex(p)).toBe(1);
    expect(progressSummary(p)).toBe("1 of 3 lessons done");
    expect(nextLessonIndex(setLessonDone(setLessonDone(p, 1, true, 2), 2, true, 3))).toBeNull();
  });
  it("ignores out-of-range lessons and bad stored data", () => {
    const p = emptyProgress("T", 2);
    expect(setLessonDone(p, 5, true, 1)).toBe(p);
    expect(parseProgress("{nope")).toBeNull();
  });
});

describe("site helpers", () => {
  it("formats meta, titles and links", () => {
    expect(itemMeta({ type: "download", file_type: "Excel", file_size_kb: 48 })).toBe("Excel, 48 KB");
    expect(lessonTitle("lesson-1-name-your-result")).toBe("Name your result");
    expect(itemHref("article", "a")).toBe("/library/articles/a/");
  });
});

describe("safeNext (ST-48)", () => {
  const o = "https://site.example";
  it.each(["//evil.example", "/\\evil.example", "https://evil.example", "/library/../console", "/%2F%2Fevil.example", "javascript:alert(1)"])("rejects %s", (v) => {
    expect(safeNext(v, o)).toBe("/library/");
  });
  it("accepts console and library paths", () => {
    expect(safeNext("/console/", o)).toBe("/console/");
    expect(safeNext("/library/articles/a/", o)).toBe("/library/articles/a/");
  });
  it("defaults clients to the library when there is no next", () => {
    expect(safeNext(null, o)).toBe("/library/");
    expect(safeNext("", o, "client")).toBe("/library/");
  });
  it("defaults the owner to the console when there is no next", () => {
    expect(safeNext(null, o, "owner")).toBe("/console/");
    expect(safeNext(undefined, o, "owner")).toBe("/console/");
  });
  it("still rejects unsafe next for the owner", () => {
    expect(safeNext("//evil.example", o, "owner")).toBe("/library/");
  });
});

describe("view stats payload", () => {
  it("builds {slug, type} only", () => {
    expect(viewPayload("raise-your-prices", "article")).toEqual({ slug: "raise-your-prices", type: "article" });
  });
  it("rejects bad slugs and types", () => {
    expect(viewPayload("../x", "article")).toBeNull();
    expect(viewPayload("a", "other")).toBeNull();
    expect(viewPayload(undefined, "article")).toBeNull();
  });
});

describe("download messages", () => {
  it("401 asks to sign in", () => {
    expect(downloadMessage(401, true)).toMatchObject({ signIn: true });
  });
  it("other errors use the flow copy", () => {
    expect(downloadMessage(500, true).text).toBe("The download didn't finish. Try again.");
    expect(downloadMessage(404, true).text).toBe("This download is no longer available.");
  });
  it("offline wins", () => {
    expect(downloadMessage(0, false).text).toMatch(/offline/);
  });
  it("reads the filename from Content-Disposition", () => {
    expect(filenameFrom('attachment; filename="pricing-calculator.xlsx"', "x")).toBe("pricing-calculator.xlsx");
    expect(filenameFrom(null, "x")).toBe("x");
  });
});
