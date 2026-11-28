---
name: markdown-front-matter
description: "Write correct Markdown and front matter for content and docs. Use when creating .md or .mdx files."
user-invocable: false
---

# Markdown and front matter

- Front matter in YAML between `---` lines; quote strings containing `:` or `#`; dates `YYYY-MM-DD`.
- Fields must match the schema in `content-modeling` or the build fails.
- One `#` heading (the title comes from front matter for content pages, so start bodies at `##`).
- Descriptive link text; images `![alt](path)` with real alt text.
- Tables only for tabular data; keep lines readable.

---
Owner: `content-editor`. Also used by: `technical-writer`. Catalogue: `docs/expert-roster.md`.
