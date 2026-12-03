# Software & System Architecture — Sprout & Bloom (BaeLove Portal)

> **Document Scope**: Full technical architecture of **Sprout & Bloom — Fetal & Baby Growth Tracker** (`BaeLove Portal`), derived directly from the repository's 61+ source, schema, API, server, and configuration files.

---

## 1. System Overview & High-Level Topology

The application is a **full-stack TypeScript single-page application (SPA)** built with React 19, Vite 8, Tailwind CSS v4, and an Express 4 runtime server (`server.ts`). Caregiver data persists directly to **Supabase PostgreSQL** with real-time `postgres_changes` synchronization across devices, while **Google Gemini AI** capabilities are isolated behind a server-side Express/Vercel-compatible proxy (`/api/gemini`) with automatic free-to-paid API key failover.

```text
+-------------------------------------------------------------------------+
|                       Browser Client (React 19 SPA)                     |
|                                                                         |
|  PasswordGate (Cookie Auth) --> AppContext (Central State + Sync)       |
|       |                                                                 |
|       +--> Views: Overview | Growth | Routine | Stages/Milestones | Log |
|       +--> SVG Charts: WHO LMS + Cole Projection | Hadlock Fetal        |
|       |                Routine Milk, Diaper & Time-Interval Charts      |
|       +--> Engines: ageCalculator | growthStandards | fetalStandards    |
|       |             careInterpreter | chartZoom | geminiContextBuilder  |
|       +--> Modals: AskGemini | MassImport | OptimizeHistory | Reports   |
+-------------------+---------------------------------+-------------------+
                    | HTTPS (REST + Realtime WS)      | HTTPS (/api/*)
                    v                                 v
+-----------------------------------+   +---------------------------------+
|      Supabase (PostgreSQL)        |   |   Express Server (server.ts)    |
|  - public.entries (JSON envelope) |   |   - Port 3000 (15mb JSON limit) |
|  - public.growth  (daily vitals)  |   |   - Dev: Vite 8 middlewareMode  |
|  - public.routine (feed/diaper)   |   |   - Prod: static dist/ SPA      |
|  - public.notes   (ad hoc notes)  |   |   - /api/health -> api/health   |
|  - Realtime: supabase_realtime    |   |   - /api/gemini -> api/gemini   |
+-----------------------------------+   |   - Key Router: _geminiKeys.ts  |
                                        +----------------+----------------+
                                                         | @google/genai
                                                         v
                                        +---------------------------------+
                                        |        Google Gemini API        |
                                        | Keys: VITE_GEMINI_KEY_FREE (1st)|
                                        |    -> VITE_GEMINI_KEY (on limit)|
                                        | Primary: gemini-4-hydrogen      |
                                        | Fallback: gemini-3.1-flash-lite |
                                        +---------------------------------+
```

---

## 2. Technology Stack & Runtime Server

### 2.1 Core Dependencies (`package.json`)
| Layer | Technology / Version | Purpose |
| :--- | :--- | :--- |
| **UI Framework** | `react@19.0.1`, `react-dom@19.0.1` | Component architecture and hooks |
| **Language** | `typescript@7.0.2` | End-to-end static typing |
| **Bundler / Dev** | `vite@8.3.0`, `@vitejs/plugin-react` | Fast ESM dev server & production bundling |
| **Styling** | `tailwindcss@4`, `@tailwindcss/vite@4.3.3` | Utility-first CSS with class-based dark mode |
| **Backend Server** | `express@4`, `tsx` | Unified dev/prod HTTP server & `/api/*` routing |
| **Database & Sync** | `@supabase/supabase-js@2.119.2` | Postgres CRUD & WebSocket Realtime subscriptions |
| **AI SDK** | `@google/genai@3.6.1` | Server-side multimodal & structured JSON Gemini calls |
| **UI Utilities** | `lucide-react`, `motion`, `canvas-confetti` | Icons, transitions, celebratory feedback |

### 2.2 Express & Vite Server Architecture (`server.ts`, `vite.config.ts`)
- **Unified Entry Point**: Runs via `npm run dev` (`tsx server.ts`) in development and `npm start` (`node server.ts`) in production.
- **Port & Proxy Safety**:
  - Defaults to `PORT=3000` (accepts CLI `--port` / `--host` overrides).
  - Explicitly guards against `NGINX_PORT=8080` collisions so the Node app always binds cleanly to port `3000`.
  - Configures `express.json({ limit: '15mb' })` to support multimodal base64 image/PDF payloads sent to `/api/gemini`.
- **Non-Blocking Dev Boot**:
  - Calls `server.listen()` immediately before Vite finishes initializing so health checks respond without delay.
  - Non-API requests wait cleanly on a `viteReady` promise until `vite.middlewares` (`middlewareMode: true`) is mounted.
  - Respects `DISABLE_HMR=true` by disabling Vite HMR, WebSockets (`ws: false`), and file watching (`watch: null`).
- **Vercel-Compatible API Handlers**:
  - `/api/health` and `/api/gemini` lazily import `./api/health.ts` and `./api/gemini.ts`, adhering to portable `ApiRequest` / `ApiResponse` contracts so the same handlers work under Express or serverless deployment.
- **Production Serving**: Serves compiled assets from `dist/` with SPA fallback (`index.html`) for client routes.

---

## 3. Repository & Module Structure

