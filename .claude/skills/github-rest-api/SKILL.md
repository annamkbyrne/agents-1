---
name: github-rest-api
description: "Use the GitHub REST API with the right headers, version and endpoints. Use when writing code that reads or writes this repo through GitHub."
user-invocable: false
---

# GitHub REST API

Sources: https://docs.github.com/en/rest/repos/contents, https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

- Base `https://api.github.com`. Headers: `Authorization: Bearer <GITHUB_TOKEN>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: <pinned>` (docs currently show `2026-03-10`; verify and pin).
- Read a file: `GET /repos/{owner}/{repo}/contents/{path}?ref=<sha>`. Up to 1 MB fully supported; 1–100 MB needs the raw media type.
- Single-file write: `PUT /repos/{owner}/{repo}/contents/{path}` with `message`, Base64 `content`, `sha` (required when updating), `branch`. Don't run in parallel with delete; calls must be serial.
- Prefer the Git Data API for multi-file commits (see `github-git-data-api`).
- Repo is `annamkbyrne/agents-1`, branch `main`, from env vars `GITHUB_REPO` and `GITHUB_BRANCH`.
- Rate limits: 5,000 req/h per token; 80 content-creating req/min, 500/h. On 403/429 honour `retry-after` or `x-ratelimit-reset`.

---
Owner: `api-integration-expert`. Catalogue: `docs/expert-roster.md`.
