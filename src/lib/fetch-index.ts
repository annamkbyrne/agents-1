// Loads the private search index (served only behind the /library gate). Browser only.
import type { IndexEntry } from "./filter.ts";

export type IndexResult = { ok: true; entries: IndexEntry[] } | { ok: false; reason: "signed-out" | "offline" | "failed" };

export const PRIVATE_INDEX_URL = "/library/search-index.json";

export async function loadPrivateIndex(): Promise<IndexResult> {
  try {
    const res = await fetch(PRIVATE_INDEX_URL, { credentials: "same-origin" });
    // The gate redirects signed-out requests to the login page, which comes back as HTML.
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || res.redirected || !type.includes("json")) return { ok: false, reason: res.redirected || res.status === 401 ? "signed-out" : "failed" };
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return { ok: false, reason: "failed" };
    return { ok: true, entries: data as IndexEntry[] };
  } catch {
    return { ok: false, reason: navigator.onLine ? "failed" : "offline" };
  }
}
