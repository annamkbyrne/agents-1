// Text helpers for the console. Everything from agents, proposals, GitHub or errors is untrusted
// and is only ever inserted with textContent (threat model R8). No HTML strings anywhere.

const HIDDEN = /[‪-‮⁦-⁩​-‍﻿]/g;

/** Makes bidi and zero-width characters visible, e.g. "[U+202E]" (R8.5, Trojan Source). */
export function revealHidden(text: string): string {
  return text.replace(HIDDEN, (c) => `[U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`);
}

export function hasHidden(text: string): boolean {
  return /[‪-‮⁦-⁩​-‍﻿]/.test(text);
}

const MODEL_LABELS: Record<string, string> = {
  "claude-fable-5-2": "Fable 5.2", "claude-opus-5-5": "Opus 5.5", "claude-sonnet-5-5": "Sonnet 5.5", "claude-haiku-5-5": "Haiku 5.5",
};
export function modelLabel(id: string): string {
  return MODEL_LABELS[id] ?? "Claude";
}

export const FLAG_LABELS: Record<string, string> = {
  "outside-content": "Outside src/content",
  "external-link": "New external link",
  "script-tag": "Contains a script tag",
  "dangerous-code": "Runs code or reads data",
  "hidden-characters": "Hidden characters",
  "svg-active-content": "SVG with active content",
  "security-sensitive-doc": "Security-sensitive doc",
  "deletes-file": "Deletes a file",
};
export function flagLabel(flag: string): string {
  return FLAG_LABELS[flag] ?? "Check carefully";
}

export const STATUS_LABELS: Record<string, string> = {
  pending: "Pending", approving: "Publishing", committed: "Published", rejected: "Rejected", stale: "Out of date",
};

export const ACTION_LABELS: Record<string, string> = { create: "Create", update: "Update", delete: "Delete" };

export function plural(n: number, one: string, many = one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Only https: and same-origin links are ever made clickable (R8.3). */
export function safeHref(url: string | undefined, origin: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url, origin);
    if (u.protocol === "https:" || u.origin === origin) return u.toString();
  } catch { /* not a URL */ }
  return null;
}
