// Same-origin JSON calls to our own functions only (CSP connect-src 'self'). The browser never sees
// a key or token; errors come back as { error: { code, message }, requestId } and are shown as text.
export interface ApiError { code: string; message: string; status: number; requestId?: string; details?: string[]; retryAfter?: number }
export type ApiResult<T> = { ok: true; data: T; status: number } | { ok: false; error: ApiError };

const OFFLINE: ApiError = { code: "offline", message: "You're offline. The Console needs a connection.", status: 0 };

export async function api<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown; signal?: AbortSignal } = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: init.method === "POST" ? { "content-type": "application/json" } : {},
      body: init.method === "POST" ? JSON.stringify(init.body ?? {}) : undefined,
      signal: init.signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    return { ok: false, error: navigator.onLine ? { code: "network", message: "We couldn't reach the server. Try again.", status: 0 } : OFFLINE };
  }
  return parse<T>(res);
}

export async function parse<T>(res: Response): Promise<ApiResult<T>> {
  let body: unknown = null;
  try { body = await res.json(); } catch { /* empty or not JSON */ }
  if (res.ok) return { ok: true, data: body as T, status: res.status };
  const e = (body as { error?: { code?: unknown; message?: unknown; details?: unknown }; requestId?: unknown } | null) ?? {};
  const ra = Number(res.headers.get("retry-after"));
  return {
    ok: false,
    error: {
      code: typeof e.error?.code === "string" ? e.error.code : "internal",
      message: typeof e.error?.message === "string" ? e.error.message : "Something went wrong. Try again.",
      status: res.status,
      requestId: typeof e.requestId === "string" ? e.requestId : undefined,
      details: Array.isArray(e.error?.details) ? (e.error!.details as unknown[]).filter((d): d is string => typeof d === "string") : undefined,
      retryAfter: Number.isFinite(ra) && ra > 0 ? ra : undefined,
    },
  };
}

export const SIGN_IN_URL = "/login/owner?next=/console/";
