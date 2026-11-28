---
name: netlify-blobs
description: "Store sessions, jobs, proposals, counters and private files in Netlify Blobs. Use when reading or writing app state."
user-invocable: false
---

# Netlify Blobs

Source: https://docs.netlify.com/build/data-and-storage/netlify-blobs/

- `import { getStore } from "@netlify/blobs"`; `getStore({ name: "proposals", consistency: "strong" })`. Site-wide stores survive deploys; don't use `getDeployStore` for app state.
- `setJSON(key, value, { onlyIfMatch, onlyIfNew })` → `{ modified, etag }`; `get(key, { type: "json" })`; `getWithMetadata`; `delete`; `list({ prefix })`.
- **Default consistency is eventual (up to 60 s).** Use strong for sessions, jobs, proposals and rate-limit counters.
- Limits: store name 64 bytes, key 600 bytes, object 5 GB, metadata 2 KB.
- Stores: `sessions`, `jobs`, `proposals`, `ratelimits`, `files`, `stats` (see `docs/03-architecture.md`).

---
Owner: `netlify-engineer`. Also used by: `software-architect`, `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
