# Install prompts on Android and iOS, and web push

Sources (read November 2026):
- MDN, Trigger installation from your PWA: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt
- MDN, Making PWAs installable: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable
- WebKit, Web Push for Web Apps on iOS and iPadOS: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/

## Android / Chromium: custom install button (MDN code)
```html
<button id="install" hidden>Install</button>
```
```js
let installPrompt = null;
const installButton = document.querySelector("#install");

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.removeAttribute("hidden");
});

installButton.addEventListener("click", async () => {
  if (!installPrompt) return;
  const result = await installPrompt.prompt();
  console.log(`Install prompt was: ${result.outcome}`);
  disableInAppInstallPrompt();
});

function disableInAppInstallPrompt() {
  installPrompt = null;
  installButton.setAttribute("hidden", "");
}

window.addEventListener("appinstalled", () => { disableInAppInstallPrompt(); });
```
- `beforeinstallprompt` "is non-standard and currently only implemented in Chromium-based browsers." It fires "as soon as the browser has determined that the PWA is installable."
- The prompt can only be shown once per event; after `prompt()`, drop the reference.

## iOS
- "This is not supported on iOS." There is no `beforeinstallprompt`. Show your own instructions: **Share → Add to Home Screen → Add**.
- Detect whether already installed: `window.matchMedia('(display-mode: standalone)').matches` (and `navigator.standalone` on older iOS Safari).
- Show the hint after engagement (e.g. after the first article), and let people dismiss it permanently.

## Web push on iOS (WebKit)
- Web Push came to **iOS and iPadOS 16.4** "for Home Screen web apps", together with the Badging API and Manifest ID.
- It works only after the user adds the app to the Home Screen; the permission request must come from a user gesture (a tap).
- On Android/Chrome, push works in the browser and installed apps alike.
