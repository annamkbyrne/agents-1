---
name: typescript
description: "Write typed, readable TypeScript for the site and functions. Use when writing or reviewing any .ts, .mts, .tsx or .astro script code."
user-invocable: false
---

# TypeScript

- `strict: true`. No `any` except at validated boundaries; parse unknown input with zod, then use the inferred type.
- Functions: `netlify/functions/*.mts`, `export default async (req: Request, context: Context) => Response`, `export const config: Config`.
- Small pure functions for logic (allow-list, session signing, model mapping) so they're unit-testable.
- `async/await`, no floating promises; use `context.waitUntil()` for work after the response.
- Name things for what they mean (`isAllowedPath`, not `check`). Comments explain why, not what.
- Lint with ESLint and format with Prettier; CI fails on type errors.

---
Owner: `software-architect`. Also used by: `api-integration-expert`, `pwa-mobile-expert`, `agent-console-engineer`, `qa-engineer`, `frontend-engineer`, `code-reviewer`. Catalogue: `docs/expert-roster.md`.
