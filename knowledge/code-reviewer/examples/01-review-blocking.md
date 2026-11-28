# Example review: proposal `prop_7f3c` (blocking)

**Change:** `netlify/functions/proposals-approve.mts`: "simplify commit to use one PUT per file".

**Verdict: block**

1. **[blocker] Loses atomicity** (`proposals-approve.mts:48`). Switching from the Git Data API to one `PUT /contents/{path}` per file makes a 3-file proposal 3 commits; if the second fails, `main` is half-updated and Netlify deploys a broken site. GitHub also warns that parallel contents updates and deletes conflict. *Fix:* keep tree (with `base_tree`) → commit → ref update (`force: false`).
2. **[blocker] Allow-list no longer re-checked at Approve** (`proposals-approve.mts:31`). The diff removes `checkProposal(p.files)` "because it was checked on create". The stored proposal is data; re-check at the point of action (OWASP LLM06 "complete mediation"). *Fix:* restore the call; the test `complete mediation: a tampered stored proposal is re-checked` covers it.
3. **[high] Missing `sha` for updates** (`proposals-approve.mts:52`). `PUT /contents` requires `sha` when updating; without it GitHub returns 422 for existing files. (Moot if 1 is fixed.)
4. **Nit:** `const r = await res.json()`; name it `refResponse`.

Good: the new error message for a stale proposal is clearer. Keep it.

Tests requested: keep `approve-commit.test.mjs` cases for double-click and stale base.
