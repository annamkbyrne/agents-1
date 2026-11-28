---
name: accessibility-wcag
description: "Meet WCAG 2.2 AA in design and code. Use when designing, building or reviewing any screen."
user-invocable: false
---

# WCAG 2.2 AA

Source: https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ (full checklist in `docs/05-testing-and-accessibility.md`)

New in 2.2 that matter here: 2.5.8 target size ≥ 24 × 24 px; 2.4.11 focus not obscured by sticky bars; 3.3.8 accessible login (allow paste and password managers); 3.2.6 consistent help; 3.3.7 no redundant entry; 2.5.7 drag alternatives.

Core: contrast 4.5:1 / 3:1; full keyboard use with visible focus; landmarks and ordered headings; labelled controls; alt text; captions; reflow at 320 px and 200% zoom; `prefers-reduced-motion`; live regions for chat, errors and offline status.

---
Owner: `accessibility-specialist`. Also used by: `ux-designer-apple-hig`, `frontend-engineer`. Catalogue: `docs/expert-roster.md`.
