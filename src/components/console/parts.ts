// Shared view parts: banners, chips, proposal card, error states. Text only (R8).
import { h } from "./dom.ts";
import { flagLabel, plural, revealHidden, STATUS_LABELS } from "./text.ts";
import { SIGN_IN_URL, type ApiError } from "./api.ts";

export type Tone = "info" | "success" | "warning" | "danger";
const ICONS: Record<Tone, string> = { info: "i", success: "✓", warning: "!", danger: "!" };

export function banner(tone: Tone, text: string, ...extra: (Node | string)[]): HTMLElement {
  return h("div", { class: `c-banner c-banner--${tone}`, role: tone === "danger" ? "alert" : "status", tabindex: "-1" },
    h("span", { class: "c-banner__icon", "aria-hidden": "true" }, ICONS[tone]),
    h("p", { class: "c-banner__text" }, text, ...extra));
}

export function chip(text: string, tone: Tone | "neutral" = "neutral"): HTMLElement {
  return h("span", { class: `c-chip c-chip--${tone}` }, text);
}

export function statusChip(status: string): HTMLElement {
  const tone: Record<string, Tone | "neutral"> = { pending: "info", approving: "warning", committed: "success", rejected: "neutral", stale: "warning" };
  return chip(STATUS_LABELS[status] ?? "Unknown", tone[status] ?? "neutral");
}

export interface CardProposal { id: string; title: string; agentId: string; fileCount: number; flags: string[]; status: string }

export function proposalCard(p: CardProposal, agentName: string): HTMLElement {
  const risky = p.flags.includes("outside-content");
  return h("article", { class: "c-card c-proposal", "aria-label": `Proposal: ${revealHidden(p.title)}` },
    h("h3", { class: "c-card__title" }, revealHidden(p.title)),
    h("p", { class: "c-card__meta" }, `${agentName} · ${plural(p.fileCount, "file")}`),
    h("p", { class: "c-card__chips" }, statusChip(p.status), risky ? chip("Touches files outside src/content", "warning") : null,
      ...p.flags.filter((f) => f !== "outside-content").slice(0, 3).map((f) => chip(flagLabel(f), "warning"))),
    h("a", { class: "btn btn--primary", href: `/console/?proposal=${encodeURIComponent(p.id)}` }, "Review changes"),
  );
}

/** Error screens from section 2.2 and S10: session expired, owner only, offline, generic. */
export function errorState(err: ApiError, retry?: () => void): HTMLElement {
  if (err.status === 401) {
    return h("div", { class: "c-empty" }, banner("warning", "Your session has ended. Sign in again to continue."),
      h("a", { class: "btn btn--primary", href: SIGN_IN_URL }, "Sign in"));
  }
  if (err.status === 403) {
    return h("div", { class: "c-empty" }, h("h1", {}, "Owner only"), h("p", {}, "This area is for the owner."),
      h("a", { class: "btn btn--primary", href: "/" }, "Back to Home"));
  }
  const btn = retry ? h("button", { type: "button", class: "btn btn--secondary" }, "Try again") : null;
  btn?.addEventListener("click", retry!);
  const msg = err.code === "offline" ? "You're offline. The Console needs a connection." : err.status === 429 ? "Too many requests. Try again in a minute." : err.message;
  return h("div", { class: "c-empty" }, banner("danger", msg, err.requestId ? ` (Reference ${err.requestId})` : ""), btn);
}

export function skeleton(rows = 3): HTMLElement {
  return h("div", { class: "c-skeleton", "aria-hidden": "true" }, ...Array.from({ length: rows }, () => h("div", { class: "c-skeleton__row" })));
}
