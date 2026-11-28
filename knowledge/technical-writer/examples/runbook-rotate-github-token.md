# Runbook: rotate the GitHub token (every 90 days, or now if it may have leaked)

**Use when:** the calendar reminder fires, GitHub emails that the token expires soon, or you suspect a leak.
**Time:** about 10 minutes. **You need:** GitHub and Netlify access.

1. In GitHub, go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. If you suspect a leak, select the old token and click **Revoke** first.
3. Click **Generate new token**. Name: `solo-journal-console-YYYY-MM`. Expiration: **90 days**.
4. **Repository access:** **Only select repositories** → `annamkbyrne/agents-1`.
5. **Permissions → Repository → Contents:** **Read and write**. Leave everything else as **No access**.
6. Click **Generate token** and copy it. Don't paste it anywhere except the next step.
7. In Netlify, open the site → **Site configuration → Environment variables** → `GITHUB_TOKEN` → **Edit** → paste → scope **Functions** → mark as secret → **Save**.
8. Trigger a deploy (**Deploys → Trigger deploy**) so functions pick up the new value.
9. If you didn't revoke in step 2, revoke the old token now.
10. Set a calendar reminder for 80 days from today.

**Check it worked:** in the Agent Console, approve a small test proposal (e.g. a typo fix in `docs/`). It should show "Published" with a commit link.

**If it fails:** "GitHub didn't respond … 401" means the token value is wrong or lacks Contents write. Repeat steps 5–8.

Source: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
