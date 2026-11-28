---
name: long-job-patterns
description: "Fit agent work within Netlify's 60-second and 15-minute limits using streaming, client-driven steps and background jobs. Use when an agent task might run long."
user-invocable: false
---

# Long job patterns

Limits: sync and streaming functions 60 s (not configurable); background functions 15 min with an empty `202` to the caller and retries after 1 and 2 minutes.

| Work | Pattern |
|---|---|
| One chat reply | Streaming function; end cleanly before ~55 s, client sends "continue" |
| A few tool rounds | Client-driven `POST /api/agents/step`: one Claude call + tools per request; state in Blobs |
| Long job | `POST /api/agents/jobs` creates `job_<id>` then invokes `agents-job-background`; it checkpoints after every Claude call; client polls `GET /api/agents/jobs/<id>` every 2–3 s |

Background rules: idempotent start (exit if already running or done), checkpoint messages and usage, stop at ~13 min as `paused`, jobs only create proposals, never commit.

---
Owner: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
