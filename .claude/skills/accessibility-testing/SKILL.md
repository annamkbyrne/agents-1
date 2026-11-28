---
name: accessibility-testing
description: "Run axe in Playwright plus manual keyboard checks. Use when testing any page."
user-invocable: false
---

# Accessibility testing

- `@axe-core/playwright` on: home, library, article, training, downloads, login, console, proposal view, in light and dark.
- Fail CI on `serious` or `critical` violations. Log the rest as issues.
- Manual keyboard pass: Tab order matches visual order, focus visible and never hidden under bars, Escape closes sheets, focus returns after dialogs.
- Zoom 200% and 320 px width: nothing cut off, no sideways scroll.
- Automated tools find only part of the problems; manual checks are required.

---
Owner: `accessibility-specialist`. Also used by: `qa-engineer`. Catalogue: `docs/expert-roster.md`.
