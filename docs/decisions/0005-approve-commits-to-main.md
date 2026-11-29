# 0005. Approve makes one atomic commit on `main` through the Git Data API
Date: 2026-11-29
Status: proposed (needs owner approval and security-expert sign-off)

## Context
Agents propose file changes; the owner clicks Approve; only then does a function write to GitHub, and Netlify deploys the push (`docs/04-agent-console.md`, "Proposing changes, then Approve"). Multi-file changes must not land half-done. The Contents API (`PUT /contents/{path}`) is one file per commit and conflicts when run in parallel with deletes ([Repository contents](https://docs.github.com/en/rest/repos/contents)).

## Decision
- **Target:** `GITHUB_BRANCH` (`main`) on `GITHUB_REPO`, using a fine-grained PAT scoped to this repo with *Contents: read and write* only (`GITHUB_TOKEN`).
- **Sequence** (`POST /api/proposals/:id/approve`):
  1. Owner session, Origin and the Netlify rate-limit rule are checked.
  2. Compare-and-swap the proposal `pending` → `approving` with `onlyIfMatch` on its etag. If it fails, return 409 `already_decided`, so one proposal means at most one commit.
  3. Re-validate every path and content against the allow-list in `docs/04` (DENY wins; no `..`, absolute paths, backslashes or NUL; at most 20 files, 200 KB per file, 1 MB in total; no secret-looking content). The stored copy is never trusted.
  4. `GET git/ref/heads/main`. If the head SHA differs from the proposal's `baseSha` (and the owner's `confirmBaseSha`), set the status to `stale` and return 409.
  5. `GET git/commits/{head}` to get the tree SHA, then `POST git/trees` **with `base_tree`**, then `POST git/commits` with `parents: [head]`.
  6. `PATCH git/refs/heads/main` with **`force: false`**. A 422 (non-fast-forward) sets the status to `stale` and returns 409.
  7. Status becomes `committed` with `commitSha`, `commitUrl`, and an audit entry `{ at, action: "approved", by: "owner" }`.
- **Commit message:** `agent(<agentId>): <title>`, then a blank line, the summary, `Proposal: <id>` and `Approved-by: owner`.
- On an unexpected GitHub error the status goes back to `pending` with `lastError`, so the owner can retry. GitHub's error text is never returned to the browser.

## Alternatives
- **Branch plus pull request per proposal:** gives a deploy preview before production and is safer once there are real clients (`docs/04`, "Safer option"). It needs *Pull requests: read and write* and a merge step. Deferred; revisit in a superseding ADR before client launch.
- **Contents API per file:** not atomic and must run serially. Rejected for multi-file proposals.
- **Agents commit directly:** violates "agents propose, the owner approves". Rejected.

## Consequences
- Easier: one click to publish, one revertable commit per proposal, and the deploy follows automatically.
- Harder: an approved mistake goes straight to production. Mitigations: the full diff on the Approve screen, flags for non-content files, external links and `<script>`, and Netlify instant rollback (technical-writer runbook).
- Watch: GitHub's limit of 80 content-creating requests per minute (each approve uses 3). Rotate the token every 90 days. The token can't touch `.github/workflows/` because it has no Workflows permission.