```text
/
├── api/
│   ├── _geminiKeys.ts            # Free-first Gemini key router (VITE_GEMINI_KEY_FREE -> VITE_GEMINI_KEY cooldown failover)
│   ├── gemini.ts                 # Server-side Gemini proxy (dual-key + model fallback, multimodal, schema)
│   └── health.ts                 # Live Gemini connectivity, active key source, cooldown & latency probe
├── supabase/
│   └── schema.sql                # Idempotent Postgres DDL, indexes, replica identity, RLS, Realtime
├── src/
│   ├── App.tsx                   # Root shell, PasswordGate wrapper, global Enter-blur, tab routing
│   ├── main.tsx                  # React root mount
│   ├── index.css                 # Tailwind v4 import + dark variant + color-scheme rules
│   ├── types/
│   │   └── index.ts              # All domain & Supabase table TypeScript interfaces
│   ├── context/
│   │   └── AppContext.tsx        # Central state store, Supabase sync, graduation, JSON backup
│   ├── lib/
│   │   ├── supabase.ts           # Singleton Supabase client with URL normalization
│   │   ├── entriesStorage.ts     # Polymorphic `entries` CRUD + 52-bit ID hash + 428C9 fallback
│   │   └── careTablesStorage.ts  # Typed CRUD & Realtime for `growth`, `routine`, `notes`
│   ├── hooks/
│   │   └── useViewportArea.ts    # Responsive viewport area/size hook
│   ├── utils/
│   │   ├── ageCalculator.ts      # Timezone-independent UTC calendar age arithmetic & formatting
│   │   ├── authConfig.ts         # Build-injected passkey verification (`baepass_Key`, `bae_Key*`)
│   │   ├── careInterpreter.ts    # Milk Day 6+ targets, next-feed timing, occurrence diapers, intervals, box plots
│   │   ├── chartZoom.ts          # 200% auto-zoom range & nice 1-2-2.5-5 tick generation
│   │   ├── cookieUtils.ts        # 30-day `SameSite=Lax` cookie helpers
│   │   └── geminiContextBuilder.ts # Compact clinical system prompt serializer for AskGeminiModal
│   ├── data/
│   │   ├── fetalStandards.ts     # Hadlock weeks 12–40 curves, dynamic EFW equations, fruit guide
│   │   ├── formulaSources.ts     # Clinical citations & profile-scoped formula definitions
│   │   ├── growthStandards.ts    # WHO 2006 0–36m LMS tables (Weight/Length/HC/BMI), Z-score, normal CDF, units
│   │   ├── milestonesData.ts     # CDC/AAP 2–36m 4-domain milestones, tips, consult red flags
│   │   ├── recipeData.ts         # Curated infant and maternal-fetal recipes
│   │   └── stagesExpectationsData.ts # 52-week/0–36m baby & weeks 4–42 fetal stage guides
│   └── components/
│       ├── auth/                 # PasswordGate
│       ├── layout/               # Navbar, MobileTabBar
│       ├── common/               # DiaperLoadControl, FeedingMethodSelect, StoolSelect, RemarkTooltipCell
│       ├── charts/               # InteractiveGrowthChart, FetalBiometricsChart, GrowthSecondaryCharts,
│       │                         # RoutineTrendCharts, GrowthVelocityCard, MilestoneRadarProgress
│       ├── views/                # GrowthDashboardView, GrowthTabView, RoutineView, FetalHubView,
│       │                         # MilestonesView, StagesAndMilestonesView, StagesAndWishesView, HistoryLogsView
│       └── modals/               # 15 modals (AskGemini, MassImport, OptimizeHistory, FormulaSource,
│                                 # LogMeasurement, EditCareRecord, ExportReport, Profile, GraduateFetal,
│                                 # AttachedPrenatalHistory, CardDetailPopup, EditAuth, DeleteProfile,
│                                 # AddMilestone, AddLoveNote)
├── server.ts                     # Express + Vite middleware + /api/* router
├── vite.config.ts                # Vite 8 config, Tailwind plugin, build-time auth defines
├── index.html                    # HTML entry point & OG/Twitter metadata
├── metadata.json                 # App identity & capability metadata
├── .env.example                  # Required environment variable template
└── package.json                  # Scripts & dependency manifest
```

---

## 4. Data Architecture & Supabase Persistence

### 4.1 Database Schema (`supabase/schema.sql`)
All 4 tables enable Row Level Security (RLS), `replica identity full` (so `DELETE` events include complete row payloads), and membership in the `supabase_realtime` publication.

| Table | Primary Key | Profile Linkage | Columns & Purpose |
| :--- | :--- | :--- | :--- |
| **`public.entries`** | `id` (`bigint`) | `profile_id` (`text`) | Polymorphic JSON envelope storing `"profile name"`, `name` (loggedBy), `remark`, `payload` (`{ __entry_key, __entry_type, data }`), `created_at`, `updated_at`. |
| **`public.growth`** | `id` (`bigint`) | `profile_id` (`bigint`) | Daily weight (`daily_weight` real), length (`daily_length` real), `temperature` (real), `date`, `time`, `remark`, `name` (loggedBy). |
| **`public.routine`** | `id` (`bigint`) | `profile_id` (`bigint`) | Feeding & diaper events: `"emb_mL"` (int), `"formula_mL"` (int), `feed_duration_min` (int), `feeding_method` (text/varchar — read/written by `careTablesStorage.ts`; ensure column exists in Postgres if bootstrapped from `schema.sql`), `diaper` (varchar), `"diaper load"` (smallint), `stool` (varchar), `date`, `time`, `name`, `remark`. |
| **`public.notes`** | `id` (`bigint`) | `profile_id` (`bigint`) | Ad hoc caregiver notes: `notes` (text), `remark` (text), `name` (loggedBy), `created_at`. |

