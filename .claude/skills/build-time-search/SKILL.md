---
name: build-time-search
description: "Generate public and private search indexes at build time. Use when building or changing library search."
user-invocable: false
---

# Build-time search

- At build, write `dist/search/public.json` (public pages) and a private index served only behind the gate (e.g. `/library/search.json`).
- Each entry: `slug`, `title`, `summary`, `pillar`, `type`, `tags`. No full article text in the index unless the size stays under ~200 KB.
- Search in the browser with a small library (e.g. MiniSearch) or a simple filter. No search API.
- Results list is keyboard-accessible, and announces the result count in an `aria-live` region.

---
Owner: `frontend-engineer`. Catalogue: `docs/expert-roster.md`.
