# Service workers and caching

Sources (read November 2026):
- MDN, Using Service Workers: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
- MDN, PWA Caching guide: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching
- web.dev, Storage for the web: https://web.dev/articles/storage-for-the-web

## Lifecycle (MDN)
- **Register:**
```js
const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
```
- **Install:** precache with `event.waitUntil(cache.addAll([...]))`. "Service worker install time is not the same as PWA install time." It runs as soon as the worker is downloaded.
- **Activate:** delete old caches.
```js
const deleteOldCaches = async () => {
  const cacheKeepList = ["v2"];
  const keyList = await caches.keys();
  const cachesToDelete = keyList.filter((key) => !cacheKeepList.includes(key));
  await Promise.all(cachesToDelete.map((key) => caches.delete(key)));
};
self.addEventListener("activate", (event) => { event.waitUntil(deleteOldCaches()); });
```
- **Fetch:** `event.respondWith(...)`. "Response may be used only once": `clone()` before putting in the cache. Always return a `Response`, even on failure.
- **Updates:** a new version "is installed in the background, but not yet activated. It is only activated when there are no longer any pages loaded that are still using the old service worker." It can call `skipWaiting()` to activate immediately, and `clients.claim()` to take control of open pages.

## Strategies (MDN caching guide)
| Strategy | When (MDN) |
|---|---|
| Precache at install / cache first | "Resources that the PWA is certain to need, that will not change for this version of the app, and that need to be fetched as quickly as possible", e.g. the app shell |
| Stale-while-revalidate | "Responsiveness is important, and freshness is somewhat important but not essential" |
| Network first | "Important to get the most fresh response possible, but … a cached resource is better than nothing" |

"A PWA should clean up any old versions of its cache in the service worker's `activate` event."

## Storage limits (web.dev)
- Chrome: an origin "can use up to 60% of the total disk space."
- Firefox: up to 2 GB per eTLD+1 group.
- Safari: "appears to allow about 1GB"; on an installed iOS PWA "there doesn't appear to be any way to request additional storage."
- Safari 7-day cap on script-writable storage (Cache API, IndexedDB, SW registration) for sites not interacted with, but "This eviction policy does not apply to installed PWAs that have been added to the home screen."
- Use Cache Storage for network resources, OPFS for files, IndexedDB for other data. `navigator.storage.estimate()` reports usage; persistent storage protects from eviction.

## Project rules
Never cache `/api/*`, `/login`, `/console/*`. Version caches with the commit SHA. See `examples/sw.js` (tested in `examples/test-sw.mjs`).
