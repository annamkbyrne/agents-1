---
name: service-workers
description: "Build the service worker: lifecycle, versioned caches and the update banner. Use when creating or changing sw.js."
user-invocable: false
---

# Service workers

Source: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers

- `public/sw.js`, served with `Cache-Control: no-cache`; register from the main layout after load.
- `install`: precache the app shell into `shell-<COMMIT_SHA>`.
- `activate`: delete caches that don't match the current version; `clients.claim()`.
- Updates: when a new worker is `waiting`, show a "New version available, refresh" banner; on tap, `postMessage({type:"SKIP_WAITING"})` then reload. Don't auto-reload mid-read.
- Never intercept `/api/*` auth, console or proposal requests (pass straight to network).
- On logout, the page messages the worker to clear private caches.

---
Owner: `pwa-mobile-expert`. Catalogue: `docs/expert-roster.md`.
