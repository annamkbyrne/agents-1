---
name: risk-triage
description: "Rank risks and decide what must be fixed before release. Use when reviewing findings from QA, security or accessibility."
user-invocable: false
---

# Risk triage

Severity:
- **Blocker:** secret exposure, auth bypass, agent can commit without approval, data loss, app won't load or install, a WCAG A/AA failure on a core flow.
- **High:** broken core flow on one platform, serious axe violation, cost limit not enforced.
- **Medium:** degraded experience with a workaround.
- **Low:** polish.

Rules: blockers stop the release. Highs need a fix or an explicit owner decision. Record accepted risks in `docs/decisions/`. Security and accessibility findings are never downgraded without the security-expert or accessibility-specialist agreeing.

---
Owner: `orchestrator`. Catalogue: `docs/expert-roster.md`.