### 4.2 Polymorphic `entries` Envelope (`src/lib/entriesStorage.ts`)
`public.entries` stores 7 typed entity kinds inside `payload`:
- `profile` (`ChildProfile`)
- `baby_measurement` (`BabyMeasurement` — pediatric checkups)
- `fetal_measurement` (`FetalMeasurement` — ultrasound scans)
- `completed_milestone` (`CompletedMilestone`)
- `kick_session` (`KickSession`)
- `love_note` (`LoveNote`)
- `setting` (`units`, `formula_settings`, `active_profile`; `theme` key is declared in schema types for import compatibility)

**Deterministic 52-bit Keying & Identity Resilience**:
- Each entry's canonical key `${entry_type}:${itemId}` is deterministically hashed into a safe JavaScript 52-bit positive integer (`id`) for idempotent upserts.
- If the remote Postgres table defines `id` as `GENERATED ALWAYS AS IDENTITY` (raising Postgres error `428C9` on explicit ID insert), `entriesStorage.ts` automatically retries using key-lookup update/insert without passing `id`.

### 4.3 Profile ID Bridging & Care Table Resilience (`src/lib/careTablesStorage.ts`)
- **String ↔ BigInt Bridging**: String `ChildProfile.id` values map deterministically to `bigint` `profile_id` columns in `growth`, `routine`, and `notes` via `getProfileNumericId(profile.id)`. Matching helpers (`doesRecordMatchProfile`, `doesNoteMatchProfile`) support exact string matches, hashed numeric IDs, `profile-` prefix normalization, and legacy name-based fallback for pre-migration rows.
- **Write Resilience**:
  - Strictly normalizes `date` (`YYYY-MM-DD`) and `time` (`HH:MM`) before write.
  - Handles `23502` (`NOT NULL` constraint) responses by retrying with safe default placeholders when legacy column constraints differ.
  - Bulk inserts (`MassImportModal`) gracefully fall back to row-by-row insertion if a batch statement encounters a constraint violation, returning granular per-row outcomes.
- **URL Normalization (`src/lib/supabase.ts`)**: Sanitizes `VITE_SUPABASE_URL` (trimming trailing slashes/paths) to prevent PostgREST `PGRST125` errors.

### 4.4 Real-Time Multi-Device Sync
`AppContext` subscribes to Supabase Realtime channels (`postgres_changes` for `INSERT`, `UPDATE`, `DELETE`) across all 4 tables (`entries`, `growth`, `routine`, `notes`), merging live updates into React state automatically alongside a manual Navbar refresh trigger.

### 4.5 Current Persistence Boundaries & Unlinked State
The application intentionally uses no `localStorage` or `sessionStorage` (only the `bae_site_authenticated` session cookie). Certain UI parameters and transient records remain client-memory only until dedicated schema tables/columns are wired:
- **Routine Milk Formula Parameters (`RoutineView.tsx`)**: User-editable `minMlPerKg` (`150`), `maxMlPerKg` (`200`), `feedsPerDay` (`6`), and `targetRangePct` (`80%`) currently live in component-local React state rather than Supabase.
- **Manual Theme Override (`AppContext.tsx`)**: Toggling light/dark mode updates live session state (`isThemeOverridden`) without writing/hydrating a `setting:theme` row in `entries`.
- **Ask Gemini Chat History (`AskGeminiModal.tsx`)**: Multi-turn Q&A transcripts are kept in modal state only.
- **In-Progress Kick Counter & Chart/Sandbox State**: Mid-session kick counts, formula sandbox inputs, and chart granularity/span toggles reset on reload.
- **Table & Lifecycle Sync Caveats**: `public.routine.feeding_method` is written by app code but not yet declared in `supabase/schema.sql`; `public.growth` has no `head_circumference` column; `deleteProfile()` cleans `entries` without cascading to `growth`/`routine`/`notes`; and `importDataJSON()` restores `entries` without re-importing `growth`/`routine`/`notes` or `formulaSettings`.

---

## 5. State Management & Core Workflows (`src/context/AppContext.tsx`)

`AppContext` serves as the single client-side orchestrator exposing profiles, measurements, care records, notes, theme/unit/formula settings, and mutations:

1. **Hydration & Bootstrap**: Loads `entries`, `growth`, `routine`, and `notes` concurrently from Supabase, reconstructs typed collections from `entries.payload`, restores persisted settings (`units`, `formulaSettings`, `theme`, `activeProfileId`), and falls back cleanly if a fresh database is empty.
2. **Fetus → Baby Graduation Transaction (`progressFetusToBaby`)**:
   - Creates a new `baby` `ChildProfile` populated with birth date, birth weight/length/HC, and an immutable `PrenatalSnapshot` (scan count, kick count, last GA, last EFW).
   - Links the new baby profile via `attachedFetalProfileId` and marks the original pregnancy profile with `attachedToBabyId`, `isArchivedFetus: true`, and `graduatedAt`.
   - Automatically logs the Day 0 birth measurement so WHO charts begin at birth while preserving all historical prenatal scans, kick sessions, and love notes under the linked archive.
