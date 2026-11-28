# API catalogue: every external API The Solo Journal uses

This defines the API surface the project depends on, based on each API's official docs. Anything not listed here is out of scope until there's an ADR.

| # | API | Used by | Auth | Base / package | Docs |
|---|---|---|---|---|---|
| 1 | Claude Messages API | Agent Console chat, steps, jobs | `x-api-key` (`ANTHROPIC_API_KEY`) | `https://api.anthropic.com/v1/messages` via `@anthropic-ai/sdk` | https://platform.claude.com/docs/en/api/messages |
| 2 | GitHub REST: Contents | Read files for diffs and `read_file` tool | Bearer fine-grained PAT (`GITHUB_TOKEN`) | `https://api.github.com/repos/{o}/{r}/contents/{path}` | https://docs.github.com/en/rest/repos/contents |
| 3 | GitHub REST: Git Database (refs, commits, trees) | Approve → atomic commit | Same PAT | `/git/ref`, `/git/commits`, `/git/trees`, `/git/refs` | https://docs.github.com/en/rest/git |
| 4 | Netlify Blobs | Sessions, jobs, proposals, counters, files | Automatic inside Functions | `@netlify/blobs` | https://docs.netlify.com/build/data-and-storage/netlify-blobs/ |
| 5 | Netlify Functions runtime | All `/api/*` | n/a | `@netlify/functions` types | https://docs.netlify.com/build/functions/api/ |
| 6 | Netlify build hook (optional) | Rebuild after uploading a download | Secret URL | `POST https://api.netlify.com/build_hooks/<id>` | https://docs.netlify.com/build/configure-builds/build-hooks/ |
| 7 | Claude Code agent file format | Agents index at build time | n/a | `.claude/agents/*.md` YAML front matter | https://code.claude.com/docs/en/sub-agents |

No other third-party APIs: search is built at build time, analytics are our own counters, and auth is our own session (or Netlify Identity if chosen by ADR).

## 1. Claude Messages API (essentials)
- Headers: `x-api-key`, `anthropic-version` (pin; doc examples use `2026-10-21`), `content-type: application/json`.
- Required body: `model`, `max_tokens`, `messages`. Optional: `system`, `tools`, `tool_choice`, `stream`, `stop_sequences`, `metadata`.
- Response: `content[]`, `stop_reason` (`end_turn` | `max_tokens` | `stop_sequence` | `tool_use` | `pause_turn` | `refusal` | `model_context_window_exceeded`), `usage`.
- Streaming events: `message_start`, `content_block_start`, `content_block_delta` (`text_delta`, `input_json_delta`), `content_block_stop`, `message_delta`, `message_stop`, `ping`, `error`.
- Errors: 400, 401, 402, 403, 404, 409, 413, 429, 500, 504, 529. Body `{type:"error", error:{type, message}, request_id}`.

### TypeScript SDK (https://platform.claude.com/docs/en/api/sdks/typescript)
```ts
import Anthropic from "@anthropic-ai/sdk";
const client = new Anthropic({
  apiKey: process.env["ANTHROPIC_API_KEY"], // default; can be omitted
  maxRetries: 0,          // default is 2
  timeout: 20 * 1000,     // default is 10 minutes
});
const message = await client.messages.create({
  max_tokens: 1024, messages: [{ role: "user", content: "Hello, Claude" }], model: "claude-opus-5-5",
});
const stream = client.messages.stream({ model, max_tokens, messages }).on("text", (t) => …);
const final = await stream.finalMessage();
```
- Errors are subclasses of `Anthropic.APIError` (also `APIUserAbortError`, `APIConnectionTimeoutError`).
- **In Netlify Functions set `timeout` below the 60 s limit** (e.g. 50 s) and `maxRetries` ≤ 1 so retries fit the budget.
- A custom `fetch` can be passed: `new Anthropic({ fetch })`. That's how tests inject fixtures.

## 2–3. GitHub
See `github-rest.md` in this folder.

## 4. Netlify Blobs (consumer view)
`getStore({ name, consistency: "strong" })`; `setJSON(key, v, { onlyIfMatch, onlyIfNew })` → `{ modified, etag }`; `get(key, { type: "json" })`; `getWithMetadata(key)` → `{ data, etag, metadata }`; `delete`; `list({ prefix })`.

## Cross-cutting rules
1. Every client has a timeout, a retry policy that fits Netlify's 60 s, and maps upstream errors to our own `{error:{code,message}}`.
2. Pin API versions in one constants file.
3. Tests inject `fetch`; no real network in CI.
4. Log `request-id` / `x-github-request-id`; never log keys or bodies with user content.
