---
name: code-review
description: "Review a diff for correctness, simplicity, tests and security. Use on every agent proposal and pull request before the owner approves."
user-invocable: false
---

# Code review

Checklist:
1. **Does it do what the task asked?** Compare to the acceptance criteria.
2. **Correctness:** edge cases, error paths, off-by-one, async mistakes, time limits (60 s).
3. **Security:** auth check on every endpoint, input validation, no secrets, allow-list respected, output escaped, CSP not weakened.
4. **Simplicity:** no dead code, no needless abstraction, matches existing patterns.
5. **Tests:** new logic has tests; security rules have tests.
6. **Accessibility:** labels, focus, contrast, target size for UI changes.
7. **Docs:** `docs/` updated when behaviour or limits change.

Output: verdict (approve | changes needed | block), then findings ranked most severe first, each with file:line, problem and suggested fix. Only report problems you can explain concretely.

---
Owner: `code-reviewer`. Also used by: `security-expert`. Catalogue: `docs/expert-roster.md`.
