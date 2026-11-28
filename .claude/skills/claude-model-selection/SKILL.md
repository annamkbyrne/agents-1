---
name: claude-model-selection
description: "Pick Opus, Sonnet, Haiku or Fable for cost, speed and quality. Use when setting an agent's model or choosing a model for an API call."
user-invocable: false
---

# Claude model selection

Source: https://platform.claude.com/docs/en/models/overview (Nov 2026)

| Alias | API id | Price in/out per MTok | Use for |
|---|---|---|---|
| fable | claude-fable-5-2 | $8 / $40 | Hardest reasoning only |
| opus | claude-opus-5-5 | $4 / $20 | Default: planning, architecture, security, agentic coding |
| sonnet | claude-sonnet-5-5 | $2 / $10 | Balanced: building UI, tests, writing |
| haiku | claude-haiku-5-5 | from $0.10 / $0.50 | High volume: tagging, summaries, routing |

All have a 1M-token context and up to 128K output. Start with the smallest model that passes the agent's evals. In the Agent Console, map aliases to these ids through an allow-list (see `docs/04-agent-console.md`).

---
Owner: `api-integration-expert`. Also used by: `agent-smith`. Catalogue: `docs/expert-roster.md`.
