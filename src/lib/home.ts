// Home: "Continue your training" (device progress) and "New this month" (private index, loaded client side
// because "/" is public and precached and must hold no private titles).
import { loadPrivateIndex } from "./fetch-index.ts";
import { latestInProgress, nextLessonIndex } from "./progress.ts";
import { itemHref, TYPE_LABELS, PILLAR_LABELS } from "./site.ts";
import type { ItemType, Pillar } from "./site.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

function initContinue(): void {
  const section = $("continue");
  const found = latestInProgress();
  if (!section || !found) return;
  const next = nextLessonIndex(found.progress);
  if (next === null) return;
  const title = $("continue-title");
  const lesson = $("continue-lesson");
  const link = $<HTMLAnchorElement>("continue-link");
  if (title) title.textContent = found.progress.title;
  if (lesson) lesson.textContent = `Lesson ${next + 1} of ${found.progress.total}`;
  if (link) link.href = `/library/trainings/${found.slug}/#lesson-${next + 1}`;
  section.hidden = false;
}

async function initNew(): Promise<void> {
  const list = $("new-list");
  const status = $("new-status");
  const retry = $<HTMLButtonElement>("new-retry");
  const signin = $<HTMLAnchorElement>("new-signin");
  const tpl = $<HTMLTemplateElement>("new-row");
  const browse = $<HTMLAnchorElement>("new-browse");
  if (!list || !status || !tpl) return;
  list.setAttribute("aria-busy", "true");
  status.hidden = true;
  if (retry) retry.hidden = true;
  if (signin) signin.hidden = true;
  if (browse) browse.hidden = true;
  list.replaceChildren();

  const res = await loadPrivateIndex();
  list.removeAttribute("aria-busy");
  if (!res.ok) {
    status.hidden = false;
    if (res.reason === "signed-out") {
      status.textContent = "Sign in to see this month's resources.";
      if (signin) signin.hidden = false;
    } else if (res.reason === "offline") {
      status.textContent = "You're offline. Open Saved to read what you've kept.";
    } else {
      status.textContent = "We couldn't load this month's resources. Try again.";
      if (retry) retry.hidden = false;
    }
    return;
  }
  const newest = [...res.entries].sort((a, b) => (b.published ?? "").localeCompare(a.published ?? "")).slice(0, 6);
  if (newest.length === 0) {
    status.hidden = false;
    status.textContent = "Nothing new this month yet. Browse the library.";
    if (browse) browse.hidden = false;
    return;
  }
  for (const e of newest) {
    const li = tpl.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const type = e.type as ItemType;
    li.querySelector(".kind")!.textContent = `${TYPE_LABELS[type]?.singular ?? e.type} · ${PILLAR_LABELS[e.pillar as Pillar] ?? e.pillar}`;
    const a = li.querySelector("a")!;
    a.textContent = e.title;
    a.href = itemHref(type, e.slug);
    li.querySelector(".meta")!.textContent = e.meta ?? "";
    list.append(li);
  }
}

export function initHome(): void {
  initContinue();
  $("new-retry")?.addEventListener("click", () => void initNew());
  void initNew();
}
