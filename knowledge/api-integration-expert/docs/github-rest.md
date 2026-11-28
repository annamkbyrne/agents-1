# GitHub REST API for this project

Sources (read November 2026; docs default to API version `2026-03-10`):
- https://docs.github.com/en/rest/repos/contents
- https://docs.github.com/en/rest/git/trees
- https://docs.github.com/en/rest/git/commits
- https://docs.github.com/en/rest/git/refs
- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens

Headers: `Authorization: Bearer <GITHUB_TOKEN>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2026-03-10` (pin after verifying).

| Call | Method + path | Key fields | Status |
|---|---|---|---|
| Read file | `GET /repos/{o}/{r}/contents/{path}?ref=` | → `type`, `encoding: base64`, `content`, `sha`, `size` | 200, 302, 304, 403, 404 |
| Write one file | `PUT /repos/{o}/{r}/contents/{path}` | `message`, `content` (Base64), `sha` (required when updating), `branch` | 200, 201, 404, 409, 422 |
| Get ref | `GET /repos/{o}/{r}/git/ref/heads/{branch}` | → `ref`, `object.sha`, `object.type` | 200, 404 |
| Get commit | `GET /repos/{o}/{r}/git/commits/{sha}` | → `tree.sha`, `parents` | 200, 404 |
| Create tree | `POST /repos/{o}/{r}/git/trees` | `base_tree`, `tree[{path, mode, type, sha|content}]`, `sha: null` deletes | 201, 403, 404, 422 |
| Create commit | `POST /repos/{o}/{r}/git/commits` | `message`, `tree`, `parents[]`, optional `author`/`committer`/`signature` | 201, 404, 409, 422 |
| Update ref | `PATCH /repos/{o}/{r}/git/refs/heads/{branch}` | `sha`, `force` (default false: "make sure you're not overwriting work") | 200, 409, 422 |

Notes:
- Contents API: ≤ 1 MB full support; 1–100 MB raw/object media types only; > 100 MB unsupported. Don't run file-update and file-delete in parallel.
- Trees: without `base_tree`, every unlisted file is deleted in the new commit.
- Permissions: all of the above need fine-grained **Contents: write** (reads need Contents: read). Workflow files also need Workflows, which we don't grant.
- Rate limits: 5,000/h; secondary ≤ 100 concurrent, ≤ 900 points/min, **≤ 80 content-creating requests/min, 500/h**. Exceeded → 403 or 429; honour `retry-after`, else wait until `x-ratelimit-reset` when remaining is 0, else ≥ 60 s with exponential backoff.
- A proposal commit costs 3 content-creating calls (tree, commit, ref update) plus 2 reads.
