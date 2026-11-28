// Install help for Android (beforeinstallprompt, MDN pattern) and iPhone (no prompt: show instructions).
// Also registers the service worker and shows the "new version" banner.

export function installMode({ userAgent, standalone, hasPromptEvent }) {
  if (standalone) return "installed";
  if (hasPromptEvent) return "prompt";                              // Chromium: our own Install button
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios-instructions"; // Share → Add to Home Screen
  return "none";
}

let installPrompt = null;
const btn = document.querySelector("#install");
const iosHint = document.querySelector("#ios-hint");
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function render() {
  const mode = installMode({ userAgent: navigator.userAgent, standalone: isStandalone(), hasPromptEvent: !!installPrompt });
  btn.hidden = mode !== "prompt";
  iosHint.hidden = mode !== "ios-instructions";
  document.documentElement.dataset.installMode = mode;
}

window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); installPrompt = event; render(); });
btn?.addEventListener("click", async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  installPrompt = null;
  render();
});
window.addEventListener("appinstalled", () => { installPrompt = null; render(); });
render();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).then((reg) => {
    const banner = document.querySelector("#update");
    const showIfWaiting = () => { if (reg.waiting && navigator.serviceWorker.controller) banner.hidden = false; };
    reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", showIfWaiting));
    showIfWaiting();
    // Reload only when the user asked for the update. controllerchange also fires on the very
    // first install (clients.claim()), and reloading then would yank the page from under the reader.
    let userAskedToRefresh = false;
    banner.querySelector("button").addEventListener("click", () => { userAskedToRefresh = true; reg.waiting?.postMessage({ type: "SKIP_WAITING" }); });
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (userAskedToRefresh) location.reload(); });
  });
}
