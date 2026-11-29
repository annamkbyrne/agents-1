# 4. Agent Console: chat with agents and approve their code changes

## What it does

An owner-only page at `/console` that:

1. **Lists every agent** defined in `.claude/agents/`, showing its name, model and personality.
2. **Lets the owner chat with any agent.** The browser talks only to our Netlify Functions; the functions call the Claude API with the key from an environment variable.
3. **Lets an agent propose code changes.** A proposal shows the files and a diff. **Nothing is committed until the owner clicks Approve.** Approve makes one commit on `main` through the GitHub API, and Netlify redeploys automatically.

## 1. Listing the agents

Agent files are Markdown with YAML front matter (the Claude Code subagent format), for example `.claude/agents/content-strategist.md`:

```markdown
---
name: content-strategist
description: Plans the monthly content calendar for The Solo Journal. Warm, direct, practical.
model: opus
tools: Read, Grep, Glob
---
You are the content strategist for The Solo Journal...
```

- **name:** `name`
- **model:** `model` (`opus`, `sonnet`, `haiku`, `inherit`, or a full model id)
- **personality:** `description` for the card, plus the body (the system prompt) for the chat

**Read them at build time, not at runtime.** `scripts/build-agents-index.mjs` parses `.claude/agents/*.md` during `npm run build` and writes `netlify/functions/_generated/agents.json` so it is bundled into the functions. `GET /api/agents` (owner only) returns name, model, description and a short excerpt. System prompts stay on the server. A new agent appears after the next deploy, which happens anyway when an agent file is committed.