3. **Cascading Birth-Date Age Recalculation**: Updating a baby profile's `dateOfEvent` (birth date) automatically recalculates `ageInDays`, `ageInWeeks`, and `ageInMonths` across associated `BabyMeasurement` records via `computeExactAgeFromBirth`.
4. **JSON Backup & Restore**: Supports full client-side export of all profiles, measurements, milestones, kicks, love notes, and care tables to JSON, and structured import/restore back into Supabase.

---

## 6. Clinical, Mathematical & Analytical Engines

### 6.1 UTC Calendar Age Engine (`src/utils/ageCalculator.ts`)
- Performs all date diffs in UTC midnight timestamps (`parseCalendarDateUTC`) to avoid Daylight Saving Time or local timezone off-by-one errors.
- Constants: `DAYS_PER_WEEK = 7`, `DAYS_PER_MONTH = 30.4375`, `WEEKS_PER_MONTH = 30.4375 / 7`.
- Exposes `selectAutoAgeUnit` to automatically choose `days`, `weeks`, or `months` for growth chart X-axes based on the child's age span.

### 6.2 WHO 2006 Child Growth Standards & Cole (1995) Weight Projection (`src/data/growthStandards.ts`, `InteractiveGrowthChart.tsx`, `GrowthSecondaryCharts.tsx`)
- Embeds WHO 2006 0–36 month reference tables (`WHOMetricType = MetricType | 'bmi'`) for boys and girls across **Weight (kg)**, **Length/Height (cm)**, **Head Circumference (cm)**, and **BMI-for-age (kg/m²)** (`WHO_BOYS_BMI`, `WHO_GIRLS_BMI`) with LMS (`L`, `M`, `S`) parameters and `p3`, `p15`, `p50`, `p85`, `p97` curves.
- Linearly interpolates `L`, `M`, `S` between monthly grid points for exact continuous age lookup.
- Computes Box-Cox Z-score:
  - $Z = \frac{(X / M)^L - 1}{L \cdot S}$ when $L \neq 0$, or $Z = \frac{\ln(X / M)}{S}$ when $L = 0$.
- Converts Z-score to exact percentile ($0.1\%$–$99.9\%$) using the Abramowitz & Stegun normal CDF approximation.
- **Secondary Compact Growth Charts (`GrowthSecondaryCharts.tsx`)**: Renders four compact pure-SVG trend cards (**Length**, **Cranial**, **BMI**, and **Temperature**) in a responsive 2×2 grid below the primary chart. `MiniBmiCard` pairs same-day weight & length entries (falling back to nearest length within ±14 days when weight is logged independently, plus birth weight/length enrichment) and evaluates WHO BMI-for-age percentiles via `calculatePercentile(..., 'bmi', gender)`.
- **Literature-Based Weight Projection & $\pm 1\text{ SE}$ Envelope (`InteractiveGrowthChart.tsx`)**:
  - Replaces linear extrapolation with the **Cole (1995) / Argyle (2003) Conditional WHO LMS Growth Model** (*Arch Dis Child* 1995;73(1):8–16) using the empirical log-age autocorrelation kernel:
    $$r(t_1, t_2) = \left(\frac{t_1 + t_0}{t_2 + t_0}\right)^k \quad (t_0 = 1.0\text{ mo},\; k = 0.42)$$
  - Groups same-day weights into 0.25-day buckets, estimates the child's individual tracking channel $z_{\text{channel}}$ via Empirical Bayes shrinkage weighted by $r(t_i, t_{\text{last}})$, and evaluates conditional expectation $\hat{z}(t_2 \mid t_1) = z_{\text{channel}} + r(t_1, t_2)(z_1 - z_{\text{channel}})$ with conditional standard error $\text{SE}_z = \sqrt{1 - r(t_1, t_2)^2}$, mapped back to kg via the WHO LMS inverse transform over a 3-week to 6-month forward horizon.

### 6.3 Fetal Biometrics & Dynamic EFW Engine (`src/data/fetalStandards.ts`, `src/data/formulaSources.ts`)
- Embeds Hadlock reference bands (`p5`, `p50`, `p95`) for Weeks 12–40 covering `EFW`, `BPD`, `HC`, `AC`, and `FL`.
- Supports 5 selectable EFW equations (with automatic Hadlock 2 fallback when partial biometrics are supplied):
  1. **Hadlock IV (1985)** — BPD, HC, AC, FL (clinical gold standard default)
  2. **Hadlock III (1984)** — HC, AC, FL
  3. **Shepard (1982)** — BPD, AC
  4. **INTERGROWTH-21st (2014)** — HC, AC
  5. **Custom Formula** — User-parameterized polynomial (`baseIntercept`, `acCoeff`, `flCoeff`, `hcCoeff`, `bpdCoeff`, `acFlInteractionCoeff`)
- Supports 3 gestational age methods: **Naegele's Rule (`280 days`)**, **Mittendorf (`288 days`)**, and **Custom Cycle Length**.
- `formulaSources.ts` scopes displayed equations by profile type so fetal EFW/GA equations appear exclusively in `fetal` profiles and WHO/feeding standards appear exclusively in `baby` profiles.

