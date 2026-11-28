---
name: static-site-generation
description: "Build the static site with Astro: content collections, layouts and build output. Use when creating pages or changing the build."
user-invocable: false
---

# Static site generation (Astro)

- Content collections defined in `src/content.config.ts` (glob loader over `src/content/{articles,trainings,downloads}`) with schemas from `content-modeling`. Bad front matter fails the build.
- Pages in `src/pages/`; members-only pages under `src/pages/library/` (served at `/library/*`, gated by the Edge Function).
- Output is static (`dist/`). Ship minimal JS; use islands only for interactive parts (search, install button, console).
- Build commands: `npm run build` runs `scripts/build-agents-index.mjs`, then the Astro build, then the search-index step.
- Inject the commit SHA (`COMMIT_REF` on Netlify) into the service worker cache name.
- Never put private download files in `public/`.

---
Owner: `frontend-engineer`. Also used by: `software-architect`. Catalogue: `docs/expert-roster.md`.
