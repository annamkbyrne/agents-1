---
name: claude-api
description: "Call the Claude Messages API correctly from server code. Use when writing or reviewing any code that calls api.anthropic.com."
user-invocable: false
---

# Claude API (Messages)

Source: https://platform.claude.com/docs/en/api/messages

- `POST https://api.anthropic.com/v1/messages`
- Headers: `x-api-key`, `anthropic-version` (pin one verified value; current doc examples use `2026-10-21`), `content-type: application/json`.
- Body: `model`, `max_tokens`, `system`, `messages` (alternating user/assistant), optional `tools`, `tool_choice`, `stream`.
- Response: `content` blocks, `stop_reason` (`end_turn`, `max_tokens`, `tool_use`, `pause_turn`, `refusal`, `model_context_window_exceeded`), `usage` (input, output, cache tokens).
- Use `@anthropic-ai/sdk` in Netlify Functions. It retries 408/409/429/5xx twice by default and honours `retry-after`.
- **Only call from Netlify Functions.** The key comes from `process.env.ANTHROPIC_API_KEY`. Never from the browser.
- Always set `max_tokens`; record `usage` against the daily budget.
- Errors: 400 invalid, 401 auth, 403 permission, 429 rate limit, 529 overloaded. Return a generic message to the browser and log the `request-id`.

---
Owner: `api-integration-expert`. Also used by: `agent-smith`, `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
