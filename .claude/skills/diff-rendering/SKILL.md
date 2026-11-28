---
name: diff-rendering
description: "Show proposed file changes as accessible, readable diffs. Use when building or reviewing the proposal view."
user-invocable: false
---

# Diff rendering

- Fetch the old file at `proposal.baseSha`; compute a line diff on the server or in the browser (e.g. the `diff` package).
- Show per file: path, action (create/update/delete), +/- counts, and unified diff lines with **`+` and `−` markers as text**, not colour alone.
- Escape all content. Never render proposed HTML or Markdown live in the diff.
- Highlight risk: files outside `src/content/`, new external URLs, `<script>`, `on*=` attributes, `iframe`.
- Large diffs collapse by file with a keyboard-operable toggle. Approve stays disabled until every file has been expanded once.

---
Owner: `agent-console-engineer`. Also used by: `code-reviewer`. Catalogue: `docs/expert-roster.md`.
