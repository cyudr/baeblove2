# BaeLove — Architecture

> **Status:** living document · **Last verified against code:** 2026-12-14 (`main` @ `9b4db16`)
> **Structure:** [arc42](https://arc42.org) sections, [C4 model](https://c4model.com) diagrams (Mermaid), [ADR](https://adr.github.io)-style decision log.
> **Companion docs:** [`design.md`](design.md) covers product, UX and the visual design system; [`data-model.md`](data-model.md) lists every logged datapoint, where it is stored, and proposed data-structure improvements.
>
> **Rules for editors (AI Studio, Claude, humans):**
> 1. Describe what the code *does today*. Planned work goes in §11 (Risks & technical debt) or §9 (decisions with status *Proposed*), never in the present-tense sections.
> 2. Code is the source of truth. `supabase/schema.sql` owns the DB schema, `src/appConfig.ts` owns defaults, `src/types/index.ts` owns domain types. This doc links to them rather than copying every field.
> 3. When you change behaviour covered here, update the matching section and the "Last verified" line in the same commit.

---

## 1. Introduction and goals

BaeLove is a companion web app for parents and caregivers across pregnancy, the newborn period and toddlerhood. **The current development focus is newborn and toddler care.** It combines fast daily logging (feeds, diapers, weight, temperature, nursing, milk stash) with clinically grounded analytics (WHO 2006 growth standards, smoothed weight trends, milk-intake targets, fetal biometry) and household helpers (care alarms, lullaby player, AI assistant).

### 1.1 Top quality goals

| Priority | Quality goal | What it means here |
| :--- | :--- | :--- |
| 1 | **Data integrity** | Care logs are never silently lost or corrupted; schema changes are additive; writes survive older DB schemas. |
| 2 | **Low-friction logging** | A tired caregiver can log a feed or diaper in a few taps, on a phone, one-handed, at night. |
| 3 | **Clinical correctness** | Charts, percentiles and targets follow cited standards; all thresholds live in config, not in components. |
| 4 | **Multi-device sync** | Two caregivers on two phones see each other's entries within seconds. |
| 5 | **Changeability by two AI tools** | Google AI Studio and Claude both edit the code; structure and docs must stay predictable for both. |

### 1.2 Stakeholders

| Role | Expectation |
| :--- | :--- |
| Owner / product lead (`cyudr`) | Decides scope; approves schema, security and UI changes. |
| Caregivers (live users) | Reliable logging and sync; no surprise UI changes. |
| Google AI Studio (Gemini "Build") | Commits feature work straight to `main`; needs clear file ownership and conventions. |
| Claude Code | Works on `claude/*` branches via PRs; reviews, infra, fixes. |

---

## 2. Constraints

| Type | Constraint |
| :--- | :--- |
| Technical | Single-page app built with Vite; no server-rendered pages. Browser talks to Supabase directly with the public anon key. |
| Technical | Server code must run in **two hosts** unchanged: Vercel serverless functions (production) and the Express server in AI Studio's Cloud Run preview. Handlers therefore use plain Node `IncomingMessage` / `ServerResponse`. |
| Technical | Vercel request body limit is ~4.5 MB per function call (Express allows 15 MB, so the effective limit is Vercel's). |
| Organisational | `main` is production: every push to `main` auto-deploys to Vercel. AI Studio commits to `main`; Claude uses `claude/*` branches + PRs. |
| Organisational | All environment variables live in Vercel (source of truth). Local dev pulls them with `vercel env pull .env.local`. `.env.example` lists names only. |
| Organisational | Lockfile is `bun.lock`. `npm install` needs `--legacy-peer-deps`. |
| Conventions | DB changes are made in `supabase/schema.sql` idempotently (`if not exists`); never drop/rename a populated column without the owner's approval. |

---

## 3. Context and scope

### 3.1 System context (C4 level 1)

```mermaid
flowchart LR
  caregiver(["Caregiver<br/>(parent, partner, family)"])
  subgraph bae["BaeLove"]
    app["BaeLove web app<br/>React SPA + serverless API"]
  end
  supa[("Supabase<br/>Postgres + Realtime")]
  gemini["Google Gemini API"]
  media["Media providers<br/>YouTube, Spotify, SoundCloud,<br/>Vimeo, direct audio URLs"]

  caregiver -- "logs care, views charts<br/>(HTTPS, browser)" --> app
  app -- "reads/writes rows, subscribes to changes<br/>(supabase-js over HTTPS + WSS)" --> supa
  app -- "AI chat, import parsing, history clean-up<br/>(server-side only)" --> gemini
  app -- "embeds players / streams audio" --> media
```

### 3.2 External interfaces

| Interface | Direction | Protocol | Notes |
| :--- | :--- | :--- | :--- |
| Supabase PostgREST + Realtime | Browser → Supabase | HTTPS (REST), WSS (`postgres_changes`) | Anon key; access controlled only by RLS (see §8.5). |
| Gemini (`@google/genai`) | `api/gemini.ts`, `api/health.ts` → Google | HTTPS | Keys read from `process.env` server-side only. |
| YouTube IFrame API / `<audio>` / allowlisted embeds | Browser → provider | HTTPS | URLs validated by `src/utils/songUrlParser.ts` (http/https, allowlisted hosts). |
| Profile backup download | Browser → local file | Blob download | `.zip` of `.xlsx` files, generated client-side. |

---

## 4. Solution strategy

| Goal | Approach |
| :--- | :--- |
| Ship fast with two AI editors | Thin backend (two API routes); all features in a React SPA; one config file (`src/appConfig.ts`) as the knob panel. |
| Multi-device sync without a custom backend | Supabase Postgres as the system of record, Supabase Realtime for push updates, optimistic UI in `AppContext`. |
| Keep secrets off the client | Only the Gemini calls need a secret, so they go through `/api/gemini`; everything else uses the public anon key. |
| Clinical correctness | Reference standards are static data modules (`src/data/*Standards.ts`); maths is in pure functions (`src/utils/growthSmoothing.ts`, `careInterpreter.ts`); thresholds in `APP_CONFIG.clinical`. |
| Survive schema drift | Storage layer retries writes without unknown columns (`PGRST204` / `42703`) and rounds values for legacy integer columns (`22P02`). |
| Run in two hosts | Route handlers in `api/` are host-agnostic; `server.ts` mounts the same files for AI Studio. |

---

## 5. Building block view

### 5.1 Containers (C4 level 2)

```mermaid
flowchart TB
  user(["Caregiver browser"])
  subgraph vercel["Vercel (production)"]
    static["Static assets<br/>dist/ (Vite build)<br/>served by Vercel CDN"]
    fn_gemini["/api/gemini<br/>serverless function"]
    fn_health["/api/health<br/>serverless function"]
  end
  subgraph spa["SPA running in the browser"]
    ui["React 19 UI<br/>views, charts, modals"]
    ctx["AppContext<br/>state, sync, preferences"]
    repo["Storage modules<br/>src/lib/*"]
  end
  supa[("Supabase<br/>Postgres + Realtime")]
  gemini["Gemini API"]

  user --> static
  static -. "loads" .-> spa
  ui --> ctx --> repo
  repo -- "supabase-js" --> supa
  ui -- "fetch /api/gemini" --> fn_gemini --> gemini
  fn_health --> gemini
```

**Hosting variants**

| Environment | Static files | `/api/*` | How it starts |
| :--- | :--- | :--- | :--- |
| **Production (Vercel)** | Vercel CDN serves `dist/` | Each `api/<name>.ts` (no leading `_`) is a Vercel serverless function | Push to `main` → `vite build`. `server.ts` is **not used**. |
| **Vercel preview** | Same as production | Same | Push to any other branch (e.g. `claude/*`). |
| **AI Studio preview (Cloud Run)** | `server.ts` (Express) serves `dist/` in production mode, or Vite middleware in dev | `server.ts` lazily imports `api/gemini.ts` / `api/health.ts` | `npm run dev` (`tsx server.ts`). Port from `--port`, `PORT`, or 3000. |
| **Local dev** | Same as AI Studio | Same | `vercel env pull .env.local`, then `npm run dev`. |

`vercel.json` pins the Vite framework preset, `dist` output, and an SPA rewrite that skips `/api/` and `/assets/`.

### 5.2 Components inside the SPA (C4 level 3)

```mermaid
flowchart TB
  main["main.tsx"] --> app["App.tsx<br/>tab routing, modal state,<br/>PasswordGate"]
  app --> views["components/views/*<br/>one per tab / sub-tab"]
  app --> global["components/common/<br/>GlobalSongPlayer, AlarmModalManager"]
  views --> charts["components/charts/*"]
  views --> modals["components/modals/*"]
  views --> ctx
  charts --> utils
  ctx["context/AppContext.tsx<br/>global store"] --> lib["lib/<br/>supabase.ts, entriesStorage.ts,<br/>careTablesStorage.ts"]
  ctx --> utils["utils/<br/>growthSmoothing, careInterpreter,<br/>alarmTrigger, ageCalculator, …"]
  utils --> data["data/<br/>WHO / fetal standards,<br/>milestones, formula sources"]
  cfg["appConfig.ts<br/>APP_CONFIG"] -.-> app & ctx & lib & utils & views
```

| Module | Responsibility | Key files |
| :--- | :--- | :--- |
| **Shell** | Mounts the app, password gate, active tab (persisted in `sessionStorage`), app-level modals, desktop `Navbar` and mobile `MobileTabBar`. | `src/main.tsx`, `src/App.tsx`, `components/layout/*`, `components/auth/PasswordGate.tsx` |
| **Views** | One component per tab: `dashboard` → `GrowthDashboardView`, `charts` → `GrowthTabView`, `routine` → `RoutineView`, `breastfeeding` → `BreastfeedingView`, `stages-milestones` → `StagesAndMilestonesView` (sub-tabs: This stage, with `StageGuidanceCard`; Milestones → `FetalHubView` or `MilestonesView`; Journal = notes + wishes), `settings` → `SettingsAndProfilesView` (grouped home list; pages Family, History → `HistoryLogsView`, Reports & backup, Reminders → `AlarmsSettingsTab`, Lullabies → `SongListSettingsTab`, Display & units, Privacy & lock). | `components/views/*` |
| **Charts** | Hand-built SVG charts sized by `useChartContainerWidth` (ResizeObserver). No chart library. | `components/charts/*`, `hooks/useChartContainerWidth.ts`, `utils/chartZoom.ts` |
| **Global store** | Single React context: loads all tables, subscribes to Realtime, optimistic CRUD, per-profile config, theme scheduler, preferences cache, auto-refresh, song player state. | `context/AppContext.tsx` (~3.8k lines) |
| **Device scaling** | Detects device class and viewport, sets `--bae-device-scale` (multiplies the root font size) and `data-device` on `<html>`. | `utils/deviceScale.ts` |
| **PWA install** | Install button, web manifest and icons. | `hooks/useInstallPrompt.ts`, `components/common/InstallAppButton.tsx`, `public/` |
| **Data access** | Supabase client and table repositories: fetch, upsert, delete, Realtime channels, row ↔ domain mapping, schema-drift retries. | `lib/supabase.ts`, `lib/entriesStorage.ts`, `lib/careTablesStorage.ts` |
| **Domain logic** | Pure functions: WHO LMS smoothing and velocity, milk targets and feed prediction, temperature/hydration interpretation, alarm scheduling and Web Audio chimes, age maths, Gemini context building, backup export. | `utils/*` |
| **Reference data** | Static datasets: WHO 2006 LMS tables, Singapore HPB growth charts and Child Health Booklet content, fetal (Hadlock) curves, CDC milestones, AAP/CDC/WHO stage guidance, stage expectations, formula sources, recipes, profile icon presets. | `data/*` |
| **Configuration** | `APP_CONFIG`: every default, threshold, table name, storage key and UI constant (sections: `ui`, `auth`, `storage`, `calendar`, `feeding`, `breastfeeding`, `diaper`, `clinical`, `charts`, `ai`, `songs`, `alarms`). | `src/appConfig.ts` |
| **Types** | Domain contracts (`ChildProfile`, `GrowthRecord`, `RoutineRecord`, `BreastfeedingSession`, `MilkStashItem`, `AlarmRecord`, …). | `src/types/index.ts` |
| **Server API** | `POST /api/gemini`: validated chat/generation proxy with key rotation (free key first, paid on rate-limit) and model fallback. `GET /api/health`: readiness probe. Helpers in `_`-prefixed files are not routes. | `api/gemini.ts`, `api/health.ts`, `api/_geminiKeys.ts` |

**Target layering (owner's direction, partly implemented).** The owner's intended split is: `src/appConfig.ts` holds *all* app configuration (code defaults **and** the names of DB-stored config), and `src/data/` owns *all* data connections (cache + DB, including retrieving DB-stored config). Today the Supabase access code lives in `src/lib/` and `src/data/` holds static reference datasets. See ADR-007.

---

## 6. Runtime view

### 6.1 Startup and hydration

```mermaid
sequenceDiagram
  participant B as Browser
  participant G as PasswordGate
  participant C as AppContext
  participant S as Supabase
  B->>G: load SPA
  alt baepass_Key = 1 and no bae_site_authenticated cookie
    G-->>B: show password screen (checked client-side)
  end
  G->>C: render AppProvider
  C->>C: read preferences cache (localStorage + cookie)
  C->>S: fetch entries (paged, 1000/page) + care tables
  S-->>C: rows
  C->>C: map rows → domain objects, pick active profile
  C->>S: subscribe postgres_changes per table
  Note over C,S: refetch on focus / visibilitychange,<br/>throttled to 20 s (APP_CONFIG.storage.autoSyncThrottleMs)
```

### 6.2 Logging a record (optimistic write + realtime fan-out)

1. View calls an `AppContext` action (e.g. add routine record).
2. Context updates React state immediately (optimistic).
3. Storage module maps the domain object to DB columns and upserts. On `PGRST204`/`42703` (unknown column) it retries without the missing columns; on `22P02` it rounds values for integer columns.
4. Supabase broadcasts the change; every other open device merges it by ID.
5. On failure the context surfaces an error and the next sync reconciles state.

### 6.3 Ask Gemini / Mass Import / Optimize History

1. The modal builds its prompt from loaded records. Ask Gemini uses `utils/geminiContextBuilder.ts` (limits in `APP_CONFIG.ai.contextLimits`); Mass Import and Optimize History use their own prompts and settings in `APP_CONFIG.ai`.
2. `POST /api/gemini` with messages, optional system instruction, model and optional JSON response schema.
3. Server validates input, picks the key (`VITE_GEMINI_KEY_FREE` first; on 429/quota, `VITE_GEMINI_KEY` or `GEMINI_API_KEY`, with a cooldown on the free key), calls the requested allowlisted model (default from `GEMINI_MODEL`), and falls back to `gemini-3.1-flash-lite` if the model is unavailable.
4. Mass Import and Optimize History parse the structured reply and save through `AppContext` actions, so the normal storage path and Realtime sync apply.

### 6.4 Alarms

`AlarmModalManager` runs a background tick, evaluates due alarms with `utils/alarmTrigger.ts` (repeat rules, quiet hours, snooze), shows a ringing modal and plays a Web Audio–synthesised chime that does not interrupt the song player. Alarms persist in `public.alarms`; the ringing schedule (next trigger time per alarm) is kept only in `localStorage` (`baelove_scheduled_alarms_v1`), so each device computes its own (see `data-model.md` §4–§5). Alarms only fire while a tab is open (no push notifications).

---

## 7. Deployment view

```mermaid
flowchart LR
  aistudio["Google AI Studio"] -- "commits" --> main
  claude["Claude Code"] -- "PR from claude/*" --> main
  subgraph gh["GitHub cyudr/baeblove2"]
    main["main"]
    branches["claude/* branches"]
  end
  main -- "auto-deploy" --> prod["Vercel production"]
  branches -- "auto-deploy" --> preview["Vercel preview URLs"]
  prod & preview --> supa[("Supabase project<br/>(shared by prod and previews)")]
  aistudio -. "preview" .-> cloudrun["AI Studio Cloud Run<br/>(server.ts)"]
```

| Variable | Read by | Exposure | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | `src/lib/supabase.ts` | **Public** (bundled) | Supabase project URL, normalised to its origin. |
| `VITE_SUPABASE_ANON_KEY` / `VITE_SUPABASE_PUB_KEY` | `src/lib/supabase.ts` | **Public** (bundled) | Anon/publishable key. Safe to expose only if RLS is strict (it isn't yet, see §11). |
| `baepass_Key` | `vite.config.ts` → `__BAEPASS_KEY__` | **Public** (bundled) | `1` turns on the site password screen. |
| `bae_Key*` | `vite.config.ts` → `__BAE_KEYS__` | **Public** (bundled) | Site/edit/delete passwords. **Bundled into client JS in plain text.** |
| `VITE_GEMINI_KEY_FREE`, `VITE_GEMINI_KEY`, `GEMINI_API_KEY` | `api/_geminiKeys.ts` | Server only *(see note)* | Gemini keys. |
| `GEMINI_MODEL` | `api/gemini.ts`, `api/health.ts` | Server only | Default model id. |
| `APP_URL`, `DISABLE_HMR`, `PORT` | AI Studio / `server.ts` / `vite.config.ts` | Server/build | AI Studio runtime settings. |

`src/` reads env vars by name only (`AGENTS.md` rule 2), so Vite inlines only the public variables above; the Gemini keys stay server-side (fixed in PR #1). `/api/health` requires the site password (`x-site-password` header or `?key=`).

---

## 8. Crosscutting concepts

### 8.1 Domain model

```mermaid
erDiagram
  PROFILE ||--o{ BABY_MEASUREMENT : "checkups"
  PROFILE ||--o{ FETAL_MEASUREMENT : "scans"
  PROFILE ||--o{ GROWTH : "daily weight/length/temp"
  PROFILE ||--o{ ROUTINE : "feeds & diapers"
  PROFILE ||--o{ NURSING : "latch & expression"
  PROFILE ||--o{ MILK_STASH_ITEM : "stored milk"
  NURSING |o--o| MILK_STASH_ITEM : "stashItemId"
  PROFILE ||--o{ ALARM : "reminders"
  PROFILE ||--o{ APP_CONFIG_ROW : "formula, scoop rows, growth smoothing, alarm prefs"
  PROFILE ||--o{ MILESTONE : "completed"
  PROFILE ||--o{ KICK_SESSION : "count to 10"
  PROFILE ||--o{ NOTE : "journal notes"
  PROFILE ||--o{ LOVE_NOTE : "wishes"
  PROFILE |o--o{ SONG : "null profile = shared"
```

Every datapoint, its table/column (or local key) and type is listed in [`data-model.md`](data-model.md).

A **profile** is either `fetal` (pregnancy) or `baby`. A fetal profile can *graduate* into a baby profile, keeping a link to its prenatal history.

### 8.2 Persistence model

Three storage patterns coexist (full audit: [`data-model.md`](data-model.md) §2–§4):

1. **Polymorphic envelope — `public.entries`.** One row per object, `payload` (JSON) = `{ __entry_key, __entry_type, data }`. `id` is a deterministic 52-bit FNV-1a hash of `__entry_key`, so the same logical object always maps to the same row. Holds profiles (picked icon also in `entries.icon`), checkups (`baby_measurement`), fetal scans, completed milestones, kick sessions, wishes (`love_note`), milk stash items (`milk_stash_item:<id>`), legacy nursing sessions (`breastfeeding_session`, read/edit/delete only), and **app-wide** settings (`setting:<key>`: `units`, `formula_settings`, `active_profile`, `breastfeeding_schedule`, `breastfeeding_freshness`, `song_player_settings`, `alarm_preferences`; `theme` is written by backup restore but never read). `entries.profile_id` is **text** (the profile's logical id; `''` for settings). The entry type exists only inside the JSON.
2. **Relational care tables** — `growth`, `routine`, `notes`, `nursing`, `songs`, `alarms`, `"appConfig"`. Typed columns, identity `bigint` ids. `profile_id` is **bigint** and holds the profile's numeric `entries.id` (bridged by `resolveNumericProfileId` in `careTablesStorage.ts`; reads accept several candidate ids via `getAllProfileNumericIds`). `"appConfig"` rows are **per profile** and discriminated by `remark`: `milk_formula_config`, `scoop_prep_row`, `growth_formula_config`, `alarm_settings`.
3. **Browser storage** — device preferences and caches in `localStorage` + cookie (`bae_preferences_v1`), the alarm ringing schedule (`baelove_scheduled_alarms_v1`), Apple Shortcut config, the site-unlock cookie, and the active tab in `sessionStorage`. Running timers and the Ask Gemini chat are memory-only.

All tables have `replica identity full`, are in the `supabase_realtime` publication, and have one index on `profile_id`. The full column list is in `supabase/schema.sql`; naming quirks are in Appendix A. Proposed improvements (profiles table, splitting `"appConfig"`, typed tables for the stash and checkups, timestamps, indexes, constraints, DB homes for local data) are in `data-model.md` §5–§6.

### 8.3 Configuration model

| Layer | Where | Scope | Examples |
| :--- | :--- | :--- | :--- |
| Code defaults | `src/appConfig.ts` (`APP_CONFIG`) | All users | Thresholds, table names, chart spans, default formula 150–200 mL/kg/day. |
| DB-stored config, per profile | `public."appConfig"` | Shared across devices | Milk formula, scoop rows, growth smoothing (`growthSmooth`, `growthDays`, `velocityDays`), alarm preferences. |
| DB-stored config, app-wide | `setting:*` rows in `public.entries` | Shared across devices and profiles | Units, fetal/gestational/growth-standard formulas, active profile, nursing schedule & freshness rules, song player settings, alarm preferences (duplicate of the `"appConfig"` row). |
| Device preferences | `localStorage['bae_preferences_v1']` + cookie | One device | Units, theme preference, display zoom, auto-refresh, alarm/song caches. |
| Session | `sessionStorage` (`bae_active_tab_v1`, `bae_settings_subtab_v1`) | One tab | Active tab after auto-refresh. |
| Build/runtime env | Vercel env vars | Deployment | See §7. |

Rule: a component never hard-codes a threshold, default or table name; it reads `APP_CONFIG` or the active DB-stored config from `AppContext`.

### 8.4 Clinical analytics

- **Growth smoothing** (`utils/growthSmoothing.ts`): merges birth weight, checkups and daily weigh-ins; converts to WHO 2006 LMS z-scores; smooths with `moving_average`, `loess` (Cleveland 1979 tricube), `ewma`, or `none` over `growthDays`; converts back to kg. Velocity (g/day) over `velocityDays`.
- **Weight projection** (`InteractiveGrowthChart`): Cole (1995) conditional projection anchored on the smoothed weight, with empirical-Bayes shrinkage (`APP_CONFIG.clinical.weightProjection`).
- **Milk targets & rhythm** (`utils/careInterpreter.ts`): daily target = smoothed weight × `minMlPerKg..maxMlPerKg` (from day 6); feeds within 30 min (`feeding.sessionMergeGapMin`, was 60 before PR #5) merge into one session; next-feed time blends recent rhythm with the formula.
- **Other interpretation:** temperature bands (low < 36.0, normal ≤ 37.4, fever ≥ 38.0 °C), BMI, diaper hydration (≥ 6 wet/day), breast-milk freshness (CDC/AAP shelf lives, two selectable formulas), fetal biometry (Hadlock), ACOG count-to-10 kicks.

### 8.5 Security

| Control | Current state |
| :--- | :--- |
| Site access | Optional password screen (`baepass_Key=1`). Passwords (`bae_Key*`) are compiled into the client bundle and compared in the browser; success sets a 30-day `bae_site_authenticated=1` cookie. **This is a privacy screen, not authentication**: anyone can read the passwords from the JS or set the cookie. |
| Edit/delete confirmation | Edits use a checkbox confirmation (`EditAuthModal`); profile deletion asks for a `bae_Key` or the word `DELETE`. Accident prevention only. |
| Database | RLS is enabled but every table has `using (true)` policies for `anon` and `authenticated` (select/insert/update/delete). **Anyone with the public URL + anon key can read and change all data.** |
| Server secrets | Gemini keys are only read in `api/` (fixed in PR #1). |
| Input validation | Song URLs allowlisted; `/api/gemini` validates body shape and model allowlist. |

The path to real security is in §11 (R1, R2) and ADR-008.

### 8.6 Resilience and sync

- Optimistic UI; Realtime merge by id; refetch on focus/visibility (throttled 20 s); optional full page auto-refresh (default every 30 min, `APP_CONFIG.ui.autoRefresh`).
- Schema-drift tolerance in writes (see §6.2). Reads tolerate missing columns by mapping `null`.
- No offline queue: writes made without a connection fail and are not retried later.

### 8.7 Responsive rendering and zoom

Charts measure their container with `ResizeObserver` and render SVG at exact width (no horizontal scroll). `utils/deviceScale.ts` sets an automatic device scale (`--bae-device-scale`, anchors in `APP_CONFIG.ui.viewport.deviceScale`) on the root `font-size`; the user's display zoom (Overall, Word, Figure; 75–200 %) multiplies it. All sizes are `rem`, so type, spacing and cards follow both; figure zoom scales chart heights via `getFigureZoomScale`. Details in `design.md` §6.

---

## 9. Architecture decisions

Format: context → decision → consequences. Status is one of *Accepted*, *Proposed*, *Superseded*.

**ADR-001 — React SPA on Vite, deployed to Vercel.** *Accepted.*
AI Studio scaffolds Vite + React; Vercel gives zero-config previews per branch. Consequence: no SSR; first load downloads the full bundle; SEO is irrelevant for this app.

**ADR-002 — Supabase as backend-as-a-service, accessed directly from the browser.** *Accepted.*
Gives Postgres, Realtime and hosting without writing an API. Consequence: security depends entirely on RLS (see ADR-008); data-access code lives in the SPA.

**ADR-003 — Host-agnostic API handlers in `api/`.** *Accepted.*
The same handler file runs as a Vercel function and under Express (`server.ts`) for AI Studio. Consequence: handlers use plain Node req/res; every new route must also be registered in `server.ts`; `_`-prefixed files are helpers.

**ADR-004 — Polymorphic `entries` table plus dedicated relational tables.** *Accepted (evolving).*
Early features stored JSON in `entries`; high-volume or query-heavy data (growth, routine, nursing, alarms, songs, config) moved to typed tables. Consequence: two id schemes (text logical id vs numeric `entries.id`) bridged in code; new high-volume features should get their own table.

**ADR-005 — Single global React context.** *Accepted.*
Simplest shared state for AI-generated code. Consequence: `AppContext.tsx` is ~3.8k lines and any state change re-renders all consumers; splitting by domain is a candidate refactor (§11, T3).

**ADR-006 — One config object (`APP_CONFIG`).** *Accepted.*
Keeps thresholds and copy consistent across views and lets non-developers tune behaviour in one place.

**ADR-007 — Layering: `appConfig.ts` for all config, `src/data/` for all data connections.** *Proposed (owner's direction).*
All config defaults and the names of DB-stored config live in `src/appConfig.ts`; all data connections (cache + DB, including retrieving DB config) live under `src/data/`. Today, connections are in `src/lib/`, and `src/data/` contains static reference data. Moving files is a structural change: do it only on the owner's request, in its own PR, coordinated with AI Studio.

**ADR-008 — Replace client-side password gate with Supabase Auth + per-household RLS.** *Proposed.*
Needed before the app can be considered private. Requires a `household_id` (or owner) column on every table, RLS policies `using (household_id = auth.jwt() ...)`, and a sign-in flow. Breaking change for existing data; needs a migration plan.

**ADR-009 — Evolve the data model additively toward typed, per-profile tables.** *Proposed (Dec 2026 audit).*
The audit in `data-model.md` found duplicated settings, a hash-bridged profile id, a mixed-row `"appConfig"` table, and high-volume JSON in `entries`. Proposal: a `profiles` table with real foreign keys, `profile_settings` / `household_settings`, typed tables for the milk stash, checkups and milestones, `logged_at`/`updated_at` timestamps, composite indexes, value checks, and DB homes for running timers and the alarm schedule. Each step is additive (new tables/columns, app reads old and new for one release) and needs the owner's approval before `schema.sql` changes.

---

## 10. Quality requirements

| Scenario | Target |
| :--- | :--- |
| A caregiver logs a feed on phone A | Appears on phone B within ~2 s while both are open. |
| DB lacks a newly added column (schema not yet re-run) | Write still succeeds without that field; no crash. |
| Screen width 320 px to 1920 px, zoom 75–200 % | No horizontal page scroll; charts fit their card. |
| `npm run lint` and `npm run build` | Pass on every commit to `main`. |
| Gemini free key rate-limited | Request transparently retried on the paid key. |

---

## 11. Risks and technical debt

| ID | Risk / debt | Impact | Status / mitigation |
| :--- | :--- | :--- | :--- |
| R1 | **Open RLS** (`anon` full CRUD on all tables). | Anyone with the site can read/alter/delete all family data. | Open. ADR-008. |
| R2 | **`bae_Key*` passwords bundled client-side.** | Password screen is bypassable. | Open. ADR-008. |
| R3 | **Gemini keys in bundle** via `Object.entries(import.meta.env)`. | Key theft / quota abuse. | Fixed in PR #1 (merged). Rotate keys that were live before it. |
| R4 | `GET /api/health` makes a real Gemini call on every hit. | Anyone could burn quota. | Mitigated in PR #1: requires the site password. |
| R5 | **Unpaginated reads** capped at 1000 rows. | Rows beyond 1000 didn't load. | Fixed: all reads page through `APP_CONFIG.storage.pageSize`. The app still loads every row of every table on start-up (see `data-model.md` §6.6). |
| R6 | **`schema.sql` drift:** code uses `songs.volume`, `alarms."alarmVolume"`, `"appConfig"."growthSmooth"`, `"growthDays"`, `"velocityDays"`, which `schema.sql` does not create. DB default `default_alarm_volume` = 85 vs app default 80. | Fresh installs silently drop those fields (writes retry without them). | Fixed in PR #4 (merged and run in Supabase). Default-volume mismatch (85 vs 80) still open. |
| R7 | Local-date bugs (UTC `toISOString` for "today"). | Entries dated a day off near midnight. | Fixed in PR #2 (merged). |
| R9 | **Data-structure debt:** two profile-id schemes bridged by hashes, `"appConfig"` mixes four row kinds, settings duplicated across `entries` / `"appConfig"` / `localStorage`, high-volume data (milk stash, checkups) as JSON in `entries`, running timers not persisted. | Harder queries and exports; duplicate config rows; timers lost on refresh. | Proposals in `data-model.md` §5–§6 (ADR-009). |
| R8 | Alarms only fire with an open tab. | Missed reminders. | Accepted for now; would need push notifications / service worker. |
| T1 | No automated tests. | Regressions caught only by manual checks. | Add unit tests for `utils/` first (pure functions). |
| T2 | Unused code: `GrowthVelocityCard`, `MilestoneRadarProgress`, `useViewportArea`; unused deps `motion`, `autoprefixer`; half-wired handlers in `FetalHubView`, `MilestonesView`. | Noise for both AI editors. | Listed in PR #2; owner to decide. |
| T3 | Very large files: `AppContext.tsx` (~3.8k), `careTablesStorage.ts` (~2.75k), `careInterpreter.ts` (~2.5k lines). | Hard to edit safely. | Split by domain when touched. |
| T4 | Product name mismatch: `index.html` / `metadata.json` say "Sprout & Bloom", app says "BaeLove"; `package.json` name is `react-example`. | Confusing branding/SEO. | Owner to pick one name. |

---

## 12. Glossary

| Term | Meaning |
| :--- | :--- |
| Profile | A child (or pregnancy) being tracked. `fetal` or `baby`. |
| Graduate | Convert a fetal profile into a baby profile at birth, keeping prenatal history. |
| Caregiver | Person who logged a record (stored in the `name` column; default "Mum"). |
| EBM | Expressed breast milk (`routine."emb_mL"` — note the historical typo). |
| Stash | Stored expressed milk batches, with location history and freshness. |
| LMS | WHO's Box-Cox (L), median (M), coefficient of variation (S) parameters used to compute z-scores. |
| Smoothed / fitted weight | Weight after smoothing in z-space; used as the anchor for targets and projections. |
| Envelope | The `{ __entry_key, __entry_type, data }` JSON shape in `entries.payload`. |

---

## Appendix A — Data dictionary (naming quirks only)

Full DDL: `supabase/schema.sql`. Every datapoint: [`data-model.md`](data-model.md). Domain types: `src/types/index.ts`. Mapping code: `src/lib/careTablesStorage.ts`, `src/lib/entriesStorage.ts`. This table lists only where app names and DB names differ or need care.

| DB column | App field | Note |
| :--- | :--- | :--- |
| `*.name` | `loggedBy` / caregiver | Every care table uses `name` for the caregiver, not a person's name. |
| `*.remark` | `notes` / `remark` | Free text. In `"appConfig"` it is the **row-kind discriminator** instead. |
| `*.profile_id` (bigint) | `profileId` (string) | Numeric `entries.id` of the profile row; bridged by `resolveNumericProfileId`. `null` on `songs` = shared song. |
| `entries.profile_id` (text) | `profileId` | Logical profile id; `''` for global settings. |
| `entries."profile name"` | `profile_name` | Column name contains a space. |
| `entries.icon` | `avatarIcon` | Profile rows only; preset id or `auto`. Wins over the payload copy. |
| `routine."emb_mL"` | EBM volume | Spelled `emb`, not `ebm`. Quoted, mixed case. |
| `routine."diaper load"` | diaper load multiplier | Column name contains a space. |
| `routine.feeding_method` | method | Values from `APP_CONFIG.feeding.methodOptions`. |
| `nursing."sessionType"`, `"durationMin"`, `"volumeMl"`, … | same | camelCase columns must be double-quoted in SQL. |
| `nursing."stashItemId"` | `stashItemId` | Links to a `milk_stash_item:<id>` envelope in `entries`. |
| `nursing.*Min`, `*Ml` | numbers | `smallint`: values are rounded to integers on write. |
| `songs."songURL"` | `songURL` | `text` (older DBs may have `json`; both read). |
| `"appConfig"` | — | Table name is camelCase and must be quoted. |
| `alarms.alarm_time` | `HH:MM` | Stored as `time` (`HH:MM:00`). |
