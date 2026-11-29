// S12 review and S13 Approve dialog. Every file starts expanded; Wren's checkbox gate enables
// Approve (aria-disabled plus linked helper text). Diff lines are text with "+", "−" or two spaces.
// Flags (R12) are warnings; the server re-checks the allow-list on Approve regardless.
import { h, clear, focusHeading, nextId, setStatus } from "./dom.ts";
import { api, type ApiResult } from "./api.ts";
import { confirmDialog, passwordConfirmDialog } from "./dialog.ts";
import { banner, chip, errorState, statusChip } from "./parts.ts";
import { diffLines, diffStats, marker, toHunks } from "./diff.ts";
import { ACTION_LABELS, flagLabel, hasHidden, plural, revealHidden, safeHref } from "./text.ts";

interface FileView { path: string; action: "create" | "update" | "delete"; oldContent: string | null; newContent: string | null; flags: string[]; blocked: string | null }
interface ProposalView {
  proposal: { id: string; status: string; agentId: string; title: string; summary: string; baseSha: string; fileCount: number; flags: string[]; commitSha?: string; commitUrl?: string; hiddenCharacters: boolean; source: { conversationId?: string } };
  files: FileView[];
  loadErrors: number;
}

export async function renderReview(root: HTMLElement, id: string): Promise<void> {
  clear(root);
  root.append(h("p", { role: "status" }, "Loading changes…"));
  const res = await api<ProposalView>(`/api/proposals/${encodeURIComponent(id)}`);
  clear(root);
  if (!res.ok) {
    if (res.error.status === 404) { root.append(h("h1", {}, "Proposal not found"), h("a", { class: "btn btn--secondary", href: "/console/?tab=proposals" }, "Back to proposals")); focusHeading(root, "Proposal not found"); return; }
    root.append(errorState(res.error, () => void renderReview(root, id))); focusHeading(root, "Review"); return;
  }
  const { proposal: p, files, loadErrors } = res.data;
  const title = revealHidden(p.title);
  const chatHref = `/console/?chat=${encodeURIComponent(p.agentId)}`;
  const top = h("div", { class: "c-banners" });
  root.append(
    h("a", { class: "btn btn--text c-back", href: "/console/?tab=proposals" }, "‹ Proposals"),
    h("h1", { class: "c-title" }, title),
    h("p", { class: "c-summary" }, revealHidden(p.summary)),
    top,
  );

  const outside = files.filter((f) => f.flags.includes("outside-content")).length;
  if (outside) top.append(banner("warning", `${plural(outside, "file is", "files are")} outside src/content. Check ${outside === 1 ? "it" : "them"} carefully.`));
  if (p.hiddenCharacters || hasHidden(p.title) || hasHidden(p.summary)) top.append(banner("warning", "The title or summary contains hidden characters. They are shown as [U+…] markers."));
  const blocked = files.filter((f) => f.blocked);
  if (blocked.length) top.append(banner("danger", `This change touches a protected file (${blocked[0].path}), so it can't be approved here. Use the pull-request route.`));
  if (loadErrors) top.append(banner("danger", `We couldn't load the current version of ${plural(loadErrors, "file")}. Nothing was changed. Try again.`));
  if (p.status === "rejected") top.append(banner("info", "This proposal was rejected. Nothing was published."));
  if (p.status === "committed") top.append(publishedBanner(p.commitSha, p.commitUrl, chatHref));
  if (p.status === "approving") {
    // If the publishing function died, the server recovers the proposal two minutes later on the next load.
    const again = h("button", { type: "button", class: "btn btn--secondary" }, "Check again");
    again.addEventListener("click", () => void renderReview(root, id));
    top.append(banner("info", "This proposal is being published right now. If this doesn't change within two minutes, check again. ", again));
  }
  if (p.status === "stale") top.append(staleBanner(p.agentId));

  for (const f of files) root.append(fileSection(f));
  if (!files.length) root.append(h("p", {}, "This proposal has no file changes. Nothing to publish."));

  if (p.status === "pending") root.append(actions(root, p, files, blocked.length > 0 || loadErrors > 0, chatHref, top));
  focusHeading(root, title);
}

function fileSection(f: FileView): HTMLElement {
  const full = diffLines(f.oldContent, f.newContent);
  const lines = toHunks(full);
  const { added, removed } = diffStats(full);
  const regionId = nextId("diff");
  const path = revealHidden(f.path);
  const toggle = h("button", { type: "button", class: "btn btn--text c-file__toggle", "aria-expanded": "true", "aria-controls": regionId }, "Hide changes");
  const region = h("div", { id: regionId, class: "c-diff", role: "region", tabindex: "0", "aria-label": `Changes to ${path}` },
    ...lines.map((l) => {
      const cls = `c-diff__line c-diff__line--${l.kind}`;
      if (l.kind === "hunk") return h("div", { class: cls }, l.text);
      return h("div", { class: cls },
        h("span", { class: "c-diff__no", "aria-hidden": "true" }, String(l.newNo ?? l.oldNo ?? "")),
        h("span", { class: "c-diff__marker" }, marker(l.kind)),
        h("span", { class: "c-diff__code" }, revealHidden(l.text)));
    }));
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!open));
    toggle.textContent = open ? "Show changes" : "Hide changes";
    region.hidden = open;
  });
  return h("section", { class: "c-file", "aria-labelledby": regionId + "-h" },
    h("h2", { id: regionId + "-h", class: "c-file__path" }, path),
    h("p", { class: "c-file__meta" },
      chip(ACTION_LABELS[f.action] ?? f.action),
      ...f.flags.map((fl) => chip(flagLabel(fl), "warning")),
      f.blocked ? chip("Protected file", "danger") : null,
      h("span", { class: "c-file__counts" }, h("span", { "aria-hidden": "true" }, `+${added} −${removed}`), h("span", { class: "visually-hidden" }, `${added} added, ${removed} removed`))),
    toggle, region);
}

