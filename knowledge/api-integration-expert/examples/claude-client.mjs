// Minimal Claude Messages client for Netlify Functions, with fetch injected for tests.
// Follows the retry guidance in docs/claude-api.md and fits Netlify's 60 s sync limit:
// retry only 408/409/429/5xx/529 (and x-should-retry: true), honour retry-after, cap the total time.
export const ANTHROPIC_VERSION = "2026-10-21"; // pinned; verify against current docs

const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504, 529]);

export class ClaudeError extends Error {
  constructor(status, type, message, requestId, retryable) {
    super(message);
    Object.assign(this, { status, type, requestId, retryable });
  }
}

/** Maps any Claude failure to our public API error shape (never leaks upstream text). */
export function toPublicError(err) {
  if (err instanceof ClaudeError) {
    if (err.type === "enforced_spend_limit_reached") return { status: 503, code: "budget_exhausted", message: "The monthly AI budget has been reached." };
    if (err.status === 429) return { status: 429, code: "rate_limited", message: "Busy right now. Try again in a minute." };
    if (err.status === 529 || err.status >= 500) return { status: 503, code: "upstream_unavailable", message: "The assistant is temporarily unavailable." };
    if (err.status === 400) return { status: 400, code: "bad_request", message: "That request couldn't be processed." };
  }
  return { status: 500, code: "internal", message: "Something went wrong." };
}

export function createClaudeClient({ apiKey, fetch = globalThis.fetch, budgetMs = 50_000, maxRetries = 2, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now }) {
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY missing");
  return {
    async createMessage(body) {
      const started = now();
      for (let attempt = 0; ; attempt++) {
        const remaining = budgetMs - (now() - started);
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), Math.max(1, remaining));
        let res;
        try {
          res = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST", signal: ctrl.signal,
            headers: { "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json" },
            body: JSON.stringify(body),
          });
        } finally { clearTimeout(timer); }

        if (res.ok) return res.json();

        const requestId = res.headers.get("request-id");
        const err = await res.json().catch(() => ({}));
        const type = err?.error?.details?.error_code ?? err?.error?.type ?? "unknown";
        const shouldRetry = res.headers.get("x-should-retry");
        const retryable = type !== "enforced_spend_limit_reached" && (shouldRetry === "true" || (shouldRetry !== "false" && RETRYABLE.has(res.status)));
        const e = new ClaudeError(res.status, type, err?.error?.message ?? `HTTP ${res.status}`, requestId, retryable);

        const retryAfterMs = Number(res.headers.get("retry-after")) * 1000 || Math.min(8000, 500 * 2 ** attempt);
        if (!retryable || attempt >= maxRetries || (now() - started) + retryAfterMs > budgetMs - 5000) throw e;
        await sleep(retryAfterMs);
      }
    },
  };
}
