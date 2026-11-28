---
name: apple-liquid-glass
description: "Design with Apple's Liquid Glass style (translucent, layered materials) while keeping text legible. Use when designing surfaces, bars, cards and sheets."
user-invocable: false
---

# Liquid Glass style

Apple's Liquid Glass design language (introduced 2025) uses translucent, light-refracting layers for controls and navigation that float above content.

On the web:
- Glass layers: `background: var(--glass-tint)` (85% surface colour; 0.82 is the tested minimum for 4.5:1 over dark images, see `knowledge/ui-designer-apple-liquid-glass/examples/contrast.test.mjs`); `backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: …;` plus a 1px inner highlight border.
- Use glass for **navigation and controls** (tab bar, toolbars, sheets), not for long text areas. Article bodies sit on solid surfaces.
- **Legibility first:** text over glass must still meet 4.5:1 against the worst-case background; add a tint or scrim if not.
- Respect `prefers-reduced-transparency` (solid fallback) and `prefers-reduced-motion`.
- Fallback when `backdrop-filter` is unsupported: solid surface colour.
- Max two blurred layers visible at once (performance).
- Original styling only: no Apple logos, SF Symbols copied as images, or screenshots of Apple UI.

---
Owner: `ui-designer-apple-liquid-glass`. Catalogue: `docs/expert-roster.md`.
