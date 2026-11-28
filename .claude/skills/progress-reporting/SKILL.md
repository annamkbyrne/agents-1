---
name: progress-reporting
description: "Write short status updates covering done, next, blocked and decisions needed. Use at the end of a work session or milestone."
user-invocable: false
---

# Progress reporting

Format (keep under 15 lines):
```
Status: <on track | at risk | blocked>
Done: <bullets, with file paths or links>
Next: <bullets with owner agent>
Blocked: <what, waiting on whom>
Decisions needed from the owner: <numbered questions>
```
- Report facts: tests that failed, steps skipped. Never say "done" for unverified work.
- Lead with what the owner must act on.
- Plain language; explain any jargon in a few words.

---
Owner: `orchestrator`. Also used by: `technical-writer`. Catalogue: `docs/expert-roster.md`.
