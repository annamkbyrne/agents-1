# Platform constraints that shape the design

Decision: The Solo Journal is a PWA on Netlify. It has a static front end, Netlify Functions for the Claude and GitHub calls, and **no other servers**.

Sources (read November 2026):
- Netlify Functions configuration: https://docs.netlify.com/build/functions/configuration/
- Netlify Functions API: https://docs.netlify.com/build/functions/api/
- Background Functions: https://docs.netlify.com/build/functions/background-functions/
- Edge Functions limits: https://docs.netlify.com/build/edge-functions/limits/
- Netlify Blobs: https://docs.netlify.com/build/data-and-storage/netlify-blobs/
- Custom headers: https://docs.netlify.com/manage/routing/headers/
- Astro content collections: https://docs.astro.build/en/guides/content-collections/
- MDN installability: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable

## Compute
| Where | Limit | Use for |
|---|---|---|
| Build (Astro) | build time | Pages, search index, agents index |
| Edge Function | **50 ms CPU**, 40 s header timeout | Cookie check and redirect on `/library/*`, `/console/*` |
| Sync Function | **60 s**, not configurable | API endpoints, short Claude calls |
| Streaming Function | 60 s, 20 MB | Chat replies |
| Background Function | 15 min, empty `202` to caller, retries 1 min + 2 min | Long agent jobs |
| Scheduled Function | 30 s | Housekeeping (expire sessions, rotate counters) |

## State
- Netlify Blobs is the only store: key/value, objects up to 5 GB, metadata ≤ 2 KB, keys ≤ 600 bytes. **Eventual consistency (≤ 60 s) by default**; strong per store or per read. `onlyIfMatch`/`onlyIfNew` give compare-and-swap.
- Site-wide stores (`getStore`) persist across deploys. Deploy stores don't.

## Headers
- `netlify.toml`/`_headers` headers apply to static files. "If … a URL handled by a function or edge function … custom headers won't be applied." → every function sets its own `Cache-Control: no-store` and security headers; the edge gate copies them onto its responses.

## Content
- Astro collections live in `src/content.config.ts` with `defineCollection({ loader: glob({ pattern, base }), schema })`. "If any file violates its collection schema, Astro will provide a helpful error." Bad content fails the build, which is what we want.

## Installability
- HTTPS (Netlify provides it), manifest with name, 192 + 512 icons, `start_url`, `display`; a service worker is optional for install but needed for offline.

## Consequences for design notes
Every design note must say: which tier runs it, its time budget, Blobs keys and consistency mode, who may call it, the headers it returns, and its cost.