### 6.4 Care & Routine Interpreter (`src/utils/careInterpreter.ts`)
- **Unified Growth Merging (`mergeProfileGrowthMeasurements`)**: Combines `BabyMeasurement` pediatric checkups (`entries`) with `GrowthRecord` daily weight/length logs (`growth`), includes profile birth weight/length/head-circumference fallbacks when no checkups exist, deduplicates matching date/value pairs, and recalculates exact UTC ages so primary and secondary WHO charts stay synced to the latest logged date.
- **Weight-Based Milk Intake Target**:
  - Formula: `150–200 mL/kg/day` clinical band; default target positioned at `80%` along the band (`190 mL/kg/day`) divided by `DEFAULT_MILK_FORMULA.feedsPerDay = 6` (user-adjustable in `RoutineView`).
  - **Day 6 Eligibility Gate**: `MIN_MILK_TARGET_AGE_DAYS = 6` (`isMilkTargetEligibleOnDate`). Returns ineligible for Days 0–5 so newborn colostrum/transitional days are never benchmarked against full-volume targets.
  - **Daily Weight Interpolation (`buildDailyWeightResolver`)**: Resolves historical weight for any date by linearly interpolating between the nearest preceding and succeeding weight entries (or falling back to birth weight).
- **Next Feed Timing & Last Diaper Summary (`computeNextFeedRecommendation`, `RoutineView.tsx`)**:
  - Clusters split/top-up feeds within `45 min` into feeding sessions and extracts valid inter-feed intervals (`45m–10h`) over the recent 14-day window (up to 30 intervals).
  - Computes observed feeding rhythm (preferring same time-of-day $\pm 3\text{h}$ median blended 75/25 with overall median) and blends it with the configured feed-count cadence (`24h / feedsPerDay`).
  - Adjusts the recommended next feed interval by pacing today's remaining daily milk target gap (`dailyTargetMl - todayTotalMl`) and remaining feed count (`feedsPerDay - todayFeedCount`) against remaining day duration, plus last-feed volume deviation vs. per-feed target; exposes full **Last Feed** metadata (time, elapsed duration, volume, feed duration) paired in `RoutineView` with **Last Diaper** change metadata (timestamp, elapsed time ago, diaper type, load, and stool code).
- **Occurrence-Based Diaper & Hydration Benchmark**:
  - Counts each diaper record strictly as **1 occurrence** (ignoring `x1`/`x2`/`x3` load multipliers in output totals so chart bars reflect change frequency).
  - Aggregates daily wet output as **`wet + mixed`** and evaluates against the **`>= 6/day`** newborn/infant hydration threshold.
- **Time Interval Analytics (`buildDailyRoutineIntervalSummary`, `buildDailyRoutineIntervalSeries`, `buildWeeklyRoutineIntervalBoxPlots`, `buildMonthlyRoutineIntervalBoxPlots`)**:
  - Extracts consecutive inter-feed intervals (45-min clustering, `45m–18h` valid window) and inter-diaper intervals (`>=5m` de-duplication, up to `24h` window) bucketed by completion date, computing box-plot quantiles across Daily, Weekly, and Monthly granularities.
- **Statistical Aggregation**: Computes Daily totals (including ordered per-feed entries for bar dividers), Weekly/Monthly **box-plot quantiles (`min`, `Q1`, `median`, `Q3`, `max`, `mean`)**, feeding volume splits (`EBM` vs `Formula`), and `(date, time)` duplicate conflict detection.

### 6.5 Chart Scaling, Auto-Zoom & Gesture Zoom (`src/utils/chartZoom.ts`, `InteractiveGrowthChart.tsx`, `RoutineTrendCharts.tsx`)
- `computeAutoZoomRange`: Calculates a tight 200%-focused X/Y viewport around logged data plus adjacent reference curves (used across both primary and secondary growth charts).
- `computeNiceAxisScale` & `buildNiceTicksWithStep`: Produces clean `1 / 2 / 2.5 / 5 × 10^n` tick intervals directly in the active display unit (`metric` or `imperial`) so labels never show awkward decimal conversion artifacts; also powers the dynamically auto-zooming pinned Y-axis on `RoutineIntervalTrendChart`.
- **Interactive Pinch-to-Zoom & Trackpad Zoom**: `InteractiveGrowthChart` binds native non-passive `touchstart`/`touchmove` (2-finger pinch + pan anchored at midpoint) and `Ctrl+wheel` handlers to dynamically adjust `customXRange` between a 2-day minimum span and the 36-month domain.

---

## 7. AI Integration Architecture

