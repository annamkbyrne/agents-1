// Service worker for The Solo Journal. Patterns: MDN "Using Service Workers" and the MDN PWA caching guide
// (https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers,
//  https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching).
// Contract: docs/design/v1-architecture.md section 6.
//   shell-<VERSION>  precache + cache-first for /_astro, icons, manifest; network-first for other public pages
//   pages-<VERSION>  /library/** pages and search index, stale-while-revalidate; deleted on logout and on a new version
//   saved-v1         pages the client saved for offline; survives deploys; deleted on logout
// Never cached (straight to the network): non-GET, other origins, /api/*, /login*, /console*, /sw.js.
// scripts/stamp-sw.mjs replaces __BUILD_VERSION__ in dist/sw.js with COMMIT_REF (or dev-<timestamp>).
const VERSION = "__BUILD_VERSION__";
const SHELL = `shell-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const SAVED = "saved-v1";
const OFFLINE_URL = "/offline/";
const PRECACHE = ["/", OFFLINE_URL, "/manifest.webmanifest", "/icons/icon-192.png", "/icons/apple-touch-icon.png"];

const NEVER_CACHE = /^\/(api|login|console)(\/|$)/;
const isNeverCached = (path) => NEVER_CACHE.test(path) || path === "/sw.js";
const isLibrary = (path) => path === "/library" || path.startsWith("/library/");
const isStaticAsset = (path) => path.startsWith("/_astro/") || path.startsWith("/icons/") || path.startsWith("/images/") || path === "/manifest.webmanifest";
// Only these can be saved for offline: gated library pages, never API downloads (R: /api is never cached).
const isSavable = (url) => url.origin === self.location.origin && url.pathname.startsWith("/library/") && !isNeverCached(url.pathname);
// Never keep a redirect (for example the gate sending a signed-out visitor to /login) or an error.
const isCacheable = (res) => res.ok && !res.redirected && res.type === "basic";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(PRECACHE);
      // The pages reference hashed /_astro/ CSS and JS that sw.js can't list at build time:
      // read them from the precached HTML so the shell and /offline/ work offline after the first visit.
      const assets = new Set();
      for (const page of ["/", OFFLINE_URL]) {
        const html = await (await cache.match(page))?.text();
        for (const m of html?.matchAll(/(?:href|src)="(\/_astro\/[^"]+)"/g) ?? []) assets.add(m[1]);
      }
      // Scripts import shared chunks ("./chunk.hash.js") that aren't in the HTML: follow them too (bounded).
      const queue = [...assets];
      for (let i = 0; i < queue.length && i < 60; i++) {
        if (!queue[i].endsWith(".js")) continue;
        const code = await (await fetch(queue[i])).text();
        for (const m of code.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+\.js)["']/g)) {
          const dep = new URL(m[1], new URL(queue[i], self.location.origin)).pathname;
          if (!assets.has(dep)) {
            assets.add(dep);
            queue.push(dep);
          }
        }
      }
      await cache.addAll([...assets]);
    })(),
  );
  // No skipWaiting() here: a new version waits until the reader taps Refresh (SKIP_WAITING message).
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== SHELL && key !== PAGES && key !== SAVED) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const msg = event.data;
  if (!msg || typeof msg.type !== "string") return;
  const reply = (body) => event.ports?.[0]?.postMessage(body);
  switch (msg.type) {
    case "SKIP_WAITING": // the reader tapped Refresh
      self.skipWaiting();
      break;
    case "SAVE":
      event.waitUntil(saveForOffline(msg.url).then(() => reply({ ok: true }), (err) => reply({ ok: false, code: err.code ?? "failed" })));
      break;
    case "UNSAVE":
      event.waitUntil(unsave(msg.url).then(() => reply({ ok: true }), () => reply({ ok: false, code: "failed" })));
      break;
    case "CLEAR_PRIVATE": // on logout: library pages and every saved copy
      event.waitUntil(clearPrivate().then(() => reply({ ok: true }), () => reply({ ok: false, code: "failed" })));
      break;
  }
});

function codeError(code, message) {
  return Object.assign(new Error(message), { code });
}

async function saveForOffline(rawUrl) {
  const url = new URL(String(rawUrl), self.location.origin);
  if (!isSavable(url)) throw codeError("not_savable", "Only library pages can be saved");
  let res;
  try {
    res = await fetch(url.pathname + url.search, { credentials: "same-origin", cache: "reload" });
  } catch {
    throw codeError("offline", "Network unavailable");
  }
  if (!isCacheable(res)) throw codeError("bad_response", `Unexpected response ${res.status}`);
  try {
    await (await caches.open(SAVED)).put(url.pathname + url.search, res);
  } catch (err) {
    throw codeError(err?.name === "QuotaExceededError" ? "no_space" : "failed", "Could not store");
  }
}

async function unsave(rawUrl) {
  const url = new URL(String(rawUrl), self.location.origin);
  await (await caches.open(SAVED)).delete(url.pathname + url.search);
}

async function clearPrivate() {
  for (const key of await caches.keys()) {
    if (key.startsWith("pages-") || key.startsWith("saved-")) await caches.delete(key);
  }
}

async function offlineFallback() {
  return (await caches.match(OFFLINE_URL, { ignoreSearch: true })) ?? new Response("You're offline.", { status: 503, headers: { "content-type": "text/plain" } });
}

async function libraryRequest(event) {
  const req = event.request;
  const saved = await (await caches.open(SAVED)).match(req);
  if (saved) return saved; // the client chose to keep this copy
  const cache = await caches.open(PAGES);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then((res) => {
      if (isCacheable(res)) event.waitUntil(cache.put(req, res.clone())); // a response can be used only once
      return res;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(network); // revalidate in the background
    return cached;
  }
  return (await network) ?? (req.mode === "navigate" ? offlineFallback() : Response.error());
}

async function publicNavigation(event) {
  const req = event.request;
  try {
    const res = await fetch(req);
    if (isCacheable(res) && !/no-store/i.test(res.headers.get("cache-control") ?? "")) {
      event.waitUntil(caches.open(SHELL).then((c) => c.put(req, res.clone())));
    }
    return res;
  } catch {
    return (await caches.match(req, { cacheName: SHELL })) ?? offlineFallback();
  }
}

async function staticAsset(event) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  const res = await fetch(event.request);
  if (isCacheable(res)) event.waitUntil(cache.put(event.request, res.clone()));
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || isNeverCached(url.pathname)) return; // straight to the network
  if (isLibrary(url.pathname)) return event.respondWith(libraryRequest(event));
  if (isStaticAsset(url.pathname)) return event.respondWith(staticAsset(event));
  if (req.mode === "navigate") return event.respondWith(publicNavigation(event));
});
