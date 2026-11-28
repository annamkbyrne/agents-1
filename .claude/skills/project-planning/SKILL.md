---
name: project-planning
description: "Break a goal for The Solo Journal into milestones and tasks with acceptance criteria. Use when starting a feature, milestone or release."
user-invocable: false
---

# Project planning

1. Restate the goal in one sentence and name who benefits (VIP client, owner).
2. Split it into milestones that each ship something usable. Default milestones:
   - M1: repo scaffold, design tokens, gated library, PWA basics.
   - M2: Agent Console (only after the security-expert signs off on the plan).
   - M3: content launch (first pillar set), push notifications if wanted.
3. Break each milestone into tasks small enough for one expert in one sitting.
4. Each task gets: owner agent, inputs, output, acceptance criteria, dependencies.
5. Mark which tasks are independent. Independent tasks run in parallel.
6. Put risky or blocking work (auth, secrets, allow-list) first.

Task template:
```
Task: <verb + object>
Owner: <agent-id>
Inputs: <files, docs, decisions>
Output: <files or report>
Done when: <testable criteria>
Depends on: <task ids or none>
```

---
Owner: `orchestrator`. Catalogue: `docs/expert-roster.md`.