### 7.1 Server-Side Proxy & Free-First Key Failover (`api/_geminiKeys.ts`, `api/gemini.ts`, `api/health.ts`)
- **Strict Key Isolation**: Reads `VITE_GEMINI_KEY_FREE`, `VITE_GEMINI_KEY`, and `GEMINI_API_KEY` solely on the server; API keys are never exposed in client bundles or UI inputs.
- **Free-First Dual-Key Auto-Toggle (`executeWithGeminiKeyFallback`)**:
  - Strict key priority: **`VITE_GEMINI_KEY_FREE`** (always preferred first) → **`VITE_GEMINI_KEY`** (fallback when free key reaches rate/quota limit) → **`GEMINI_API_KEY`** (secondary backup if `VITE_GEMINI_KEY` is absent).
  - **Limit Detection & Fail-Fast Failover (`isGeminiLimitError`)**: Detects HTTP `429`, `RESOURCE_EXHAUSTED`, quota/rate-limit, `requestsPerDay`/`requestsPerMinute`, and `free_tier` errors. When a paid fallback key is configured, `generateWithRetry` fails fast on limit errors and immediately switches to `VITE_GEMINI_KEY`.
  - **Adaptive Cooldown & Automatic Recovery**: Places `VITE_GEMINI_KEY_FREE` in temporary cooldown (`15s–5m` parsed from Google's `retryDelay` hint, `60s` default RPM cooldown, or `10m` for daily quota exhaustion), routing traffic to `VITE_GEMINI_KEY` until the cooldown expires, then automatically probing `VITE_GEMINI_KEY_FREE` again.
- **Model Resilience & Fallback**:
  - Primary model: `gemini-4-hydrogen` (overrideable via `GEMINI_MODEL`).
  - Automatic retry & fallback to `gemini-3.1-flash-lite` on `503`, `404`, or `UNAVAILABLE` upstream errors.
- **Supported Capabilities**:
  - Single-turn `prompt`, multi-turn `messages`, raw `parts`, `systemInstruction`, `thinkingLevel` (`LOW` | `MEDIUM` | `HIGH`).
  - Up to **12 binary attachments** (`image/*`, `application/pdf`, `text/plain`, `text/csv`, `audio/*`).
  - Strict structured output via `responseMimeType: "application/json"` + `responseSchema`.
- **Health Check (`/api/health.ts`)**: Executes a lightweight probe through the same free-first key router and returns `status`, `keySource`, `usedFallback`, `configuredKeys`, `freeKeyCooldownRemainingSec`, `model`, and `latencyMs`.

### 7.2 Client AI Workflows
| Module | Purpose | Pattern |
| :--- | :--- | :--- |
| **`geminiContextBuilder.ts`** | Builds bounded clinical context for Q&A | Serializes active profile, exact age, latest WHO percentiles, up to 40 growth rows, 25 checkups/ultrasounds, 60 routine rows, daily milk/hydration totals (`wet + mixed`, Day 6+ targets), and 10 recent notes. |
| **`AskGeminiModal.tsx`** | Multi-turn pediatric/prenatal Q&A | Sends conversation history + `systemInstruction` to `/api/gemini`; renders Markdown safely as React elements (no `dangerouslySetInnerHTML`). |
| **`MassImportModal.tsx`** | Multimodal log extraction | Accepts text tables, camera captures, images, or PDFs/CSVs; requests strict JSON via `MASS_IMPORT_ROUTINE_ITEM_SCHEMA` / `MASS_IMPORT_GROWTH_ITEM_SCHEMA`; flags duplicates against live DB rows before bulk insert. |
| **`OptimizeHistoryModal.tsx`** | Automated data cleanup | Sends batches of 45 rows with `OPTIMIZE_RESPONSE_SCHEMA` to parse structured values trapped in `remark` fields; previews per-field diffs and requires `EditAuthModal` authorization before updating Supabase. |

---

## 8. Security, Authentication & Privacy Model

1. **Optional Portal Passkey Gate (`src/utils/authConfig.ts`, `PasswordGate.tsx`)**:
   - Controlled via environment variable `baepass_Key=1` and one or more `bae_Key*` passkeys injected at build time via Vite `define` (`__BAEPASS_KEY__`, `__BAE_KEYS__`).
   - Verified passkeys set a 30-day `SameSite=Lax` browser cookie (`bae_site_authenticated`) via `cookieUtils.ts`.
   - Navbar exposes an instant **Lock Portal** action to clear the session cookie.
2. **Mutation Safeguards**:
   - **Record Edits & AI Optimization Writes**: Gated behind `EditAuthModal` (`verifyEditPassword`).
   - **Profile Deletion**: Gated behind a 3-step confirmation in `DeleteProfileModal` (passkey verification + exact profile name or `"DELETE"` match + explicit confirmation checkbox).
3. **XSS & Injection Safety**:
   - All Supabase writes use parameterized `@supabase/supabase-js` query builders.
   - AI Markdown output in `AskGeminiModal` is tokenized into React nodes rather than raw HTML.
4. **Operational Security Note**:
   - `supabase/schema.sql` ships with permissive RLS policies (`using (true)`) tailored for single-family passkey-gated deployments; multi-tenant deployments should tighten RLS policies to match authenticated user claims.

---

## 9. Environment Variables & Build/Deploy Pipeline

### 9.1 Environment Variables (`.env.example`)
| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client | Supabase project URL (normalized by `src/lib/supabase.ts`) |
| `VITE_SUPABASE_PUB_KEY` | Client | Supabase publishable key (optional alternative to anon key) |
| `VITE_SUPABASE_ANON_KEY` | Client | Supabase public anonymous key |
| `VITE_GEMINI_KEY_FREE` | Server (`/api/gemini`, `/api/health`) | Primary free-tier Google Gemini API key (always tried first) |
| `VITE_GEMINI_KEY` / `GEMINI_API_KEY` | Server (`/api/gemini`, `/api/health`) | Fallback Google Gemini API key (used automatically when free key hits limit) |
| `baepass_Key` | Build (`vite.config.ts`) | Set to `1` to enforce the `PasswordGate` portal lock |
| `bae_Key` / `bae_Key*` | Build (`vite.config.ts`) | Allowed portal & edit passkeys |
| `PORT` | Server (`server.ts`) | HTTP listen port (defaults to `3000`) |
| `DISABLE_HMR` | Server (`server.ts`) | Set to `true` in proxied/iframe environments to disable Vite HMR/WS |

### 9.2 NPM Scripts (`package.json`)
- `npm run dev` — Starts `tsx server.ts` (Express + Vite middleware on port `3000`).
- `npm run build` — Compiles the production Vite SPA bundle to `dist/`.
- `npm start` — Runs `node server.ts` serving static `dist/` and `/api/*` endpoints.
- `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`) across the project.

