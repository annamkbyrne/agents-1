---
name: dark-mode
description: "Support light and dark themes from the same tokens. Use when styling any screen."
user-invocable: false
---

# Dark mode

- Follow `prefers-color-scheme`; optional manual override stored per device.
- Every colour token has a dark value; re-check contrast in dark mode.
- Dark surfaces use elevated greys (#1c1c1e, #2c2c2e), not pure black for cards.
- Images: avoid pure-white backgrounds; provide dark variants for logos.
- Update `theme-color` meta for both schemes.

---
Owner: `ui-designer-apple-liquid-glass`. Also used by: `frontend-engineer`. Catalogue: `docs/expert-roster.md`.
