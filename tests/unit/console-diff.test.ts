// Pure console helpers: line diff, hunks, markers, text escaping helpers.
// Under test: src/components/console/{diff,text}.ts
import { describe, expect, test } from "vitest";
import { diffLines, diffStats, marker, toHunks, splitLines } from "../../src/components/console/diff.ts";
import { revealHidden, safeHref, modelLabel, flagLabel } from "../../src/components/console/text.ts";

describe("diffLines", () => {
  test("create: every line added with new line numbers", () => {
    const d = diffLines(null, "a\nb\n");
    expect(d).toEqual([{ kind: "add", oldNo: null, newNo: 1, text: "a" }, { kind: "add", oldNo: null, newNo: 2, text: "b" }]);
    expect(diffStats(d)).toEqual({ added: 2, removed: 0 });
  });

  test("delete: every line removed", () => {
    expect(diffStats(diffLines("a\nb", null))).toEqual({ added: 0, removed: 2 });
  });

  test("update: one changed line in the middle keeps context and numbering", () => {
    const d = diffLines("one\ntwo\nthree\n", "one\n2\nthree\n");
    expect(d.map((l) => `${marker(l.kind)}|${l.text}`)).toEqual(["  |one", "−|two", "+|2", "  |three"]);
    expect(d[3]).toMatchObject({ oldNo: 3, newNo: 3 });
  });

  test("CRLF and a missing final newline don't create phantom changes", () => {
    expect(diffStats(diffLines("a\r\nb\r\n", "a\nb"))).toEqual({ added: 0, removed: 0 });
    expect(splitLines("")).toEqual([]);
  });

  test("toHunks collapses long unchanged runs into an @@ header", () => {
    const old = Array.from({ length: 30 }, (_, i) => `l${i}`).join("\n");
    const neu = old.replace("l20", "L20");
    const h = toHunks(diffLines(old, neu));
    expect(h[0]).toEqual({ kind: "hunk", oldNo: null, newNo: null, text: "@@ line 18 @@" });
    expect(h.filter((l) => l.kind === "ctx")).toHaveLength(6);
    expect(h.some((l) => l.kind === "del" && l.text === "l20")).toBe(true);
  });

  test("huge inputs fall back to replace-all instead of an O(n*m) table", () => {
    const a = Array.from({ length: 3000 }, (_, i) => `a${i}`).join("\n");
    const b = Array.from({ length: 3000 }, (_, i) => `b${i}`).join("\n");
    expect(diffStats(diffLines(a, b))).toEqual({ added: 3000, removed: 3000 });
  });

  test("HTML in content stays plain text data", () => {
    const d = diffLines(null, '<svg onload=alert(1)>');
    expect(d[0].text).toBe("<svg onload=alert(1)>");
  });
});

describe("text helpers", () => {
  test("revealHidden shows bidi and zero-width characters as markers", () => {
    expect(revealHidden("ab‮c﻿")).toBe("ab[U+202E]c[U+FEFF]");
  });
  test("safeHref allows https and same-origin only", () => {
    const o = "https://solo-journal.test";
    expect(safeHref("https://github.com/x/y/commit/1", o)).toBe("https://github.com/x/y/commit/1");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://evil.example/", undefined]) expect(safeHref(bad, o)).toBeNull();
    expect(safeHref("/console/", o)).toBe("https://solo-journal.test/console/");
  });
  test("labels", () => {
    expect(modelLabel("claude-sonnet-5-5")).toBe("Sonnet 5.5");
    expect(modelLabel("<script>")).toBe("Claude");
    expect(flagLabel("outside-content")).toBe("Outside src/content");
  });
});
