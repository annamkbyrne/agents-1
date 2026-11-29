// Install help. Android/Chromium: our own Install button from beforeinstallprompt (MDN pattern).
// iPhone: no prompt exists, so we show Share -> Add to Home Screen instructions.
// Shown only after engagement (one item read), only when not installed, dismissible for good.
// Sources: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt
// Copy: docs/design/v1-flows.md section 2.2 and S8.

export type InstallMode = "installed" | "prompt" | "ios-instructions" | "none";

export function installMode(a: { userAgent: string; standalone: boolean; hasPromptEvent: boolean }): InstallMode {
  if (a.standalone) return "installed";
  if (a.hasPromptEvent) return "prompt"; // Chromium: our own Install button
  if (/iPhone|iPad|iPod/.test(a.userAgent)) return "ios-instructions"; // Share -> Add to Home Screen
  return "none";
}

/** Show the card only when the client is engaged, has not dismissed it, and the app is not installed. */
export function shouldShowHint(a: { mode: InstallMode; engaged: boolean; dismissed: boolean }): boolean {
  return a.engaged && !a.dismissed && (a.mode === "prompt" || a.mode === "ios-instructions");
}

const ENGAGED_KEY = "sj-engaged";
const DISMISSED_KEY = "sj-install-dismissed";
/** Pages that count as "read one item" once the reader has stayed a while. */
const ITEM_PATH = /^\/library\/(articles|trainings)\/[^/]+/;
const DWELL_MS = 15000;

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) === "1"; } catch { return false; } },
  set: (k: string) => { try { localStorage.setItem(k, "1"); } catch { /* private mode: hint just won't persist */ } },
};

/** Other scripts can call this (or dispatch `sj:item-read`) when the reader finishes an item. */
export function markEngaged(): void {
  store.set(ENGAGED_KEY);
  window.dispatchEvent(new Event("sj:engaged"));
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

let promptEvent: BeforeInstallPromptEvent | null = null;
let card: HTMLElement | null = null;

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const currentMode = () => installMode({ userAgent: navigator.userAgent, standalone: isStandalone(), hasPromptEvent: !!promptEvent });

function dismiss() {
  store.set(DISMISSED_KEY);
  render();
}

function buildCard(mode: InstallMode): HTMLElement {
  const el = document.createElement("aside");
  el.id = "install-hint";
  el.className = "sj-install-hint";
  el.setAttribute("aria-label", "Install The Solo Journal");
  const p = document.createElement("p");
  p.textContent = "Add The Solo Journal to your Home Screen for quicker access.";
  const actions = document.createElement("div");
  actions.className = "sj-install-actions";

  if (mode === "prompt") {
    const install = document.createElement("button");
    install.type = "button";
    install.textContent = "Install app";
    install.addEventListener("click", installNow);
    actions.append(install);
  } else {
    const how = document.createElement("a");
    how.href = "/library/account/#install"; // Account > Install section holds the illustrated steps
    how.textContent = "Show me how";
    actions.append(how);
  }
  const later = document.createElement("button");
  later.type = "button";
  later.textContent = "Not now";
  later.addEventListener("click", dismiss);
  actions.append(later);
  el.append(p, actions);
  el.dataset.mode = mode;
  return el;
}

async function installNow() {
  if (!promptEvent) return;
  const evt = promptEvent;
  promptEvent = null; // a prompt event can be used once
  try {
    await evt.prompt();
  } catch {
    document.dispatchEvent(new CustomEvent("sj:install-error"));
  }
  render();
}

function render() {
  const mode = currentMode();
  document.documentElement.dataset.installMode = mode;
  // Account page controls: any element can opt in with these attributes.
  document.querySelectorAll<HTMLElement>("[data-install-button]").forEach((b) => (b.hidden = mode !== "prompt"));
  document.querySelectorAll<HTMLElement>("[data-install-ios]").forEach((b) => (b.hidden = mode !== "ios-instructions"));
  document.querySelectorAll<HTMLElement>("[data-install-installed]").forEach((b) => (b.hidden = mode !== "installed"));

  const show = shouldShowHint({ mode, engaged: store.get(ENGAGED_KEY), dismissed: store.get(DISMISSED_KEY) });
  if (!show) {
    card?.remove();
    card = null;
  } else if (!card) {
    card = buildCard(mode);
    document.body.append(card);
  } else if (card.dataset.mode !== mode) {
    const next = buildCard(mode);
    card.replaceWith(next);
    card = next;
  }
}

export function initInstallHint(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as BeforeInstallPromptEvent;
    render();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    render();
  });
  window.addEventListener("sj:engaged", render);
  window.addEventListener("sj:item-read", markEngaged);
  document.querySelectorAll<HTMLElement>("[data-install-button]").forEach((b) => b.addEventListener("click", installNow));

  if (ITEM_PATH.test(location.pathname) && !store.get(ENGAGED_KEY)) setTimeout(markEngaged, DWELL_MS);
  render();
}

if (typeof document !== "undefined") initInstallHint();
