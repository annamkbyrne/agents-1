---
name: agent-evaluation
description: "Test agents on sample tasks, compare versions and fix weak prompts. Use after creating or changing an agent or skill."
user-invocable: false
---

# Agent evaluation

1. Keep 2–3 sample tasks per agent in `.claude/evals/<agent-id>.md`: the brief, what a good answer contains, and red flags.
2. Run the agent on each task. Score: followed scope, used its skills, correct facts, Handoff block present, no rule broken (commit, push, secrets).
3. Change one thing at a time (description, prompt, tools, model, skills) and re-run.
4. Watch for: delegation never triggering (description too vague), agent overreaching (tools too broad), cost (model too big for the job).
5. Record results and the change in the pull request description.

---
Owner: `agent-smith`. Catalogue: `docs/expert-roster.md`.
