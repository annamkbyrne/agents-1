---
name: netlify-functions
description: "Write Netlify Functions in the modern format with the right limits. Use when creating or changing anything in netlify/functions/."
user-invocable: false
---

# Netlify Functions

Sources: https://docs.netlify.com/build/functions/api/, https://docs.netlify.com/build/functions/configuration/

```ts
import type { Config, Context } from "@netlify/functions";
export default async (req: Request, context: Context) => new Response("ok");
export const config: Config = { path: "/api/example", method: "POST" };
```
- Context: `context.ip`, `context.geo`, `context.requestId`, `context.cookies.get/set/delete`, `context.waitUntil()`.
- **Synchronous limit 60 s, not configurable.** Streaming: return a `ReadableStream`, 60 s, 20 MB. Scheduled: 30 s.
- Memory configurable (`memory: "2gb"`).
- Env vars via `process.env.NAME`; the variable's scope must include Functions; `netlify.toml` variables are not available.
- Rate limit via `config.rateLimit` (see `rate-limit-handling`).
- Test locally with `netlify dev`.

---
Owner: `netlify-engineer`. Also used by: `software-architect`, `api-integration-expert`, `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
