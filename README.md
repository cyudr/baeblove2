# BaeLove

Companion app for pregnancy, newborn and toddler care (current focus: newborn and toddler).
React 19 + Vite + Tailwind SPA, Gemini-powered API routes, Supabase for data, hosted on Vercel.

## Start here

Full step-by-step guide: **[`INSTALL-AND-USE.md`](INSTALL-AND-USE.md)** (setup, then how to use
each tab). The short version:

1. **Supabase:** create a project, open **SQL Editor**, paste all of
   [`supabase/schema.sql`](supabase/schema.sql) and press **Run**. Copy the Project URL, the
   publishable key and the secret (service role) key. ([guide §2](INSTALL-AND-USE.md#2-set-up-supabase-the-database))
2. **Vercel:** **Add New → Project**, import this GitHub repository (settings come from
   `vercel.json`). ([guide §3](INSTALL-AND-USE.md#3-put-the-app-online-with-vercel))
3. **Environment variables** in Vercel (Production and Preview): `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_PUB_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `baepass_Key=1`, `bae_Key` (the family
   password). Optional: `VITE_GEMINI_KEY_FREE` for the AI features, push keys for reminders.
   All names are in [`.env.example`](.env.example). Then **Redeploy**.
4. **Open the app**, enter the password, check **Settings → Data and History → History tools →
   Site diagnostics**, then add your child under **Settings → Family**.
5. **Optional:** reminders while the app is closed ([guide §4](INSTALL-AND-USE.md#4-optional-reminders-while-the-app-is-closed-web-push)),
   install it on your phone ([guide §7](INSTALL-AND-USE.md#7-first-start)).

To work on the code locally: `bun install`, `npx vercel env pull .env.local`, `bun run dev`
(see [Local development](#local-development)).

When an update changes `supabase/schema.sql`, run the whole file again in the SQL Editor. It only
adds what is missing and never deletes or changes existing data.

AI agents: read [`AGENTS.md`](AGENTS.md) first.

## Docs

| File | What it covers |
| :--- | :--- |
| [`INSTALL-AND-USE.md`](INSTALL-AND-USE.md) | Install (Supabase, Vercel, push, backups, local dev) and a user guide per tab. |
| [`architecture.md`](architecture.md) | System structure, runtime, deployment, security, decisions (ADRs), risks. |
| [`design.md`](design.md) | Product, screens, design tokens, components, accessibility. |
| [`data-model.md`](data-model.md) | Every logged datapoint: Supabase table/column or browser key, type, and proposed data-structure improvements. |
| [`supabase/README.md`](supabase/README.md) | How to apply `schema.sql`, who can reach the data, the recycle bin. |
| [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md) | Rules for the AI tools that edit this repo. |

## How code flows

```
Google AI Studio ─┐
                  ├─► GitHub main ─► Vercel (auto-deploys every push to main)
Claude Code (PRs) ┘                     │
                                        └─ browser ⇄ Supabase (Postgres + Realtime)
```

- **Google AI Studio** syncs to this repo through its GitHub button and commits to `main`.
- **Claude Code** works on `claude/*` branches and opens pull requests; Vercel builds a
  preview for each PR.
- **Vercel** is the source of truth for environment variables.
- **Supabase** schema lives in [`supabase/schema.sql`](supabase/schema.sql). Deploys never change
  the database: the owner runs that file by hand in the Supabase SQL Editor (it is additive and
  safe to re-run).

## Environment variables

Names and meanings are in [`.env.example`](.env.example). Values are set in
Vercel → Project → Settings → Environment Variables (Production **and** Preview), and
mirrored into AI Studio → Settings → Secrets so AI Studio previews work.

## Local development

```bash
bun install                     # lockfile is bun.lock
npx vercel link                 # once, pick the existing project
npx vercel env pull .env.local  # fetch env vars from Vercel (git-ignored)
bun run dev                     # http://localhost:3000 (Express + Vite + /api routes)
```

Checks (the same run on every pull request, `.github/workflows/ci.yml`):
`bun run lint` (TypeScript), `bun run test` (Vitest, `tests/`) and `bun run build`.
