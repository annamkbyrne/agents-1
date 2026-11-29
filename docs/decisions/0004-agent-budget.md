# 0004. Daily agent budget: 200,000 tokens and 200 messages
Date: 2026-11-29
Status: proposed (needs owner approval)

## Context
Claude is pay-per-token. Opus 5.5 costs $4/$20 per million input/output tokens, and models have a 1M-token context, so one careless request can be expensive (`docs/04-agent-console.md`, "Rate limits and spend caps"). Netlify's Free plan has only 2 code-based rate-limit rules, so spend control must live in the app. Open question 4 in `docs/README.md` (monthly cap) is still open.

## Decision
- **Tokens:** env var `AGENT_DAILY_TOKEN_BUDGET`, default **200000** tokens per UTC day (input plus output, summed from each response's `usage`). If the value is missing or invalid, use the default; never treat it as unlimited.
- **Messages:** **200** Claude calls per UTC day (a constant in `_lib/budget.ts`). Chat, step and every Claude call inside a background job each count as one.
- **Where:** Blobs store `ratelimits` (strong consistency), key `owner:agents:<yyyy-mm-dd>`, value `{ messages, inputTokens, outputTokens, updatedAt }`. Updates use compare-and-swap (`onlyIfMatch`, up to 5 retries).
- **When:** before each Claude call, `checkBudget()` refuses with 429 `budget_exhausted` if either limit is reached. The message count goes up before the call. Tokens are added after the call (or per checkpoint in jobs).
- **Per-call caps:** `max_tokens` 4,096 for chat and step, 16,000 for jobs. At most 10 tool rounds per user turn or job. One running job at a time. A conversation over about 400,000 characters of history is refused ("start a new conversation"), so one call can't use the whole day's budget on input.
- **Outer cap:** the owner sets a monthly spend limit for the key in the Claude Console. A spend-limit 429 (`enforced_spend_limit_reached`) maps to 503 `budget_exhausted`.

## Alternatives
- **Netlify rate-limit rule only:** counts requests, not tokens, and only 2 rules exist. Not enough on its own.
- **Pre-counting tokens with the token-count endpoint:** more exact, but one extra API call per message. Rejected for v1.
- **Per-month app budget:** one bad day could burn the month. Daily is easier to reason about.

## Consequences
- Worst case at the default is about $4/day (all output on Opus), around $120/month. A typical mix is about $1–2/day. Set the Claude Console monthly limit just above what the owner accepts.
- A call already in progress can overshoot the day's budget by at most one call's input plus `max_tokens`. That is acceptable.
- Watch: to change the budget, edit the env var. No code change is needed, but functions only see the new value after the next deploy (trigger one from the Netlify UI).
