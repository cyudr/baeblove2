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
│                             │  • Persistent Song Player (YT API + Audio)  │  │
│                             │  • ResizeObserver + Scrolling Charts        │  │
│                             └───────┬──────────────────────────┬──────────┘  │
│                                     │                          │             │
│           ┌─────────────────────────▼───────┐      ┌───────────▼──────────┐  │
│           │  entriesStorage.ts              │      │ careTablesStorage.ts │  │
│           │  (public.entries JSON envelope) │      │ (growth/routine/notes│  │
│           │                                 │      │  nursing/songs)      │  │
│           └─────────────────────────┬───────┘      └───────────┬──────────┘  │
└─────────────────────────────────────┼──────────────────────────┼─────────────┘
                                      │ Supabase JS SDK (HTTPS + WSS Realtime)
                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        Supabase Managed PostgreSQL                           │
│  • public.entries  (profiles, clinical checkups, fetal scans, milestones,    │
│                     kicks, love notes, milk_stash_item, settings incl.       │
│                     breastfeeding_schedule, breastfeeding_freshness,         │
│                     song_player_settings)                                    │
│  • public.growth   (daily weight, length, temperature, logger, remark)       │
│  • public.routine  (EBM mL, formula mL, duration, method, diapers, stool)    │
│  • public.notes    (ad-hoc caregiver notes)                                  │
│  • public.nursing         (expression & latching sessions, durations, vols)  │
│  • public.songs           (up to 10 playable lullaby / music URLs)           │
│  • public.songs_duplicate (MilkFormulaConfig & ScoopPrepRow; rec: milk_formula)│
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
| `src/appConfig.ts` | Centralized configuration object (`APP_CONFIG`) for UI, Zoom, Auto-Refresh, Auth, Storage (`entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, `milkFormula`), Calendar, Feeding (`defaultMilkFormula`, `milkPrep.standardScoopRows`), Breastfeeding/Stash, Diapers, Clinical Thresholds, Responsive/Scrolling Charts, AI limits, and Song Player settings. |
| `src/types/index.ts` | Complete TypeScript domain contracts (`ChildProfile`, `BabyMeasurement`, `FetalMeasurement`, `GrowthRecord`, `RoutineRecord`, `NoteRecord`, `NursingRecord`, `SongRecord`, `MilkFormulaTableRecord`, `SongPlayerSettings`, `BreastfeedingSession`, `MilkStashItem`, `MilkStashMovement`, `MilkContainerType`, `MilkFreshnessConfig`, `BreastfeedingScheduleSettings`, `DisplayZoomSettings`, `AutoRefreshSettings`, `FormulaSettings`). |
| `src/context/AppContext.tsx` | Unified state store, Supabase hydration, Realtime subscriptions (`entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, `songs_duplicate`), optimistic CRUD, profile-scoped `activeMilkFormulaConfig` & `activeScoopPrepRows` with Save/Reset Defaults, song playback state & sleep timer, JSON backup export/import, circadian theme scheduler, and browser preferences cache (`bae_preferences_v1`). |
| `src/lib/supabase.ts` | Supabase client initialization (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) and exported table constants (`ENTRIES_TABLE`, `GROWTH_TABLE`, `ROUTINE_TABLE`, `NOTES_TABLE`, `NURSING_TABLE`, `SONGS_TABLE`, `MILK_FORMULA_TABLE`). |
| `src/lib/entriesStorage.ts` | Polymorphic repository for `public.entries` (52-bit FNV-1a deterministic bigint hashing, paginated fetching, upsert/delete, Realtime payload parsing for all 9 `EntryType` values and 7 `SettingKey` values incl. `song_player_settings`). |
| `src/lib/careTablesStorage.ts` | Dedicated relational repositories for `public.growth`, `public.routine`, `public.notes`, `public.nursing`, `public.songs`, and `public.songs_duplicate` (`milk_formula` / `milk_prep` auto-fallback), including profile-ID bridging (`profileId` ↔ `entries.id`), `int2`/`float4` write resilience, `songURL` json/text compatibility, and Realtime listeners. |
| `src/utils/songUrlParser.ts` | Strict URL validator & provider parser (http/https only, allowlisted YouTube/YouTube Music/Spotify/SoundCloud/Vimeo ID extraction and direct HTML5 audio detection). |
| `src/components/common/GlobalSongPlayer.tsx` | Persistent cross-tab playback engine using YouTube IFrame Player API, native `<audio>`, and allowlisted embeds so audio continues uninterrupted across tabs with full loop, speed, volume, mute, auto-next, and sleep timer support. |
| `src/hooks/useChartContainerWidth.ts` | `ResizeObserver` hook + `getFigureZoomScale()` helper driving responsive & horizontally scrollable charts across all tabs. |
| `src/utils/cookieUtils.ts` | Cookie read/write/JSON helpers used for `bae_site_authenticated`, `bae_preferences_v1`, and `bae_display_zoom_v1`. |
| `src/utils/careInterpreter.ts` | Clinical calculations: temperature classification, BMI calculation, daily milk targets, 60-min feed session merging, next-feed rhythm blending, and diaper hydration evaluation. |
| `src/components/views/*` | `GrowthDashboardView` (Overview), `GrowthTabView`, `RoutineView`, `BreastfeedingView`, `MilestonesView`, `SettingsAndProfilesView`, `SongListSettingsTab`, `HistoryLogsView`. |
| `src/components/charts/*` | `InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts` (Temperature-first 2×2 grid), `RoutineTrendCharts`, `BreastfeedingTrendCharts`. |
| `src/components/layout/Navbar.tsx` | Navigation shell, profile switcher, top-bar Song Play/Pause + Song Selection Dropdown, Settings dropdown sub-tab shortcuts, and inline Percent Zoom controls. |
| `supabase/schema.sql` | Idempotent Postgres DDL for `entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, indexes, `replica identity full`, `supabase_realtime` publication, and RLS policies. |

---

## 3. Centralized Configuration Architecture (`src/appConfig.ts`)

All operational constants, clinical thresholds, storage identifiers, and responsive chart parameters are consolidated inside `APP_CONFIG` (`src/appConfig.ts`) to prevent drift between UI copy, chart rendering, and business logic.

| Config Section | Key Parameters | Primary Consumers |
| :--- | :--- | :--- |
| `APP_CONFIG.ui` | `defaultUnitSystem`, `defaultThemePreference` (`'auto'`), `preferencesCache` (`bae_preferences_v1`, session tab keys), `themeSchedule` (`06:00`/`19:00`), `viewport`, `loveNotes`, `foldedLogPreviewCount` (`5`), `zoom` (`minPct: 75`, `maxPct: 200`, `stepPct: 5`, `presets`, `effectiveWordMaxPct: 200`), `autoRefresh` (`defaultEnabled: true`, `defaultIntervalMinutes: 30`, `minMinutes: 1`, `maxMinutes: 1440`, `presetsMinutes`) | `App`, `AppContext`, `Navbar`, `SettingsAndProfilesView`, `useChartContainerWidth`, `GrowthTabView`, `RoutineView`, `BreastfeedingView`, `HistoryLogsView` |
| `APP_CONFIG.auth` | `cookieName` (`bae_site_authenticated`), `sessionDurationDays` (`30`), `defaultCookieDays` (`365`), `deleteFallbackKeywords` | `PasswordGate`, `AppContext`, `cookieUtils`, `EditAuthModal` |
| `APP_CONFIG.storage` | `tables` (`entries`, `growth`, `routine`, `notes`, `nursing`, `songs`), `pageSize` (`1000`), `realtimeEventsPerSecond` (`10`), `autoSyncThrottleMs` (`20000`) | `supabase.ts`, `entriesStorage.ts`, `careTablesStorage.ts`, `AppContext.tsx` |
| `APP_CONFIG.calendar` | `daysPerWeek`, `daysPerMonth` (`30.4375`), `daysPerYear`, `msPerDay`, `autoAgeAxisThresholds`, `adaptiveAgeLabelThresholds` | `ageCalculator.ts`, all charts & views |
| `APP_CONFIG.feeding` | `defaultMilkFormula` (`150–200 mL/kg`, `6 feeds/day`, `targetRangePct: 50`), `minMilkTargetAgeDays` (`6`), `sessionMergeGapMin` (`60`), `nextFeedPrediction`, `intervalSummary`, `methodOptions`, `milkPrep` | `careInterpreter.ts`, `RoutineView`, `RoutineTrendCharts`, `GrowthDashboardView`, `MilkPrepModal`, `FormulaSourceModal` |
| `APP_CONFIG.breastfeeding` | `defaultLoggedBy` (`'Mum'`), `defaultSchedule` (`3h`, `8 sessions`, `600 mL`, `pump`, `06:00`), `intervalHoursBounds`, `sessionsTargetBounds`, `volumeTargetBounds`, `timerTickActiveMs` (`1000`), `clockRefreshIdleMs` (`30000`), `minScheduleSlotGapMin`, `maxScheduleSlots`, `defaultChartSpans` (`14D`/`8W`/`6M`, `maxAllDailyDays: 90`), `storageShelfLifeHours` (CDC/AAP incl. `thawedAtRoom`), `expiringSoonThresholdHours`, `defaultFreshnessConfig` (`calculationMode`, 6 condition rules), `containerTypes`, `expressionMethods`, `breastSides`, `storageLocations`, `stashLocations`, `comfortLevels` | `AppContext`, `BreastfeedingView`, `BreastfeedingTrendCharts` |
| `APP_CONFIG.diaper` | `defaultLoad` (`x1`), `presets`, `dailyWetHydrationBenchmark` (`6`), `stoolTypeOptions` | `RoutineView`, `RoutineTrendCharts`, `GrowthDashboardView`, `careInterpreter.ts` |
| `APP_CONFIG.clinical` | `temperatureC` (`lowMaxExclusive: 36.0`, `normalMaxInclusive: 37.4`, `feverMinInclusive: 38.0`), `defaultFormulaSettings`, `fetal` (`kickCounterTarget: 10`), `weightProjection` (14-day moving average Cole 1995 LMS) | `careInterpreter.ts`, `GrowthSecondaryCharts`, `GrowthDashboardView`, `FormulaSourceModal`, `InteractiveGrowthChart`, `FetalBiometricsChart` |
| `APP_CONFIG.charts` | WHO/fetal zoom spans, `routineSpans`, `milkIntakeBar`, `responsive` (`resizeThresholdPx`, `growthMain`, `fetalMain`, `growthSecondaryGrid`, `routine` & `breastfeeding` scrolling min column widths and heights) | `useChartContainerWidth`, `InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts`, `RoutineTrendCharts`, `BreastfeedingTrendCharts` |
| `APP_CONFIG.ai` | `geminiEndpoint`, `healthEndpoint`, `optimizeHistory`, `massImport`, `contextLimits`, `starterPrompts` | `AskGeminiModal`, `MassImportModal`, `OptimizeHistoryModal`, `geminiContextBuilder.ts` |
| `APP_CONFIG.songs` | `maxSongs` (`10`), `defaultLoggedBy` (`'Mum'`), `playbackRates` (`0.5–2×`), `sleepTimerPresetsMin` (`0, 15, 30, 45, 60`), `loopModes` (`off`/`one`/`all`), `defaultPlayerSettings` | `AppContext`, `Navbar`, `SongListSettingsTab`, `GlobalSongPlayer` |

---

## 4. Tabulated Database & One-to-One Datapoint Mapping

### Table 1 — Dedicated Table: `public.nursing` (App → Database 1:1 Mapping)

| App Datapoint (`BreastfeedingSession`) | App TypeScript Type | DB Column (`public.nursing`) | PostgreSQL Type | Sync & Mapping Notes |
| :--- | :--- | :--- | :--- | :--- |
| `dbId` (`id = 'nursing-' + id`) | `number` (`string` key) | `id` | `int8` (`bigint` PK) | Identity primary key (fallback `nextFallbackId` on `23502`) |
| `createdAt` | `string` (ISO-8601) | `created_at` | `timestamptz` | Default `now()` |
| `profileId` | `string` | `profile_id` | `int8` (`bigint`) | Bridged via `resolveNumericProfileId` to profile's `entries.id` |
| `date` | `string` (`YYYY-MM-DD`) | `date` | `date` | Session date |
| `time` | `string` (`HH:MM`) | `time` | `time` | Session start time |
| `loggedBy` | `string \| undefined` | `name` | `varchar` | Person logging (default `'Mum'`) |
| `notes` | `string \| undefined` | `remark` | `text` | Optional remark |
| `sessionType` | `'expression' \| 'latch'` | `"sessionType"` | `varchar` | Quoted camelCase identifier |
| `method` | `'pump' \| 'hand' \| undefined` | `method` | `varchar` | Expression method (`null` for latch) |
| `side` | `'left' \| 'right' \| 'both'` | `side` | `varchar` | Breast side |
| `durationMin` | `number` | `"durationMin"` | `int2` (`smallint`) | Rounded to integer minutes (`0..32767`) |
| `leftDurationMin` | `number \| undefined` | `"leftDurationMin"` | `int2` (`smallint`) | Rounded integer minutes |
| `rightDurationMin` | `number \| undefined` | `"rightDurationMin"` | `int2` (`smallint`) | Rounded integer minutes |
| `volumeMl` | `number \| undefined` | `"volumeMl"` | `int2` (`smallint`) | Rounded integer mL |
| `leftVolumeMl` | `number \| undefined` | `"leftVolumeMl"` | `int2` (`smallint`) | Rounded integer mL |
| `rightVolumeMl` | `number \| undefined` | `"rightVolumeMl"` | `int2` (`smallint`) | Rounded integer mL |
| `storageLocation` | `MilkStorageLocation \| undefined` | `"storageLocation"` | `varchar` | `'fed-fresh'`, `'room'`, `'fridge'`, `'freezer'`, `'deep-freezer'` |
| `stashItemId` | `string \| undefined` | `"stashItemId"` | `varchar` | Links to `milk_stash_item` in `public.entries` |
| `comfortLevel` | `BreastComfortLevel \| undefined` | `"comfortLevel"` | `varchar` | `'comfortable'`, `'tender'`, `'engorged'`, `'clogged'` |

---

### Table 2 — Dedicated Table: `public.songs` (App → Database 1:1 Mapping)

| App Datapoint (`SongRecord`) | App TypeScript Type | DB Column (`public.songs`) | PostgreSQL Type | Sync & Mapping Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `id` | `int8` (`bigint` PK) | Identity primary key (max 10 songs enforced in app) |
| `created_at` | `string` (ISO-8601) | `created_at` | `timestamptz` | Default `now()` |
| `name` | `string \| null` | `name` | `varchar` | Added by caregiver (default `'Mum'`) |
| `songName` | `string \| null` | `"songName"` | `varchar` | Custom song name shown in top-bar dropdown |
| `songURL` | `string \| null` | `"songURL"` | `json` *(rec: `text`)* | Validated http(s) URL (YouTube/YT Music/audio); client safely reads/writes both `json` and `text` |
| `remark` | `string \| null` | `remark` | `text` | Optional remark / lullaby note |
| `profile_id` | `number \| null` | `profile_id` | `int8` (`bigint`) | Profile numeric ID (`null` = shared across profiles) |

---

### Table 2B — Dedicated Table: `public.songs_duplicate` *(rec: `milk_formula`)* (App → Database 1:1 Mapping)

| App Datapoint (`MilkFormulaConfig` / `ScoopPrepRow`) | App TypeScript Type | DB Column (`songs_duplicate`) | PostgreSQL Type | Sync & Mapping Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `id` | `int8` (`bigint` PK) | Identity primary key (fallback `nextFallbackId` on `23502`) |
| `created_at` | `string` (ISO-8601) | `created_at` | `timestamptz` | Default `now()` |
| `name` | `string \| null` | `name` | `varchar` | Caregiver label (default `'Mum'`) |
| `profile_id` | `number \| null` | `profile_id` | `int8` (`bigint`) | Active profile numeric ID (`entries.id`) |
| `remark` | `string \| null` | `remark` | `text` | Row kind discriminator: `'milk_formula_config'` vs `'scoop_prep_row'` |
| `MilkFormulaConfig.minMlPerKg` | `number` | `"minMlPerKg"` | `int2` (`smallint`) | Default `150` (`APP_CONFIG.feeding.defaultMilkFormula`) |
| `MilkFormulaConfig.maxMlPerKg` | `number` | `"maxMlPerKg"` | `int2` (`smallint`) | Default `200` |
| `MilkFormulaConfig.feedsPerDay` | `number` | `"feedsPerDay"` | `int2` *(rec: `float4`)* | Default `6`; auto-rounds on `22P02` if column is `int2` |
| `MilkFormulaConfig.targetRangePct` | `number` | `"targetRangePct"` | `int2` (`smallint`) | Default `50` (`0–100`) |
| `ScoopPrepRow.waterMl` | `number` | `"waterMl"` | `int2` (`smallint`) | Default rows `30..210` mL |
| `ScoopPrepRow.scoops` | `number` | `scoops` | `int2` | Default rows `1..7` scoops |
| `ScoopPrepRow.powderG` | `number` | `"powderG"` | `int2` *(rec: `float4`)* | Default rows `4.4..30.8` g; auto-rounds on `22P02` until changed to `float4` |
| `ScoopPrepRow.resultantMl` | `number` | `"resultantMl"` | `int2` *(rec: `float4`)* | Default rows `33.3..233.3` mL; auto-rounds on `22P02` until changed to `float4` |
| `ScoopPrepRow.note` | `string \| undefined` | `"prepNote"` | `text` | Optional label verification note (`'exact on label'`, `'exact'`) |
| `ScoopPrepRow.caloriesKcal` | `number` | `"caloriesKcal"` | `int2` *(rec: `float4`)* | Default rows `22.0..154.0` kcal; auto-rounds on `22P02` until changed to `float4` |

---

### Table 3 — Existing Dedicated Tables (`public.growth`, `public.routine`, `public.notes`) 1:1 Mapping

| DB Table | App Interface | App Datapoint Name | App TypeScript Type | DB Column Name | PostgreSQL Type |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public.growth` | `GrowthRecord` | `id` / `created_at` / `profile_id` | `number` / `string` / `string \| null` | `id` / `created_at` / `profile_id` | `int8` / `timestamptz` / `int8` |
| `public.growth` | `GrowthRecord` | `date` / `time` | `string \| null` / `string \| null` | `date` / `time` | `date` / `time` |
| `public.growth` | `GrowthRecord` | `daily_weight` / `daily_length` / `temperature` | `number \| null` | `daily_weight` / `daily_length` / `temperature` | `float4` (`real`) |
| `public.growth` | `GrowthRecord` | `name` / `remark` | `string \| null` | `name` / `remark` | `varchar` / `text` |
| `public.routine` | `RoutineRecord` | `id` / `created_at` / `profile_id` | `number` / `string` / `string \| null` | `id` / `created_at` / `profile_id` | `int8` / `timestamptz` / `int8` |
| `public.routine` | `RoutineRecord` | `date` / `time` | `string \| null` / `string \| null` | `date` / `time` | `date` / `time` |
| `public.routine` | `RoutineRecord` | `emb_mL` / `formula_mL` | `number \| null` | `"emb_mL"` / `"formula_mL"` | `int4` (`integer`) |
| `public.routine` | `RoutineRecord` | `feed_duration_min` / `feeding_method` | `number \| null` / `string \| null` | `feed_duration_min` / `feeding_method` | `int4` / `varchar` |
| `public.routine` | `RoutineRecord` | `diaper` / `'diaper load'` / `stool` | `string \| null` / `number \| null` / `string \| null` | `diaper` / `"diaper load"` / `stool` | `varchar` / `int2` / `varchar` |
| `public.routine` | `RoutineRecord` | `name` / `remark` | `string \| null` | `name` / `remark` | `varchar` / `text` |
| `public.notes` | `NoteRecord` | `id` / `created_at` / `profile_id` | `number` / `string` / `number \| null` | `id` / `created_at` / `profile_id` | `int8` / `timestamptz` / `int8` |
| `public.notes` | `NoteRecord` | `name` / `notes` / `remark` | `string \| null` | `name` / `notes` / `remark` | `varchar` / `text` / `text` |

