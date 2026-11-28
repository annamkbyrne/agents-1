---
name: claude-tool-use
description: "Define tools and run the tool_use / tool_result loop. Use when giving agents tools such as propose_change or read_file."
user-invocable: false
---

# Claude tool use

Source: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview

- Tool definition: `name` (`^[a-zA-Z0-9_-]{1,128}$`), `description`, `input_schema` (JSON Schema, `type: object`). Optional `strict: true`.
- When `stop_reason` is `tool_use`, run each `tool_use` block (`id`, `name`, `input`), then send the assistant `content` back plus a user message of `tool_result` blocks with matching `tool_use_id`. Set `is_error: true` when the tool refused.
- Validate every tool input on the server as untrusted. Claude's output is not authorisation.
- The Agent Console's only write tool is `propose_change`. It stores a proposal and never commits (see `docs/04-agent-console.md`).
- Cap tool rounds (10 per job) and use `disable_parallel_tool_use` if tools must run in order.

---
Owner: `api-integration-expert`. Also used by: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
