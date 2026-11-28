---
name: netlify-background-functions
description: "Use Netlify Background Functions for jobs up to 15 minutes. Use when work can't finish within 60 seconds."
user-invocable: false
---

# Netlify Background Functions

Source: https://docs.netlify.com/build/functions/background-functions/

- Enable with `export const config = { background: true }` (preferred) or a `-background` file-name suffix.
- Runs up to **15 minutes**. The caller gets an **empty `202`** immediately, so write results to Blobs and let the client poll.
- On error it retries after 1 minute, then again 2 minutes later. Make it idempotent.
- Available on Free, Personal and Pro plans.
- Only invoke from our own sync function (with a signed internal token header), never directly from the browser.

---
Owner: `netlify-engineer`. Also used by: `agent-console-engineer`. Catalogue: `docs/expert-roster.md`.
