---
name: web-push
description: "Add optional push notifications for new resources on Android and iOS 16.4+ Home Screen apps. Use only if the owner opts in to push."
user-invocable: false
---

# Web push (optional)

- Ask permission only after a clear user action ("Notify me about new resources"), never on load.
- iOS: works only when installed to the Home Screen, iOS/iPadOS 16.4+.
- Use the standard Push API with VAPID keys. The private VAPID key is a secret: Netlify env var, used only in a function.
- Store subscriptions in Blobs (`push` store) keyed by a hash; let clients unsubscribe in settings.
- Send from a function when new content deploys (e.g. triggered by a build hook or the owner). Keep messages short, at most a few a month.
- Needs the security-expert's sign-off (new secret, new data stored).

---
Owner: `pwa-mobile-expert`. Catalogue: `docs/expert-roster.md`.
