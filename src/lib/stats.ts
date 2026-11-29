// Approximate view counter. POST /api/stats/view {slug, type}: no cookies of our own, no user data,
// nothing sent when offline. Fire-and-forget: a failure never reaches the reader.
export type StatsType = "article" | "training" | "download";

const SLUG = /^[a-z0-9-]{1,80}$/;

export function viewPayload(slug: string | undefined, type: string | undefined): { slug: string; type: StatsType } | null {
  if (!slug || !SLUG.test(slug)) return null;
  if (type !== "article" && type !== "training" && type !== "download") return null;
  return { slug, type };
}

const sent = new Set<string>();

export function recordView(slug: string | undefined, type: string | undefined, online = navigator.onLine): boolean {
  const body = viewPayload(slug, type);
  if (!body || !online) return false;
  const key = `${body.type}:${body.slug}`;
  if (sent.has(key)) return false; // once per page view
  sent.add(key);
  void fetch("/api/stats/view", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    keepalive: true,
    body: JSON.stringify(body),
  }).catch(() => undefined);
  return true;
}

export function initViewStat(): void {
  const el = document.querySelector<HTMLElement>("[data-view-slug]");
  if (el) recordView(el.dataset.viewSlug, el.dataset.viewType);
}
