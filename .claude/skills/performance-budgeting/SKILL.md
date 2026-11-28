---
name: performance-budgeting
description: "Keep the app fast on mobile: small JS, fast first load, Lighthouse 90+. Use when adding dependencies, images or client-side code."
user-invocable: false
---

# Performance budget

- Mobile Lighthouse performance and accessibility ≥ 90 on home, library and an article.
- JS shipped per page ≤ 100 KB gzipped (console page ≤ 200 KB). CSS ≤ 50 KB.
- Largest Contentful Paint < 2.5 s on a mid-range phone over 4G; layout shift < 0.1.
- Images: AVIF/WebP, `width`/`height` set, lazy-load below the fold.
- Fonts: system font stack by default (Apple style); at most one web font, `font-display: swap`.
- `backdrop-filter` (glass) is costly; limit blurred layers to 2 on screen.
- Every new dependency needs a reason and its size in the Handoff.

---
Owner: `software-architect`. Also used by: `pwa-mobile-expert`, `frontend-engineer`. Catalogue: `docs/expert-roster.md`.
