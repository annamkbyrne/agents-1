---
name: owasp-llm-top-10
description: "Defend against LLM risks: prompt injection, excessive agency, data leaks, unbounded consumption. Use when reviewing the Agent Console or any Claude-driven feature."
user-invocable: false
---

# OWASP Top 10 for LLM Applications (2025)

Source: https://genai.owasp.org/llm-top-10/

- **LLM01 Prompt injection:** agents read untrusted text. Real defence: they can only propose; the owner approves every change after seeing the diff.
- **LLM02 Sensitive information disclosure / LLM07 System prompt leakage:** no secrets in prompts; prompts stay server-side.
- **LLM05 Improper output handling:** escape agent output; render Markdown sanitised; never execute it.
- **LLM06 Excessive agency:** one write tool (`propose_change`), allow-listed paths, no direct GitHub access for the model.
- **LLM10 Unbounded consumption:** `max_tokens`, daily budgets, rate limits, spend limit.

---
Owner: `security-expert`. Also used by: `code-reviewer`. Catalogue: `docs/expert-roster.md`.
