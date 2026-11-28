# How to roll back a bad deploy

**Use when:** clients report something broken right after a change was published.

1. In Netlify, open the site → **Deploys**.
2. Find the last deploy before the problem (check the time and commit message).
3. Open it and click **Publish deploy**. The site switches back within seconds.
4. Tell the orchestrator what broke and which commit caused it, so the fix goes through a normal reviewed change.
5. Don't revert in GitHub yourself unless asked. The next push to `main` would otherwise republish the broken change, so make sure the fix is merged before new approvals.

**Check:** open the site on your phone and repeat what was broken.

Source: https://docs.netlify.com/build/configure-builds/build-hooks/ (deploys overview links from the same docs section)
