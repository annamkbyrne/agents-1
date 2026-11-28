// Service worker for The Solo Journal (demo). Patterns from MDN "Using Service Workers" and the
// MDN PWA caching guide: precache the shell at install, delete old caches at activate,
// stale-while-revalidate for library pages, never cache /api, /login or /console.
// In the real build, VERSION is replaced with the commit SHA (COMMIT_REF on Netlify).
const VERSION = "v1";
const SHELL = `shell-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const SHELL_FILES = ["./", "./index.html", "./offline.html", "./styles.css", "./install-hint.js", "./manifest.webmanifest", "./icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL, PAGES];
    for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();         // user tapped "Refresh"
  if (event.data?.type === "CLEAR_PRIVATE") event.waitUntil(caches.delete(PAGES)); // on logout
});

const NEVER_CACHE = /\/(api|login|console)(\/|$)/;

async function staleWhileRevalidate(event) {
  const cache = await caches.open(PAGES);
  const cached = await cache.match(event.request);
  const network = fetch(event.request).then((res) => {
    if (res.ok) event.waitUntil(cache.put(event.request, res.clone())); // a response can be used only once
    return res;
  }).catch(() => null);
  return cached || (await network) || (await caches.match("./offline.html", { ignoreSearch: true }));
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || NEVER_CACHE.test(url.pathname)) return; // straight to network
  if (event.request.mode === "navigate" || url.pathname.includes("/library/")) {
    event.respondWith(staleWhileRevalidate(event));
    return;
  }
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request))); // shell: cache first
});
