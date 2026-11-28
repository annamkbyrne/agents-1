---
name: github-git-data-api
description: "Make atomic multi-file commits with the Git Data API (tree with base_tree, commit, ref update without force). Use when committing an approved proposal."
user-invocable: false
---

# GitHub Git Data API: atomic commit

Sources: https://docs.github.com/en/rest/git/trees, /git/commits, /git/refs

1. `GET /repos/{o}/{r}/git/ref/heads/main` → `headSha`. If `headSha !== proposal.baseSha`, stop: ask the owner to re-review.
2. `GET /repos/{o}/{r}/git/commits/{headSha}` → `tree.sha`.
3. `POST /repos/{o}/{r}/git/trees` with `base_tree: tree.sha` and entries `{ path, mode: "100644", type: "blob", content }`; delete with `sha: null`. **Always send `base_tree`**, or every unlisted file is deleted.
4. `POST /repos/{o}/{r}/git/commits` with `message`, `tree`, `parents: [headSha]`.
5. `PATCH /repos/{o}/{r}/git/refs/heads/main` with `{ sha: newCommit, force: false }`. A 422 means main moved: mark the proposal `stale`.

Tests must assert `base_tree` is present and `force` is false.

---
Owner: `api-integration-expert`. Also used by: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
