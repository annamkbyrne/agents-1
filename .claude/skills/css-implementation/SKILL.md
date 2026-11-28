---
name: css-implementation
description: "Turn designs into clean CSS, including backdrop-filter with fallbacks. Use when implementing styles."
user-invocable: false
---

# CSS implementation

- Use tokens from `src/styles/tokens.css` only. No inline styles.
- Layout with CSS grid and flexbox; logical properties (`margin-inline`, `padding-block`).
- Glass: `@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` for the glass rule; solid surface otherwise; and `@media (prefers-reduced-transparency: reduce)` → solid.
- Focus: visible `:focus-visible` ring, 3:1 contrast, never `outline: none` without a replacement.
- Scope component styles (Astro scoped styles); keep global CSS to tokens, resets and typography.

---
Owner: `frontend-engineer`. Also used by: `ui-designer-apple-liquid-glass`. Catalogue: `docs/expert-roster.md`.
