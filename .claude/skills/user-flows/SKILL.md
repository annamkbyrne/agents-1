---
name: user-flows
description: "Map the key flows: login, install, read, download, save offline, approve a proposal. Use when designing or testing a journey end to end."
user-invocable: false
---

# User flows

Document each flow in `docs/design/flows.md` as numbered steps with screens, decisions and error branches:
1. **First login:** invite/code → login → welcome → install hint.
2. **Install:** Android button / iPhone guide → app opens at `start_url`.
3. **Read:** Home → article → save offline → next suggestion.
4. **Download:** Library → download page (type, size) → file opens or saves → "Keep offline".
5. **Owner chat:** Console → pick agent → chat → stream → proposal card.
6. **Approve:** proposal → review diff (all files expanded) → Approve → confirm → committed → deploy notice.
Each flow lists its unhappy paths: offline, expired session, rate-limited, error.

---
Owner: `ux-designer-apple-hig`. Catalogue: `docs/expert-roster.md`.