---

## 10. Next To-Do: Database Persistence & Schema Roadmap

> **Audit Purpose**: Catalogs every user input, editable formula parameter, preference, and lifecycle gap currently **not linked** (or only partially linked) to Supabase, along with recommended tables and columns to create next.

### 10.1 Unlinked User Inputs & Editable Formula Parameters (In-Memory Only)
| Priority | Feature / Parameter | Source File(s) | Current State / Fields | Impact |
| :--- | :--- | :--- | :--- | :--- |
| **P1 (High)** | **Routine Milk Intake Formula** | `src/components/views/RoutineView.tsx` (lines 115–123, 287–321), `GrowthDashboardView.tsx` (line 365), `FormulaSourceModal.tsx` (lines 198–215) | Local `useState`: `minRateInput` (`minMlPerKg`, default `150`), `maxRateInput` (`maxMlPerKg`, default `200`), `feedsPerDayInput` (`feedsPerDay`, default `6`), `targetPctInput` (`targetRangePct`, default `80%`) | Lost on reload/tab switch; `GrowthDashboardView` and `FormulaSourceModal` fall back to hardcoded `DEFAULT_MILK_FORMULA`. |
| **P1 (High)** | **Manual Theme Override** | `src/context/AppContext.tsx` (lines 266–268, 590–598), `src/lib/entriesStorage.ts` | `themeOverride` (`'light' \| 'dark' \| null`) in React state only; `setTheme()` never upserts `setting:theme` and `hydrateFromSupabase()` never reads it | Reverts to clock-based auto theme on every refresh. |
| **P2 (Med)** | **Ask Gemini Chat History** | `src/components/modals/AskGeminiModal.tsx` (lines 20–24, 144) | Local `useState<ChatMessage[]>([])` (`id`, `role`, `text`, `timestamp`, plus modal `focus: 'growth' \| 'routine'`) | Conversation wiped on page reload or unmount. |
| **P2 (Med)** | **In-Progress Kick Session & `kickNotes`** | `src/components/views/FetalHubView.tsx` (lines 71–74, 106–130) | Local `isCounting`, `kickCount`, `elapsedSeconds`, `kickNotes` (only saved to `entries` once `kickCount === 10`; no UI input bound to `kickNotes`) | Refreshing mid-session loses partial kick progress; `kickNotes` always saves default text. |
| **P3 (Low)** | **Chart View & Filter Preferences** | `RoutineTrendCharts.tsx`, `InteractiveGrowthChart.tsx`, `StagesAndWishesView.tsx` | Granularity (`daily/weekly/monthly`), spans (`7D/14D/30D/All`, `4W/8W/12W/All`, `3M/6M/12M/All`), interval toggles (`showFeeds`, `showDiapers`), growth `metric`/`zoomMode`/`timeScaleMode`/`showBands`/`showProjection`, `babyTrackingMode` | Resets to defaults on reload. |
| **P3 (Low)** | **Formula Sandbox Inputs** | `src/components/modals/FormulaSourceModal.tsx` (lines 76–88) | Fetal: `sandboxBpd`, `sandboxHc`, `sandboxAc`, `sandboxFl`; Baby: `babySandboxAgeMonths`, `babySandboxGender`, `babySandboxWeightKg`, `babySandboxLengthCm`, `babySandboxHcCm` | Scratchpad values reset when modal/page reloads (optional to persist). |

### 10.2 Missing Columns, Dropped Fields & Sync Gaps in Existing Tables
1. **`public.routine.feeding_method` missing from `supabase/schema.sql`**:
   - Actively read/written by `src/lib/careTablesStorage.ts` (`'bottle' | 'latch' | 'cup' | 'stringe'`), `RoutineView`, `EditCareRecordModal`, `MassImportModal`, and `OptimizeHistoryModal`, but absent from `schema.sql`. Needs `alter table public.routine add column if not exists feeding_method varchar;`.
2. **`public.growth` lacks `head_circumference` & `LogMeasurementModal` temperature/edit sync gap**:
   - `BabyMeasurement` (`entries`) has no `temperature` field; `LogMeasurementModal.tsx` (lines 107, 280–295) only writes `temperature` to `public.growth` on **create** and resets/ignores `temperatureInput` on **edit**.
   - Editing a `BabyMeasurement` does not update its mirrored row in `public.growth` (and vice versa).
   - `public.growth` has no `head_circumference` column, so HC entered in checkups only exists in `entries` JSON and cannot be logged in `GrowthTabView`.