---

### Table 4 — Polymorphic Table (`public.entries`) & Browser Cache Mapping

| Domain / Entity | App Interface | App Key / Fields | App TypeScript Type | DB Column / Browser Store Key | Storage Type |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Entries Envelope Columns** | `EntryRow` | `id`, `profile_id`, `profile_name`, `logged_by`, `remark`, `payload`, `created_at`, `updated_at` | `string`, `string \| null`, `unknown` | `entries.id` (`int8`), `profile_id` (`text`), `"profile name"` (`text`), `name` (`text`), `remark` (`text`), `payload` (`json`), `created_at`/`updated_at` (`timestamptz`) | Relational + `json` |
| **Profiles, Checkups, Fetal Scans, Milestones, Kicks, Love Notes** | `ChildProfile`, `BabyMeasurement`, `FetalMeasurement`, `CompletedMilestone`, `KickSession`, `LoveNote` | `payload.__entry_type` ∈ `{'profile', 'baby_measurement', 'fetal_measurement', 'completed_milestone', 'kick_session', 'love_note'}` | Typed JSON objects | `entries.payload.data` | `json` |
| **Milk Stash Inventory & Movements** | `MilkStashItem`, `MilkStashMovement` | `expressedDate`, `expressedTime`, `initialVolumeMl`, `remainingVolumeMl`, `containerType`, `containerCount`, `containerLabel`, `location`, `status`, `lastMovedAt`, `movementHistory[]`, `thawedAt`, `usedAt`, `sourceSessionId`, `sourceMethod`, `loggedBy`, `notes` | Typed JSON object | `entries.payload` (`__entry_key = 'milk_stash_item:<id>'`) | `json` |
| **Synced Workspace Settings** | `SettingPayload` | `units`, `formula_settings`, `active_profile`, `theme`, `breastfeeding_schedule`, `breastfeeding_freshness`, `song_player_settings` | Union of settings types | `entries.payload` (`__entry_key = 'setting:<key>'`) | `json` |
| **Browser Preferences & Song Player Cache** | `BrowserPreferencesCache` | `unitSystem`, `themePreference`, `displayZoom` (`overallPct`, `wordPct`, `figurePct`), `autoRefresh` (`enabled`, `intervalMinutes`), `songPlayer` (`loopMode`, `playbackRate`, `volume`, `muted`, `shuffle`, `autoNext`, `sleepTimerMin`, `selectedSongId`) | Typed JSON object | `localStorage['bae_preferences_v1']` + Cookie `bae_preferences_v1` | JSON string |
| **Portal Auth & Active Tab Session** | `string` | `bae_site_authenticated`, `bae_active_tab_v1`, `bae_settings_subtab_v1` | `string` | Browser Cookie (`30d`) / `sessionStorage` | `string` |

