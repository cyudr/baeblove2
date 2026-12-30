# AGENTS.md — shared rules for every AI that edits this repo

This repo is edited by **two AI tools**: Google AI Studio (Gemini, "Build" mode) and
Claude Code. Both commit to the same GitHub repo. These rules keep them from
breaking each other's work. Human-readable setup and the user guide live in `README.md`.

## Pipeline

```
Google AI Studio ─┐
                  ├─► GitHub (cyudr/baeblove2, branch: main) ─► Vercel (auto-deploy)
Claude Code ──────┘                                              │
                                   Supabase (Postgres + Realtime) ◄┘ (browser talks to it directly)
```

- **main is production.** Every push to `main` deploys to Vercel.
- AI Studio commits straight to `main`. Claude works on a `claude/*` branch and opens a PR.
- Before starting work, pull/fetch the latest `main`; AI Studio may have pushed since.

## The app

baeblove: companion app for pregnancy, newborn and toddler care (current focus: newborn
and toddler). React 19 + Vite + Tailwind v4 SPA in `src/`, serverless API in `api/`,
data in Supabase.

## Layout (don't move these)

The only markdown files at the top level are `README.md`, `AGENTS.md` and `CLAUDE.md`. Specs live in
`docs/`. Add to an existing doc rather than creating a new `.md` file.

| Path | What | Owned by |
| --- | --- | --- |
| `src/` | React SPA. `src/appConfig.ts` is the single source of config. | AI Studio + Claude |
| `api/*.ts` | Server endpoints. Vercel serverless functions **and** mounted by `server.ts`. Files starting with `_` are helpers, not routes. | AI Studio + Claude |
| `server.ts` | Express dev/AI Studio server (Cloud Run). Not used on Vercel. | AI Studio |
| `vite.config.ts` | Keep the `DISABLE_HMR` block; AI Studio needs it. | AI Studio |
| `metadata.json` | AI Studio app manifest. | AI Studio only |
| `public/assets/aistudio/` | Images uploaded through AI Studio. | AI Studio only |
| `supabase/schema.sql` | Idempotent DB schema. See `README.md` §2.6. | AI Studio + Claude |
| `supabase/push-schedule.sql` | Optional push-reminder job, run once by hand with the owner's values. | Claude |
| `tests/` | Vitest unit tests (`npx vitest run`), run in CI on every pull request. | AI Studio + Claude |
| `e2e/` | Browser check, run in CI on every pull request: opens every tab and Settings page and saves in the main forms, with invented records (`testData.mjs`, never real ones) and no real database. `startSize.mjs` limits the files the app starts with. | Claude |
| `README.md` | Start here, setup guide (Supabase, Vercel, push, backups, local dev, database reference) and user guide per tab. Update it when setup steps, env vars or a tab's main features change. | AI Studio + Claude |
| `docs/architecture.md`, `docs/design.md` | Living specs, maintained by AI Studio. | AI Studio (Claude: edit only when the owner asks) |
| `docs/data-model.md` | Datapoint audit: where every logged field is stored, plus proposed data-structure changes. | AI Studio + Claude |
| `vercel.json`, `AGENTS.md`, `CLAUDE.md`, `.env.example` | Deploy + tooling config. | Claude (AI Studio: leave as is) |

## Rules for all agents

1. **Small, focused changes.** Don't rename, move or reformat files you aren't changing.
   Don't restructure AI Studio-generated code without the owner asking.
2. **Secrets never reach the browser.**
   - Server secrets (`VITE_GEMINI_KEY*`, `GEMINI_API_KEY`) are read **only** in `api/` via `process.env`.
   - In `src/`, read env vars **by name only**: `import.meta.env.VITE_SUPABASE_URL`.
     Never `Object.entries(import.meta.env)`, `import.meta.env[name]`, or pass
     `import.meta.env` around: Vite then inlines *every* `VITE_*` variable, Gemini keys
     included, into the public JS bundle.
   - Never commit real values. `.env.example` lists names only; values live in Vercel.
3. **Env var changes:** when you add or rename a variable, update `.env.example` (name +
   one-line comment) and the variables table in `README.md` in the same change, and
   tell the owner to add it in Vercel.
4. **Database changes:** edit `supabase/schema.sql` in an idempotent way
   (`create table if not exists`, `add column if not exists`). Never drop or rename a
   column that holds data without the owner asking. Keep table names in
   `APP_CONFIG.storage.tables`. When you add, move or rename a logged field (DB column,
   `entries` payload field or browser storage key), update `docs/data-model.md` in the same change.
5. **API endpoints:** one file per route in `api/`, default-export
   `handler(req, res)` using plain Node `IncomingMessage`/`ServerResponse` (works on both
   Vercel and Express). Register new routes in `server.ts` too, so AI Studio previews work.
   Vercel caps request bodies at ~4.5 MB.
   A `src/` file that `api/` uses must import other files with their ending (`'./timeZone.ts'`): the
   server does not find them without it, and only fails once it runs.
   `api/mcp.ts` (the Claude connector) is read only: `api/_mcpData.ts` may only send GET.
