---
name: pwa-testing
description: "Test the manifest, service worker, offline mode and update banner. Use when PWA files change and before release."
user-invocable: false
---

# PWA testing

Lighthouse dropped its PWA category in v12; use Playwright checks plus Chrome DevTools → Application.
- Manifest: 200, valid JSON, `name`, `start_url`, `display: standalone`, 192 and 512 icons load.
- Service worker: `navigator.serviceWorker.ready` resolves.
- Offline: load page, `context.setOffline(true)`, reload → page or `/offline` shows.
- Update: deploy v2 → banner appears → refresh loads v2.
- Logout clears private caches.
- `/api/*` responses never appear in Cache Storage.

---
Owner: `qa-engineer`. Catalogue: `docs/expert-roster.md`.
