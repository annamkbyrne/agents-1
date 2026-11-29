// App shell behaviour: live-region helpers, route focus, offline banner, owner hint for the tab bar.
// Runs in the browser on every page that uses BaseLayout. No secrets: ROLE_HINT_KEY is only a UI
// hint (the Console tab). The Edge gate and the functions enforce the real role.
export const ROLE_HINT_KEY = "sj-role-hint";

const byId = (id: string) => document.getElementById(id);

/** Polite announcement through the one shell role=status region. */
export function announce(message: string): void {
  const el = byId("sj-status");
  if (!el) return;
  // Clear first so repeating the same text is announced again.
  el.textContent = "";
  window.setTimeout(() => {
    el.textContent = message;
  }, 50);
}

/** Assertive message through the one shell role=alert region (failed actions). */
export function raiseAlert(message: string): void {
  const el = byId("sj-alert");
  if (!el) return;
  el.textContent = "";
  window.setTimeout(() => {
    el.textContent = message;
  }, 50);
}

export function setOfflineUi(offline: boolean, announceChange = true): void {
  const banner = byId("offline-banner");
  if (banner) banner.hidden = !offline;
  document.documentElement.toggleAttribute("data-offline", offline);
  if (announceChange) {
    announce(offline ? "You're offline. Saved items are still available." : "You're back online.");
  }
}

let backOnlineTimer: number | undefined;

function initOffline(): void {
  setOfflineUi(!navigator.onLine, false);
  if (!navigator.onLine) announce("You're offline. Saved items are still available.");
  window.addEventListener("offline", () => {
    window.clearTimeout(backOnlineTimer);
    setOfflineUi(true);
  });
  window.addEventListener("online", () => {
    setOfflineUi(false, false);
    announce("You're back online.");
  });
}

/** MPA route change: move focus to the new page's h1 (tabindex=-1). Not on a first visit or a hash jump. */
function initRouteFocus(): void {
  if (location.hash) return;
  let cameFromApp = false;
  try {
    cameFromApp = !!document.referrer && new URL(document.referrer).origin === location.origin;
  } catch {
    cameFromApp = false;
  }
  if (!cameFromApp) return;
  const h1 = document.querySelector<HTMLElement>("main h1");
  if (h1) {
    h1.setAttribute("tabindex", "-1");
    h1.focus({ preventScroll: true });
  }
}

function initOwnerHint(): void {
  let owner = false;
  try {
    owner = localStorage.getItem(ROLE_HINT_KEY) === "owner";
  } catch {
    owner = false;
  }
  document.querySelectorAll<HTMLElement>("[data-owner-only]").forEach((el) => {
    el.hidden = !owner;
  });
}

initOffline();
initRouteFocus();
initOwnerHint();
