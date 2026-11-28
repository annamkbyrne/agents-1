# Claude API: Messages, models, streaming, tool use

Sources (read November 2026; docs.claude.com redirects to platform.claude.com):
- Messages API: https://platform.claude.com/docs/en/api/messages
- Models overview: https://platform.claude.com/docs/en/models/overview
- Streaming: https://platform.claude.com/docs/en/build-with-claude/streaming
- Tool use: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview
- Rate limits: https://platform.claude.com/docs/en/api/rate-limits
- Errors: https://platform.claude.com/docs/en/api/errors

## Request
`POST https://api.anthropic.com/v1/messages`
Headers: `x-api-key: $ANTHROPIC_API_KEY`, `anthropic-version: 2026-10-21` (value used in current doc examples; pin and verify), `content-type: application/json`.

Body:
- `model`: e.g. `claude-opus-5-5`
- `max_tokens`: max tokens to generate (required)
- `messages`: `[{ role: "user" | "assistant", content: string | blocks[] }]`, alternating. A trailing assistant message (prefill) is rejected with 400 on Claude 4.6+ models.
- `system`: string or text blocks (optionally with `cache_control`)
- `tools`, `tool_choice` (`auto` | `any` | `tool` + `name` | `none`; `disable_parallel_tool_use`)
- `stream: true` for SSE
- Also: `stop_sequences`, `thinking`, `metadata.user_id`, `output_config` (`effort`, `format`), `service_tier`.

## Response
`{ id, type: "message", role: "assistant", model, content: [...], stop_reason, stop_sequence, usage }`
- `stop_reason`: `end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, `pause_turn`, `refusal`, `model_context_window_exceeded`.
- `usage`: `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`.

## Models (current IDs)
| ID | $/MTok in/out | Notes |
|---|---|---|
| `claude-fable-5-2` | 8 / 40 | Demanding reasoning, long-horizon agents |
| `claude-opus-5-5` | 4 / 20 | "If you're unsure which model to use, start with Claude Opus 5.5" |
| `claude-sonnet-5-5` | 2 / 10 | Speed and intelligence balance |
| `claude-haiku-5-5` | from 0.10 / 0.50 | High-volume, latency-sensitive |
All: 1M context, 128K max output.

## Streaming
Order: `message_start` → (`content_block_start`, `content_block_delta`*, `content_block_stop`) per block → `message_delta` (stop_reason, cumulative usage) → `message_stop`. `ping` anywhere.
- Delta types: `text_delta` (`text`), `input_json_delta` (`partial_json`, concatenate and parse at block stop), `thinking_delta`, `signature_delta`.
- Errors can arrive mid-stream: `event: error` / `data: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}`.
- "New event types may be added": ignore unknown ones.

## Tool use
- Tool: `{ name, description, input_schema: { type: "object", properties, required } }`; name matches `^[a-zA-Z0-9_-]{1,128}$`.
- Claude replies with `stop_reason: "tool_use"` and `tool_use` blocks `{ type, id, name, input }`.
- You run the tool, then send back the assistant `content` unchanged plus a user message with `{ type: "tool_result", tool_use_id, content, is_error? }`.
- Server tools (web search, code execution) run on Anthropic's side; we don't use them in the console.

## Errors and limits
- 400 `invalid_request_error`, 401 `authentication_error`, 402 `billing_error`, 403 `permission_error`, 404, 409, 413 `request_too_large`, 429 `rate_limit_error`, 500 `api_error`, 504 `timeout_error`, 529 `overloaded_error`.
- Body: `{"type":"error","error":{"type":"…","message":"…"},"request_id":"req_…"}`; also the `request-id` header.
- SDK retries 2× on 408/409/429/≥500, honours `retry-after`, else backoff 0.5–8 s.
- 429 spend cap: `error.details.error_code: "enforced_spend_limit_reached"`, no `retry-after`, don't retry.
- Rate-limit headers: `anthropic-ratelimit-{requests,tokens,input-tokens,output-tokens}-{limit,remaining,reset}`, `retry-after`.
- For long requests (over ~10 minutes) or large `max_tokens`, use streaming.