function publishedBanner(commitSha: string | undefined, commitUrl: string | undefined, chatHref: string): HTMLElement {
  const href = safeHref(commitUrl, location.origin);
  return banner("success", `Published. Commit ${(commitSha ?? "").slice(0, 7)}. Live in about a minute. `,
    href ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, "View on GitHub", h("span", { class: "visually-hidden" }, " (opens in a new tab)")) : "",
    " ", h("a", { href: chatHref }, "Back to chat"));
}

function staleBanner(agentId: string): HTMLElement {
  return banner("warning", "The site changed since this proposal was made. Ask the agent to update it. ",
    h("a", { class: "btn btn--secondary", href: `/console/?chat=${encodeURIComponent(agentId)}&draft=refresh` }, "Ask agent to refresh"));
}

function actions(root: HTMLElement, p: ProposalView["proposal"], files: FileView[], locked: boolean, chatHref: string, top: HTMLElement): HTMLElement {
  const n = files.length;
  const boxId = nextId("gate"), helpId = nextId("gate-help");
  const box = h("input", { type: "checkbox", id: boxId, class: "c-check__box" });
  const help = h("p", { id: helpId, class: "c-help" }, locked ? "This proposal can't be approved here." : "Tick the box above to approve.");
  const reject = h("button", { type: "button", class: "btn btn--secondary" }, "Reject");
  const approve = h("button", { type: "button", class: "btn btn--primary", "aria-disabled": "true", "aria-describedby": helpId }, "Approve and publish");
  const form = h("div", { class: "c-actions" },
    h("div", { class: "c-check" }, box, h("label", { for: boxId }, `I've read all ${plural(n, "file change")}`)),
    help, h("div", { class: "c-actions__buttons" }, reject, approve));
  if (locked || !n) { box.disabled = true; }
  const offline = () => !navigator.onLine;
  const sync = () => {
    const ok = box.checked && !locked && n > 0 && !offline();
    approve.setAttribute("aria-disabled", String(!ok));
    help.hidden = ok;
    reject.setAttribute("aria-disabled", String(offline()));
  };
  box.addEventListener("change", sync);
  window.addEventListener("online", sync);
  window.addEventListener("offline", () => { sync(); top.prepend(banner("warning", "You're offline. Reviewing needs a connection.")); });
  sync();

  const showResult = (el: HTMLElement) => { clear(top); top.append(el); form.remove(); el.focus(); };

  approve.addEventListener("click", async () => {
    if (approve.getAttribute("aria-disabled") === "true") return;
    let r: ApiResult<{ status: string; commitSha: string; commitUrl: string }> | null = null;
    const submitted = await passwordConfirmDialog({
      title: "Publish this change?",
      body: `This commits ${plural(n, "file")} to the main branch. Netlify will deploy it to clients in about a minute. Enter your password to confirm.`,
      label: "Password", confirm: "Publish", busyLabel: "Publishing…", opener: approve,
      onSubmit: async (password) => {
        setStatus("Publishing…");
        try {
          r = await api<{ status: string; commitSha: string; commitUrl: string }>(`/api/proposals/${encodeURIComponent(p.id)}/approve`, { method: "POST", body: { confirmBaseSha: p.baseSha, password } });
        } catch {
          r = null;
        }
        if (r && !r.ok && r.error.code === "invalid_login") {
          setStatus("Not published.");
          return { close: false, error: "That password didn't match. Nothing was published. Try again." };
        }
        return { close: true };
      },
    });
    if (!submitted) { setStatus("Not published."); return; }
    const res = r as ApiResult<{ status: string; commitSha: string; commitUrl: string }> | null;
    if (res?.ok) { showResult(publishedBanner(res.data.commitSha, res.data.commitUrl, chatHref)); return; }
    const err = res && !res.ok ? res.error : null;
    if (err?.code === "stale") return showResult(staleBanner(p.agentId));
    if (err?.code === "rejected_paths") return showResult(banner("danger", "This change touches a protected file, so it can't be approved here. It has been marked rejected."));
    if (err?.code === "already_decided" || !err || err.code === "network") {
      // Outcome unknown or decided elsewhere: reload the real state before showing any buttons.
      setStatus("Checking whether this was published…");
      return void renderReview(root, p.id);
    }
    sync();
    const message = err.code === "locked" ? "Too many wrong passwords. Try again in 15 minutes. Nothing was published."
      : err.status === 429 ? "Too many requests. Try again in a minute. Nothing was published."
      : err.status === 401 ? "Your session has ended. Sign in again; nothing was published."
      : "GitHub didn't respond. Nothing was published. Try again in a minute.";
    setStatus("Not published.");
    top.prepend(banner("danger", message));
  });

  reject.addEventListener("click", async () => {
    if (reject.getAttribute("aria-disabled") === "true") return;
    const yes = await confirmDialog({ title: "Reject this proposal?", body: "The agent's changes are discarded. Nothing is published.", confirm: "Reject", opener: reject, danger: true });
    if (!yes) return;
    const r = await api<{ status: string }>(`/api/proposals/${encodeURIComponent(p.id)}/reject`, { method: "POST", body: {} });
    if (r.ok) return showResult(banner("info", "Rejected. Nothing was published. ", h("a", { href: chatHref }, "Back to chat")));
    if (r.error.code === "already_decided") return void renderReview(root, p.id);
    top.prepend(banner("danger", r.error.message));
  });
  return form;
}
