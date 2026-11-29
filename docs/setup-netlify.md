# Set up and deploy The Solo Journal on Netlify

This guide is for the owner. Follow the steps in order. Each step says how to check it worked. Keep this page open in one tab and your Netlify dashboard in another.

**Menu names in Netlify, GitHub and the Claude Console change from time to time. If a label differs from this guide, pick the closest one and carry on.**

**Last checked against the repository on 2026-11-29.** Netlify, GitHub and Claude pages linked below were not re-checked during that pass, so re-check them before relying on a number.

## Before you start

You need:

- A GitHub account with access to the repository `annamkbyrne/agents-1`.
- A Netlify account.
- A Claude Console account with an API key.
- A computer with Node.js 22.23.4 or later (Node 24 is recommended, and it matches `NODE_VERSION` in `netlify.toml`). Check with `node --version`.
- The repository on your computer. Run `npm install` once in the repository folder.

Words used below:

- **Secret**: a value that must never be shown or committed. It goes into Netlify and nowhere else.
- **Scope**: the part of the build or runtime where a variable is available. Secrets get the **Functions** scope only.
- **Deploy preview**: a test copy of the site that Netlify builds for each pull request.

---

## Step 1: Create the GitHub token

The token lets the Agent Console commit approved changes to `main`. It can touch this one repository and nothing else.

1. Follow the runbook [Rotate the GitHub token](../knowledge/technical-writer/examples/runbook-rotate-github-token.md). Use it for the first token too. The steps are the same as rotating.
2. Set these values exactly:
   - **Repository access:** only `annamkbyrne/agents-1`.
   - **Permissions → Repository → Contents:** Read and write.
   - Everything else: No access. Do not add Workflows.
   - **Expiration:** 90 days.
3. Copy the token. Paste it only into Netlify in Step 4.
4. Set a calendar reminder for 80 days from today.

**Check it worked:** the token starts with `github_pat_`. It is not shown again after you leave the page, so if you lost it, create a new one.

## Step 2: Make the password and access-code hashes

The app stores only hashes of the owner password and of each client's access code. Make the hashes on your computer, from the repository folder.

### 2a. The owner password

Use a password of at least 12 characters. The script refuses shorter ones.

1. Run this, with your password in place of `the owner password`:

   ```
   printf '%s' 'the owner password' | node scripts/hash-secret.mjs
   ```

2. Copy the single line it prints. It starts with `scrypt$`. This is the value for `OWNER_PASSWORD_HASH` in Step 4.

Tip: the command line can stay in your shell history. Clear the history line afterwards, or run the command in a shell with history turned off.

**Check it worked:** the output starts with `scrypt$16384$8$5$`.

### 2b. Each client's access code

Use a client id with lower-case letters, numbers and hyphens, 2 to 32 characters, for example `acme`.

1. Run this for the client:

   ```
   node scripts/hash-secret.mjs --client acme
   ```

2. The script prints two things:
   - **On your screen, once:** the access code, in the form `acme.<random letters and numbers>`. Send it to the client privately. It is not stored anywhere, so copy it now.
   - **The JSON line:** an entry such as `{"acme":"scrypt$…"}`. Keep it for Step 4.
3. For the first client, `CLIENT_ACCESS_CODES_HASH` is that JSON line. For later clients, add their entry inside the same JSON object, separated by commas, for example `{"acme":"scrypt$…","beta-co":"scrypt$…"}`.
4. To revoke a client, remove their entry from the JSON and redeploy. To give a client a new code, run the command again for that client id and replace their entry. Their old code stops working.

**Check it worked:** the JSON is valid (it starts with `{` and ends with `}`). Only the hashes go into Netlify. The codes you gave to clients never go into Netlify or Git.

## Step 3: Create the Netlify site

1. In Netlify, choose **Add new project** → **Import an existing project** → **GitHub**. Authorise Netlify if asked, then choose `annamkbyrne/agents-1`.
2. Set the **branch to deploy** to `main`.
3. Check the build settings. They must match `netlify.toml`:

   | Setting | Value |
   |---|---|
   | Build command | `node scripts/check-build-env.mjs && npm run typecheck && npm test && npm run build && npm run scan:functions && npm run security:scan` |
   | Publish directory | `dist` |
   | Functions directory | `netlify/functions` |
   | Edge functions directory | `netlify/edge-functions` (set by `netlify.toml`) |

   Netlify reads these from `netlify.toml`. If the form shows different values, change them to match the table.
4. **Do not deploy yet.** Netlify would build before the variables in Step 4 exist, and the build would fail. If Netlify starts a build as soon as the site is created, cancel it. Then go to **Site configuration** (or **Project configuration**) → **Environment variables** first.

