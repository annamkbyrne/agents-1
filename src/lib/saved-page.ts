// Saved tab: lists items from IndexedDB (src/scripts/saved.ts), with Remove and a confirm dialog.
import { announce, raiseAlert } from "./shell.ts";
import { list, unsave, usageBytes } from "../scripts/saved.ts";
import type { SavedItem } from "../scripts/saved.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const TYPE_WORD: Record<string, string> = { article: "Article", training: "Training", download: "Download", other: "Page" };

function sizeText(kb?: number): string {
  if (!kb) return "";
  return kb >= 1024 ? `${Math.round(kb / 1024)} MB` : `${kb} KB`;
}

export async function initSaved(): Promise<void> {
  const listEl = $("saved-list");
  const empty = $("saved-empty");
  const error = $("saved-error");
  const loading = $("saved-loading");
  const storage = $("saved-storage");
  const tpl = $<HTMLTemplateElement>("saved-row");
  const dialog = $<HTMLDialogElement>("remove-dialog");
  const confirm = $<HTMLButtonElement>("remove-confirm");
  const dialogTitle = $("remove-item-title");
  if (!listEl || !empty || !error || !loading || !tpl || !dialog || !confirm) return;
  let pending: { url: string; row: HTMLElement } | null = null;

  async function load(): Promise<void> {
    loading!.hidden = false;
    error!.hidden = true;
    empty!.hidden = true;
    listEl!.replaceChildren();
    let items: SavedItem[];
    try {
      items = await list();
    } catch {
      loading!.hidden = true;
      error!.hidden = false;
      return;
    }
    loading!.hidden = true;
    if (items.length === 0) {
      empty!.hidden = false;
      if (storage) storage.hidden = true;
      return;
    }
    for (const item of items) {
      const li = tpl!.content.firstElementChild!.cloneNode(true) as HTMLElement;
      li.querySelector(".kind")!.textContent = TYPE_WORD[item.type] ?? "Page";
      const a = li.querySelector("a")!;
      a.textContent = item.title;
      a.href = item.url;
      li.querySelector(".size")!.textContent = sizeText(item.sizeKb);
      const btn = li.querySelector<HTMLButtonElement>("button")!;
      btn.setAttribute("aria-label", `Remove ${item.title}`);
      btn.addEventListener("click", () => {
        pending = { url: item.url, row: li };
        if (dialogTitle) dialogTitle.textContent = item.title;
        dialog!.showModal();
      });
      listEl!.append(li);
    }
    const used = await usageBytes().catch(() => null);
    if (storage) {
      storage.hidden = used === null;
      if (used !== null) storage.textContent = `Using ${Math.max(1, Math.round(used / (1024 * 1024)))} MB on this phone.`;
    }
  }

  dialog.querySelectorAll<HTMLElement>("[data-close]").forEach((b) => b.addEventListener("click", () => dialog.close()));
  confirm.addEventListener("click", async () => {
    if (!pending) return;
    const { url, row } = pending;
    dialog.close();
    try {
      await unsave(url);
    } catch {
      raiseAlert("We couldn't remove that item. Try again.");
      return;
    }
    const next = (row.nextElementSibling ?? row.previousElementSibling)?.querySelector<HTMLElement>("a");
    row.remove();
    announce("Removed");
    if (listEl.children.length === 0) {
      empty.hidden = false;
      if (storage) storage.hidden = true;
      document.querySelector<HTMLElement>("main h1")?.focus();
    } else next?.focus();
  });
  $("saved-retry")?.addEventListener("click", () => void load());

  await load();
}
