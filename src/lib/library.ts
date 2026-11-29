// Library index: filter rows by type and topic, search through the private index.
// The page is server-rendered with every row, so it works without JavaScript (all items shown).
import { announce } from "./shell.ts";
import { matchesFilters, parseFilterParams } from "./filter.ts";
import type { Filters, IndexEntry } from "./filter.ts";
import { loadPrivateIndex } from "./fetch-index.ts";
import { list } from "../scripts/saved.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

export async function initLibrary(): Promise<void> {
  const rows = [...document.querySelectorAll<HTMLElement>("#results > li")];
  const search = $<HTMLInputElement>("q");
  const topic = $<HTMLSelectElement>("pillar");
  const typeRadios = [...document.querySelectorAll<HTMLInputElement>('input[name="type"]')];
  const count = $("count");
  const emptyFiltered = $("empty-filtered");
  const emptyText = $("empty-filtered-text");
  const clear = $<HTMLButtonElement>("clear-filters");
  const searchNote = $("search-note");
  const retry = $<HTMLButtonElement>("search-retry");
  if (!search || !topic || !count || !emptyFiltered || !clear) return;

  $("controls")?.addEventListener("submit", (e) => e.preventDefault());

  const types = typeRadios.map((r) => r.value);
  const pillars = [...topic.options].map((o) => o.value);
  const label = (el: HTMLElement | null) => el?.textContent?.trim() ?? "";
  let entries: IndexEntry[] | null = null;
  let announceTimer: number | undefined;

  const read = (): Filters => ({ type: typeRadios.find((r) => r.checked)?.value ?? "all", pillar: topic.value, query: search.value.trim() });

  function describe(f: Filters, n: number): string {
    const parts: string[] = [];
    if (f.pillar !== "all") parts.push(label(topic!.selectedOptions[0] ?? null));
    if (f.type !== "all") parts.push(label(document.querySelector(`label[for="type-${f.type}"]`)));
    if (f.query) parts.push(`"${f.query}"`);
    const noun = n === 1 ? "resource" : "resources";
    return parts.length ? `${n} ${n === 1 ? "result" : "results"} for ${parts.join(", ")}` : `${n} ${noun}`;
  }

  function apply(): void {
    const f = read();
    // Type and topic filter on row data (works with no index). Text search needs the index.
    let matching: Set<string> | null = null;
    if (f.query && entries) matching = new Set(entries.filter((e) => matchesFilters(e, f)).map((e) => e.slug));
    let shown = 0;
    for (const row of rows) {
      const okType = f.type === "all" || row.dataset.type === f.type;
      const okPillar = f.pillar === "all" || row.dataset.pillar === f.pillar;
      const okQuery = !f.query || !matching || matching.has(row.dataset.slug ?? "");
      const visible = okType && okPillar && okQuery;
      row.hidden = !visible;
      if (visible) shown += 1;
    }
    const filtered = f.type !== "all" || f.pillar !== "all" || !!f.query;
    count!.textContent = describe(f, shown);
    clear!.hidden = !filtered;
    emptyFiltered!.hidden = shown !== 0 || rows.length === 0;
    if (emptyText && shown === 0) {
      emptyText.textContent = f.query
        ? `No results for "${f.query}". Check the spelling or clear your filters.`
        : "Nothing here yet. New resources arrive each month.";
    }
    const url = new URL(location.href);
    for (const [k, v] of [["type", f.type === "all" ? "" : f.type], ["pillar", f.pillar === "all" ? "" : f.pillar], ["q", f.query]] as const) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    history.replaceState(null, "", url);
    // Announce after typing pauses for 500 ms, not on each key.
    window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => announce(count!.textContent ?? ""), 500);
  }

  async function ensureIndex(): Promise<void> {
    if (entries || !search) return;
    const res = await loadPrivateIndex();
    if (res.ok) {
      entries = res.entries;
      search.disabled = false;
      if (searchNote) searchNote.hidden = true;
      if (retry) retry.hidden = true;
    } else {
      search.disabled = true;
      if (searchNote) {
        searchNote.hidden = false;
        searchNote.textContent =
          res.reason === "offline" ? "Search needs a connection the first time you use it." : "Search isn't available right now. You can still browse by topic.";
      }
      if (retry) retry.hidden = false;
    }
  }

  for (const el of [topic, ...typeRadios]) el.addEventListener("change", apply);
  search.addEventListener("input", () => {
    void ensureIndex().then(apply);
  });
  clear.addEventListener("click", () => {
    search.value = "";
    topic.value = "all";
    (typeRadios.find((r) => r.value === "all") ?? typeRadios[0]).checked = true;
    apply();
    search.focus();
  });
  $("clear-filters-empty")?.addEventListener("click", () => clear.click());
  retry?.addEventListener("click", () => {
    entries = null;
    void ensureIndex().then(apply);
  });

  // Initial state from the URL (Home topic links use ?pillar=).
  const initial = parseFilterParams(location.search, types, pillars);
  topic.value = initial.pillar;
  (typeRadios.find((r) => r.value === initial.type) ?? typeRadios[0]).checked = true;
  search.value = initial.query;
  if (initial.query) await ensureIndex();
  apply();

  // Saved markers from IndexedDB.
  try {
    const saved = new Set((await list()).map((i) => i.url));
    for (const row of rows) {
      const marker = row.querySelector<HTMLElement>("[data-saved-marker]");
      if (marker) marker.hidden = !saved.has(row.dataset.href ?? "");
    }
  } catch {
    /* no IndexedDB: no markers */
  }
}
