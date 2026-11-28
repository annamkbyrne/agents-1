---
name: browser-storage
description: "Use the Cache API and IndexedDB within browser quotas and Safari eviction rules. Use when storing data or files on the device."
user-invocable: false
---

# Browser storage

Source: https://web.dev/articles/storage-for-the-web

- Cache API for responses; IndexedDB (with `idb`) for saved-item lists and reading progress.
- Safari: ~1 GB per site; an installed iOS PWA can't request more. **Safari's 7-day eviction does not apply to Home Screen apps**, a good reason to nudge installing.
- Chrome: an origin may use up to 60% of disk.
- Call `navigator.storage.persist()` after the client saves something offline; show used space via `navigator.storage.estimate()` and let them remove items.
- Never store secrets or session tokens in storage the page can read (the session is an HttpOnly cookie).

---
Owner: `pwa-mobile-expert`. Catalogue: `docs/expert-roster.md`.
