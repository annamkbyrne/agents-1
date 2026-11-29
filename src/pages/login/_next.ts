// Safe post-login redirect (threat model R5.6, test ST-48). Lives in the login folder because
// login pages import only from deny-listed paths (R10).
const FALLBACK = "/library/";

// With no `next`, clients land on the library and the owner on the Console.
export function safeNext(raw: string | null | undefined, origin = "https://site.invalid", role: "client" | "owner" = "client"): string {
  if (!raw) return role === "owner" ? "/console/" : FALLBACK;
  if (/[\u0000-\u001f\u007f\\]/.test(raw) || /%2f|%5c/i.test(raw) || raw.includes("//")) return FALLBACK;
  if (!(raw === "/library" || raw === "/console" || raw.startsWith("/library/") || raw.startsWith("/console/"))) return FALLBACK;
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return FALLBACK;
  }
  if (url.origin !== origin) return FALLBACK;
  // "/library/../console" normalises to "/console": re-check the resolved path.
  const path = url.pathname;
  const ok = path === "/library" || path === "/console" || path.startsWith("/library/") || path.startsWith("/console/");
  if (!ok || raw.includes("..")) return FALLBACK;
  return url.pathname + url.search;
}
