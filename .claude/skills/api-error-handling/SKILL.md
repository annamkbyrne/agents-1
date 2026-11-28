---
name: api-error-handling
description: "Retry external API calls safely and return safe error messages. Use when calling Claude or GitHub from functions."
user-invocable: false
---

# API error handling

- Retry only transient errors: 408, 409 (Claude), 429, 500 (if `x-should-retry` isn't false), 502–504, 529, network errors.
- Wait `retry-after` if present; else exponential backoff with jitter (0.5 s → 8 s), max 2–3 retries, and stay inside the function's 60 s budget.
- Never retry: 400, 401, 403 (except GitHub secondary rate limits), 404, 422.
- Claude spend-limit 429 (`error_code: "enforced_spend_limit_reached"`) won't recover until reset. Tell the owner, don't retry.
- Mid-stream Claude `error` events aren't HTTP errors. Handle them in the stream reader.
- Log `request-id` / GitHub `x-github-request-id`, never secrets or full request bodies.

---
Owner: `api-integration-expert`. Catalogue: `docs/expert-roster.md`.
