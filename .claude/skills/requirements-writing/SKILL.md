---
name: requirements-writing
description: "Write clear, testable user stories and acceptance criteria. Use when defining a feature or task before design or build."
user-invocable: false
---

# Requirements writing

User story: "As a <VIP client | owner>, I want <capability> so that <benefit>."

Acceptance criteria use Given/When/Then and must be testable by the qa-engineer:
```
Given a client who is signed in
When they open /library on an iPhone with no signal
Then the articles they opened before are shown
And an offline banner is announced to screen readers
```

Rules:
- One behaviour per criterion; include the unhappy path (signed out, offline, error, rate-limited).
- Name accessibility and security expectations explicitly. Don't assume them.
- No solution detail unless it is a decision already made in `docs/`.
- Mark open questions for the owner separately; don't guess.

---
Owner: `orchestrator`. Catalogue: `docs/expert-roster.md`.
