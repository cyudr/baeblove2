# BaeLove — Architecture

> **Status:** living document · **Last verified against code:** 2026-12-19 (`main` @ `0591f88`)
> **Structure:** [arc42](https://arc42.org) sections, [C4 model](https://c4model.com) diagrams (Mermaid), [ADR](https://adr.github.io)-style decision log.
> **Companion docs:** [`design.md`](design.md) covers product, UX and the visual design system; [`data-model.md`](data-model.md) lists every logged datapoint, where it is stored, and proposed data-structure improvements; [`INSTALL-AND-USE.md`](INSTALL-AND-USE.md) is the setup and user guide; [`supabase/README.md`](supabase/README.md) explains how the schema is applied.
>
> **Rules for editors (AI Studio, Claude, humans):**
> 1. Describe what the code *does today*. Planned work goes in §11 (Risks & technical debt) or §9 (decisions with status *Proposed*), never in the present-tense sections.
> 2. Code is the source of truth. `supabase/schema.sql` owns the DB schema, `src/appConfig.ts` owns defaults, `src/types/index.ts` owns domain types. This doc links to them rather than copying every field.
> 3. When you change behaviour covered here, update the matching section and the "Last verified" line in the same commit.

---

## 1. Introduction and goals

BaeLove is a companion web app for parents and caregivers across pregnancy, the newborn period and toddlerhood. **The current development focus is newborn and toddler care.** It combines fast daily logging (feeds and meals, diapers, sleep, bath and activities, medicine, weight, temperature, vaccines, nursing, milk stash) with clinically grounded analytics (WHO 2006 and Singapore growth standards, smoothed weight trends, milk-intake targets, next-feed suggestions, fetal biometry) and household helpers (care alarms with web push, shared running timers, lullaby player, AI assistant).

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
| Technical | Single-page app built with Vite; no server-rendered pages. Browser talks to Supabase directly with the public key **plus a signed-in session** (email sign-in or the family session from `/api/login`); the public key alone reaches no table. |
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
  push["Web push services<br/>(browser vendors)"]
  app -- "reminders while closed<br/>(server-side, VAPID)" --> push
  supa -- "pg_cron calls /api/push-run<br/>every minute" --> app
```

### 3.2 External interfaces

| Interface | Direction | Protocol | Notes |
| :--- | :--- | :--- | :--- |
| Supabase PostgREST + Realtime | Browser → Supabase | HTTPS (REST), WSS (`postgres_changes`) | Public key + signed-in session; RLS allows `authenticated` only (see §8.5). |
| Supabase Auth | Browser and `api/login.ts` → Supabase | HTTPS | Email sign-in (`VITE_REQUIRE_SIGN_IN=1`) or the shared family user (`api/_familySession.ts`). |
| Supabase Storage + service role | `api/photos.ts`, `api/_backup.ts`, `api/push-*.ts` → Supabase | HTTPS | Private buckets `photos`, `backups`; private table `push_subscriptions`. Key: `SUPABASE_SERVICE_ROLE_KEY`, server only. |
| Gemini (`@google/genai`) | `api/gemini.ts`, `api/optimize-history.ts`, `api/health.ts` → Google | HTTPS | Keys read from `process.env` server-side only. |
| Web push | `api/push-run.ts` → push services | HTTPS (Web Push, VAPID) | Started every minute by Supabase `pg_cron` (`supabase/push-schedule.sql`). |
| Vercel Cron | Vercel → `api/backup-run.ts` | HTTPS | Weekly backup, Saturdays 18:00 UTC (`vercel.json`). |
| YouTube IFrame API / `<audio>` / allowlisted embeds | Browser → provider | HTTPS | URLs validated by `src/utils/songUrlParser.ts` (http/https, allowlisted hosts). |
| Profile backup download | Browser → local file | Blob download | `.zip` of `.xlsx` files, generated client-side. |

---

## 4. Solution strategy

| Goal | Approach |
| :--- | :--- |
| Ship fast with two AI editors | Thin backend (a few host-agnostic API routes for secrets and server-only work); all features in a React SPA; one config file (`src/appConfig.ts`) as the knob panel. |
| Multi-device sync without a custom backend | Supabase Postgres as the system of record, Supabase Realtime for push updates, optimistic UI in `AppContext`. |
| Keep secrets off the client | Gemini keys, site passwords, the service role key and the push private key are read only in `api/`; the browser holds the public key and a session. |
| Clinical correctness | Reference standards are static data modules (`src/data/*Standards.ts`); maths is in pure functions (`src/utils/growthSmoothing.ts`, `careInterpreter.ts`); thresholds in `APP_CONFIG.clinical`. |
| Survive schema drift | Storage layer retries writes without unknown columns (`PGRST204` / `42703`) and rounds values for legacy integer columns (`22P02`); Site diagnostics compares the live DB with `schema.sql`. |
| Never lose a log | Offline queue with `client_id` de-duplication; private recycle bin (`backup.row_history`) in the DB; weekly automatic backups. |
| Run in two hosts | Route handlers in `api/` are host-agnostic; `server.ts` mounts the same files for AI Studio. |

---

## 5. Building block view

### 5.1 Containers (C4 level 2)

```mermaid
flowchart TB
  user(["Caregiver browser"])
  subgraph vercel["Vercel (production)"]
    static["Static assets<br/>dist/ (Vite build)<br/>served by Vercel CDN"]
    fn_gemini["/api/gemini, /api/optimize-history<br/>serverless functions"]
    fn_login["/api/login, /api/diagnostics, /api/health"]
    fn_srv["/api/photos, /api/backups, /api/backup-run,<br/>/api/push-subscribe, /api/push-run"]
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
  ui -- "site password" --> fn_login -- "family session" --> supa
  ui --> fn_srv -- "service role key" --> supa
```

**Hosting variants**

| Environment | Static files | `/api/*` | How it starts |
| :--- | :--- | :--- | :--- |
| **Production (Vercel)** | Vercel CDN serves `dist/` | Each `api/<name>.ts` (no leading `_`) is a Vercel serverless function | Push to `main` → `vite build`. `server.ts` is **not used**. |
| **Vercel preview** | Same as production | Same | Push to any other branch (e.g. `claude/*`). |
| **AI Studio preview (Cloud Run)** | `server.ts` (Express) serves `dist/` in production mode, or Vite middleware in dev | `server.ts` lazily imports every route file in `api/` | `npm run dev` (`tsx server.ts`). Port from `--port`, `PORT`, or 3000. |
| **Local dev** | Same as AI Studio | Same | `vercel env pull .env.local`, then `bun run dev`. Full steps: `INSTALL-AND-USE.md` §6. |

`vercel.json` pins the Vite framework preset, `dist` output, an SPA rewrite that skips `/api/` and `/assets/`, security headers (`noindex`, `nosniff`, `DENY` framing), a 60 s limit for `api/optimize-history.ts`, and the weekly backup cron. `public/sw.js` is the service worker (app shell cache, offline reads, push display).

### 5.2 Components inside the SPA (C4 level 3)

```mermaid
flowchart TB
  main["main.tsx"] --> app["App.tsx<br/>tab routing, modal state,<br/>PasswordGate / SignInGate"]
  app --> views["components/views/*<br/>one per tab / sub-tab"]
  app --> global["components/common/<br/>GlobalSongPlayer, AlarmModalManager,<br/>QuickLogButton, OfflineBanner"]
  views --> charts["components/charts/*"]
  views --> modals["components/modals/*"]
  views --> ctx
  charts --> utils
  views --> hooks["hooks/<br/>useCareTable, useSharedStateSync,<br/>useHistoryNeed, …"] --> lib
  ctx["context/AppContext.tsx<br/>global store"] --> lib["lib/<br/>supabase.ts, entriesStorage.ts,<br/>careTablesStorage.ts, extraCareTables.ts,<br/>offlineQueue.ts, sharedState.ts, timerDrafts.ts"]
  ctx --> utils["utils/<br/>growthSmoothing, careInterpreter,<br/>alarmTrigger, ageCalculator, …"]
  utils --> data["data/<br/>WHO / fetal standards,<br/>milestones, formula sources"]
  cfg["appConfig.ts<br/>APP_CONFIG"] -.-> app & ctx & lib & utils & views
```

| Module | Responsibility | Key files |
| :--- | :--- | :--- |
| **Shell** | Mounts the app, password gate / email sign-in gate, active tab (persisted in `sessionStorage`), app-level modals, desktop `Navbar` and mobile `MobileTabBar`, the floating quick log (+) button, offline banner, undo toast. | `src/main.tsx`, `src/App.tsx`, `components/layout/*`, `components/auth/PasswordGate.tsx`, `components/auth/SignInGate.tsx`, `components/common/QuickLogButton.tsx` |
| **Views** | One component per tab: `dashboard` → `GrowthDashboardView` (baby profiles render `overview/BabyOverview`), `charts` → `GrowthTabView` (+ `views/growth/*`: log toggle, Now strip, Vaccines card), `routine` → `RoutineView` (+ `views/routine/*`: feed timer and dose fields, Activity card with Sleep / Bath / Activity sub tabs and unfinished drafts, Meals, Medicine and courses, Rhythms, Records), `breastfeeding` → `BreastfeedingView` (+ `views/nursing/*`: power pump, stash planner, batch bar, trend), `stages-milestones` → `StagesAndMilestonesView` (This stage, Milestones → `FetalHubView` or `MilestonesView`, Journal), `settings` → `SettingsAndProfilesView` (pages Family, Data and History → `HistoryLogsView`, Reports & backup, Reminders → `AlarmsSettingsTab`, Lullabies → `SongListSettingsTab`, Display & units, Privacy & lock; `views/settings/*`: account, automatic backup, site diagnostics and database check). | `components/views/*` |
| **Charts** | Hand-built SVG charts sized by `useChartContainerWidth` (ResizeObserver). No chart library. Routine Rhythms and Milk intake are sideways-scrolling day strips (`useTrendStrip`); chart tips (`ChartTip`) show who logged a point and open its record for editing (`RhythmEdit`). | `components/charts/*`, `hooks/useChartContainerWidth.ts`, `hooks/useTrendStrip.ts`, `utils/chartZoom.ts` |
| **Global store** | Single React context: loads the core tables, subscribes to Realtime, optimistic CRUD, per-profile config, theme scheduler, preferences cache, auto-refresh, song player state. | `context/AppContext.tsx` (~4.1k lines) |
| **Care table hooks** | Newer tables (`sleep`, `activities`, `meals`, `health`, `immunisations`) are loaded per screen through one generic table factory and hook, with Realtime. | `lib/extraCareTables.ts`, `hooks/useCareTable.ts` |
| **History window** | Busy tables load about the last 90 days at start (`APP_CONFIG.storage.historyWindow`); a screen that reads older rows calls `useHistoryNeed` and the rest loads on demand. | `lib/historyWindow.ts`, `hooks/useHistoryNeed.ts` |
| **Offline and safe saves** | New rows carry a `client_id`; saves made offline (or unanswered within 8 s) wait in a local queue and are re-sent without duplicates; last read answers are cached for offline use. | `lib/offlineQueue.ts`, `lib/clientId.ts`, `public/sw.js` |
| **Shared device state** | Running timers (sleep, bath, activity, feed, latch, pump) and the bottle plan are mirrored between devices through `active_timers` / `bottle_plans` (newest wins); each timer run keeps a draft in `timer_drafts` so it can be finished later. | `lib/sharedState.ts`, `hooks/useSharedStateSync.ts`, `lib/timerDrafts.ts`, `lib/*TimerStore.ts` |
| **Auth** | Site password checked by `/api/login` (token + family database session); optional email sign-in; session kept by supabase-js. | `lib/authSession.ts`, `lib/familySession.ts`, `utils/authConfig.ts`, `api/login.ts`, `api/_familySession.ts`, `api/_siteAuth.ts` |
| **Device scaling** | Detects device class and viewport, sets `--bae-device-scale` (multiplies the root font size) and `data-device` on `<html>`. | `utils/deviceScale.ts` |
| **PWA** | Install button, web manifest, icons, service worker, web push subscription. | `hooks/useInstallPrompt.ts`, `components/common/InstallAppButton.tsx`, `lib/pushClient.ts`, `public/` |
| **Data access** | Supabase client and table repositories: fetch, upsert, delete, Realtime channels, row ↔ domain mapping, schema-drift retries. | `lib/supabase.ts`, `lib/entriesStorage.ts`, `lib/careTablesStorage.ts`, `lib/extraCareTables.ts` |
| **Domain logic** | Pure functions: WHO LMS smoothing and velocity, milk targets, daily range, next-feed amount and time, tomorrow's milk plan and forecast, temperature/hydration interpretation, sleep type, alarm scheduling and Web Audio chimes, age maths, Gemini context building, backup export and import. | `utils/*`, `lib/feedingStage.ts`, `lib/medicineCourses.ts`, `lib/feedDoseLinks.ts`, `lib/diaperLinks.ts` |
| **Reference data** | Static datasets: WHO 2006 LMS tables, Singapore HPB growth charts and Child Health Booklet content, Singapore immunisation schedule, fetal (Hadlock) curves, CDC milestones, AAP/CDC/WHO stage guidance, stage expectations, formula sources, recipes, profile icon presets. | `data/*` |
| **Configuration** | `APP_CONFIG`: every default, threshold, table name, storage key and UI constant (sections include `ui`, `auth`, `photos`, `storage`, `calendar`, `sleep`, `timerDrafts`, `feedTimer`, `activities`, `medicine`, `immunisation`, `meals`, `feeding`, `breastfeeding`, `diaper`, `clinical`, `growthLogSliders`, `charts`, `ai`, `songs`, `alarms`). | `src/appConfig.ts` |
| **Types** | Domain contracts (`ChildProfile`, `GrowthRecord`, `RoutineRecord`, `SleepRecord`, `ActivityRecord`, `MealRecord`, `HealthRecord`, `ImmunisationRecord`, `BreastfeedingSession`, `MilkStashItem`, `AlarmRecord`, …). | `src/types/index.ts` |
| **Server API** | `POST /api/gemini` (chat/generation proxy, key rotation, model fallback); `POST /api/optimize-history` (two-step Optimise History plan and stream); `GET/POST /api/login` (site password, token, family session); `GET /api/diagnostics` (settings keys and services); `GET /api/health` (readiness, needs the site password); `/api/photos` (Journal photos); `/api/backups` and `/api/backup-run` (automatic backups); `/api/push-subscribe` and `/api/push-run` (web push). Helpers in `_`-prefixed files are not routes. | `api/*.ts` |
| **Tests** | Vitest unit tests for the pure logic (feed suggestion, milk plan and targets, timer drafts, shared state, offline ids, site auth, …), run in CI on every pull request. | `tests/*.test.ts`, `.github/workflows/ci.yml` |

**Target layering (owner's direction, partly implemented).** The owner's intended split is: `src/appConfig.ts` holds *all* app configuration (code defaults **and** the names of DB-stored config), and `src/data/` owns *all* data connections (cache + DB, including retrieving DB-stored config). Today the Supabase access code lives in `src/lib/` and `src/data/` holds static reference datasets. See ADR-007.

---

## 6. Runtime view

### 6.1 Startup and hydration

```mermaid
sequenceDiagram
  participant B as Browser
  participant G as PasswordGate / SignInGate
  participant L as /api/login
  participant C as AppContext
  participant S as Supabase
  B->>G: load SPA
  alt baepass_Key = 1 and no site token on this device
    G->>L: POST { password }
    L-->>G: token (30 days) + family database session
  else VITE_REQUIRE_SIGN_IN = 1
    G->>S: email + password (Supabase Auth)
  end
  G->>C: render AppProvider
  C->>C: read preferences cache (localStorage + cookie)
  C->>S: fetch entries + care tables (paged, 1000/page; busy tables: last 90 days)
  S-->>C: rows
  C->>C: map rows → domain objects, pick active profile
  C->>S: subscribe postgres_changes per table
  Note over C,S: refetch on focus / visibilitychange,<br/>throttled to 20 s (APP_CONFIG.storage.autoSyncThrottleMs)
```

### 6.2 Logging a record (optimistic write + realtime fan-out)

1. View calls an `AppContext` action (e.g. add routine record).
2. Context updates React state immediately (optimistic).
3. Storage module maps the domain object to DB columns and inserts with a fresh `client_id` (`on_conflict=client_id`, duplicates ignored). On `PGRST204`/`42703` (unknown column) it retries without the missing columns; on `22P02` it rounds values for integer columns.
4. If the device is offline, or the save gets no answer within 8 s, the row waits in the offline queue (`bae_offline_queue_v1`) and is re-sent later; the same `client_id` stops a double save.
5. Supabase broadcasts the change; every other open device merges it by ID.
6. On a refused save the context surfaces the error and the next sync reconciles state. Every update or delete is first copied to `backup.row_history` by a database trigger.

### 6.3 Ask Gemini / Import many logs / Optimise History

1. The modal builds its prompt from loaded records. Ask Gemini uses `utils/geminiContextBuilder.ts` (limits in `APP_CONFIG.ai.contextLimits`); Import many logs (`MassImportModal`) and Optimise History use their own prompts and settings in `APP_CONFIG.ai`.
2. `POST /api/gemini` with messages, optional system instruction, model and optional JSON response schema.
3. Server validates input, picks the key (`VITE_GEMINI_KEY_FREE` first; on 429/quota, `VITE_GEMINI_KEY` or `GEMINI_API_KEY`, with a cooldown on the free key), calls the requested allowlisted model (default from `GEMINI_MODEL`), and falls back to `gemini-3.1-flash-lite` if the model is unavailable.
4. Optimise History goes through `POST /api/optimize-history`: the server first plans which records to look at, then streams Gemini's proposed edits; the browser checks every edit (`lib/optimizeHistoryPlan.ts`) and the parent approves each one.
5. Import many logs and Optimise History save through `AppContext` actions, so the normal storage path and Realtime sync apply. Ask Gemini chats are saved to `ai_messages`.

### 6.4 Alarms

`AlarmModalManager` runs a background tick, evaluates due alarms with `utils/alarmTrigger.ts` (repeat rules, quiet hours, snooze), shows a ringing modal and plays a Web Audio–synthesised chime that does not interrupt the song player. Alarms persist in `public.alarms`; the ringing schedule (next trigger time per alarm) is kept only in `localStorage` (`baelove_scheduled_alarms_v1`), so each device computes its own (see `data-model.md` §4–§5).

**Web push (optional).** A device that turns on reminders while closed (Settings → Reminders) saves its push subscription through `/api/push-subscribe` into the server-only `push_subscriptions` table. Supabase `pg_cron` calls `/api/push-run` every minute (`supabase/push-schedule.sql`, secret `PUSH_CRON_SECRET`); it sends one push per newly due alarm to every saved device and stamps `alarms.push_sent_at` so it is not sent twice. `public/sw.js` shows the notification.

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
| `VITE_SUPABASE_URL` | `src/lib/supabase.ts`, `api/_push.ts` | **Public** (bundled) | Supabase project URL, normalised to its origin. |
| `VITE_SUPABASE_PUB_KEY` / `VITE_SUPABASE_ANON_KEY` | `src/lib/supabase.ts`, `api/_familySession.ts` | **Public** (bundled) | Publishable/anon key. Reaches no table on its own (§8.5). |
| `SUPABASE_SERVICE_ROLE_KEY` | `api/_push.ts` (photos, backups, push, family session) | Server only | Service role key. Without it the site-password path gets no database session. |
| `baepass_Key` | `vite.config.ts` → `__BAEPASS_KEY__` | **Public** (bundled) | `1` turns on the site password screen. |
| `bae_Key*` | `api/_siteAuth.ts` | Server only | Site passwords, checked by `/api/login`. `vite.config.ts` keeps them out of the bundle. |
| `VITE_REQUIRE_SIGN_IN` | `src/` | **Public** (bundled) | `1` shows the email sign-in screen. |
| `VITE_GEMINI_KEY_FREE`, `VITE_GEMINI_KEY`, `GEMINI_API_KEY` | `api/_geminiKeys.ts` | Server only *(despite the prefix)* | Gemini keys. |
| `GEMINI_MODEL` | `api/gemini.ts`, `api/health.ts` | Server only | Default model id. |
| `VITE_VAPID_PUBLIC_KEY` | `src/lib/pushClient.ts`, `api/_push.ts` | **Public** (bundled) | Web push public key. |
| `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `api/_push.ts` | Server only | Web push signing key and contact. |
| `PUSH_CRON_SECRET`, `PUSH_TIMEZONE` | `api/push-run.ts`, `api/backup-run.ts` | Server only | Scheduler secret; time zone for reminder times. |
| `APP_URL`, `DISABLE_HMR`, `PORT` | AI Studio / `server.ts` / `vite.config.ts` | Server/build | AI Studio runtime settings. |

Names with one-line notes are in `.env.example`; setup steps in `INSTALL-AND-USE.md` §3. `src/` reads env vars by name only (`AGENTS.md` rule 2), so Vite inlines only the public variables above. `/api/health` and `/api/diagnostics` require the site password token when a password is set.

Database changes are never deployed: the owner runs `supabase/schema.sql` (additive, idempotent) in the Supabase SQL Editor. CI (`.github/workflows/ci.yml`) runs type check, unit tests and build on every pull request.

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
  PROFILE ||--o{ SLEEP : "sleeps"
  PROFILE ||--o{ ACTIVITY : "bath & activities"
  PROFILE ||--o{ MEAL : "solids"
  PROFILE ||--o{ HEALTH : "medicine doses"
  HEALTH |o--o| ROUTINE : "feed_table / feed_id"
  ROUTINE |o--o| SLEEP : "linked_table / linked_id (diaper)"
  PROFILE ||--o{ IMMUNISATION : "vaccines"
  PROFILE ||--o{ MEDICINE_COURSE : "courses (entries)"
  PROFILE ||--o{ TIMER_DRAFT : "timer runs"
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
2. **Relational care tables** — `growth`, `routine`, `notes`, `nursing`, `songs`, `alarms`, `"appConfig"`, and since Dec 2026 `sleep`, `activities`, `meals`, `health`, `immunisations` and the shared-state tables `active_timers`, `timer_drafts`, `bottle_plans`, `ai_messages`. Typed columns, identity `bigint` ids. `profile_id` is **bigint** and holds the profile's numeric `entries.id` (bridged by `resolveNumericProfileId` in `careTablesStorage.ts`; reads accept several candidate ids via `getAllProfileNumericIds`). `"appConfig"` rows are **per profile** and discriminated by `remark`: `milk_formula_config`, `scoop_prep_row`, `growth_formula_config`, `alarm_settings`.
3. **Browser storage** — device preferences and caches in `localStorage` + cookie (`bae_preferences_v1`), running timers (mirrored to `active_timers`), the offline queue, the alarm ringing schedule (`baelove_scheduled_alarms_v1`), Apple Shortcut config, the site token and database session, and the active tab in `sessionStorage`. Only the kick counter while counting and the song sleep timer are memory-only.
4. **Server-only stores** — `push_subscriptions`, the recycle bin `backup.row_history`, and the private Storage buckets `photos` and `backups`.

All app tables have `replica identity full`, are in the `supabase_realtime` publication, and have an index on `profile_id` (busy tables also `(profile_id, date desc, time desc)`); logging tables have a unique `client_id`. The full column list is in `supabase/schema.sql`; naming quirks are in Appendix A. Proposed improvements (profiles table, splitting `"appConfig"`, typed tables for the stash and checkups, timestamps, indexes, constraints, DB homes for local data) are in `data-model.md` §5–§6.

### 8.3 Configuration model

| Layer | Where | Scope | Examples |
| :--- | :--- | :--- | :--- |
| Code defaults | `src/appConfig.ts` (`APP_CONFIG`) | All users | Thresholds, table names, chart spans, default formula 150–200 mL/kg/day. |
| DB-stored config, per profile | `public."appConfig"` | Shared across devices | Milk formula, scoop rows, growth smoothing (`growthSmooth`, `growthDays`, `velocityDays`), alarm preferences. |
| DB-stored config, app-wide | `setting:*` rows in `public.entries` | Shared across devices and profiles | Units, fetal/gestational/growth-standard formulas, active profile, nursing schedule & freshness rules, song player settings, alarm preferences (duplicate of the `"appConfig"` row), caregivers list. |
| Device preferences | `localStorage['bae_preferences_v1']` + cookie | One device | Units, theme preference, display zoom, auto-refresh, alarm/song caches. |
| Session | `sessionStorage` (`bae_active_tab_v1`, `bae_settings_subtab_v1`) | One tab | Active tab after auto-refresh. |
| Build/runtime env | Vercel env vars | Deployment | See §7. |

Rule: a component never hard-codes a threshold, default or table name; it reads `APP_CONFIG` or the active DB-stored config from `AppContext`.

### 8.4 Clinical analytics

- **Growth smoothing** (`utils/growthSmoothing.ts`): merges birth weight, checkups and daily weigh-ins; converts to WHO 2006 LMS z-scores; smooths with `moving_average`, `loess` (Cleveland 1979 tricube), `ewma`, or `none` over `growthDays`; converts back to kg. Velocity (g/day) over `velocityDays`.
- **Weight projection** (`InteractiveGrowthChart`): Cole (1995) conditional projection anchored on the smoothed weight, with empirical-Bayes shrinkage (`APP_CONFIG.clinical.weightProjection`).
- **Milk targets & rhythm** (`utils/careInterpreter.ts`, `utils/milkTargets.ts`, `utils/milkPlan.ts`, `utils/milkForecast.ts`): daily range = weight × `minMlPerKg..maxMlPerKg`, capped at 1200 mL (no floor), from day 6; feeds within 30 min (`feeding.sessionMergeGapMin`) merge into one session. The next-feed amount keeps each feed within about 20 % of the usual and leans toward the daily target (yesterday's over/under, the moving 24 hours, wet diapers, a recent stool); the next-feed time learns the baby's day shape and recent rhythm. Tomorrow's plan and forecast use the same calculation. A feed's duration only means how long it took, never breastfeeding. Each Milk intake pop-up has a How it works tab with the equations.
- **Other interpretation:** temperature bands (low < 36.0, normal ≤ 37.4, fever ≥ 38.0 °C), BMI, diaper hydration (≥ 6 wet/day), breast-milk freshness (CDC/AAP shelf lives, two selectable formulas), fetal biometry (Hadlock), ACOG count-to-10 kicks.

### 8.5 Security

| Control | Current state |
| :--- | :--- |
| Site access | Optional password screen (`baepass_Key=1`). The password is checked on the server (`/api/login`, with a slow-down on repeated failures); it is never in the bundle. Success gives a signed 30-day token (`bae_site_token_v1`) and a database session of the shared family user. Optional per-person email sign-in (`VITE_REQUIRE_SIGN_IN=1`). |
| Edit/delete confirmation | Edits use a checkbox confirmation (`EditAuthModal`); every record delete asks in the shared Confirm Record Deletion pop-up; profile deletion asks for the site password (checked by `/api/login`), or the word `DELETE` when no password is set. Accident prevention only. |
| Database | RLS on every table, policies for `authenticated` only (`sync_app_table_access()`); the public key alone reaches no table. Every signed-in session can read and change every row (one household). `push_subscriptions` and the `backup` schema have no browser access at all. |
| Data loss | `backup.row_history` keeps every row before an update or delete; weekly automatic backups in the private `backups` bucket; `client_id` stops duplicate saves. |
| Server secrets | Gemini keys, site passwords, service role key and push private key are only read in `api/`. |
| Input validation | Song URLs allowlisted; `/api/gemini` validates body shape and model allowlist. |
| HTTP headers | `vercel.json`: `X-Robots-Tag: noindex`, `nosniff`, `X-Frame-Options: DENY`, strict referrer policy. |

Remaining gaps are in §11.

### 8.6 Resilience and sync

- Optimistic UI; Realtime merge by id; refetch on focus/visibility (throttled 20 s); optional full page auto-refresh (default every 30 min, `APP_CONFIG.ui.autoRefresh`).
- Schema-drift tolerance in writes (see §6.2). Reads tolerate missing columns by mapping `null`.
- Offline queue: new rows logged without a connection (or with no answer within 8 s) are kept on the device and re-sent; `client_id` prevents duplicates. The service worker serves the app shell and the last read answers offline.
- Running timers survive a refresh and show on other devices (`active_timers`); each run keeps a draft in `timer_drafts`, so an interrupted log can be finished later.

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

**ADR-008 — Replace client-side password gate with Supabase Auth.** *Accepted, partly done (Dec 2026).*
Done: server-side site password (`/api/login`), a shared family Supabase Auth user for devices that pass it, optional per-person email sign-in, and RLS closed to the public key (signed-in sessions only). Still proposed: per-household RLS (a `household_id` column on every table and policies `using (household_id = auth.jwt() ...)`), only needed if more than one family uses one database.

**ADR-010 — Shared state and drafts in the database.** *Accepted (Dec 2026).*
Running timers, the bottle plan and Ask Gemini chats moved from device memory to `active_timers`, `bottle_plans` and `ai_messages`; every timer run keeps a draft in `timer_drafts`. Consequence: a timer survives a refresh and a partner's phone sees it; the device copy in `localStorage` stays as a cache and newest `updated_at` wins.

**ADR-009 — Evolve the data model additively toward typed, per-profile tables.** *Proposed (Dec 2026 audit; partly done: indexes, `client_id`, new care tables).*
The audit in `data-model.md` found duplicated settings, a hash-bridged profile id, a mixed-row `"appConfig"` table, and high-volume JSON in `entries`. Proposal: a `profiles` table with real foreign keys, `profile_settings` / `household_settings`, typed tables for the milk stash, checkups and milestones, `logged_at`/`updated_at` timestamps, composite indexes, value checks, and DB homes for running timers and the alarm schedule. Each step is additive (new tables/columns, app reads old and new for one release) and needs the owner's approval before `schema.sql` changes.

---

## 10. Quality requirements

| Scenario | Target |
| :--- | :--- |
| A caregiver logs a feed on phone A | Appears on phone B within ~2 s while both are open. |
| DB lacks a newly added column (schema not yet re-run) | Write still succeeds without that field; no crash. |
| Screen width 320 px to 1920 px, zoom 75–200 % | No horizontal page scroll; charts fit their card. |
| Type check, unit tests and build | Pass on every pull request (CI) and every commit to `main`. |
| Phone goes offline while logging | The log is kept and sent later, once. |
| Gemini free key rate-limited | Request transparently retried on the paid key. |

---

## 11. Risks and technical debt

| ID | Risk / debt | Impact | Status / mitigation |
| :--- | :--- | :--- | :--- |
| R1 | **Open RLS** (`anon` full CRUD on all tables). | Anyone with the site could read/alter/delete all family data. | Fixed (Dec 2026): tables closed to the public key, signed-in sessions only. Per-household isolation still open (ADR-008). |
| R2 | **`bae_Key*` passwords bundled client-side.** | Password screen was bypassable. | Fixed (Dec 2026): checked on the server by `/api/login`. |
| R3 | **Gemini keys in bundle** via `Object.entries(import.meta.env)`. | Key theft / quota abuse. | Fixed in PR #1 (merged). Rotate keys that were live before it. |
| R4 | `GET /api/health` makes a real Gemini call on every hit. | Anyone could burn quota. | Mitigated in PR #1: requires the site password. |
| R5 | **Unpaginated reads** capped at 1000 rows. | Rows beyond 1000 didn't load. | Fixed: all reads page through `APP_CONFIG.storage.pageSize`; busy tables load the last 90 days first (history window). |
| R6 | **`schema.sql` drift:** code used columns `schema.sql` did not create. DB default `default_alarm_volume` = 85 vs app default 80. | Fresh installs silently drop those fields (writes retry without them). | Fixed in PR #4; re-checked 2026-12-19: every column the app writes is in `schema.sql`, which also runs cleanly on an empty database. Site diagnostics shows any drift on the live DB. Default-volume mismatch (85 vs 80) still open. |
| R7 | Local-date bugs (UTC `toISOString` for "today"). | Entries dated a day off near midnight. | Fixed in PR #2 (merged). |
| R9 | **Data-structure debt:** two profile-id schemes bridged by hashes, `"appConfig"` mixes four row kinds, settings duplicated across `entries` / `"appConfig"` / `localStorage`, high-volume data (milk stash, checkups) as JSON in `entries`. | Harder queries and exports; duplicate config rows. | Proposals in `data-model.md` §5–§6 (ADR-009). Running timers are now persisted (ADR-010). |
| R8 | Alarms only fire with an open tab. | Missed reminders. | Mitigated (Dec 2026): optional web push while the app is closed (§6.4). iPhone needs the app on the Home Screen. |
| T1 | Few automated tests. | UI regressions caught only by manual checks. | Partly done: Vitest unit tests for the core logic in `tests/`, run in CI. No UI or end-to-end tests yet. |
| T2 | Unused code: `GrowthVelocityCard`, `MilestoneRadarProgress`, `useViewportArea`; unused deps `motion`, `autoprefixer`; half-wired handlers in `FetalHubView`, `MilestonesView`. | Noise for both AI editors. | Listed in PR #2; owner to decide. |
| T3 | Very large files: `BreastfeedingView.tsx` (~4.7k), `AppContext.tsx` (~4.1k), `careInterpreter.ts` (~3k), `careTablesStorage.ts` (~2.9k), `RoutineView.tsx` (~2.4k lines). | Hard to edit safely. | Split by domain when touched. |
| T4 | Product name mismatch: `metadata.json` (AI Studio) says "Sprout & Bloom" and `package.json` name is `react-example`; the app, `index.html` and the manifest say "BaeLove". | Minor confusion. | Owner to decide. |

---

## 12. Glossary

| Term | Meaning |
| :--- | :--- |
| Profile | A child (or pregnancy) being tracked. `fetal` or `baby`. |
| Graduate | Convert a fetal profile into a baby profile at birth, keeping prenatal history. |
| Caregiver | Person who logged a record (stored in the `name` column; default "Mum"). |
| EBM | Expressed breast milk (`routine."emb_mL"` — note the historical typo). |
| Stash | Stored expressed milk batches, with location history and freshness. |
| Timer draft | The record a running timer will become; kept in `timer_drafts` so it can be finished later ("Finish later", "Unfinished"). |
| Family session | The database sign-in of the shared family user, given by `/api/login` after the site password. |
| Feeding stage | Milk only, Milk and meals, or Meals only; decides what the Feed form and charts offer. |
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
| `nursing.*Min` | numbers | `smallint`: minutes rounded on write; exact seconds in `"durationSec"`, `"leftDurationSec"`, `"rightDurationSec"`. |
| `nursing.*Ml`, `routine."emb_mL"`, `"formula_mL"` | mL | `numeric(10,1)`: one decimal (Dec 2026). |
| `routine.linked_table` / `linked_id` | diaper link | A diaper logged with a sleep, bath or activity points to that row. |
| `health.feed_table` / `feed_id` | dose link | A medicine dose given with a feed points to that `routine` or `meals` row. |
| `*.client_id` | — | Random UUID per new row, unique; stops duplicate saves. Old rows are empty. |
| `songs."songURL"` | `songURL` | `text` (older DBs may have `json`; both read). |
| `"appConfig"` | — | Table name is camelCase and must be quoted. |
| `alarms.alarm_time` | `HH:MM` | Stored as `time` (`HH:MM:00`). |
