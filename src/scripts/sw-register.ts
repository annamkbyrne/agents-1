// Registers the service worker after load and shows the "new version" banner.
// The page reloads ONLY when the reader taps Refresh: controllerchange also fires on the very first
// install (clients.claim()), and reloading then would yank the page from under the reader.
// Banner copy: docs/design/v1-flows.md section 2.2.

export function createUpdateBanner(onRefresh: () => void): HTMLElement {
  const banner = document.createElement("div");
  banner.id = "update-banner";
  banner.className = "sj-banner sj-banner-update";
  banner.setAttribute("role", "status"); // polite live region, announced once
  const text = document.createElement("span");
  text.textContent = "A new version is ready.";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Refresh";
  button.addEventListener("click", onRefresh);
  banner.append(text, " ", button);
  return banner;
}

export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  const start = async () => {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    let userAskedToRefresh = false;
    let banner: HTMLElement | null = null;

    const showIfWaiting = () => {
      // A waiting worker without a controller is the first install, not an update.
      if (!reg.waiting || !navigator.serviceWorker.controller || banner) return;
      banner = createUpdateBanner(() => {
        userAskedToRefresh = true;
        reg.waiting?.postMessage({ type: "SKIP_WAITING" });
      });
      const host = document.querySelector("main") ?? document.body;
      host.prepend(banner);
    };

    reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", showIfWaiting));
    showIfWaiting();
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (userAskedToRefresh) location.reload();
    });
  };
  if (document.readyState === "complete") void start();
  else window.addEventListener("load", () => void start(), { once: true });
}

if (typeof document !== "undefined") registerServiceWorker();
