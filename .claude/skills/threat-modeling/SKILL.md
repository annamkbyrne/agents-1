---
name: threat-modeling
description: "List assets, attackers and mitigations for a feature. Use before building auth, the Agent Console or anything handling secrets."
user-invocable: false
---

# Threat modelling

For each feature, write a short table in `docs/security/threat-model.md`:
| Asset | Threat | Attacker | Mitigation | Test |

Key assets: Claude API key, GitHub token, session secret, owner account, private content, the `main` branch.
Key threats: secret leak to browser or logs; client reaching the console; CSRF on Approve; prompt injection leading to a malicious proposal; path traversal in proposals; runaway cost; stolen session cookie; shared client access codes.
Every mitigation needs a test owned by the qa-engineer.

---
Owner: `security-expert`. Also used by: `software-architect`. Catalogue: `docs/expert-roster.md`.
