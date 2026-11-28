---
name: offline-caching
description: "Choose caching strategies per route: precache, stale-while-revalidate, network-first, never-cache. Use when deciding what works offline."
user-invocable: false
---

# Offline caching

Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching

| Route | Strategy |
|---|---|
| App shell (layout, CSS, JS, icons, `/offline`) | Precache at install |
| `/library/*` pages, search index | Stale-while-revalidate |
| Articles the client saved | Cache on "Save for offline" tap |
| Downloads | Cache only when the client taps "Keep offline" |
| `/api/*`, `/login`, `/console/*` | Never cache |

Navigation fallback: if network and cache both fail, show `/offline` with a list of saved items. Track saved items in IndexedDB.

---
Owner: `pwa-mobile-expert`. Catalogue: `docs/expert-roster.md`.
