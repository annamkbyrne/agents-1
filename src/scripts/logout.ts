// Sign out: POST /api/logout, then clear private caches in the worker, then the saved list, then go to /login.
// Order matters: if the server call fails we stop and leave everything as it was (the dialog shows an error).
// Threat model T23 / R5 step 7: private pages must not outlive the session.
import { clearList, sendToWorker } from "./saved.ts";

export async function logout(): Promise<void> {
  const res = await fetch("/api/logout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`logout failed: ${res.status}`);

  await sendToWorker({ type: "CLEAR_PRIVATE" }, 5000);
  // Belt and braces if the worker is missing or slow: the page can delete the same caches itself.
  if ("caches" in window) {
    for (const key of await caches.keys()) {
      if (key.startsWith("pages-") || key.startsWith("saved-")) await caches.delete(key);
    }
  }
  await clearList();
  location.assign("/login?signedout=1");
}

/** Buttons with data-logout run the sign out. The page's dialog shows errors via the `sj:logout-error` event. */
export function bindLogoutButtons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-logout]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.setAttribute("aria-disabled", "true");
      try {
        await logout();
      } catch (err) {
        btn.removeAttribute("aria-disabled");
        btn.dispatchEvent(new CustomEvent("sj:logout-error", { bubbles: true, detail: err }));
      }
    });
  });
}

if (typeof document !== "undefined") bindLogoutButtons();
