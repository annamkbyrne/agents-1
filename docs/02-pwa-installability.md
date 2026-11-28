# 2. Making the app installable (PWA) on iPhone and Android

## What "installable" requires

### The baseline (MDN, for Chromium browsers)

From [MDN: Making PWAs installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable):

- **HTTPS.** "For a PWA to be installable it must be served using the `https` protocol, or from a local development environment using `localhost` or `127.0.0.1`." Netlify serves every site over HTTPS, so this is covered.
- **A web app manifest** with:
  - `name` or `short_name`
  - `icons` with a **192 px and a 512 px** icon
  - `start_url`
  - `display` and/or `display_override`
  - `prefer_related_applications` set to `false` or left out
- **A service worker is not required** to install: "While not a requirement for a PWA to be installable, many PWAs use service workers to provide an offline experience." We still want one for offline reading.

### Chrome on Android (web.dev)

From [web.dev: What does it take to be installable?](https://web.dev/articles/install-criteria), Chrome also needs:

- The app is not already installed.
- **User engagement:** the user has clicked or tapped the page at least once and spent at least 30 seconds viewing it, at any time.
- `display` is one of `fullscreen`, `standalone`, `minimal-ui` or `window-controls-overlay`.

On Android, only **Chrome (with Google Mobile Services) and Samsung Internet** install a true app (a WebAPK). Other browsers, including Firefox, add a browser-badged shortcut instead (MDN).

### iPhone and iPad (Safari and others)

- **No install prompt.** iOS has no `beforeinstallprompt` event: "This is not supported on iOS" (MDN). People install from the **Share menu → Add to Home Screen**. The app must *show* iPhone users how (see "Install help screen").
- **Which browsers:** On iOS 16.4 and later, PWAs can be installed from the Share menu in Safari, Chrome, Edge, Firefox and Orion. On 16.3 and earlier, only Safari (MDN).
- **iOS 26 and later:** every site added to the Home Screen opens as a web app by default; the user can turn off "Open as Web App" to save a plain bookmark ([WebKit, WWDC25](https://webkit.org/?p=16993); [MacRumors](https://www.macrumors.com/how-to/save-safari-bookmark-web-app-iphone-home-screen/)). A good manifest still controls the name, icon, colours and start page.
- **Web push** works on iOS/iPadOS **16.4+**, and only for web apps added to the Home Screen ([WebKit: Web Push for Web Apps on iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). Permission must be requested after a user tap.
- **Icons:** also add an `apple-touch-icon` (180 × 180 PNG, no transparency) in `<head>`, because iOS uses it for the Home Screen icon. *(Common practice; not checked against Apple's docs in this research.)*

### Storage and offline rules that affect us

From [web.dev: Storage for the web](https://web.dev/articles/storage-for-the-web):

- Safari has a **seven-day cap** on script-written storage (Cache API, IndexedDB, service worker) for sites the user hasn't visited. **"This eviction policy does not apply to installed PWAs that have been added to the home screen."** Another reason to encourage installing.
- Safari allows about **1 GB** per site. An installed PWA on iOS gets its own storage container, and when it is full "there doesn't appear to be any way to request additional storage." Keep offline downloads modest and let users remove saved items.
- Chrome lets an origin use up to 60% of disk.
- Use the **Cache API** for app files, **IndexedDB** for data (saved articles list, reading progress).

## Recommended manifest

`/manifest.webmanifest`, linked with `<link rel="manifest" href="/manifest.webmanifest">`:

```json
{
  "id": "/",
  "name": "The Solo Journal",
  "short_name": "Solo Journal",
  "description": "Private business and marketing resources for VIP clients.",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#1f2937",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

The maskable icon keeps the logo inside the safe zone so Android can crop it to circles or squircles. Pick final colours from the brand.

## Service worker and caching

From [MDN: Caching](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching):

| Strategy | Use it for | Why (MDN) |
|---|---|---|
| **Precache at install** | App shell: HTML layout, CSS, JS, icons, offline page | "Resources that the PWA is certain to need, that will not change for this version of the app" |
| **Stale-while-revalidate** | Library index, article pages | "Responsiveness is important, and freshness is somewhat important but not essential" |
| **Network first** | Anything personal or fast-changing; Agent Console data | "Important to get the most fresh response possible, but … a cached resource is better than nothing" |
| **Never cache** | `/api/*` responses that include secrets, auth, or proposals; login pages | Security (see file 4) |

Lifecycle rules:
- Precache in the `install` event; delete old caches in `activate` ("clean up any old versions of its cache in the service worker's `activate` event").
- Put a version string (for example the Git commit SHA from the build) in the cache name so each deploy replaces the old cache.
- Show a small "New version available — refresh" banner when a new service worker is waiting, rather than reloading under the user.
- **Gated content and offline:** cached private pages stay on the device. That's fine for a client's own phone, but clear caches on logout.

A library such as Workbox can generate this, but a hand-written worker of about 100 lines is also fine for a site this size.

## Install help screen

- **Android/desktop Chrome:** listen for `beforeinstallprompt`, call `preventDefault()`, show our own **Install** button, and call `prompt()` when tapped (MDN).
- **iPhone:** detect iOS and not-yet-installed (`!window.matchMedia('(display-mode: standalone)').matches`), then show a short illustrated guide: Share → Add to Home Screen → Add.
- Show the hint after a client has read something, not on first load.

## Do we need a native wrapper (Capacitor)?

[Capacitor](https://capacitorjs.com/docs) wraps a web app into native iOS and Android projects and gives access to native APIs through plugins. It needs Xcode (and an Apple Developer account) and Android Studio, and app-store review.

**Recommendation: not for version 1.** Use a PWA. Consider Capacitor only if one of these becomes a real need:

| Need | PWA can do it? | Capacitor? |
|---|---|---|
| Install on Home Screen, offline reading, downloads | Yes | Not needed |
| Push notifications | Yes, Android; iOS 16.4+ once installed | Not needed |
| Being listed in the App Store / Google Play | No | Yes |
| Native-only features (background sync on iOS, deep OS integration, some Bluetooth/NFC) | Limited on iOS | Yes |
| Selling access through in-app purchase | No | Yes, but store fees and rules apply |

**App Store risk:** Apple's guideline 4.2 (Minimum Functionality) is often used to reject apps that are a "repackaged website" with no extra app-like value ([Apple Developer Forums examples](https://developer.apple.com/forums/thread/785584); [Apple guidelines PDF](https://developer.apple.com/support/downloads/terms/app-review-guidelines/App-Review-Guidelines-English-UK.pdf)). A private content library wrapped in Capacitor could be rejected unless it adds native value. Also, a client-only app that requires a login set up outside the app gets extra review scrutiny. Another reason to stay a PWA.

## Sources

- MDN: [Making PWAs installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [Caching](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching), [Web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest), [Using service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers), [Trigger install prompt](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt)
- web.dev: [Install criteria](https://web.dev/articles/install-criteria), [Storage for the web](https://web.dev/articles/storage-for-the-web)
- WebKit: [Web Push for Web Apps on iOS and iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), [News from WWDC25](https://webkit.org/?p=16993)
- [Capacitor docs](https://capacitorjs.com/docs)
- Apple: [App Review Guidelines (PDF)](https://developer.apple.com/support/downloads/terms/app-review-guidelines/App-Review-Guidelines-English-UK.pdf)
