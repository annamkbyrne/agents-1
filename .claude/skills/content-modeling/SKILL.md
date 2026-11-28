---
name: content-modeling
description: "Define and enforce the front-matter schema for articles, trainings and downloads. Use when adding content types or fields."
user-invocable: false
---

# Content modelling

Fields (see `docs/01-use-case-and-content-strategy.md`): `title`, `type` (article | training | download), `pillar` (offer-pricing, marketing-content, sales-client-experience, cash-flow-finance, systems-time, growing-beyond-solo, ai-automation), `summary` (≤160 chars), `published`, `updated`, `tags`; articles `reading_minutes`; trainings `lessons`; downloads `file`, `file_type`, `file_size_kb`.

- Schemas in `src/content.config.ts` (zod; Astro's current location per https://docs.astro.build/en/guides/content-collections/). See `knowledge/frontend-engineer/examples/content-schema.mjs`. Required fields fail the build when missing.
- Slugs: lowercase, hyphenated, stable. Never rename a published slug without a redirect.
- Add a field only with a clear use on a screen; tell the frontend-engineer and content-editor.

---
Owner: `content-strategist`. Also used by: `frontend-engineer`. Catalogue: `docs/expert-roster.md`.
