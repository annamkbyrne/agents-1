---
name: android-install
description: "Handle Android installs: beforeinstallprompt, WebAPK and Chrome's engagement rules. Use when building the install button."
user-invocable: false
---

# Android install

- Chrome (with Google Play services) and Samsung Internet install a real WebAPK; other browsers add a shortcut.
- Chrome needs: HTTPS, valid manifest, and the user to have tapped the page and viewed it for 30 s.
- Listen for `beforeinstallprompt`, `preventDefault()`, keep the event, show our **Install** button, call `event.prompt()` on tap, then read `userChoice`.
- Listen for `appinstalled` to hide the button and record the install (anonymous count).
- Provide a maskable icon so the launcher crop looks right.

---
Owner: `pwa-mobile-expert`. Catalogue: `docs/expert-roster.md`.
