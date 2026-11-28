# Design note: private downloads

**Feature:** VIP clients download templates (PDF, DOCX, XLSX) that must not be reachable by URL without a session.

| Question | Answer |
|---|---|
| Where it runs | `GET /api/download/:slug`, a Netlify **streaming** function (body is a `ReadableStream`) |
| Time budget | 60 s; files ≤ 20 MB (streaming response cap). Larger files: split or host elsewhere via ADR |
| Storage | Blobs store `files`, key `dl_<slug>`, metadata `{ contentType, filename, sizeKb }` (≤ 2 KB). Uploaded by an owner script, never by agents |
| Consistency | Default (eventual) is fine: files change rarely; a new upload may take ≤ 60 s to appear |
| Who may call | `client` or `owner` session (checked in the function, not only at the edge) |
| Headers | `content-type` from metadata, `content-disposition: attachment; filename="…"`, `cache-control: private, no-store`, `x-content-type-options: nosniff` (function responses don't get `netlify.toml` headers) |
| Counting | `context.waitUntil()` increments `stats/downloads:<slug>` after the response starts |
| Errors | 401 no session, 404 unknown slug, 429 if rate-limited |
| Cost | One function invocation per download; Blobs bandwidth |
| Tests | 401/403/404 paths; headers; counter increment; no private file in `dist/` |

**Not chosen:** files in `public/` (anyone with the URL could fetch them); signed URLs (no object store with signed URLs in our stack).
