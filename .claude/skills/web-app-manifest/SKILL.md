---
name: web-app-manifest
description: "Write the web app manifest: name, icons (192, 512, maskable), start_url, display. Use when creating or changing the manifest or icons."
user-invocable: false
---

# Web app manifest

Sources: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable, https://web.dev/articles/install-criteria

Required for install: `name` or `short_name`; `icons` with **192 px and 512 px**; `start_url`; `display` (`standalone`); `prefer_related_applications` absent or false. Served over HTTPS (Netlify does this).

Use the manifest in `docs/02-pwa-installability.md` (`id: "/"`, `start_url: "/?source=pwa"`, maskable 512 icon). Link it with `<link rel="manifest" href="/manifest.webmanifest">`. Also add `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">` (180 × 180, opaque) and `<meta name="theme-color">` for light and dark.

---
Owner: `pwa-mobile-expert`. Catalogue: `docs/expert-roster.md`.
