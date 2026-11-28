---
name: motion-design
description: "Design subtle transitions that respect Reduce Motion. Use when adding animation."
user-invocable: false
---

# Motion design

- Motion explains change (sheet slides up, item moves to Saved). No decorative loops.
- Durations 150–300 ms, ease-out for entering, ease-in for leaving.
- Wrap all non-essential motion in `@media (prefers-reduced-motion: no-preference)`; with reduced motion, use fades or no animation.
- Never flash more than 3 times per second.
- Animate `transform` and `opacity` only (performance).

---
Owner: `ui-designer-apple-liquid-glass`. Catalogue: `docs/expert-roster.md`.
