---
name: idempotency
description: "Make retries safe and use compare-and-swap on Netlify Blobs. Use for background jobs, approvals and any write that might run twice."
user-invocable: false
---

# Idempotency

- Background functions retry on error, and users double-click. Every write path must be safe to run twice.
- Use Blobs etags: read with `getWithMetadata(key, { consistency: "strong" })`, then `setJSON(key, next, { onlyIfMatch: etag })`. If it returns `modified: false`, someone else won; stop.
- Create-once records use `onlyIfNew: true`.
- Approve: `pending → approving` by compare-and-swap before calling GitHub; then `committed` with `commitSha`. A second request sees `approving`/`committed` and returns the existing result.
- Jobs: store a step counter; on retry, resume from the last checkpoint.

---
Owner: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
