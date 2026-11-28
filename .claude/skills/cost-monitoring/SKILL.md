---
name: cost-monitoring
description: "Track Netlify credits and Claude spend against budget. Use weekly and before raising any limit."
user-invocable: false
---

# Cost monitoring

- Claude: set a monthly spend limit in the Claude Console; set `AGENT_DAILY_TOKEN_BUDGET` below it (monthly limit ÷ 30, with headroom). Report weekly token usage from the `ratelimits` store.
- Netlify: check credit usage (functions, bandwidth, builds) in the dashboard weekly while traffic grows.
- GitHub: free; watch API rate-limit headers.
- Alert the orchestrator if any cost passes 80% of budget, and suggest the fix (smaller model, lower `max_tokens`, caching).

---
Owner: `netlify-engineer`. Catalogue: `docs/expert-roster.md`.
