// Training overview: per-lesson "done" checkboxes, progress text, Continue link. Device-only in v1.
import { announce } from "./shell.ts";
import { emptyProgress, loadProgress, nextLessonIndex, progressSummary, saveProgress, setLessonDone } from "./progress.ts";

export function initTraining(): void {
  const root = document.getElementById("training");
  if (!root) return;
  const slug = root.dataset.slug ?? "";
  const title = root.dataset.title ?? "";
  const boxes = [...root.querySelectorAll<HTMLInputElement>("input[data-lesson]")];
  const text = document.getElementById("progress-text");
  const bar = document.getElementById("progress-bar") as HTMLProgressElement | null;
  const cont = document.getElementById("continue-lesson") as HTMLAnchorElement | null;
  const complete = document.getElementById("complete");
  if (!slug || boxes.length === 0) return;

  let progress = loadProgress(slug) ?? emptyProgress(title, boxes.length);
  if (progress.total !== boxes.length) progress = emptyProgress(title, boxes.length);

  function render(): void {
    boxes.forEach((box, i) => {
      box.checked = progress.done.includes(i);
      const status = box.closest("li")?.querySelector<HTMLElement>("[data-status]");
      if (status) status.textContent = box.checked ? "Done" : progress.done.length > 0 && i === nextLessonIndex(progress) ? "Up next" : "Not started";
    });
    if (text) text.textContent = progressSummary(progress);
    if (bar) {
      bar.max = progress.total;
      bar.value = progress.done.length;
    }
    const next = nextLessonIndex(progress);
    if (cont) {
      cont.hidden = next === null;
      if (next !== null) {
        cont.textContent = progress.done.length === 0 ? "Start lesson 1" : `Continue lesson ${next + 1}`;
        cont.href = `#lesson-${next + 1}`;
      }
    }
    if (complete) complete.hidden = next !== null;
  }

  boxes.forEach((box, i) => {
    box.addEventListener("change", () => {
      progress = setLessonDone(progress, i, box.checked, Date.now());
      saveProgress(slug, progress);
      render();
      announce(progressSummary(progress));
      if (nextLessonIndex(progress) === null && complete) {
        complete.setAttribute("tabindex", "-1");
        complete.focus();
      }
    });
  });
  render();
}