---

### Table 5 — PostgreSQL Table Specification (`supabase/schema.sql`)

| Table | Primary Key | Key Columns & Types | Indexes, RLS & Realtime |
| :--- | :--- | :--- | :--- |
| `public.entries` | `id bigint` | `created_at timestamptz`, `updated_at timestamptz`, `profile_id text`, `"profile name" text`, `name text`, `remark text`, `payload json` | `entries_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public.growth` | `id bigint` | `created_at timestamptz`, `profile_id bigint`, `date date`, `time time`, `daily_weight real`, `daily_length real`, `temperature real`, `remark text`, `name varchar` | `growth_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public.routine` | `id bigint` | `created_at timestamptz`, `profile_id bigint`, `date date`, `time time`, `"emb_mL" integer`, `"formula_mL" integer`, `feed_duration_min integer`, `feeding_method varchar`, `diaper varchar`, `"diaper load" smallint`, `stool varchar`, `name varchar`, `remark text` | `routine_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public.notes` | `id bigint` | `created_at timestamptz`, `profile_id bigint`, `name varchar`, `notes text`, `remark text` | `notes_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public.nursing` | `id bigint` | `created_at timestamptz`, `profile_id bigint`, `date date`, `time time`, `name varchar`, `remark text`, `"sessionType" varchar`, `method varchar`, `side varchar`, `"durationMin" smallint`, `"leftDurationMin" smallint`, `"rightDurationMin" smallint`, `"volumeMl" smallint`, `"leftVolumeMl" smallint`, `"rightVolumeMl" smallint`, `"storageLocation" varchar`, `"stashItemId" varchar`, `"comfortLevel" varchar` | `nursing_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public.songs` | `id bigint` | `created_at timestamptz`, `name varchar`, `"songName" varchar`, `"songURL" text`, `remark text`, `profile_id bigint` | `songs_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public.songs_duplicate` *(rec: `milk_formula`)* | `id bigint` | `created_at timestamptz`, `name varchar`, `profile_id bigint`, `remark text`, `"minMlPerKg" smallint`, `"maxMlPerKg" smallint`, `"feedsPerDay" real`, `"targetRangePct" smallint`, `"waterMl" smallint`, `scoops smallint`, `"powderG" real`, `"resultantMl" real`, `"prepNote" text`, `"caloriesKcal" real` | `songs_duplicate_profile_id_idx`, `replica identity full`, RLS + Realtime |

---

### Table 6 — Optional Future Relational Schema Promotions

| Proposed Dedicated Table | Replaces Current Source | Key Indexed Columns | Rationale |
| :--- | :--- | :--- | :--- |
| `public.milk_stash_items` | `entries` (`milk_stash_item`) | `profile_id bigint`, `expressed_date date`, `location text`, `status text`, `remaining_volume_ml int`, `thawed_at timestamptz`, `source_session_id bigint` | Enables server-side FIFO expiration queries and push-notification triggers. |
| `public.user_preferences` | `entries` (`setting:*`) | `user_id uuid`, `unit_system text`, `theme_mode text`, `formula_settings jsonb`, `breastfeeding_schedule jsonb`, `song_player_settings jsonb` | Per-user preferences when transitioning from shared family passkey (`bae_Key`) to Supabase Auth JWTs. |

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