**Check it worked:** the site exists in Netlify, and the branch is `main`.

Source for the file-based settings: [Netlify: file-based configuration](https://docs.netlify.com/build/configure-builds/file-based-configuration/).

## Step 4: Add the environment variables

Add each variable below in **Project configuration → Environment variables → Add a variable**. Netlify UI labels may vary.

> **On Netlify's free plan, Specific scopes is locked ("Upgrade to unlock").** Leave every variable on **All scopes**. That's fine: the build then warns that secrets are visible to it, and a scan after the build (`scan:secret-values`) fails the deploy if any secret value ends up in the public site or the function code. Always tick **Contains secret values** on secrets: that turns on Netlify's own secret scanning of the build output too.
>
> If you upgrade to a plan with scopes, give secrets the **Functions** scope only and add the variable `SJ_STRICT_BUILD_ENV` = `1`, so the build fails again if a secret is ever visible to it.

### 4a. Secrets

Tick **Contains secret values**. Scope: **All scopes** on the free plan (or **Functions only** on a plan with scopes).

| Variable | Value |
|---|---|
| `ANTHROPIC_API_KEY` | Your Claude API key (Claude Console → API keys). |
| `GITHUB_TOKEN` | The token from Step 1. **Production context only** (see 4c). |
| `SESSION_SECRET` | A random value of at least 32 bytes. Make it with `openssl rand -base64 48`. Keep it private. |
| `OWNER_PASSWORD_HASH` | The `scrypt$…` line from Step 2a. |
| `CLIENT_ACCESS_CODES_HASH` | The JSON from Step 2b. |

### 4b. Not secret

| Variable | Scope | Value |
|---|---|---|
| `GITHUB_REPO` | Functions | `annamkbyrne/agents-1` |
| `GITHUB_BRANCH` | Functions | `main` |
| `AGENT_DAILY_TOKEN_BUDGET` | Functions | `200000` (the default). See Step 5 before you change it. |
| `SITE_URL` | **All scopes** (or Builds and Functions) | Your site's own address, for example `https://your-site.netlify.app` or your custom domain. Use the exact address visitors type. |

`SITE_URL` must reach both the build and the functions, because the build checks that it is present (a production build fails without it), and the functions use it to allow requests from your own site only.

### 4c. Deploy contexts: keep previews apart from production

A variable with no deploy context applies to previews too. So scope them per context:

1. Set `GITHUB_TOKEN` for the **Production** context only. Do not set it for **Deploy previews**. Then a preview can't commit to GitHub. An approve in a preview returns an error (503) and commits nothing.
2. For `SESSION_SECRET`, `OWNER_PASSWORD_HASH` and `CLIENT_ACCESS_CODES_HASH`, keep the production values for the **Production** context. Add a **separate** value for the **Deploy previews** context. Use test values that are not your real ones.

If your Netlify plan doesn't let you give a variable a different value per deploy context, stop here and note it. This is check M-04 in Step 8.

### 4d. Never put these in Netlify

- `NETLIFY_SITE_ID` and `NETLIFY_AUTH_TOKEN`. These are for your own shell, used in Step 7 only. Putting them in Netlify would let the build see them.

**Check it worked:** the list has 9 variables for production (5 secrets, `GITHUB_REPO`, `GITHUB_BRANCH`, `AGENT_DAILY_TOKEN_BUDGET`, `SITE_URL`). Each secret is marked secret (and has the Functions scope only, if your plan has scopes). The build check in Step 6 confirms the rest.

Sources: [Environment variables for functions](https://docs.netlify.com/build/functions/environment-variables/) (the Functions scope, and `netlify.toml` variables not being available to functions).

## Step 5: Set a monthly spend limit in the Claude Console

A spend limit is the last line of defence against an expensive mistake. The app has its own daily limit too.

1. Open the Claude Console and go to the spending or limits settings (the menu name may vary).
2. Set a **monthly spend limit** for the account or key you use for `ANTHROPIC_API_KEY`.
3. Keep `AGENT_DAILY_TOKEN_BUDGET` below your monthly limit divided by 30. Measure it in tokens at your model's price. For example, at the Opus 5.5 prices in `docs/04-agent-console.md` ($4 per million input tokens, $20 per million output tokens), the default `200000` costs at most about $4 a day, if all of it is output. Check the current prices first.
4. The app allows at most 200 agent messages a day (`docs/decisions/0004-agent-budget.md`).

**Check it worked:** the Claude Console shows a monthly limit for the key. If the limit is reached, the app shows a message and the agent stops until the limit resets.

Source: [Claude: rate limits and spend limits](https://platform.claude.com/docs/en/api/rate-limits).

## Step 6: Deploy

1. In Netlify, open **Deploys** and choose **Trigger deploy** → **Deploy site**. Netlify runs the build command from Step 3.
2. Wait for the build to finish. It runs the checks in order. Any failure stops the deploy and the old site stays live.
3. Open the production address in a private window. The home page should load. `/library` should send you to the login page.

**Check it worked:** the deploy shows **Published**. The build log includes `Build environment guard: no secrets visible to the build.` If the build fails, see Step 10.

Remember: functions only see new variable values after a deploy. After you change a variable, trigger a deploy again.

## Step 7: Create the downloads and upload them

The site has two downloads: the pricing calculator and the 13-week cash-flow sheet. Each is a spreadsheet you make, then upload. Files are stored in Netlify Blobs, not in the repository, so they are never in Git.

### 7a. Make the spreadsheets

1. Make each spreadsheet in Excel or Google Sheets, then save or export it as `.xlsx`.
2. Use the slugs below. They must match the `file:` line in each download page.

   | Download | Slug | Page |
   |---|---|---|
   | Pricing calculator | `pricing-calculator` | `src/content/downloads/pricing-calculator.md` |
   | 13-week cash-flow sheet | `13-week-cash-flow-sheet` | `src/content/downloads/13-week-cash-flow-sheet.md` |

### 7b. Install the upload tool's dependencies, and set your Netlify values

The upload script needs the Netlify Blobs package. Run `npm install` once in the repository folder (you did this in "Before you start").

Get two values from Netlify, and keep them in your own shell only:

- `NETLIFY_SITE_ID`: the site's ID, in the site's settings (site details or site information).
- `NETLIFY_AUTH_TOKEN`: a personal access token from your Netlify user settings (Applications, or Personal access tokens).

### 7c. Check the file, then upload it

1. Check the file without uploading (no Netlify values needed):

   ```
   node scripts/upload-download.mjs pricing-calculator ./pricing-calculator.xlsx --dry-run
   ```

   It prints `Would upload dl_pricing-calculator (pricing-calculator.xlsx, N KB)`.

2. Upload it for real. Put your Netlify values in front of the command:

   ```
   NETLIFY_SITE_ID=<your-site-id> NETLIFY_AUTH_TOKEN=<your-token> node scripts/upload-download.mjs pricing-calculator ./pricing-calculator.xlsx
   ```

3. Do the same for the cash-flow sheet, with slug `13-week-cash-flow-sheet`.

The script accepts `pdf`, `docx`, `xlsx`, `zip`, `png` and `jpg` files, up to 20 MB. Other types are refused.

**Check it worked:** the script prints `Uploaded dl_<slug> (<slug>.xlsx, N KB)`. The size `N` is the value for the next part.

### 7d. Update the size on each download page

Each download page stores the size twice. Update both, using the `N` you got from the upload:

1. Set `file_size_kb: N` in the page's front matter (the lines between the `---` marks).
2. Change the size in the body line `**Download:** … (Excel, N KB)` to match.

Then build and check the page (Step 9 covers the test run). Commit the change through your normal Git flow.

**Important:** Blobs storage is shared by the whole site, including deploy previews. A file you upload is visible to every context of the site. Upload only finished files.

Sources: [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/).

## Step 8: Run the owner checks before you invite clients

These are the manual checks from the threat model (section 5.10). Do all five before you send any client an access code.

- **M-01: secrets are protected.** Each secret is marked **Contains secret values**. On a plan with scopes, each also has the **Functions** scope only and `SJ_STRICT_BUILD_ENV=1` is set. On the free plan, the latest deploy log shows `Secret value scan: clean`.
- **M-02: the GitHub token is narrow.** Fine-grained, this repository only, Contents read and write only, no Workflows, 90-day expiry, and a calendar reminder exists.
- **M-03: the spend limits are set.** The Claude Console has a monthly spend limit. On GitHub, the ruleset for `main` blocks force pushes and deletion.
- **M-04: previews are separate.** The deploy-preview values for `SESSION_SECRET`, `OWNER_PASSWORD_HASH` and `CLIENT_ACCESS_CODES_HASH` differ from production, and previews have no `GITHUB_TOKEN`. If your plan can't do this, note it and ask the security expert before you go live.
- **M-05: headers and CSP are clean.** Run a headers checker of your choice on a deploy preview. In the browser's developer tools console, check there are no content security policy (CSP) errors on the home, library, article, login and console pages.

Record the date you did each check. Keep the record outside the repository.

## Step 9: Test the site on a deploy preview

The automated end-to-end tests include checks that only work on a real deploy preview (edge gate, headers and function paths). They don't need any login details.

1. Get a deploy-preview URL. Netlify makes one for each pull request. If you have none, open a small pull request (for example a typo fix in `docs/`) and use the preview link Netlify posts. Use the `https://` address.
2. On your computer, in the repository folder, install the browsers once: `npx playwright install chromium`.
3. Run the preview checks:

   ```
   BASE_URL=https://<preview> npx playwright test --grep @preview --trace off
   ```

   Replace `<preview>` with the preview address. Do not use the production address for this.
4. Also run the local tests before you deploy: `npm test` and `npm run test:e2e`.

**Check it worked:** the `@preview` tests pass. Netlify also shows the preview as **Published**.

## Step 10: Test as a client and as the owner

### As a client

1. Open the site in a private (incognito) window on your phone.
2. Go to **Log in** and enter the client's access code from Step 2b.
3. Open the library, an article, a training and a download. The download should start.
4. Sign out. The saved items on that device are cleared when you sign out (this is a known limitation; see `docs/v1-release-notes.md`).
5. Try `/library` again after signing out. It should send you back to the login page.

### As the owner

1. Open `/login/owner` and enter your password.
2. Open the Agent Console. Pick an agent and send a short message.
3. To test approval, ask an agent to make a small, safe change (for example a typo fix in `docs/`), then open the proposal.
4. Press **Approve**. Approving now asks for your password again. Enter it.
5. Expected result: the proposal shows **Published** with a link to the commit. If you don't want the test change, reject it instead of approving.

Approve commits straight to `main`, and Netlify then publishes the change to the live site. Only approve what you have read.

## Step 11: Troubleshooting

### The build fails at `check-build-env`

The build prints the variable **names** that are wrong. It never prints values.

- **`Build environment guard warning: X is visible to the build`**: expected on the free plan. It's a warning, not a failure.
- **`X is visible to the build (set its scope to Functions only)`**: only appears when `SJ_STRICT_BUILD_ENV=1`. Untick **Builds** on `X`, keep **Functions**, save, then trigger a deploy.
- **`Secret value scan FAILED … X in dist/…`**: a secret's value got into the public site or function code. Don't publish. Find which page or file prints it (the message names the file), remove that, rotate the secret `X`, then deploy again.
- **`SITE_URL is missing in a production build`**: add `SITE_URL` with the **Builds** and **Functions** scopes (Step 4b), then trigger a deploy.
- **`… looks like a secret in a public-prefixed variable`** or **`… (a build hook URL) is set in the build environment`**: remove that variable from the build. Don't rename it to get past the check.

Do not work around the guard. It is what stops a secret being published in the built site.

If the build fails at a later step (typecheck, tests, the function scan or the dist scan), read the last lines of the log. A `scan:functions` or `security:scan` failure means a secret-looking string was found in the code or the built site. Stop the deploy and ask the orchestrator to look at it. Don't push new commits to get around it.

### GitHub returns 401 when you approve

The token value is wrong, has expired, or lacks Contents write. Follow the runbook [Rotate the GitHub token](../knowledge/technical-writer/examples/runbook-rotate-github-token.md) from step 5 onwards, then trigger a deploy.

### Rate limits and "too many attempts"

- **"Too many attempts. Try again in 15 minutes."** Five wrong passwords or codes from one network address in 15 minutes lock that address for 15 minutes. Wait, then try again.
- **Login or console "too many requests" (429)**: Netlify limits login to 10 requests a minute per address, and the console API to 30 a minute. Wait a minute.
- **"Daily limit" or `budget_exhausted`**: the app's daily message or token budget is used up. It resets at midnight UTC.
- **Claude "spend limit reached"**: the monthly limit in the Claude Console is used up. Chat and jobs stop until you raise the limit or it resets. Approve still works, because it doesn't call Claude.
- **GitHub 403 or 429**: GitHub limits content writes to about 80 a minute per token. Wait a few minutes and try again.

Sources: [Netlify: rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/), [GitHub: REST rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).

### I forgot the owner password

Make a new hash with Step 2a. Replace `OWNER_PASSWORD_HASH` in Netlify, then trigger a deploy. Nothing else is lost, but everyone who is signed in as owner is signed out.

### A client can't log in

- Check the client's entry is in `CLIENT_ACCESS_CODES_HASH` and the JSON is still valid.
- Check you gave them the full code, including the client id and the dot (for example `acme.` then the random part).
- If in doubt, make a new code (Step 2b) and send that instead.

### Rotating `SESSION_SECRET`

Changing `SESSION_SECRET` signs everyone out, including you. This is expected. Only change it if you suspect a leak.
