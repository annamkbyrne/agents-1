---
name: api-mocking
description: "Record and replay Claude and GitHub responses for tests. Use when writing tests for functions that call external APIs."
user-invocable: false
---

# API mocking

- Never call real Claude or GitHub from CI. Inject `fetch` (or the SDK client) so tests can swap it.
- Keep fixtures in `tests/fixtures/{claude,github}/`.
- Claude fixtures: a streamed text reply (SSE lines), a `tool_use` reply calling `propose_change`, a mid-stream `error` event, 429 with `retry-after`, 529.
- GitHub fixtures: get ref, get commit, create tree, create commit, update ref, a 422 non-fast-forward, a 403 secondary rate limit.
- Use fake secret values (`sk-ant-test-…`, `github_pat_test_…`) and assert they never appear in responses or logs.
- Assert request shapes too (headers, `base_tree`, `force: false`, `max_tokens`).

---
Owner: `api-integration-expert`. Also used by: `qa-engineer`. Catalogue: `docs/expert-roster.md`.
