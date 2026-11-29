// Line diff for the review screen (S12). Pure: unit-tested in tests/unit/console-diff.test.ts.
// Output is data only; the view renders every line with textContent (R8.4), with "+", "−" or two
// spaces as a text marker so colour is never the only cue (diff-rendering skill, WCAG 1.4.1).

export type DiffKind = "add" | "del" | "ctx" | "hunk";
export interface DiffLine { kind: DiffKind; oldNo: number | null; newNo: number | null; text: string }

/** Cells in the LCS table we're willing to fill in the browser before falling back to replace-all. */
const MAX_CELLS = 4_000_000;

export function splitLines(text: string | null): string[] {
  if (text === null || text === "") return [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** Full edit script between two line arrays (common prefix/suffix trimmed, LCS in the middle). */
export function diffLines(oldText: string | null, newText: string | null): DiffLine[] {
  const a = splitLines(oldText), b = splitLines(newText);
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const am = a.slice(pre, a.length - suf), bm = b.slice(pre, b.length - suf);
  const out: DiffLine[] = [];
  for (let i = 0; i < pre; i++) out.push({ kind: "ctx", oldNo: i + 1, newNo: i + 1, text: a[i] });

  const n = am.length, m = bm.length;
  if (n * m <= MAX_CELLS) {
    // lcs[i][j] = LCS length of am[i..] and bm[j..], flattened.
    const w = m + 1;
    const lcs = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] = am[i] === bm[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && am[i] === bm[j]) { out.push({ kind: "ctx", oldNo: pre + i + 1, newNo: pre + j + 1, text: am[i] }); i++; j++; }
      // Removals before additions at a change, as unified diffs do.
      else if (i < n && (j === m || lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) { out.push({ kind: "del", oldNo: pre + i + 1, newNo: null, text: am[i] }); i++; }
      else { out.push({ kind: "add", oldNo: null, newNo: pre + j + 1, text: bm[j] }); j++; }
    }
  } else {
    am.forEach((t, k) => out.push({ kind: "del", oldNo: pre + k + 1, newNo: null, text: t }));
    bm.forEach((t, k) => out.push({ kind: "add", oldNo: null, newNo: pre + k + 1, text: t }));
  }
  for (let k = 0; k < suf; k++) {
    out.push({ kind: "ctx", oldNo: a.length - suf + k + 1, newNo: b.length - suf + k + 1, text: a[a.length - suf + k] });
  }
  return out;
}

/** Keeps `context` lines around changes; long unchanged runs become one "@@ line N @@" header. */
export function toHunks(lines: DiffLine[], context = 3): DiffLine[] {
  const keep = new Array<boolean>(lines.length).fill(false);
  lines.forEach((l, i) => {
    if (l.kind === "ctx") return;
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) keep[k] = true;
  });
  const out: DiffLine[] = [];
  let skipping = false;
  lines.forEach((l, i) => {
    if (keep[i]) { skipping = false; out.push(l); return; }
    if (!skipping) {
      skipping = true;
      const next = lines.slice(i).find((x, k) => keep[i + k]);
      if (next) out.push({ kind: "hunk", oldNo: null, newNo: null, text: `@@ line ${next.newNo ?? next.oldNo} @@` });
    }
  });
  return out;
}

export function diffStats(lines: DiffLine[]): { added: number; removed: number } {
  let added = 0, removed = 0;
  for (const l of lines) { if (l.kind === "add") added++; else if (l.kind === "del") removed++; }
  return { added, removed };
}

/** The visible marker for a line. U+2212 MINUS SIGN for removals (Sable's spec), two spaces for context. */
export function marker(kind: DiffKind): string {
  return kind === "add" ? "+" : kind === "del" ? "−" : kind === "hunk" ? "" : "  ";
}
