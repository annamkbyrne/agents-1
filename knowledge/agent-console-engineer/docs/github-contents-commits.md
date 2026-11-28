# GitHub REST API: file contents, trees, commits, refs

Sources (read November 2026; docs default to API version 2026-03-10):
- Repository contents: https://docs.github.com/en/rest/repos/contents
- Git trees: https://docs.github.com/en/rest/git/trees
- Git commits: https://docs.github.com/en/rest/git/commits
- Git references: https://docs.github.com/en/rest/git/refs
- Rate limits: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

Common headers: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: <pinned>`.

## Get repository content
`GET /repos/{owner}/{repo}/contents/{path}?ref=<branch|tag|sha>` (default: default branch)
- File response: `type: "file"`, `encoding: "base64"`, `size`, `name`, `path`, `content` (Base64, may contain newlines), `sha` (blob SHA).
- Media types: `application/vnd.github.raw+json` (raw bytes), `…html+json`, `…object+json`.
- ≤ 1 MB: all features. 1–100 MB: only `raw` or `object` (object returns empty `content`, `encoding: "none"`). > 100 MB: unsupported.
- Status: 200, 302, 304, 403, 404.

## Create or update file contents (single file)
`PUT /repos/{owner}/{repo}/contents/{path}`
- Body: `message` (required), `content` Base64 (required), `sha` (**required when updating**, the blob SHA being replaced), `branch`, `committer`, `author`.
- Example body: `{"message":"my commit message","committer":{"name":"Monalisa Octocat","email":"octocat@github.com"},"content":"bXkgbmV3IGZpbGUgY29udGVudHM="}`
- Response: `{ content: { name, path, sha, … }, commit: { sha, html_url, tree: { sha }, parents: [...] } }`.
- Status: 200 (updated), 201 (created), 404, 409, 422.
- "If you use this endpoint and the 'Delete a file' endpoint in parallel, the concurrent requests will conflict." → serialize.
- Permission: Contents (write); workflow files also need Workflows (write).

## Atomic multi-file commit (Git Database API)
1. **Get ref:** `GET /repos/{o}/{r}/git/ref/heads/main` → `{ ref, object: { sha, type } }`. Ref must be `heads/<branch>` or `tags/<tag>`.
2. **Get commit:** `GET /repos/{o}/{r}/git/commits/{commit_sha}` → `tree.sha`.
3. **Create tree:** `POST /repos/{o}/{r}/git/trees` with `base_tree` and `tree: [{ path, mode, type, sha | content }]`.
   - Modes: `100644` file, `100755` executable, `040000` subdirectory, `160000` submodule, `120000` symlink.
   - `sha: null` deletes the file.
   - **Without `base_tree`**, "all files which were a part of the parent commit's tree and were not defined in the `tree` parameter will be listed as deleted."
   - "You will need to commit the tree and then update a branch to point to the commit."
4. **Create commit:** `POST /repos/{o}/{r}/git/commits` with `message`, `tree` (SHA), `parents` ("For a single parent, an array of one SHA"; omitted = root commit), optional `author`, `committer`, `signature`. Status 201, 404, 409, 422.
5. **Update ref:** `PATCH /repos/{o}/{r}/git/refs/heads/main` with `sha` and `force`. "Leaving this out or setting it to `false` will make sure you're not overwriting work." Status 200, 409, 422.

All of these need **Contents: write** on a fine-grained token.

## Rate limits
5,000 requests/hour per token; secondary: ≤ 100 concurrent, ≤ 900 points/min, **≤ 80 content-creating requests/min and 500/hour**. On 403/429: wait `retry-after` seconds, or until `x-ratelimit-reset` if `x-ratelimit-remaining` is 0, otherwise ≥ 1 minute with exponential backoff.
