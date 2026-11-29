// "Save for offline" button on articles and trainings. Uses src/scripts/saved.ts (the worker keeps the bytes).
import { announce, raiseAlert } from "./shell.ts";
import { isSaved, save, unsave, SaveError } from "../scripts/saved.ts";
import type { SavedMeta } from "../scripts/saved.ts";

const COPY: Record<string, string> = {
  offline: "Connect to save this for offline.",
  no_space: "Your phone has no room to save this. Remove a saved item, then try again.",
};
const FALLBACK = "We couldn't save this. Try again.";

export function initSaveButton(): void {
  const btn = document.getElementById("save-btn") as HTMLButtonElement | null;
  const remove = document.getElementById("remove-btn") as HTMLButtonElement | null;
  const error = document.getElementById("save-error");
  const spaceLink = document.getElementById("saved-link");
  if (!btn || !remove) return;
  const meta: SavedMeta = { title: btn.dataset.title ?? document.title, type: (btn.dataset.type as SavedMeta["type"]) ?? "other" };
  const url = location.pathname + location.search;
  const idleLabel = btn.textContent?.trim() ?? "Save for offline";
  let busy = false;

  const show = (saved: boolean) => {
    btn.textContent = saved ? "Saved for offline" : idleLabel;
    btn.setAttribute("aria-disabled", saved ? "true" : "false");
    remove.hidden = !saved;
  };
  const fail = (code: string) => {
    const msg = COPY[code] ?? FALLBACK;
    if (error) {
      error.hidden = false;
      error.textContent = msg;
    }
    if (spaceLink) spaceLink.hidden = code !== "no_space";
    raiseAlert(msg);
  };
  const clearError = () => {
    if (error) error.hidden = true;
    if (spaceLink) spaceLink.hidden = true;
  };

  isSaved(url).then(show, () => show(false));

  btn.addEventListener("click", async () => {
    if (busy || btn.getAttribute("aria-disabled") === "true") return;
    busy = true;
    clearError();
    btn.setAttribute("aria-disabled", "true");
    btn.textContent = "Saving…";
    announce("Saving…");
    try {
      await save(url, meta);
      show(true);
      announce("Saved for offline");
    } catch (err) {
      show(false);
      fail(err instanceof SaveError ? err.code : "failed");
    } finally {
      busy = false;
    }
  });

  remove.addEventListener("click", async () => {
    clearError();
    try {
      await unsave(url);
      show(false);
      announce("Removed from this device");
      btn.focus();
    } catch {
      fail("failed");
    }
  });
}