3. **Global-only `formula_settings` & `FormulaSourceModal` hydration sync**:
   - Fetal EFW (`hadlock4/hadlock3/shepard/intergrowth21/custom`), `gestationalMethod`, `customGestationalDays`, `growthStandard`, and `customFormula` coefficients are currently saved as a single global JSON row (`setting:formula_settings`, `profile_id = ''`) rather than per-profile structured columns.
   - `FormulaSourceModal` local inputs (lines 57–73) initialize once on mount and do not re-sync via `useEffect` after async Supabase hydration.
4. **Cascading Delete & JSON Backup Gaps (`src/context/AppContext.tsx`)**:
   - `deleteProfile(id)` calls `deleteEntriesByProfileId(id)` but leaves orphaned rows in `public.growth`, `public.routine`, and `public.notes`.
   - `exportDataJSON()` exports `growthRecords`, `routineRecords`, and `noteRecords`, but `importDataJSON()` ignores them (only restores `entries`) and omits `formulaSettings` from both export and import.

### 10.3 Hardcoded Clinical & Statistical Parameters (Optional Configurable Columns)
Currently hardcoded constants that can be promoted to user-editable DB parameters if desired:
- `MIN_MILK_TARGET_AGE_DAYS = 6` (`src/utils/careInterpreter.ts:423`) — age day when milk targets activate.
- `COLE_LOG_AGE_OFFSET_MONTHS = 1.0` & `COLE_AUTOCORR_DECAY_K = 0.42` (`src/components/charts/InteractiveGrowthChart.tsx:94–95`) — Cole (1995) weight projection kernel.
- Pediatric temperature bands (`<36.0` low, `36.0–37.4` normal, `37.5–37.9` elevated, `>=38.0` fever) (`careInterpreter.ts`).
- Diaper hydration benchmark (`>= 6` wet+mixed/day) (`careInterpreter.ts`, `RoutineTrendCharts.tsx`).
- `growthStandard` (`'who' | 'cdc'`) — already typed in `FormulaSettings`, not yet exposed in UI.

### 10.4 Recommended Supabase Tables & Columns to Create
1. **Alter existing tables**:
   - `public.routine`: add `feeding_method varchar`
   - `public.growth` *(optional parity)*: add `head_circumference real` (cm)
2. **New table `public.formula_configs`** *(per-profile editable formula values & clinical parameters)*:
   - `id bigint generated by default as identity primary key`
   - `profile_id bigint unique` *(nullable for global fallback)*
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
   - **Milk Intake Formula**: `milk_min_ml_per_kg real not null default 150`, `milk_max_ml_per_kg real not null default 200`, `milk_feeds_per_day real not null default 6`, `milk_target_range_pct real not null default 80`, `milk_min_age_days smallint not null default 6`
   - **Fetal & Growth Formulas**: `growth_standard varchar not null default 'who'`, `fetal_efw_formula varchar not null default 'hadlock4'`, `gestational_method varchar not null default 'naegele'`, `custom_gestational_days smallint not null default 280`, `custom_formula_name text default 'Custom Clinic Fit'`, `custom_formula_description text default 'Custom polynomial fit for EFW'`, `custom_base_intercept double precision default 1.35`, `custom_ac_coeff double precision default 0.042`, `custom_fl_coeff double precision default 0.174`, `custom_hc_coeff double precision default 0.006`, `custom_bpd_coeff double precision default 0.0006`, `custom_ac_fl_coeff double precision default -0.0038`
   - **Optional Clinical & Projection Thresholds**: `cole_log_age_offset_months real default 1.0`, `cole_autocorr_decay_k real default 0.42`, `temp_low_c real default 36.0`, `temp_elevated_c real default 37.5`, `temp_fever_c real default 38.0`, `diaper_daily_benchmark smallint default 6`
3. **New table `public.user_preferences`** *(UI/app preferences)*:
   - `id bigint generated by default as identity primary key`
   - `profile_id bigint` *(nullable for app-wide)*
   - `theme_override varchar` (`'light' | 'dark' | null`), `unit_system varchar not null default 'metric'`, `active_profile_id text`
   - `routine_chart_granularity varchar default 'daily'`, `routine_chart_span varchar default '7'`, `interval_show_feeds boolean default true`, `interval_show_diapers boolean default true`, `growth_chart_metric varchar default 'weight'`, `growth_chart_zoom varchar default 'auto'`, `baby_stage_mode varchar default 'weeks'`
   - `updated_at timestamptz not null default now()`
4. **New table `public.gemini_chats`** *(persistent Ask Gemini transcripts)*:
   - `id bigint generated by default as identity primary key`, `created_at timestamptz not null default now()`, `profile_id bigint`, `session_id text not null`, `focus varchar not null` (`'growth' | 'routine'`), `role varchar not null` (`'user' | 'model'`), `content text not null`
5. **Optional table `public.kick_sessions`** *(if moving kick tracking out of `entries` JSON to support draft/in-progress sessions & notes)*:
   - `id bigint generated by default as identity primary key`, `created_at timestamptz not null default now()`, `profile_id bigint`, `date date`, `start_time time`, `duration_seconds integer`, `kicks_count smallint`, `target_reached boolean default false`, `status varchar not null default 'completed'` (`'in_progress' | 'completed'`), `notes text`, `logged_by varchar`

