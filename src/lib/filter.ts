// Library filtering, shared by the browser script and unit tests.
export interface IndexEntry {
  slug: string;
  title: string;
  summary: string;
  pillar: string;
  type: string;
  tags: string[];
  published?: string; // YYYY-MM-DD
  meta?: string; // "6 min read"
}

export interface Filters {
  type: string; // "all" or a type
  pillar: string; // "all" or a pillar slug
  query: string;
}

/** Every query word must appear in the title, summary or tags. */
export function matchesQuery(e: Pick<IndexEntry, "title" | "summary" | "tags">, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${e.title} ${e.summary} ${e.tags.join(" ")}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export function matchesFilters(e: IndexEntry, f: Filters): boolean {
  if (f.type !== "all" && e.type !== f.type) return false;
  if (f.pillar !== "all" && e.pillar !== f.pillar) return false;
  return matchesQuery(e, f.query);
}

/** Accept only known values from the URL; anything else means "all". */
export function parseFilterParams(search: string, types: readonly string[], pillars: readonly string[]): Filters {
  const p = new URLSearchParams(search);
  const type = p.get("type") ?? "all";
  const pillar = p.get("pillar") ?? "all";
  return {
    type: types.includes(type) ? type : "all",
    pillar: pillars.includes(pillar) ? pillar : "all",
    query: (p.get("q") ?? "").slice(0, 100),
  };
}
