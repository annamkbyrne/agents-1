---
name: unit-testing
description: "Write Vitest unit tests for logic and helpers. Use when adding or changing logic."
user-invocable: false
---

# Unit testing (Vitest)

- Tests next to code or in `tests/unit/`, named `*.test.ts`.
- Test pure logic first: allow-list, session sign/verify, model mapping, front-matter parsing, rate-limit counters, diff summaries.
- Each test: arrange, act, assert; one behaviour per test; descriptive names ("rejects ../ paths").
- Cover the unhappy paths. Aim for high coverage on security code (allow-list, auth): every rule has a test.
- No network in unit tests.

---
Owner: `qa-engineer`. Also used by: `agent-console-engineer`, `frontend-engineer`. Catalogue: `docs/expert-roster.md`.
