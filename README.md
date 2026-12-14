# BaeLove

Companion app for pregnancy, newborn and toddler care (current focus: newborn and toddler).
React 19 + Vite + Tailwind SPA, Gemini-powered API routes, Supabase for data, hosted on Vercel.

AI agents: read [`AGENTS.md`](AGENTS.md) first.

## Docs

| File | What it covers |
| :--- | :--- |
| [`architecture.md`](architecture.md) | System structure, runtime, deployment, security, decisions (ADRs), risks. |
| [`design.md`](design.md) | Product, screens, design tokens, components, accessibility. |
| [`data-model.md`](data-model.md) | Every logged datapoint: Supabase table/column or browser key, type, and proposed data-structure improvements. |
| [`supabase/README.md`](supabase/README.md) | How to apply `schema.sql`. |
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
- **Supabase** schema lives in [`supabase/schema.sql`](supabase/schema.sql).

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

Checks: `bun run lint` (TypeScript) and `bun run build`.