6. **Must build:** `bun run lint` (tsc), `bun run test` (Vitest) and `bun run build` must pass.
   CI (`.github/workflows/ci.yml`) runs all three on every pull request, and the browser check in `e2e/`.
   When you rename a tab, a Settings page or a Save button, change `e2e/check.mjs` too.
7. **Sizes scale with the device.** `src/utils/deviceScale.ts` detects the device and
   viewport and sets `--bae-device-scale`, which multiplies the root font size (tuned in
   `APP_CONFIG.ui.viewport.deviceScale`). Write sizes in rem: Tailwind's scale
   (`text-xs`, `p-4`, `w-64`) or `text-[0.6875rem]`, never `text-[11px]`/`h-[18px]`, or
   they won't follow the device scale or the user's zoom. Chart heights go through
   `getFigureZoomScale`. Device class is on `<html data-device="phone|tablet|laptop|desktop|wide">`.
8. **Package manager:** the lockfile is `bun.lock`. Use `bun install` / `bun add`. If you
   must use npm, pass `--legacy-peer-deps` and don't commit `package-lock.json`.
9. **The page does not scroll; the area under the top bar does.** `App.tsx` keeps the top bar
   in place and scrolls everything else inside `#bae-scroll`, so nothing passes over or under
   the bar. Do not make the top bar `sticky`/`fixed` or see-through again. Use
   `scrollAppToTop()` / `appScrollTop()` from `src/utils/appScroll.ts` instead of
   `window.scrollTo` / `window.scrollY`, and listen for scrolling with `{ capture: true }`.
10. **Lullaby player: leave the hidden YouTube player as it is.** It conflicts with YouTube's
   policy, and the owner has decided to keep it (`docs/architecture.md` R10). Do not show, hide or
   restyle it, or change how it plays in the background, without the owner asking. Which song
   plays next is decided only in `src/lib/songLabels.ts`.

11. **Times.** Do not read or write `logged_at`, `ended_at`, `alarm_at` or `time_zone` in feature
   code: `src/lib/gmtTimes.ts` adds them to every save and turns rows back into clock time. A new
   table with clock times must be listed there. `Date` already follows the zone picked in Settings
   (`src/lib/timeZone.ts`); never use `toISOString().slice(0, 10)` for a local date.

## Where code goes

Keep files small and put new code where the next editor will look for it.

| Kind of code | Where |
| --- | --- |
| A tab's screen | `src/components/views/<Tab>View.tsx` holds the state and handlers; its cards and pop-ups are separate files in `src/components/views/<tab>/` (`nursing/`, `routine/`, `growth/`, `settings/`). |
| Charts | One chart per file. Routine charts are in `src/components/charts/routine/`. |
| Pieces used by more than one tab | `src/components/common/`. |
| Database access for a table | `src/lib/careTables/<table>.ts` for the main tables (re-exported by `src/lib/careTablesStorage.ts`), helpers shared by tables in `careTables/shared.ts`. Newer tables use `src/lib/extraCareTables.ts`. |
| App state | `src/context/AppContext.tsx` (provider), `appContextTypes.ts` (what it offers), `appContextHelpers.ts` (pure helpers). |
| Calculations and helpers with no screen | `src/lib/` or `src/utils/`. Never export a shared helper from a card or view file: the importer then loads the whole card. |
| Settings and fixed lists | `src/appConfig.ts`. Reference datasets in `src/data/`. |

- A file past about 1,000 lines should be split before more is added to it. Split by moving
  code without rewriting it, and keep the old file's exports working.
- Do not leave unused imports behind (`npx tsc --noEmit --noUnusedLocals` lists them).

## Versions and upgrades

- **App version.** Every merge to `main` is a release. Settings shows
  "Version 1.4.2 · built <date>" (`src/utils/appVersion.ts`), numbered by
  [Semantic Versioning](https://semver.org): big change . new feature . fix. The build counts it
  from the history of `main` (`src/utils/versionNumber.ts`), so never raise it by hand. The start of
  the pull request title (or of a commit made straight on `main`) decides which number goes up:
  `feat: ` for something new for the user, `fix: ` for a fix, `docs: `/`refactor: `/`chore: ` for the
  rest (these, and titles without a mark, count as a fix). `feat!: ` starts the next whole number:
  only when the owner says so. After the mark, say what changed for the user, because the list of
  merged pull requests is the change log. The `version` field in `package.json` is not used.
- **Database version.** `supabase/schema.sql` is the only description of the database. New
  changes are appended as the next numbered part and listed under "Contents" at its top.
  History tools, Site diagnostics compares the live database with the file and prints the
  SQL for anything missing.
- **Saved data on the device.** Browser storage keys end in a version (`..._v1`). When the
  shape of the saved value changes in a way old code cannot read, add a new key with the next
  number and read the old one once to carry the value over. Never reuse a key for a new shape.
- **New fields must be optional.** The app is updated before the owner runs new SQL, and old
  app copies stay open on phones. Code must keep working when a new column is missing, and
  old rows without the field must still load.
- **Dependencies.** Upgrade with `bun update <name>` in a pull request of its own, minor
  versions together, a major version alone. Run the three checks and open the app once.
  `xlsx` is pinned to a file on `cdn.sheetjs.com` on purpose (the npm copy is outdated).
