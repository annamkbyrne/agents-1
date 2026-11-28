---
name: rate-limit-handling
description: "Apply Netlify rate-limit rules, app-level budgets and Claude/GitHub limits. Use when exposing an endpoint that costs money or can be abused."
user-invocable: false
---

# Rate limits and budgets

Netlify (https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/): code-based rules in a function's `config.rateLimit` `{ windowLimit, windowSize (≤180 s), aggregateBy: ["ip","domain"] }`. **Free/Personal plans allow only 2 rules per project**:
1. `/api/login`: 10 per 60 s per IP.
2. `/api/agents/*` and `/api/proposals/*`: 30 per 60 s per IP.

App-level (Blobs `ratelimits`, strong consistency): 200 agent messages/day, `AGENT_DAILY_TOKEN_BUDGET` tokens/day, one running job, 10 tool rounds per job, login lockout after 5 failures in 15 min.

Upstream: Claude per-org RPM/ITPM/OTPM plus monthly spend limit set in the Claude Console; GitHub 5,000 req/h, 80 writes/min. Return 429 with a friendly message and `retry-after` when a limit is hit.

---
Owner: `security-expert`. Also used by: `api-integration-expert`, `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
