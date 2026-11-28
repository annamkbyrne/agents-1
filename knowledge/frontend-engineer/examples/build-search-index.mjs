// Build-time search index (no search API). Public pages go in a public index; members-only
// items go in a private index served from behind the /library gate. Keep entries small.
export function buildIndexes(entries) {
  const toEntry = ({ slug, data }) => ({ slug, title: data.title, summary: data.summary, pillar: data.pillar, type: data.type, tags: data.tags ?? [] });
  const pub = entries.filter((e) => e.public).map(toEntry);
  const priv = entries.map(toEntry);
  return { public: pub, private: priv };
}

/** Simple client-side search: every query word must match title, summary or tags. */
export function search(index, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return index.filter((e) => {
    const hay = `${e.title} ${e.summary} ${e.tags.join(" ")}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
