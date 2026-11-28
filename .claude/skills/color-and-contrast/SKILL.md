---
name: color-and-contrast
description: "Choose palettes that pass WCAG contrast (4.5:1 text, 3:1 large text and UI), including over glass. Use when picking or reviewing colours."
user-invocable: false
---

# Colour and contrast

- Body text 4.5:1; large text (≥ 24 px, or 18.66 px bold) and UI components/focus rings 3:1. Check light and dark modes.
- Over glass: test against the lightest and darkest content that can scroll underneath; add tint until it passes.
- Never use colour as the only signal (status, diff, errors): add text or icons.
- Record each pair and its ratio in `docs/design/contrast.md`.

---
Owner: `ui-designer-apple-liquid-glass`. Also used by: `accessibility-specialist`. Catalogue: `docs/expert-roster.md`.
