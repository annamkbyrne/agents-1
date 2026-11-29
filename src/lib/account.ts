// Account tab: saved-storage summary, "Remove all", sign out dialog. Install hooks are driven by
// src/scripts/install-hint.ts (ids: install, ios-hint, installed-note).
import { announce, raiseAlert } from "./shell.ts";
import { list, unsave, usageBytes } from "../scripts/saved.ts";
import "../scripts/logout.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

async function renderStorage(): Promise<void> {
  const summary = $("storage-summary");
  const removeAll = $<HTMLButtonElement>("remove-all");
  if (!summary || !removeAll) return;
  try {
    const items = await list();
    if (items.length === 0) {
      summary.textContent = "Nothing saved on this phone yet.";
      removeAll.hidden = true;
      return;
    }
    const used = await usageBytes().catch(() => null);
    const size = used === null ? "" : `, ${Math.max(1, Math.round(used / (1024 * 1024)))} MB`;
    summary.textContent = `${items.length} ${items.length === 1 ? "item" : "items"}${size}`;
    removeAll.hidden = false;
  } catch {
    summary.textContent = "We couldn't read your saved items. Try again.";
    removeAll.hidden = true;
  }
}

export function initAccount(): void {
  void renderStorage();

  const removeDialog = $<HTMLDialogElement>("remove-all-dialog");
  $("remove-all")?.addEventListener("click", () => removeDialog?.showModal());
  removeDialog?.querySelectorAll<HTMLElement>("[data-close]").forEach((b) => b.addEventListener("click", () => removeDialog.close()));
  $("remove-all-confirm")?.addEventListener("click", async () => {
    removeDialog?.close();
    try {
      for (const item of await list()) await unsave(item.url);
      announce("All saved items removed");
    } catch {
      raiseAlert("We couldn't remove your saved items. Try again.");
    }
    await renderStorage();
  });

  const signOutDialog = $<HTMLDialogElement>("signout-dialog");
  const signOutBtn = $<HTMLButtonElement>("signout");
  const note = $("signout-offline-note");
  const err = $("signout-error");
  const syncOffline = () => {
    const off = !navigator.onLine;
    if (signOutBtn) off ? signOutBtn.setAttribute("aria-disabled", "true") : signOutBtn.removeAttribute("aria-disabled");
    if (note) note.hidden = !off;
  };
  syncOffline();
  window.addEventListener("online", syncOffline);
  window.addEventListener("offline", syncOffline);
  signOutBtn?.addEventListener("click", () => {
    if (signOutBtn.getAttribute("aria-disabled") === "true") return;
    if (err) err.hidden = true;
    signOutDialog?.showModal();
  });
  signOutDialog?.querySelectorAll<HTMLElement>("[data-close]").forEach((b) => b.addEventListener("click", () => signOutDialog.close()));
  // logout.ts dispatches this from the confirm button when the POST fails; the dialog stays open.
  const confirmBtn = $<HTMLButtonElement>("signout-confirm");
  confirmBtn?.addEventListener("click", () => {
    confirmBtn.textContent = "Signing out…";
    announce("Signing out");
  });
  signOutDialog?.addEventListener("sj:logout-error", () => {
    if (confirmBtn) confirmBtn.textContent = "Sign out";
    if (err) err.hidden = false;
    raiseAlert("We couldn't sign you out. Try again.");
  });
}
