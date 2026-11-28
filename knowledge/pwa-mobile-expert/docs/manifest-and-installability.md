# Web app manifest and installability

Sources (read November 2026):
- MDN, Web application manifest: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest
- MDN, Making PWAs installable: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
- web.dev, What does it take to be installable?: https://web.dev/articles/install-criteria

## The manifest file
- Link it: `<link rel="manifest" href="/manifest.webmanifest">`. (Use `crossorigin="use-credentials"` only if the manifest itself needs cookies; ours doesn't.)
- Extension `.webmanifest`, served as `Content-Type: application/manifest+json` (`.json` with `application/json` also works).
- MDN's minimal example:
```json
{
  "short_name": "MDN",
  "name": "MDN Web Docs",
  "icons": [
    { "src": "/favicon-192x192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/favicon-512x512.png", "sizes": "512x512", "type": "image/png" }
  ],
  "start_url": ".",
  "display": "standalone",
  "theme_color": "black",
  "background_color": "white"
}
```

## Install requirements (Chromium, per MDN)
- `name` or `short_name`
- `icons` with a **192px and a 512px** icon
- `start_url`
- `display` and/or `display_override`
- `prefer_related_applications` `false` or absent
- Served over **HTTPS** (or `localhost`/`127.0.0.1` in development). "More stringent" than a secure context.
- "While not a requirement for a PWA to be installable, many PWAs use service workers to provide an offline experience."

## Chrome extra criteria (web.dev)
- Not already installed.
- **Engagement:** the user "clicked or tapped on the page at least once" and "spent at least 30 seconds viewing the page, at any time."
- `display` must be `fullscreen`, `standalone`, `minimal-ui` or `window-controls-overlay`.

## Platforms (MDN)
- **Android:** only Chrome (with Google Mobile Services) and Samsung Internet install a WebAPK. Others (incl. Firefox, and Chrome without GMS) add a browser-badged shortcut. "Firefox does not support installing PWAs using a manifest file."
- **iOS:** "On iOS 16.3 and earlier, PWAs can only be installed with Safari." "On iOS 16.4 and later, PWAs can be installed from the Share menu in Safari, Chrome, Edge, Firefox, and Orion."
- **iOS 26+:** every site added to the Home Screen opens as a web app by default; "Open as Web App" can be turned off in the sheet (WebKit WWDC25: https://webkit.org/?p=16993).
- Desktop Chrome and Safari 17+ (Add to Dock) can install any site.

## Project manifest
See `examples/manifest.webmanifest` (validated by `examples/check-manifest.mjs`).
