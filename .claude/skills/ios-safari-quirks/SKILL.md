---
name: ios-safari-quirks
description: "Handle iPhone and iPad specifics: Add to Home Screen, no install prompt, iOS 26 web-app default, push rules. Use when designing or building anything install-, push- or layout-related for iOS."
user-invocable: false
---

# iOS and Safari quirks

- No `beforeinstallprompt` on iOS. Install is Share → **Add to Home Screen**; show our own illustrated hint when `display-mode: standalone` is false.
- iOS 16.4+: install from Safari, Chrome, Edge, Firefox or Orion share menus. iOS 26+: Home Screen sites open as web apps by default ("Open as Web App" toggle).
- Web push only for Home Screen apps on iOS 16.4+, and permission only after a user tap.
- Safe areas: `viewport-fit=cover` and `env(safe-area-inset-*)` padding for the notch and home indicator.
- `backdrop-filter` needs `-webkit-backdrop-filter` on older Safari.
- Test on a real iPhone; emulators don't reproduce Home Screen behaviour.

---
Owner: `pwa-mobile-expert`. Also used by: `ux-designer-apple-hig`. Catalogue: `docs/expert-roster.md`.
