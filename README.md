# The Solo Journal

[![Netlify Status](https://api.netlify.com/api/v1/badges/8870c4d5-66ca-43f3-bdce-ce935a8f2db5/deploy-status)](https://app.netlify.com/projects/agents-1/deploys)


The Solo Journal is an installable web app (a PWA) for VIP retainer clients. It gives each client private blogs, articles, trainings and downloads that are not published anywhere else.

The owner also has an **Agent Console**. It is an owner-only page where the owner chats with the team's AI agents and approves the code changes they propose. Nothing is committed to GitHub until the owner clicks **Approve** and enters the password again.

It runs on Netlify: a static site, Netlify Functions for the Claude and GitHub calls, and an Edge Function that guards private pages. There are no other servers.

## Quick start

Run these in the repository folder. Node.js 22.23.4 or later is required (Node 24 is recommended, see `.nvmrc`).

1. Install the dependencies: `npm install`
2. Build the site into `dist/`: `npm run build`
3. Run the unit and function tests: `npm test`
4. Run the end-to-end tests (install the browser once with `npx playwright install chromium`): `npm run test:e2e`
5. Preview the built site at http://localhost:4321: `npm run preview`

The local preview has no login gate and no functions, so private pages open without a session. For a real test of the login, the gate and the Agent Console, use a deploy preview (see the setup guide).

## Deploy to Netlify

The owner's step-by-step guide is [docs/setup-netlify.md](docs/setup-netlify.md). It covers the GitHub token, the password and access-code hashes, the Netlify settings, the environment variables, the spend limit, the first deploy, the downloads and the checks to run before inviting clients.

Start with [docs/README.md](docs/README.md) for the full index of design, decision and security documents. The release status and open decisions are in [docs/v1-release-notes.md](docs/v1-release-notes.md).

## Repository layout

| Path | What it holds |
|---|---|
| `src/` | The Astro site: pages, layouts, components, styles, and the content in `src/content/` (articles, trainings, downloads). |
| `public/` | Static files: the web app manifest, the service worker, icons and images. |
| `netlify/functions/` | Netlify Functions: login, session, downloads, stats, the Agent Console API and the background job. Shared code is in `_lib/`, console routes in `_console/`. |
| `netlify/edge-functions/` | `gate.ts`, the Edge Function that checks sessions before private pages are served. |
| `scripts/` | Build helpers (agents index, search index, service-worker stamp, build guards) and the owner's command-line tools (`hash-secret.mjs`, `upload-download.mjs`). |
| `tests/` | Unit, function, end-to-end and post-build tests. |
| `docs/` | Design, decision, security and owner documents. Start at `docs/README.md`. |
| `knowledge/` | Reference notes and tested examples for each team agent. |
| `.claude/` | The team: agent definitions and their skills. |
| `netlify.toml` | Build command, headers and Functions settings. It holds no secrets. |
| `.env.example` | The names of the environment variables, with no values. |

## Secrets

No secret is kept in this repository. Secrets are set only in Netlify, with the Functions scope, and are read only by Netlify Functions. Never commit a `.env` file, a token or a hash. `.env.example` lists the variable names only.
