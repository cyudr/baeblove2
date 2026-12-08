# BaeLove — System & Data Architecture

## 1. High-Level System Topology

BaeLove is a **TypeScript React SPA** powered by **Vite 6** and **Tailwind CSS v4**, served by a lightweight **Express (`server.ts`)** backend that hosts the production static bundle and proxies server-side **Google Gemini AI** requests (`/api/gemini`, `/api/health`) without exposing API secrets to the browser. All clinical and daily care data persists directly in **Supabase Postgres** with live **Supabase Realtime (`postgres_changes`)** multi-device synchronization, while device-specific display zoom and password-gate sessions are stored in browser cache (`localStorage`) and cookies.

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                         Client SPA (React 19 + Vite)                         │
│                                                                              │
│  ┌──────────────────────┐   ┌─────────────────────────────────────────────┐  │
│  │  src/appConfig.ts    │◄──┤ Views: Overview · Growth · Routine ·        │  │
│  │  Single Source of    │   │ Nursing · Milestones · Settings Hub         │  │
│  │  Truth (APP_CONFIG)  │   └──────────────────────┬──────────────────────┘  │
│  └──────────┬───────────┘                          │                         │
│             │               ┌──────────────────────▼──────────────────────┐  │
│             └──────────────►│          AppContext (Global Store)          │  │
│                             │  • Optimistic State + Realtime Listeners    │  │
│                             │  • Preferences Cache (localStorage + Cookie)│  │
│                             │  • Page Auto-Refresh Scheduler (30m default)│  │
│                             │  • ResizeObserver Fit-to-Width Charts       │  │
│                             └───────┬──────────────────────────┬──────────┘  │
│                                     │                          │             │
│           ┌─────────────────────────▼───────┐      ┌───────────▼──────────┐  │
│           │  entriesStorage.ts              │      │ careTablesStorage.ts │  │
│           │  (public.entries JSON envelope) │      │ (growth/routine/notes│  │
│           └─────────────────────────┬───────┘      └───────────┬──────────┘  │
└─────────────────────────────────────┼──────────────────────────┼─────────────┘
                                      │ Supabase JS SDK (HTTPS + WSS Realtime)
                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        Supabase Managed PostgreSQL                           │
│  • public.entries  (profiles, clinical checkups, fetal scans, milestones,    │
│                     kicks, love notes, breastfeeding_session,                │
│                     milk_stash_item, settings incl. breastfeeding_schedule   │
│                     & breastfeeding_freshness)                               │
│  • public.growth   (daily weight, length, temperature, logger, remark)       │
│  • public.routine  (EBM mL, formula mL, duration, method, diapers, stool)    │
│  • public.notes    (ad-hoc caregiver notes)                                  │
└──────────────────────────────────────────────────────────────────────────────┘
                                      ▲
┌─────────────────────────────────────┴────────────────────────────────────────┐
│               Express Server (server.ts — Port 3000)                         │
│  • /api/gemini  → @google/genai proxy (Ask Gemini, Mass Import, Optimize)    │
│  • /api/health  → runtime readiness probe                                    │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Core Codebase Structure

| Path | Role & Key Responsibilities |
| :--- | :--- |
| `src/appConfig.ts` | Centralized configuration object (`APP_CONFIG`) for UI, Zoom, Auth, Storage, Calendar, Feeding, Breastfeeding/Stash, Diapers, Clinical Thresholds, Responsive Charts, and AI limits. |
| `src/types/index.ts` | Complete TypeScript domain contracts (`ChildProfile`, `BabyMeasurement`, `FetalMeasurement`, `GrowthRecord`, `RoutineRecord`, `NoteRecord`, `BreastfeedingSession`, `MilkStashItem`, `MilkStashMovement`, `MilkContainerType`, `MilkFreshnessConfig`, `BreastfeedingScheduleSettings`, `DisplayZoomSettings`, `FormulaSettings`, etc.). |
| `src/context/AppContext.tsx` | Unified state store, Supabase hydration, Realtime subscriptions, optimistic CRUD, `deleteProfile` cascade cleanup, JSON backup export/import, circadian theme scheduler, and `DisplayZoomSettings` CSS root sync. |
| `src/lib/supabase.ts` | Supabase client initialization (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) with `APP_CONFIG.storage.realtimeEventsPerSecond`. |
| `src/lib/entriesStorage.ts` | Polymorphic repository for `public.entries` (52-bit FNV-1a deterministic bigint hashing, paginated fetching, upsert/delete, Realtime payload parsing for all 9 `EntryType` values and 6 `SettingKey` values). |
| `src/lib/careTablesStorage.ts` | Dedicated relational repositories for `public.growth`, `public.routine`, and `public.notes`, including profile-ID bridging (`profileId` ↔ `entries.id`), fallback column discovery, and Realtime listeners. |
| `src/hooks/useChartContainerWidth.ts` | `ResizeObserver` hook + `getFigureZoomScale()` helper driving dynamic fit-to-viewing-width SVG and bar charts across all tabs. |
| `src/utils/cookieUtils.ts` | Cookie read/write/JSON helpers used for `bae_site_authenticated` and `bae_display_zoom_v1`. |
| `src/utils/careInterpreter.ts` | Clinical calculations: temperature classification, BMI calculation, daily milk targets, 60-min feed session merging, next-feed rhythm blending, and diaper hydration evaluation. |
| `src/components/views/*` | `GrowthDashboardView` (Overview), `GrowthTabView`, `RoutineView`, `BreastfeedingView`, `MilestonesView`, `SettingsAndProfilesView`, `HistoryLogsView`. |
| `src/components/charts/*` | `InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts` (Temperature-first 2×2 grid), `RoutineTrendCharts`, `BreastfeedingTrendCharts`. |
| `src/components/layout/Navbar.tsx` | Navigation shell, profile switcher, Settings dropdown sub-tab shortcuts, and inline Percent Zoom controls. |
| `supabase/schema.sql` | Idempotent Postgres DDL for `entries`, `growth`, `routine`, `notes`, indexes, `replica identity full`, `supabase_realtime` publication, and RLS policies. |

---

## 3. Centralized Configuration Architecture (`src/appConfig.ts`)

All operational constants, clinical thresholds, storage identifiers, and responsive chart parameters are consolidated inside `APP_CONFIG` (`src/appConfig.ts`) to prevent drift between UI copy, chart rendering, and business logic.

| Config Section | Key Parameters | Primary Consumers |
| :--- | :--- | :--- |
| `APP_CONFIG.ui` | `defaultUnitSystem`, `defaultThemePreference` (`'auto'`), `preferencesCache` (`bae_preferences_v1`, session tab keys), `themeSchedule` (`06:00`/`19:00`), `viewport`, `loveNotes`, `foldedLogPreviewCount` (`5`), `zoom` (`minPct: 75`, `maxPct: 200`, `stepPct: 5`, `presets`, `effectiveWordMaxPct: 200`), `autoRefresh` (`defaultEnabled: true`, `defaultIntervalMinutes: 30`, `minMinutes: 1`, `maxMinutes: 1440`, `presetsMinutes`) | `App`, `AppContext`, `Navbar`, `SettingsAndProfilesView`, `useChartContainerWidth`, `GrowthTabView`, `RoutineView`, `BreastfeedingView`, `HistoryLogsView` |
| `APP_CONFIG.auth` | `cookieName` (`bae_site_authenticated`), `sessionDurationDays` (`30`), `defaultCookieDays` (`365`), `deleteFallbackKeywords` | `PasswordGate`, `AppContext`, `cookieUtils`, `EditAuthModal` |
| `APP_CONFIG.storage` | `tables` (`entries`, `growth`, `routine`, `notes`), `pageSize` (`1000`), `realtimeEventsPerSecond` (`10`), `autoSyncThrottleMs` (`20000`) | `supabase.ts`, `entriesStorage.ts`, `careTablesStorage.ts`, `AppContext.tsx` |
| `APP_CONFIG.calendar` | `daysPerWeek`, `daysPerMonth` (`30.4375`), `daysPerYear`, `msPerDay`, `autoAgeAxisThresholds`, `adaptiveAgeLabelThresholds` | `ageCalculator.ts`, all charts & views |
| `APP_CONFIG.feeding` | `defaultMilkFormula` (`150–200 mL/kg`, `6 feeds/day`, `targetRangePct: 50`), `minMilkTargetAgeDays` (`6`), `sessionMergeGapMin` (`60`), `nextFeedPrediction`, `intervalSummary`, `methodOptions`, `milkPrep` | `careInterpreter.ts`, `RoutineView`, `RoutineTrendCharts`, `GrowthDashboardView`, `MilkPrepModal`, `FormulaSourceModal` |
| `APP_CONFIG.breastfeeding` | `defaultLoggedBy` (`'Mum'`), `defaultSchedule` (`3h`, `8 sessions`, `600 mL`, `pump`, `06:00`), `intervalHoursBounds`, `sessionsTargetBounds`, `volumeTargetBounds`, `timerTickActiveMs` (`1000`), `clockRefreshIdleMs` (`30000`), `minScheduleSlotGapMin`, `maxScheduleSlots`, `defaultChartSpans` (`14D`/`8W`/`6M`, `maxAllDailyDays: 90`), `storageShelfLifeHours` (CDC/AAP incl. `thawedAtRoom`), `expiringSoonThresholdHours`, `defaultFreshnessConfig` (`calculationMode`, 6 condition rules), `containerTypes` (`Bag`/`Bottle`/`Jar`/`Pouch`/`Tray`/`Batch`), `expressionMethods`, `breastSides`, `storageLocations`, `stashLocations`, `comfortLevels` | `AppContext`, `BreastfeedingView`, `BreastfeedingTrendCharts` |
| `APP_CONFIG.diaper` | `defaultLoad` (`x1`), `presets`, `dailyWetHydrationBenchmark` (`6`), `stoolTypeOptions` | `RoutineView`, `RoutineTrendCharts`, `GrowthDashboardView`, `careInterpreter.ts` |
| `APP_CONFIG.clinical` | `temperatureC` (`lowMaxExclusive: 36.0`, `normalMaxInclusive: 37.4`, `feverMinInclusive: 38.0`), `defaultFormulaSettings`, `fetal` (`kickCounterTarget: 10`), `weightProjection` (Cole 1995 LMS) | `careInterpreter.ts`, `GrowthSecondaryCharts`, `GrowthDashboardView`, `FormulaSourceModal`, `InteractiveGrowthChart`, `FetalBiometricsChart` |
| `APP_CONFIG.charts` | WHO/fetal zoom spans, `routineSpans`, `milkIntakeBar`, `responsive` (`resizeThresholdPx`, `defaultFallbackWidthPx`, `growthMain`, `fetalMain`, `growthSecondaryGrid`, `routine`, `breastfeeding` dimensions & label-stride thresholds) | `useChartContainerWidth`, `InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts`, `RoutineTrendCharts`, `BreastfeedingTrendCharts` |
| `APP_CONFIG.ai` | `geminiEndpoint`, `healthEndpoint`, `optimizeHistory`, `massImport`, `contextLimits`, `starterPrompts` | `AskGeminiModal`, `MassImportModal`, `OptimizeHistoryModal`, `geminiContextBuilder.ts` |

---

## 4. Tabulated Database & Storage Connections

### Table 1 — Existing Datapoints on Existing Database Connections

| Domain / Feature | Datapoints & Fields | TypeScript Interface | Target DB Table / Store | Column Mapping / JSON Envelope Key | Repository & Sync Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Daily Growth & Vitals** | `id`, `created_at`, `profile_id`, `date`, `time`, `daily_weight` (kg), `daily_length` (cm), `temperature` (°C), `remark`, `name` | `GrowthRecord` | `public.growth` (Dedicated Postgres Table) | 1:1 relational columns; `profile_id` is `bigint` linked to active profile's numeric `entries.id` | `careTablesStorage.ts` (`fetchGrowthRecords`, `insertGrowthRecord`, `updateGrowthRecord`, `deleteGrowthRecord`, `subscribeToGrowthChanges`) |
| **Daily Feeding & Diaper Routine** | `id`, `created_at`, `profile_id`, `date`, `time`, `emb_mL`, `formula_mL`, `feed_duration_min`, `feeding_method`, `diaper`, `diaper load`, `stool`, `name`, `remark` | `RoutineRecord` | `public.routine` (Dedicated Postgres Table) | 1:1 relational columns (quoted `"emb_mL"`, `"formula_mL"`, `"diaper load"`); `profile_id` is `bigint` | `careTablesStorage.ts` (`fetchRoutineRecords`, `insertRoutineRecord`, `updateRoutineRecord`, `deleteRoutineRecord`, `subscribeToRoutineChanges`) |
| **Caregiver Notes** | `id`, `created_at`, `profile_id`, `name`, `notes`, `remark` | `NoteRecord` | `public.notes` (Dedicated Postgres Table) | 1:1 relational columns; `profile_id` is `bigint` | `careTablesStorage.ts` (`fetchNoteRecords`, `insertNoteRecord`, `updateNoteRecord`, `deleteNoteRecord`, `subscribeToNoteChanges`) |
| **Child & Fetal Profiles** | `id`, `name`, `type` (`fetal` \| `baby`), `dateOfEvent`, `gender`, `avatarColor`, `notes`, `createdAt`, `birthWeightKg`, `birthLengthCm`, `birthHeadCircumferenceCm` | `ChildProfile` | `public.entries` (Polymorphic JSON Table) | `payload = { __entry_key: 'profile:<id>', __entry_type: 'profile', data: ChildProfile }`; `profile_id = <id>`, `"profile name" = name`; deterministic bigint `entries.id` also serves as FK key for `growth`/`routine`/`notes` | `entriesStorage.ts` (`upsertEntry`, `deleteEntry`, `subscribeToEntries`) |
| **Pediatric Clinical Checkups** | `id`, `profileId`, `date`, `ageInMonths`, `ageInDays`, `weightKg`, `lengthCm`, `headCircumferenceCm`, `notes`, `loggedBy` | `BabyMeasurement` | `public.entries` | `payload.__entry_type = 'baby_measurement'`, `__entry_key = 'baby_measurement:<id>'`, `profile_id = profileId`, `name = loggedBy`, `remark = notes` | `entriesStorage.ts` + Realtime |
| **Fetal Ultrasound Biometrics** | `id`, `profileId`, `date`, `gestationalWeeks`, `gestationalDays`, `efwGrams`, `bpdMm`, `hcMm`, `acMm`, `flMm`, `crlMm`, `notes`, `loggedBy` | `FetalMeasurement` | `public.entries` | `payload.__entry_type = 'fetal_measurement'`, `__entry_key = 'fetal_measurement:<id>'`, `profile_id = profileId`, `name = loggedBy`, `remark = notes` | `entriesStorage.ts` + Realtime |
| **Completed Milestones** | `profileId`, `milestoneId`, `achievedDate`, `notes` | `CompletedMilestone` | `public.entries` | `payload.__entry_type = 'completed_milestone'`, `__entry_key = 'completed_milestone:<profileId>:<milestoneId>'` | `entriesStorage.ts` + Realtime |
| **Fetal Kick Sessions** | `id`, `profileId`, `date`, `startTime`, `endTime`, `kicksCount`, `durationMinutes`, `notes` | `KickSession` | `public.entries` | `payload.__entry_type = 'kick_session'`, `__entry_key = 'kick_session:<id>'` | `entriesStorage.ts` + Realtime |
| **Love Notes** | `id`, `profileId`, `author`, `message`, `date`, `emoji` | `LoveNote` | `public.entries` | `payload.__entry_type = 'love_note'`, `__entry_key = 'love_note:<id>'`, `name = author`, `remark = message` | `entriesStorage.ts` + Realtime |
| **Core Workspace Settings** | `units`, `formula_settings`, `active_profile`, `theme` | `UnitSystem` / `FormulaSettings` / `string` / `ThemeMode` | `public.entries` | `payload.__entry_type = 'setting'`, `__entry_key = 'setting:<key>'`, `profile_id = ''` | `entriesStorage.ts` (`toSettingRow`) + Realtime |
| **Site Password Gate Session** | Unlocked boolean string (`'true'`) | `string` | Browser Cookie | Cookie `bae_site_authenticated` (`max-age: 30d`, `SameSite=Lax`) | `cookieUtils.ts` (`PasswordGate.tsx`) |

---

### Table 2 — New Datapoints & Database / Browser Storage Connections

| New Feature / Domain | New Datapoints & Fields | TypeScript Interface | Target DB Table / Store | Column Mapping / Key Structure | Cross-Table & Lifecycle Connections |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Nursing & Expression Sessions** | `id`, `profileId`, `date`, `time`, `sessionType` (`expression` \| `latch`), `method` (`pump` \| `hand`), `side` (`left` \| `right` \| `both`), `durationMin`, `leftDurationMin`, `rightDurationMin`, `volumeMl`, `leftVolumeMl`, `rightVolumeMl`, `storageLocation` (`fed-fresh` \| `room` \| `fridge` \| `freezer` \| `deep-freezer`), `stashItemId`, `comfortLevel`, `loggedBy` (default `Mum`), `notes`, `createdAt` | `BreastfeedingSession` | `public.entries` (Supabase Postgres + Realtime) | `id = hashToBigInt('breastfeeding_session:<id>')`, `profile_id = profileId`, `"profile name" = profileName`, `name = loggedBy`, `remark = notes`, `payload = { __entry_key: 'breastfeeding_session:<id>', __entry_type: 'breastfeeding_session', data }` | • `deleteProfile()` removes all profile sessions.<br>• Logging an expression stored in `room`/`fridge`/`freezer`/`deep-freezer` auto-inserts a linked `milk_stash_item` (`stashItemId` ↔ `sourceSessionId`) with inferred `containerType` and `type_time` label.<br>• Logging a `fed-fresh` expression with Routine sync enabled inserts a linked EBM row into `public.routine`. |
| **Breastmilk Storage, Inventory & Movement History** | `id`, `profileId`, `expressedDate`, `expressedTime`, `initialVolumeMl`, `remainingVolumeMl`, `containerCount`, `containerType` (`storage-bag` \| `bottle` \| `glass-jar` \| `silicone-pouch` \| `cube-tray` \| `other`), `containerLabel` (default `type_time`, overridable), `location` (`room` \| `fridge` \| `freezer` \| `deep-freezer`), `status` (`available` \| `thawing` \| `used` \| `discarded`), `thawedAt`, `lastMovedAt`, `movementHistory[]` (`MilkStashMovement`: `id`, `fromLocation`, `toLocation`, `movedAt`, `loggedBy`, `note`), `usedAt`, `sourceSessionId`, `sourceMethod`, `loggedBy` (default `Mum`), `notes`, `createdAt` | `MilkStashItem` / `MilkStashMovement` | `public.entries` (Supabase Postgres + Realtime) | `id = hashToBigInt('milk_stash_item:<id>')`, `profile_id = profileId`, `"profile name" = profileName`, `name = loggedBy`, `remark = notes`, `payload = { __entry_key: 'milk_stash_item:<id>', __entry_type: 'milk_stash_item', data }` | • `deleteProfile()` removes all profile stash items.<br>• Moving via inline **Move / Thaw** or editing `location` appends a timestamped `MilkStashMovement` (default now, user-overridable) and updates `lastMovedAt` + `thawedAt` (on frozen → fridge/room transitions).<br>• **Use / Deduct** updates `remainingVolumeMl` (and `status = 'used'` + `usedAt` at `0 mL`) and optionally inserts a linked EBM feed into `public.routine` using the chosen use date/time & logger. |
| **Nursing Storage Freshness Formula Setting** | `calculationMode` (`cumulative_fraction` \| `movement_anchor`), `rules.{room,fridge,freezer,deep-freezer,thawedInFridge,thawedAtRoom}.{maxHours,warnHours}` | `MilkFreshnessConfig` | `public.entries` (Supabase Postgres + Realtime) | `id = hashToBigInt('setting:breastfeeding_freshness')`, `profile_id = ''`, `payload = { __entry_key: 'setting:breastfeeding_freshness', __entry_type: 'setting', data }` | Synchronized across devices via Realtime; included in JSON backup export/import; falls back to `APP_CONFIG.breastfeeding.defaultFreshnessConfig` (CDC/AAP rules). Drives FIFO sorting and freshness status badges. |
| **Nursing Expression Schedule Setting** | `intervalHours`, `dailySessionsTarget`, `dailyVolumeTargetMl`, `preferredMethod` (`pump` \| `hand`), `firstSessionTime` (`HH:mm`) | `BreastfeedingScheduleSettings` | `public.entries` (Supabase Postgres + Realtime) | `id = hashToBigInt('setting:breastfeeding_schedule')`, `profile_id = ''`, `payload = { __entry_key: 'setting:breastfeeding_schedule', __entry_type: 'setting', data }` | Synchronized across all devices; included in JSON export/import backups; falls back to `APP_CONFIG.breastfeeding.defaultSchedule`. |
| **Stash / Fresh Expression → Routine EBM Cross-Write** | `emb_mL` (volume deducted or fed fresh), `feeding_method` (`'bottle'`), `date`, `time`, `name` (`loggedBy`, default `Mum`), `remark` (batch label / stash note) | `RoutineRecord` (via `addRoutineRecord`) | `public.routine` (Existing Dedicated Postgres Table) | Standard `public.routine` columns (`profile_id` bridged to active profile numeric `entries.id`) | Ensures breastmilk consumed from stash immediately updates **Overview** and **Routine** daily intake bars, session totals, and feeding intervals without duplicate entry. |
| **Browser Preferences Cache (Units, Appearance, Zoom & Page Auto-Refresh)** | `unitSystem` (`metric` \| `imperial`), `themePreference` (`auto` \| `light` \| `dark`), `displayZoom` (`overallPct`, `wordPct`, `figurePct`, `75–200%`), `autoRefresh` (`enabled`, `intervalMinutes`, default `30` min) | `BrowserPreferencesCache` / `AutoRefreshSettings` / `DisplayZoomSettings` | **Browser Local Cache + Cookie** (`localStorage` + `document.cookie`, plus `sessionStorage` tab restore) | `localStorage['bae_preferences_v1']` + Cookie `bae_preferences_v1` (`365d`, `SameSite=Lax`; mirrors legacy `bae_display_zoom_v1`) | All Settings → Preferences tab config is saved locally in browser cache so each device keeps independent preferences and survives periodic auto-refresh reloads. Includes one-click **Reset Defaults** (`Metric`, `Auto` theme, `30 min` auto-refresh, `100%` zoom). |

---

### Table 3 — PostgreSQL Table & Column Specification (`supabase/schema.sql`)

| Table | Primary Key | Key Columns & Types | Indexes & Realtime |
| :--- | :--- | :--- | :--- |
| `public.entries` | `id bigint` (identity / deterministic 52-bit hash) | `created_at timestamptz`, `updated_at timestamptz`, `profile_id text`, `"profile name" text`, `name text`, `remark text`, `payload json` | `entries_profile_id_idx`, `replica identity full`, `supabase_realtime` enabled |
| `public.growth` | `id bigint` (identity) | `created_at timestamptz`, `profile_id bigint`, `date date`, `time time`, `daily_weight real`, `daily_length real`, `temperature real`, `remark text`, `name varchar` | `growth_profile_id_idx`, `replica identity full`, `supabase_realtime` enabled |
| `public.routine` | `id bigint` (identity) | `created_at timestamptz`, `profile_id bigint`, `date date`, `time time`, `"emb_mL" integer`, `"formula_mL" integer`, `feed_duration_min integer`, `feeding_method varchar`, `diaper varchar`, `"diaper load" smallint`, `stool varchar`, `name varchar`, `remark text` | `routine_profile_id_idx`, `replica identity full`, `supabase_realtime` enabled |
| `public.notes` | `id bigint` (identity) | `created_at timestamptz`, `profile_id bigint`, `name varchar`, `notes text`, `remark text` | `notes_profile_id_idx`, `replica identity full`, `supabase_realtime` enabled |

---

### Table 4 — Optional Future Relational Schema Promotions

Currently, `breastfeeding_session`, `milk_stash_item`, and `setting:breastfeeding_schedule` persist seamlessly inside `public.entries` with zero SQL migration friction, full Supabase Realtime support, and JSON backup compatibility. If high-volume SQL reporting or BI queries are ever required, the following dedicated tables can be promoted without changing UI components (only swapping repository calls in `AppContext`):

| Proposed Dedicated Table | Replaces Current Source | Key Indexed Columns | Rationale |
| :--- | :--- | :--- | :--- |
| `public.breastfeeding_sessions` | `entries` (`breastfeeding_session`) | `profile_id bigint`, `date date`, `time time`, `session_type text`, `method text`, `side text`, `duration_min int`, `volume_ml int`, `stash_item_id bigint` | Direct SQL aggregation for long-term lactation analytics & pump output reporting. |
| `public.milk_stash_items` | `entries` (`milk_stash_item`) | `profile_id bigint`, `expressed_date date`, `location text`, `status text`, `remaining_volume_ml int`, `thawed_at timestamptz`, `source_session_id bigint` | Enables server-side FIFO expiration queries and push-notification triggers. |
| `public.user_preferences` | `entries` (`setting:*`) | `user_id uuid`, `unit_system text`, `theme_mode text`, `formula_settings jsonb`, `breastfeeding_schedule jsonb` | Per-user preferences when transitioning from shared family passkey (`bae_Key`) to Supabase Auth JWTs. |
| `public.gemini_chats` | Ephemeral modal state | `profile_id bigint`, `context_tab text`, `messages jsonb`, `created_at timestamptz` | Optional cross-session clinical Q&A history. |

---

## 5. Responsive Chart Scaling & Zoom Architecture

1. **Container Width Tracking (`useChartContainerWidth`)**:
   - Every chart (`InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts`, `RoutineTrendCharts`, `BreastfeedingTrendCharts`) wraps its plot canvas in a `min-w-0 overflow-hidden` box observed via `ResizeObserver` (`resizeThresholdPx = 2`).
   - Computed SVG `viewBox` width clamps cleanly to the observed container width (`APP_CONFIG.charts.responsive.*`), ensuring `w-full h-auto` SVGs fit 100% of the viewport with zero horizontal clipping.
2. **Independent Word & Figure Zoom (`DisplayZoomSettings`)**:
   - **Word Scale**: `clamp(overallPct × wordPct / 100, 70%, 155%)` is written to `document.documentElement.style.fontSize`, fluidly scaling all Tailwind `rem` typography and spacing.
   - **Figure Scale**: `getFigureZoomScale(displayZoom)` computes `clamp(overallPct × figurePct / 10000, 0.70, 1.55)` to scale chart plot heights while keeping chart widths locked to 100% of the viewing container.
3. **Adaptive X-Axis Label Thinning**:
   - Routine bar/box/interval charts and Breastfeeding output/duration charts compute `labelStride = Math.max(1, Math.ceil(minLabelPx / slotWidth))` from `APP_CONFIG.charts.responsive` so axis tick labels remain crisp and non-overlapping even on `30D`/`All` spans or narrow mobile screens.

---

## 6. Security, Validation & AI Integration

- **Environment Isolation**: `GEMINI_API_KEY` stays strictly server-side in `server.ts` (`/api/gemini`). Browser code only holds `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- **Edit & Delete Protection**: Destructive edits/deletes on `growth`, `routine`, `breastfeeding_session`, `milk_stash_item`, and `profile` records gate behind `EditAuthModal` (`bae_Key` or `APP_CONFIG.auth.deleteFallbackKeywords`), unlocking once per session.
- **Realtime Conflict Safety**: `AppContext` attaches Supabase Realtime listeners for `entries`, `growth`, `routine`, and `notes`, merging remote inserts/updates deterministically by ID and throttling automatic focus/visibility resyncs to `APP_CONFIG.storage.autoSyncThrottleMs` (`20s`).
