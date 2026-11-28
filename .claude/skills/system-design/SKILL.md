---
name: system-design
description: "Shape the overall structure, data flow and boundaries of the app. Use when planning a feature that crosses front end, functions and storage."
user-invocable: false
---

# System design

Fixed decision: PWA on Netlify, a static front end, Netlify Functions for the Claude and GitHub calls, **no other servers**. See `docs/03-architecture.md`.

- Static first: anything that can be built at deploy time is.
- Functions own secrets and privileged actions. Edge Function gates private paths.
- State lives in Netlify Blobs (sessions, jobs, proposals, counters, private files). No database.
- Each new feature answers: Where does it run? What does it store? Who may call it? What's the time limit (60 s sync, 15 min background)? What does it cost?
- Prefer boring, well-documented platform features over custom infrastructure. Record trade-offs as ADRs.

---
Owner: `software-architect`. Catalogue: `docs/expert-roster.md`.
