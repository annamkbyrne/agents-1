# Netlify platform reference

Sources (read November 2026):
- Functions API: https://docs.netlify.com/build/functions/api/
- Functions configuration and limits: https://docs.netlify.com/build/functions/configuration/
- Background Functions: https://docs.netlify.com/build/functions/background-functions/
- Env vars for functions: https://docs.netlify.com/build/functions/environment-variables/
- Netlify Blobs: https://docs.netlify.com/build/data-and-storage/netlify-blobs/
- Custom headers: https://docs.netlify.com/manage/routing/headers/
- Edge Functions API: https://docs.netlify.com/build/edge-functions/api/
- Edge Functions limits: https://docs.netlify.com/build/edge-functions/limits/
- Rate limiting: https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/
- Build hooks: https://docs.netlify.com/build/configure-builds/build-hooks/

## Time and size limits
| Thing | Limit |
|---|---|
| Synchronous function | **60 s, not configurable** |
| Scheduled function | 30 s |
| Streaming function | 60 s, 20 MB response |
| Background function | 15 min; caller gets empty `202`; retries after 1 min then 2 min on error |
| Edge function | 50 ms **CPU** per request, 40 s response-header timeout, 512 MB memory, 20 MB code (compressed) |
| Blobs | store name 64 B, key 600 B, object 5 GB, metadata 2 KB; eventual consistency up to 60 s |
| Env vars in Lambda compatibility mode only | 4 KB total for all env vars together. Not a limit in the default runtime; check the mode before counting bytes. |
| Rate-limit rules | Free/Personal 2 per project, Pro 5; `windowSize` max 180 s |

## Functions
```ts
import type { Config, Context } from "@netlify/functions";
export default async (req: Request, context: Context) => new Response("Hello, world!");
export const config: Config = { path: "/api/hello", method: "GET" };
```
- Context: `ip`, `geo`, `requestId`, `cookies.get/set/delete`, `waitUntil()`.
- Config: `path` (string or array, must start with `/`), `method`, `preferStatic`, `rateLimit { action, aggregateBy, to, windowSize, windowLimit }`, `memory`, `background: true`.
- Stream by returning `new Response(readableStream)`.

## Environment variables
- "For an environment variable to be available to serverless functions during runtime, its scope must include **Functions**." Read with `process.env.NAME`.
- "Environment variables declared in a Netlify configuration file (`netlify.toml`) are not available to serverless functions."
- Set with the UI, CLI (`netlify env:set NAME value`) or API. Mark secrets as secret values.
- Edge Functions read with `Netlify.env.get(name)` (returns `undefined` if missing).
- The **Functions** scope also covers Edge Functions, so `gate.ts` can read `SESSION_SECRET` with `Netlify.env.get`. Source: the team's `.env.example` header; re-check the official wording on the environment-variables page before relying on it (not re-checked in the November 2026 pass).

## Blobs
`import { getStore } from "@netlify/blobs"`. `getStore(name)` is site-wide and survives deploys (default region us-east-2); `getDeployStore(name)` is per deploy. Methods: `set`, `setJSON(key, value, { metadata, onlyIfMatch, onlyIfNew })` → `{ modified, etag }`; `get(key, { consistency, type })`; `getWithMetadata`; `getMetadata`; `delete`; `list({ prefix, directories, paginate })`. Opt into `consistency: "strong"` per store or per read.

## Headers
```toml
[[headers]]
  for = "/*"
  [headers.values]
    X-Frame-Options = "DENY"
```
- Or a `_headers` file in the publish directory. Wildcards `*` anywhere in a segment; `:placeholders` only at the start of a segment, never mixed in one segment.
- **"If you are proxying content to your site or dealing with a URL handled by a function or edge function … custom headers won't be applied to that content."** → Functions must set their own security and cache headers.
- Can't be set this way: `Set-Cookie`, `Location`, `Content-Length`, `Content-Encoding`, `Date`, `Server` and others.

## Edge Functions
```ts
import type { Config, Context } from "@netlify/edge-functions";
export default async (request: Request, context: Context) => {
  // return context.next() to continue to the static file
};
export const config: Config = { path: "/library/*" };
```
- Deno runtime; `context.next()` returns the origin response; `context.cookies`; `Response.redirect(new URL("/login", request.url))`.
- 50 ms CPU budget: HMAC-check a cookie, don't do heavy work.

## Rate limiting (functions)
```ts
export const config: Config = {
  path: "/api/login",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
```
"Rate limits for functions cannot be defined in the `netlify.toml`."

## Build hooks
A secret URL; `curl -X POST -d '{}' <hook-url>` triggers a build. Treat the URL as a secret.