**Model mapping** (ids from [Claude: Models overview](https://platform.claude.com/docs/en/models/overview), Nov 2026):

| Front matter | API model id | Use |
|---|---|---|
| `opus` / `inherit` / missing | `claude-opus-5-5` | Default. "Start with Claude Opus 5.5 for most workloads." |
| `sonnet` | `claude-sonnet-5-5` | Balance of speed and quality, half Opus's price |
| `haiku` | `claude-haiku-5-5` | Cheap, fast: titles, tagging, summaries |
| `fable` | `claude-fable-5-2` | Hardest reasoning; most expensive |
| full id (e.g. `claude-opus-5-5`) | as written | Only if it is in an allow-list of known ids |

Prices per million tokens (input/output): Fable 5.2 $8/$40, Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 from $0.10/$0.50. All have a 1M-token context and up to 128K output.

## 2. Chatting: the Claude API call

From the [Messages API](https://platform.claude.com/docs/en/api/messages), [Streaming](https://platform.claude.com/docs/en/build-with-claude/streaming) and [Tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview) docs:

- `POST https://api.anthropic.com/v1/messages`
- Headers: `x-api-key: <ANTHROPIC_API_KEY>`, `anthropic-version: <version>`, `content-type: application/json`. The current docs' examples send `anthropic-version: 2026-10-21`. Pin whatever version the build team verifies, and don't change it casually.
- Body: `model`, `max_tokens`, `system` (the agent's prompt plus our safety rules), `messages` (alternating `user`/`assistant`), optional `tools`, `stream: true`.
- Response: `content` blocks (`text`, `tool_use`, …), `stop_reason` (`end_turn`, `max_tokens`, `tool_use`, `pause_turn`, `refusal`, …), `usage` (`input_tokens`, `output_tokens`, cache fields).
- Streaming SSE events: `message_start` → per block `content_block_start` / `content_block_delta` (`text_delta`, or `input_json_delta` for tool input) / `content_block_stop` → `message_delta` (stop reason, cumulative usage) → `message_stop`. `ping` can appear anywhere; an `error` event (e.g. `overloaded_error`) can arrive *after* HTTP 200. Ignore unknown event types.
- Use the official `@anthropic-ai/sdk` package in functions. It handles streaming and retries (2 by default, for 408/409/429/5xx, honouring `retry-after`).

**Chat function** `POST /api/agents/chat` (streaming function):
1. Check the owner session, Origin header and rate limit.
2. Load the agent from the bundled index; validate `agentId` against it.
3. Load the conversation from Blobs (`jobs/<conversationId>`); append the new user message (max 8,000 characters).
4. Call Claude with `stream: true` and pipe text deltas to the browser as SSE.
5. On finish, save the assistant message and token usage. Use `context.waitUntil()` for the save so the stream isn't held open.

### Stream events (`POST /api/agents/chat`, `text/event-stream`)

Source: `netlify/functions/_console/chat.ts` (header comment) and `step.ts`.

| Event | Data | Meaning |
|---|---|---|
| `meta` | `conversationId`, `requestId` | First event. Keep the conversation id for later calls. |
| `delta` | `text` | A piece of the reply. Render as text, never as HTML. |
| `proposal` | `id`, `title`, `fileCount`, `flags` | Claude proposed a change. Nothing is committed. |
| `blocked` | `reason` | A tool call was refused. One event per distinct reason: `denied`, `invalid`, `not_found`, `failed`. |
| `done` | `stopReason`, `usage`, `proposalIds`, `canContinue` | The turn ended. |
| `continue` | `pendingTools` | The 50 s request budget ran out. `pendingTools: false`: Claude was cut off, so the browser sends **Continue**. `pendingTools: true`: Claude asked for tools but there was no time to run them; the next `/step` runs them first. |
| `error` | `code`, `message` | A generic message. Upstream text never reaches the browser. |

**Step stop reasons.** `POST /api/agents/step` returns `stopReason`, which is Claude's stop reason (for example `end_turn`, `tool_use`) or `time_limit`. On `time_limit` the partial reply is not saved and the browser offers **Continue**, which calls `/step` again (`step.ts`).

## 3. Proposing changes, then Approve

### The agent's only write tool

Agents get one write tool. It doesn't touch GitHub; it only stores a proposal.

```json
{
  "name": "propose_change",
  "description": "Propose file changes for the owner to review. Nothing is committed until the owner approves.",
  "input_schema": {
    "type": "object",
    "properties": {
      "title":   { "type": "string", "maxLength": 100 },
      "summary": { "type": "string", "maxLength": 2000 },
      "files": {
        "type": "array", "maxItems": 20,
        "items": {
          "type": "object",
          "properties": {
            "path":    { "type": "string" },
            "action":  { "enum": ["create", "update", "delete"] },
            "content": { "type": "string" }
          },
          "required": ["path", "action"]
        }
      }
    },
    "required": ["title", "summary", "files"]
  }
}
```

Optional read tools (`read_file`, `list_files`) read from the GitHub API at the branch head, also limited to the allow-list. When Claude returns `stop_reason: "tool_use"`, the function runs the tool and sends back a `tool_result` block with the same `tool_use_id` (and `is_error: true` if it was rejected).

### Proposal lifecycle

```
agent calls propose_change
   ▼
function validates (allow-list, sizes, paths) ──fail──► tool_result is_error, agent may retry
   ▼
store prop_<id> in Blobs: { status: "pending", baseSha: <main head now>, files, agentId, createdAt }
   ▼
Console shows title, summary, per-file diff (old from GitHub at baseSha vs new)
   ▼
owner clicks Approve  (or Reject → status "rejected")
   ▼
POST /api/proposals/<id>/approve
   ├─ re-check owner session, Origin, login lockout, rate limit
   ├─ owner password step-up: body field `password`, checked with scrypt against OWNER_PASSWORD_HASH
   ├─ compare-and-swap status pending → approving (Blobs onlyIfMatch etag), so it can't run twice
   ├─ re-validate every path against the allow-list (never trust the stored copy alone)
   ├─ commit through the Git Database API (below)
   └─ status → committed { commitSha, commitUrl } ; Netlify deploys on push
```

### Committing to GitHub

For one file, `PUT /repos/{owner}/{repo}/contents/{path}` works: `message`, `content` (Base64), `sha` (**required when updating**), `branch` ([Repository contents](https://docs.github.com/en/rest/repos/contents)). GitHub warns that using it in parallel with "Delete a file" causes conflicts, so calls must be serial.

**For multi-file proposals use the Git Database API, so they land in one atomic commit:**

1. `GET /repos/{o}/{r}/git/ref/heads/main` → current head SHA. If it differs from `baseSha`, stop and ask the owner to re-review (the diff they approved may be stale).
2. `GET /repos/{o}/{r}/git/commits/{headSha}` → its tree SHA.
3. `POST /repos/{o}/{r}/git/trees` with `base_tree` = that tree SHA and `tree` entries `{ path, mode: "100644", type: "blob", content }`; for deletes, `sha: null`. **Always send `base_tree`.** Without it, every file not listed is deleted ([Git trees](https://docs.github.com/en/rest/git/trees)).
4. `POST /repos/{o}/{r}/git/commits` with `message`, `tree`, `parents: [headSha]`.
5. `PATCH /repos/{o}/{r}/git/refs/heads/main` with `sha` = new commit, **`force: false`**. If main moved meanwhile, GitHub rejects the non-fast-forward update instead of overwriting someone's work ([Git refs](https://docs.github.com/en/rest/git/refs)).

Headers: `Authorization: Bearer <GITHUB_TOKEN>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: <pinned>`. The docs currently show API version `2026-03-10`; `2022-11-28` was the long-standing version. Pin one explicitly after checking.

Commit message format: `agent(<agentId>): <title>` plus a body with the summary and `Proposal: <id>`, `Approved-by: owner`.

**Safer option (recommended once the site has real clients):** instead of committing to `main`, commit to a branch `agent/<proposalId>` and open a pull request. Netlify builds a deploy preview; the owner checks it, then merges. Same token permissions plus *Pull requests: read and write*.

## 4. Security model

The relevant risks are in the [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/): **LLM01 Prompt injection** (an agent reads text that tells it to do something else) and **LLM06 Excessive agency** (an agent has more power than it needs). The design answer is: agents can only *propose*, and a human approves every write.

### Password gate
- `/console/*` and `/api/agents/*`, `/api/proposals/*` require an **owner** session (file 3). The Edge Function blocks the page; every function re-checks too.
- Owner password stored only as a slow hash (scrypt or argon2) in `OWNER_PASSWORD_HASH`. Compare in constant time.
- Login rate-limited (Netlify rule below) plus lockout: after 5 failures from one IP in 15 minutes, refuse for 15 minutes (counter in Blobs).
- Session: `HttpOnly; Secure; SameSite=Strict`, 12-hour expiry, deleted on logout.
- **CSRF:** all state-changing endpoints are `POST`, require `Content-Type: application/json`, and check that `Origin` equals the site's own origin.
- **Approve asks for the owner password again** (step-up). The body field is `password` (max 200 characters). A wrong password returns 403 `invalid_login` and nothing is published. It counts on the same per-IP counter as login, so five wrong passwords lock Approve for 15 minutes (429 `locked`). A TOTP code is not used in v1.

### Fine-grained GitHub token, this repository only
From [Managing personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens):
1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
2. **Resource owner:** the account that owns the repo. **Repository access: Only select repositories → `annamkbyrne/agents-1`.**
3. **Permissions → Repository → Contents: Read and write.** Metadata: read is added automatically. Add nothing else (add *Pull requests: read and write* only for the PR option).
4. **Expiration:** 90 days; put a renewal reminder in the calendar.
5. Store it only in Netlify env var `GITHUB_TOKEN` (scope: Functions, marked secret).

Without the **Workflows** permission, GitHub refuses changes to `.github/workflows/` (the contents endpoint needs Contents *and* Workflows write for those files). So the token can't create a CI workflow that leaks secrets, even if our own check failed.

### Allow-list of paths agents may change
Checked when the proposal is created **and** again on Approve:

```js
const ALLOW = [
  /^src\/content\/(articles|trainings|downloads)\/[a-z0-9-]+\.mdx?$/,
  /^src\/(pages|components|layouts|styles)\/[A-Za-z0-9/_-]+\.(astro|css|ts|tsx|md)$/,
  /^public\/images\/[a-z0-9/_-]+\.(png|jpg|jpeg|webp|svg)$/,
  /^docs\/[a-z0-9-]+\.md$/,
];
const DENY = [
  /^\.github\//, /^\.claude\//, /^netlify\//, /^netlify\.toml$/,
  /^package(-lock)?\.json$/, /^scripts\//, /^public\/sw\.js$/,
  /(^|\/)\.env/, /\.\./, /^\//, /\\/,
];
```

**R10 console isolation (added for v1, threat model R10 and ruling D8).** These paths are always denied, and DENY always wins over ALLOW. The match is **case-insensitive** and covers **any extension**, so `.md` and `.ts` pages that would also produce `/console` or `/login` routes are denied too:

- `^src/pages/console(/|\.[a-z]+$)` (the console page, any extension)
- `^src/pages/login(/|\.[a-z]+$)` (the login pages)
- `^src/components/console/`
- `^src/layouts/console/`
- `^src/styles/console/`
- `^src/pages/api/` (server routes)
- `^docs/04-agent-console\.md$` (this file)

Source of truth: `netlify/functions/_lib/allowlist.ts`. Docs 01 to 05 and `docs/expert-roster.md` are marked **security-sensitive** on the Approve screen.

Rules: normalise the path; reject `..`, absolute paths, backslashes, NUL, symlinks; DENY wins over ALLOW; max 20 files, 200 KB per file, 1 MB total; text only (binary images uploaded by the owner, not agents); reject content that looks like a secret (`sk-ant-`, `github_pat_`, `-----BEGIN`).

Agents can't change functions, build config, dependencies, agent definitions or the service worker, which are the places where a bad change could leak secrets or run code on the server. Change those by hand through normal Git.

### No secrets in the browser
- Anthropic and GitHub are called only from functions. The CSP `connect-src 'self'` stops the page from calling them directly.
- Never return env vars, raw upstream errors or request headers to the browser. Log `requestId` and return a generic message.
- No secrets in `netlify.toml`, in Git, or in public build variables.
- Agent system prompts and the tool list stay server-side.
- Render agent output as text or sanitised Markdown (no raw HTML), so a reply can't inject script into the console.

### Rate limits and spend caps
Netlify Free allows only **2** code-based rate-limit rules per project, so spend them on:
1. `/api/login` (owner and client): 10 requests per 60 s per IP.
2. `/api/agents/*` and `/api/proposals/*`: 30 requests per 60 s per IP.

Then add app-level limits in the functions, counted in Blobs (`ratelimits` store, strong consistency):
- Max 200 agent messages a day and `AGENT_DAILY_TOKEN_BUDGET` tokens a day (sum `usage` from each response).
- `max_tokens` per call: 4,096 for chat, 16,000 for jobs.
- Max 10 tool-use rounds per job.
- One running job at a time.

In the Claude Console, set a **monthly spend limit** for the key. Handle `429` from Claude (`rate_limit_error`; wait `retry-after`; a spend-limit 429 has `error_code: "enforced_spend_limit_reached"` and won't recover until the limit resets) and `529 overloaded_error` ([Rate limits](https://platform.claude.com/docs/en/api/rate-limits), [Errors](https://platform.claude.com/docs/en/api/errors)). GitHub allows 5,000 requests/hour and 80 content-creating requests/minute per token; on 403/429 wait for `retry-after` or `x-ratelimit-reset` ([GitHub rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)).

### Prompt injection specifics
- Treat anything the agent read (files, web pages, client messages) as data. The system prompt says so, but **the real protection is that the agent cannot act without approval**.
- The Approve screen shows the full diff, highlights files outside `src/content/`, and flags new external links and `<script>` tags.
- Keep an audit log in each proposal: who approved, when, the commit SHA.

## 5. Long agent jobs within Netlify's time limits

Netlify limits: **60 s** for normal and streaming functions, **15 min** for background functions (caller gets an empty `202`, so results must be stored elsewhere and fetched).

| Work | Pattern |
|---|---|
| Normal chat reply | **Streaming function**, `stream: true`. Most replies finish well inside 60 s. If the stream is about to hit ~55 s, end with a "continue" marker and let the browser send a follow-up request. |
| Tool-use loop of a few short steps | **Client-driven steps:** each `POST /api/agents/step` does one Claude call plus its tool calls, saves state in Blobs, and returns. The browser calls again until `stop_reason` is `end_turn`. Each request stays under 60 s. |
| Long job (write a full training, review many files) | **Background function** `agents-job-background`: `POST /api/agents/jobs` creates `job_<id>` (`queued`) and invokes the background function; it updates `progress` in Blobs after each step; the console polls `GET /api/agents/jobs/<id>` every 2–3 s (or uses a short streaming function that relays progress). |

**Background job path and internal token.** The runner is `netlify/functions/agents-job-background.mts`, served at the custom path **`/api/internal/agent-job`** (not the default `/.netlify/functions/…` URL, so no default URL reaches the handler). `POST /api/agents/jobs` (after the owner check) mints a token `"job:<id>.<exp>"` signed with HMAC-SHA256 under `SESSION_SECRET` and sends it in the header `x-sj-job-sig`. The token is valid for **60 s**. A retry after that gets 401 before any Claude call, so a retry can't replay a step. Resume mints a new token after the owner check. Source: `netlify/functions/_console/job-runner.ts`.

**Job statuses:** `queued`, `running`, `paused` (13 minutes, or budget), `done`, `stopped` (after 10 tool rounds), `failed`. Resume works from `paused`.

**Stuck `approving` proposals.** If an approve dies after it claims a proposal (the function hit a limit or crashed), the proposal stays `approving`. Any `approving` proposal older than **2 minutes** is recovered the next time it is opened (`GET /api/proposals/:id`). If the branch head still equals `baseSha`, it goes back to `pending` with "Publishing was interrupted", and the owner can approve again. If the head has moved, it becomes `stale` and the owner must re-review. Source: `netlify/functions/_lib/proposals.ts` (`recoverStuckApproving`).

Background job rules:
- **Idempotent:** at start, read the job with strong consistency; if it's already `running` or `done`, exit (Netlify retries on error after 1 and 2 minutes).
- **Checkpoint** messages and usage after every Claude call, so a retry resumes instead of starting over.
- Stop at ~13 minutes, save state as `paused`, and let the owner resume it.
- Use streaming for Claude calls inside the job too. Claude's docs recommend streaming for long requests or large `max_tokens`.
- A job can only *create proposals*. Approval is always a separate, human request.

## Endpoints summary

| Method & path | Type | Auth | Purpose |
|---|---|---|---|
| `POST /api/login` / `POST /api/logout` | sync | none / session | Session cookie |
| `GET /api/agents` | sync | owner | List agents (id, name, personality, description, model, excerpt; no prompts) |
| `POST /api/agents/chat` | streaming | owner | Chat with one agent (events in section 2) |
| `POST /api/agents/step` | sync | owner | One tool-use step; `stopReason` may be `time_limit` |
| `POST /api/agents/jobs` | sync | owner | Start background job |
| `POST /api/internal/agent-job` | background | signed token `job:<id>.<exp>` in `x-sj-job-sig` | Run long job (internal; not for the browser) |
| `GET /api/agents/jobs/:id` | sync | owner | Job status (`stopped` is a status) |
| `GET /api/proposals`, `GET /api/proposals/:id` | sync | owner | List and view proposals with diff; recovers stuck `approving` |
| `POST /api/proposals/:id/approve` | sync | owner | Commit. Body: `{ confirmBaseSha, password }` |
| `POST /api/proposals/:id/reject` | sync | owner | Reject |

## Sources

- Claude: [Messages API](https://platform.claude.com/docs/en/api/messages), [Models](https://platform.claude.com/docs/en/models/overview), [Streaming](https://platform.claude.com/docs/en/build-with-claude/streaming), [Tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview), [Rate limits](https://platform.claude.com/docs/en/api/rate-limits), [Errors](https://platform.claude.com/docs/en/api/errors)
- GitHub: [Repository contents](https://docs.github.com/en/rest/repos/contents), [Git trees](https://docs.github.com/en/rest/git/trees), [Git commits](https://docs.github.com/en/rest/git/commits), [Git refs](https://docs.github.com/en/rest/git/refs), [Personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens), [Fine-grained token permissions](https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens), [REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- Netlify: [Functions API](https://docs.netlify.com/build/functions/api/), [Configuration](https://docs.netlify.com/build/functions/configuration/), [Background Functions](https://docs.netlify.com/build/functions/background-functions/), [Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/), [Rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/), [Env vars for functions](https://docs.netlify.com/build/functions/environment-variables/)
- OWASP: [Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/); summary of the 2025 changes: [Barracuda](https://blog.barracuda.com/2024/11/20/owasp-top-10-risks-large-language-models-2025-updates)
