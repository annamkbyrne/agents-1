---
name: claude-streaming
description: "Handle Claude streaming (SSE) events, deltas and mid-stream errors. Use when building or reviewing streamed chat."
user-invocable: false
---

# Claude streaming

Source: https://platform.claude.com/docs/en/build-with-claude/streaming

Order: `message_start` → for each block `content_block_start`, `content_block_delta`…, `content_block_stop` → `message_delta` (stop_reason, **cumulative** usage) → `message_stop`. `ping` may appear anywhere.

Deltas: `text_delta.text`; `input_json_delta.partial_json` (concatenate and parse at `content_block_stop`); `thinking_delta`, `signature_delta`.

- An `error` event (e.g. `overloaded_error`) can arrive after HTTP 200. Show "Something went wrong, try again" and keep the partial text.
- Ignore unknown event types; new ones may be added.
- In Netlify, a streaming function has a 60-second limit and a 20 MB response cap. Close the stream cleanly before ~55 s and let the client continue.

---
Owner: `api-integration-expert`. Also used by: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
