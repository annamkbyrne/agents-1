---
name: responsive-mobile-layout
description: "Build layouts that work on small screens, safe areas, touch, zoom and reflow. Use when designing or building any screen."
user-invocable: false
---

# Responsive mobile layout

- Mobile first: design at 375 px wide, check 320 px (WCAG reflow) up to desktop.
- Touch targets ≥ 44 × 44 pt (Apple guidance; WCAG minimum is 24 × 24).
- Respect safe areas (`env(safe-area-inset-*)`); bottom tab bar sits above the home indicator.
- Text scales with user settings; use `rem`; test at 200%. Never `user-scalable=no`.
- Readable line length 60–75 characters for articles.
- No horizontal scroll except code blocks and tables (which scroll in their own container).

---
Owner: `frontend-engineer`. Also used by: `pwa-mobile-expert`, `ux-designer-apple-hig`. Catalogue: `docs/expert-roster.md`.
