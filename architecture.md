# BaeLove — System & Data Architecture

## 1. High-Level System Topology

BaeLove is a **TypeScript React 19 SPA** powered by **Vite 8** and **Tailwind CSS v4**, served by a lightweight **Express (`server.ts`)** backend that hosts the production static bundle and proxies server-side **Google Gemini AI** requests (`/api/gemini`, `/api/health`) without exposing API secrets to the browser. All clinical and daily care data persists directly in **Supabase Postgres** with live **Supabase Realtime (`postgres_changes`)** multi-device synchronization, while device-specific display zoom, playback/alarm preference caches, and password-gate sessions are stored in browser cache (`localStorage`) and cookies. Client-side full profile backups compile loaded tables into downloadable `.zip` archives of `.xlsx` spreadsheets using **JSZip** and **SheetJS (`xlsx`)**.

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                        Client SPA (React 19 + Vite 8)                        │
│                                                                              │
│  ┌──────────────────────┐   ┌─────────────────────────────────────────────┐  │
│  │  src/appConfig.ts    │◄──┤ Views: Overview · Growth · Routine ·        │  │
│  │  Single Source of    │   │ Nursing · Milestones · Settings Hub (7 tabs)│  │
│  │  Truth (APP_CONFIG)  │   └──────────────────────┬──────────────────────┘  │
│  └──────────┬───────────┘                          │                         │
│             │               ┌──────────────────────▼──────────────────────┐  │
│             └──────────────►│          AppContext (Global Store)          │  │
│                             │  • Optimistic State + Realtime Listeners    │  │
│                             │  • Growth Smoothing & Velocity Config Sync  │  │
│                             │  • Preferences Cache (localStorage + Cookie)│  │
│                             │  • Page Auto-Refresh Scheduler (30m default)│  │
│                             │  • GlobalSongPlayer (YT API + Audio, Loops) │  │
│                             │  • AlarmModalManager (Non-Interrupting Web  │  │
│                             │    Audio Chimes + Quiet Hours + Snooze)     │  │
│                             │  • Profile ZIP/XLSX Backup Exporter         │  │
│                             └───────┬──────────────────────────┬──────────┘  │
│                                     │                          │             │
│           ┌─────────────────────────▼───────┐      ┌───────────▼──────────┐  │
│           │  entriesStorage.ts              │      │ careTablesStorage.ts │  │
│           │  (public.entries JSON envelope) │      │ (growth/routine/notes│  │
│           │                                 │      │  nursing/songs/      │  │
│           │                                 │      │  alarms/appConfig)   │  │
│           └─────────────────────────┬───────┘      └───────────┬──────────┘  │
└─────────────────────────────────────┼──────────────────────────┼─────────────┘
                                      │ Supabase JS SDK (HTTPS + WSS Realtime)
                                      ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        Supabase Managed PostgreSQL                           │
│  • public.entries    (profiles, clinical checkups, fetal scans, milestones,  │
│                       kicks, love notes, milk_stash_item, settings incl.     │
│                       breastfeeding_schedule, breastfeeding_freshness,       │
│                       song_player_settings)                                  │
│  • public.growth     (daily weight, length, temperature, caregiver, remark)  │
│  • public.routine    (EBM mL, formula mL, duration, method, diapers, stool)  │
│  • public.notes      (ad-hoc caregiver notes)                                │
│  • public.nursing    (expression & latching sessions, durations, volumes)    │
│  • public.songs      (up to 10 playable lullaby / music URLs + volume)       │
│  • public.alarms     (scheduled care alarms, categories, repeat, alarmVolume)│
│  • public."appConfig"(MilkFormulaConfig, ScoopPrepRow, GrowthFormulaConfig   │
│                       [growthSmooth, growthDays, velocityDays],              │
│                       AlarmPreferences)                                      │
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
| `src/appConfig.ts` | Centralized configuration object (`APP_CONFIG`) for UI, Zoom, Auto-Refresh, Auth, Storage (`entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, `alarms`, `milkFormula`), Calendar, Feeding (`defaultMilkFormula`, `milkPrep.standardScoopRows`), Breastfeeding/Stash, Diapers, Clinical Thresholds (`weightProjection` defaults), Responsive Charts, AI limits, Song Player, and Care Alarms. |
| `src/types/index.ts` | Complete TypeScript domain contracts (`ChildProfile`, `BabyMeasurement`, `FetalMeasurement`, `GrowthRecord`, `RoutineRecord`, `NoteRecord`, `NursingRecord`, `SongRecord`, `AlarmRecord`, `AlarmPreferences`, `GrowthFormulaConfig`, `GrowthSmoothingMethod`, `MilkFormulaTableRecord`, `SongPlayerSettings`, `BreastfeedingSession`, `MilkStashItem`, `MilkStashMovement`, `MilkContainerType`, `MilkFreshnessConfig`, `BreastfeedingScheduleSettings`, `DisplayZoomSettings`, `AutoRefreshSettings`, `FormulaSettings`). |
| `src/context/AppContext.tsx` | Unified state store, Supabase hydration, Realtime subscriptions (`entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, `alarms`, `appConfig`), optimistic CRUD, profile-scoped `activeMilkFormulaConfig`, `activeScoopPrepRows`, `activeGrowthFormulaConfig`, and `activeAlarmPreferences` with Save/Reset Defaults, song playback state (incl. per-song volume & sleep timer), circadian theme scheduler, and browser preferences cache (`bae_preferences_v1`). |
| `src/lib/supabase.ts` | Supabase client initialization (`VITE_SUPABASE_URL` origin normalization, `VITE_SUPABASE_ANON_KEY`) and exported table constants (`ENTRIES_TABLE`, `GROWTH_TABLE`, `ROUTINE_TABLE`, `NOTES_TABLE`, `NURSING_TABLE`, `SONGS_TABLE`, `ALARMS_TABLE`, `MILK_FORMULA_TABLE`). |
| `src/lib/entriesStorage.ts` | Polymorphic repository for `public.entries` (52-bit FNV-1a deterministic bigint hashing, paginated fetching, upsert/delete, Realtime payload parsing for all `EntryType` values and `SettingKey` values). |
| `src/lib/careTablesStorage.ts` | Dedicated relational repositories for `public.growth`, `public.routine`, `public.notes`, `public.nursing`, `public.songs` (incl. `volume`), `public.alarms` (incl. `alarmVolume`), and `public."appConfig"` (incl. `growthSmooth`, `growthDays`, `velocityDays`, alarm preferences, milk formula, scoop rows), with profile-ID bridging (`profileId` ↔ `entries.id`), `int2`/`float4` write resilience, missing-column retry resilience, and Realtime listeners. |
| `src/utils/growthSmoothing.ts` | Age-normalized WHO 2006 LMS Z-space smoothing engine (`moving_average`, Cleveland 1979 tricube `loess`, continuous-time `ewma`, `none`), inverse Box-Cox LMS conversion back to kg (`computeSmoothedWeightTimeline`), and lookback-window weight velocity calculator (`computeWeightVelocity` using `velocityDays`). |
| `src/utils/profileBackupExport.ts` | Client-side per-profile full backup exporter (`exportProfileBackupZip`) using `jszip` and `xlsx` to compile all profile-scoped tables and settings snapshots into individual auto-sized `.xlsx` spreadsheets inside a timestamped `.zip` archive. |
| `src/utils/alarmTrigger.ts` | Alarm scheduling evaluator, repeat-rule next-fire calculation, Quiet Hours enforcement, and independent Web Audio API synthesized chime generator (`nursery-chime`, `gentle-bell`, `lullaby-box`, `soft-pulse`) that plays without interrupting active song playback. |
| `src/utils/songUrlParser.ts` | Strict URL validator & provider parser (http/https only, allowlisted YouTube/YouTube Music/Spotify/SoundCloud/Vimeo ID extraction and direct HTML5 audio detection). |
| `src/utils/chartZoom.ts` | Auto-zoom range computation (`computeAutoZoomRange`), nice 1-2-2.5-5 axis scale & tick calculation (`computeNiceAxisScale`), and compact number formatting (`formatCompactNumber`) used across growth, routine, and nursing charts. |
| `src/components/common/GlobalSongPlayer.tsx` | Persistent cross-tab playback engine using YouTube IFrame Player API, native `<audio>`, and allowlisted embeds with reliable `Loop One` / `Loop All` handling, per-song saved volume synchronization, speed, mute, auto-next, and sleep timer support. |
| `src/components/common/AlarmModalManager.tsx` | Global background alarm tick scheduler, auto-cleanup runner, and ringing alarm popup modal supporting Snooze, Dismiss, and independent Web Audio playback. |
| `src/hooks/useChartContainerWidth.ts` | `ResizeObserver` hook + `getFigureZoomScale()` helper driving responsive & auto-scaled charts across all tabs. |
| `src/utils/cookieUtils.ts` | Cookie read/write/JSON helpers used for `bae_site_authenticated`, `bae_preferences_v1`, and `bae_display_zoom_v1`. |
| `src/utils/careInterpreter.ts` | Clinical calculations: temperature classification, BMI calculation, smoothed-weight-anchored daily milk targets, 60-min feed session merging, next-feed rhythm blending, and diaper hydration evaluation. |
| `src/components/views/*` | `GrowthDashboardView` (Overview), `GrowthTabView`, `RoutineView`, `BreastfeedingView`, `MilestonesView`, `SettingsAndProfilesView`, `SongListSettingsTab`, `AlarmsSettingsTab`, `HistoryLogsView`. |
| `src/components/charts/*` | `InteractiveGrowthChart` (with separate Logged & Fitted rows), `FetalBiometricsChart`, `GrowthSecondaryCharts` (Temperature-first 2×2 grid), `RoutineTrendCharts`, `BreastfeedingTrendCharts` (auto-scaled X & Y axes). |
| `src/components/modals/*` | `LogMeasurementModal` (dual current checkup / upcoming visit alarm mode), `EditAuthModal` (checkbox confirmation), `CardDetailPopupModal`, `MilkPrepReferenceModal`, `FormulaSourceModal`, `AskGeminiModal`, `MassImportModal`, `OptimizeHistoryModal`, `ExportReportModal`, `ProfileModal`, `EditCareRecordModal`. |
| `src/components/layout/Navbar.tsx` | Navigation shell, profile switcher, top-bar Song Play/Pause + Song Selection Dropdown (with per-song volume), Settings dropdown 7-sub-tab shortcuts, and inline Percent Zoom controls. |
| `supabase/schema.sql` | Idempotent Postgres DDL for `entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, `alarms`, `appConfig`, indexes, `replica identity full`, `supabase_realtime` publication, and universal RLS helper (`sync_app_table_access()`). |

---

## 3. Centralized Configuration Architecture (`src/appConfig.ts`)

All operational constants, clinical thresholds, storage identifiers, and responsive chart parameters are consolidated inside `APP_CONFIG` (`src/appConfig.ts`) to prevent drift between UI copy, chart rendering, and business logic.

| Config Section | Key Parameters | Primary Consumers |
| :--- | :--- | :--- |
| `APP_CONFIG.ui` | `defaultUnitSystem`, `defaultThemePreference` (`'auto'`), `preferencesCache` (`bae_preferences_v1`, session tab keys), `themeSchedule` (`06:00`/`19:00`), `viewport`, `loveNotes`, `foldedLogPreviewCount` (`5`), `zoom` (`minPct: 75`, `maxPct: 200`, `stepPct: 5`, `presets`, `effectiveWordMaxPct: 200`), `autoRefresh` (`defaultEnabled: true`, `defaultIntervalMinutes: 30`, `minMinutes: 1`, `maxMinutes: 1440`, `presetsMinutes`) | `App`, `AppContext`, `Navbar`, `SettingsAndProfilesView`, `useChartContainerWidth`, `GrowthTabView`, `RoutineView`, `BreastfeedingView`, `HistoryLogsView` |
| `APP_CONFIG.auth` | `cookieName` (`bae_site_authenticated`), `sessionDurationDays` (`30`), `defaultCookieDays` (`365`), `deleteFallbackKeywords` | `PasswordGate`, `AppContext`, `cookieUtils` |
| `APP_CONFIG.storage` | `tables` (`entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, `alarms`, `milkFormula`), `pageSize` (`1000`), `realtimeEventsPerSecond` (`10`), `autoSyncThrottleMs` (`20000`) | `supabase.ts`, `entriesStorage.ts`, `careTablesStorage.ts`, `AppContext.tsx` |
| `APP_CONFIG.calendar` | `daysPerWeek`, `daysPerMonth` (`30.4375`), `daysPerYear`, `msPerDay`, `autoAgeAxisThresholds`, `adaptiveAgeLabelThresholds` | `ageCalculator.ts`, `growthSmoothing.ts`, all charts & views |
| `APP_CONFIG.feeding` | `defaultMilkFormula` (`150–200 mL/kg`, `6 feeds/day`, `targetRangePct: 50`), `minMilkTargetAgeDays` (`6`), `sessionMergeGapMin` (`60`), `nextFeedPrediction`, `intervalSummary`, `methodOptions`, `milkPrep` | `careInterpreter.ts`, `RoutineView`, `RoutineTrendCharts`, `GrowthDashboardView`, `MilkPrepReferenceModal`, `FormulaSourceModal` |
| `APP_CONFIG.breastfeeding` | `defaultLoggedBy` (`'Mum'`), `defaultSchedule` (`3h`, `8 sessions`, `600 mL`, `pump`, `06:00`), `intervalHoursBounds`, `sessionsTargetBounds`, `volumeTargetBounds`, `timerTickActiveMs` (`1000`), `clockRefreshIdleMs` (`30000`), `minScheduleSlotGapMin`, `maxScheduleSlots`, `defaultChartSpans` (`14D`/`8W`/`6M`, `maxAllDailyDays: 90`), `storageShelfLifeHours` (CDC/AAP incl. `thawedAtRoom`), `expiringSoonThresholdHours`, `defaultFreshnessConfig` (`calculationMode`, 6 condition rules), `containerTypes`, `expressionMethods`, `breastSides`, `storageLocations`, `stashLocations`, `comfortLevels` | `AppContext`, `BreastfeedingView`, `BreastfeedingTrendCharts` |
| `APP_CONFIG.diaper` | `defaultLoad` (`x1`), `presets`, `dailyWetHydrationBenchmark` (`6`), `stoolTypeOptions` | `RoutineView`, `RoutineTrendCharts`, `GrowthDashboardView`, `careInterpreter.ts` |
| `APP_CONFIG.clinical` | `temperatureC` (`lowMaxExclusive: 36.0`, `normalMaxInclusive: 37.4`, `feverMinInclusive: 38.0`), `defaultFormulaSettings`, `fetal` (`kickCounterTarget: 10`), `weightProjection` (`defaultGrowthSmooth: 'moving_average'`, `defaultGrowthDays: 14`, `defaultVelocityDays: 14`, `minWindowDays: 1`, `maxWindowDays: 365`, Cole 1995 LMS autocorrelation & shrinkage params) | `growthSmoothing.ts`, `careInterpreter.ts`, `GrowthSecondaryCharts`, `GrowthDashboardView`, `GrowthTabView`, `RoutineView`, `FormulaSourceModal`, `InteractiveGrowthChart`, `FetalBiometricsChart` |
| `APP_CONFIG.charts` | WHO/fetal zoom spans, `routineSpans`, `milkIntakeBar`, `responsive` (`resizeThresholdPx`, `growthMain`, `fetalMain`, `growthSecondaryGrid`, `routine`, `breastfeeding`) | `useChartContainerWidth`, `chartZoom.ts`, `InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts`, `RoutineTrendCharts`, `BreastfeedingTrendCharts` |
| `APP_CONFIG.ai` | `geminiEndpoint`, `healthEndpoint`, `optimizeHistory`, `massImport`, `contextLimits`, `starterPrompts` | `AskGeminiModal`, `MassImportModal`, `OptimizeHistoryModal`, `geminiContextBuilder.ts` |
| `APP_CONFIG.songs` | `maxSongs` (`10`), `defaultLoggedBy` (`'Mum'`), `playbackRates` (`0.5–2×`), `sleepTimerPresetsMin` (`0, 15, 30, 45, 60`), `loopModes` (`off`/`one`/`all`), `defaultPlayerSettings` | `AppContext`, `Navbar`, `SongListSettingsTab`, `GlobalSongPlayer` |
| `APP_CONFIG.alarms` | `defaultLoggedBy` (`'Mum'`), `defaultSound` (`'nursery-chime'`), `defaultVolume` (`80`), `defaultStatus` (`'active'`), `defaultRepeatRule` (`'once'`), `defaultCategory` (`'custom'`), `defaultSnoozeMinutes` (`5`), `snoozePresetsMinutes`, `defaultPreferences`, `labelPresets` (incl. `Paediatric Checkup`, `Vaccination Visit`), `soundOptions`, `statusOptions`, `repeatRuleOptions`, `categoryOptions` | `AppContext`, `AlarmsSettingsTab`, `AlarmModalManager`, `alarmTrigger.ts`, `LogMeasurementModal`, `RoutineView`, `BreastfeedingView` |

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
| `loggedBy` | `string \| undefined` | `name` | `varchar` | Caregiver (default `'Mum'`) |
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
| `name` | `string \| null` | `name` | `varchar` | Caregiver (default `'Mum'`) |
| `songName` | `string \| null` | `"songName"` | `varchar` | Custom song name shown in top-bar dropdown |
| `songURL` | `string \| null` | `"songURL"` | `text` *(legacy `json` compatible)* | Validated http(s) URL (YouTube/YT Music/audio) |
| `volume` | `number \| null` | `volume` | `int2` (`smallint`) | Per-song playback volume (`0–100`, default `80`); auto-applied when track activates |
| `remark` | `string \| null` | `remark` | `text` | Optional remark / lullaby note |
| `profile_id` | `number \| null` | `profile_id` | `int8` (`bigint`) | Profile numeric ID (`null` = shared across profiles) |

---

### Table 2B — Dedicated Table: `public.alarms` (App → Database 1:1 Mapping)

| App Datapoint (`AlarmRecord`) | App TypeScript Type | DB Column (`public.alarms`) | PostgreSQL Type | Sync & Mapping Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `id` | `int8` (`bigint` PK) | Identity primary key |
| `created_at` | `string` (ISO-8601) | `created_at` | `timestamptz` | Default `now()` |
| `profile_id` | `number \| null` | `profile_id` | `int8` (`bigint`) | Profile numeric ID (`null` = shared) |
| `name` | `string \| null` | `name` | `varchar` | Caregiver (default `'Mum'`) |
| `alarm_label` | `string \| null` | `alarm_label` | `text` | Reminder display title |
| `alarm_date` | `string \| null` | `alarm_date` | `date` | Optional scheduled date (`YYYY-MM-DD`) |
| `alarm_time` | `string \| null` | `alarm_time` | `time` | Normalized `HH:MM` (stored as `HH:MM:00`) |
| `repeat_rule` | `string \| null` | `repeat_rule` | `varchar` | `'once'`, `'daily'`, `'every_2h'`, `'every_3h'`, `'every_4h'`, `'weekdays'`, `'weekends'` |
| `category` | `string \| null` | `category` | `varchar` | `'feed'`, `'expression'`, `'checkup'`, `'vaccination'`, `'medication'`, `'supplement'`, `'routine'`, `'custom'` |
| `alarm_sound` | `string \| null` | `alarm_sound` | `varchar` | Synthesized sound preset (`'nursery-chime'`, `'gentle-bell'`, `'lullaby-box'`, `'soft-pulse'`, `'silent'`) |
| `alarmVolume` | `number \| null` | `"alarmVolume"` | `int2` (`smallint`) | Per-alarm volume (`0–100`, default `80`); editable inline from sound icon |
| `status` | `string \| null` | `status` | `varchar` | `'active'`, `'paused'`, `'snoozed'`, `'triggered'`, `'dismissed'` |
| `snooze_minutes` | `number \| null` | `snooze_minutes` | `int2` (`smallint`) | Snooze duration in minutes |
| `last_triggered_at` | `string \| null` | `last_triggered_at` | `timestamptz` | Last fire timestamp |
| `remark` | `string \| null` | `remark` | `text` | Optional notes (e.g. clinic/pediatrician details) |

---

### Table 2C — Dedicated Table: `public."appConfig"` (App → Database 1:1 Mapping)

| App Datapoint | App TypeScript Type | DB Column (`public."appConfig"`) | PostgreSQL Type | Sync & Mapping Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` / `created_at` / `name` / `profile_id` | `number` / `string` / `string \| null` / `number \| null` | `id`, `created_at`, `name`, `profile_id` | `int8`, `timestamptz`, `varchar`, `int8` | Identity primary key & active profile numeric ID |
| `remark` | `string \| null` | `remark` | `text` | Row kind discriminator: `'milk_formula_config'`, `'scoop_prep_row'`, `'growth_formula_config'`, or `'alarm_settings'` |
| `MilkFormulaConfig.*` (`minMlPerKg`, `maxMlPerKg`, `feedsPerDay`, `targetRangePct`) | `number` | `"minMlPerKg"`, `"maxMlPerKg"`, `"feedsPerDay"`, `"targetRangePct"` | `int2`, `int2`, `float4`, `int2` | Defaults: `150`, `200`, `6`, `50` |
| `ScoopPrepRow.*` (`waterMl`, `scoops`, `powderG`, `resultantMl`, `note`, `caloriesKcal`) | `number` / `string \| undefined` | `"waterMl"`, `scoops`, `"powderG"`, `"resultantMl"`, `"prepNote"`, `"caloriesKcal"` | `int2`, `int2`, `float4`, `float4`, `text`, `float4` | Auto-rounds on `22P02` if legacy columns are `int2` |
| `GrowthFormulaConfig.growthSmooth` | `GrowthSmoothingMethod` | `"growthSmooth"` | `varchar` | Normalized to `'moving_average'`, `'loess'`, `'ewma'`, or `'none'` |
| `GrowthFormulaConfig.growthDays` | `number` | `"growthDays"` | `int2` (`smallint`) | Smoothing lookback/bandwidth window in days (`1–365`, default `14`) |
| `GrowthFormulaConfig.velocityDays` | `number` | `"velocityDays"` | `int2` (`smallint`) | Weight velocity lookback window in days (`1–365`, default `14`) |
| `AlarmPreferences.*` | `AlarmPreferences` | `default_alarm_sound`, `default_alarm_volume`, `default_snooze_minutes`, `quiet_hours_enabled`, `quiet_hours_start`, `quiet_hours_end`, `quiet_hours_mode`, `auto_cleanup_enabled`, `auto_cleanup_hours` | `varchar`, `int2`, `int2`, `boolean`, `time`, `time`, `varchar`, `boolean`, `int2` | Synced profile-level alarm settings (`remark = 'alarm_settings'`) |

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
| **Browser Preferences Cache** | `BrowserPreferencesCache` | `unitSystem`, `themePreference`, `displayZoom`, `autoRefresh`, `songPlayer`, `alarmPreferences` | Typed JSON object | `localStorage['bae_preferences_v1']` + Cookie `bae_preferences_v1` | JSON string |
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
| `public.songs` | `id bigint` | `created_at timestamptz`, `name varchar`, `"songName" varchar`, `"songURL" text`, `volume smallint`, `remark text`, `profile_id bigint` | `songs_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public.alarms` | `id bigint` | `created_at timestamptz`, `name varchar`, `remark text`, `profile_id bigint`, `alarm_time time`, `alarm_label text`, `alarm_sound varchar`, `"alarmVolume" smallint`, `status varchar`, `alarm_date date`, `repeat_rule varchar`, `category varchar`, `snooze_minutes smallint`, `last_triggered_at timestamptz` | `alarms_profile_id_idx`, `replica identity full`, RLS + Realtime |
| `public."appConfig"` | `id bigint` | `created_at timestamptz`, `name varchar`, `profile_id bigint`, `remark text`, `"minMlPerKg" smallint`, `"maxMlPerKg" smallint`, `"feedsPerDay" real`, `"targetRangePct" smallint`, `"waterMl" smallint`, `scoops smallint`, `"powderG" real`, `"resultantMl" real`, `"prepNote" text`, `"caloriesKcal" real`, `"growthSmooth" varchar`, `"growthDays" smallint`, `"velocityDays" smallint`, `default_alarm_sound varchar`, `default_alarm_volume smallint`, `default_snooze_minutes smallint`, `quiet_hours_enabled boolean`, `quiet_hours_start time`, `quiet_hours_end time`, `quiet_hours_mode varchar`, `auto_cleanup_enabled boolean`, `auto_cleanup_hours smallint` | `app_config_profile_id_idx`, `replica identity full`, RLS + Realtime |

---

## 5. Clinical Analytics, Smoothing & Anchoring Pipeline

1. **WHO LMS Z-Space Weight Smoothing (`src/utils/growthSmoothing.ts`)**:
   - Combines birth weight, pediatric checkups (`baby_measurements`), and daily weigh-ins (`public.growth`) into a deduplicated chronological timeline (`computeSmoothedWeightTimeline`).
   - Converts each weight into an age-normalized WHO 2006 LMS Z-score, applies the DB-configured smoothing algorithm (`growthSmooth` over `growthDays` from `public."appConfig"`), and inverts back to kilograms via inverse Box-Cox LMS.
   - Supported methods: `moving_average` (trailing N-day rolling average), `loess` (Cleveland 1979 tricube-weighted local linear regression with adaptive neighborhood fallback), `ewma` (continuous-time exponential moving average `tau = (N+1)/2`), and `none` (raw values).
2. **Smoothed-Weight Anchoring**:
   - **Cole (1995) Conditional Weight Projection (`InteractiveGrowthChart`)**: Anchors directly on the smoothed weight (`anchorWeightKg`) and estimates the child's individual growth channel via Empirical Bayes shrinkage over smoothed Z-scores.
   - **Daily Milk Intake Recommendation (`careInterpreter.ts`, `RoutineView`, `GrowthDashboardView`, `CardDetailPopupModal`)**: Uses the latest smoothed weight (`smoothedWeightKg`) as the reference weight for `minMlPerKg–maxMlPerKg` daily targets when smoothing is active, reducing day-to-day scale fluctuation noise.
3. **Configurable Weight Gain Velocity (`computeWeightVelocity`)**:
   - Deduplicates same-day readings and computes `g/day` over the `[latestDate − velocityDays, latestDate)` lookback window configured in `public."appConfig"."velocityDays"`, falling back cleanly to the most recent prior measurement when weigh-ins are spaced further apart.

---

## 6. Responsive Chart Auto-Scaling & Zoom Architecture

1. **Container Width Tracking (`useChartContainerWidth`)**:
   - Every chart (`InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts`, `RoutineTrendCharts`, `BreastfeedingTrendCharts`) wraps its plot canvas in a `min-w-0 overflow-hidden` box observed via `ResizeObserver` (`resizeThresholdPx = 2`).
2. **Nursing Charts X & Y Auto-Scaling (`BreastfeedingTrendCharts`)**:
   - **X-Axis**: Filters and trims daily/weekly/monthly buckets to the active data span for each chart (`expression` vs `duration`) within the selected timeframe, scales SVG width directly to container width (`measuredVolW` / `measuredDurW`, with an `8px` minimum slot guard for ultra-dense ranges), scales bar width proportionally, and suppresses colliding penultimate/final tick labels.
   - **Y-Axis**: Uses `computeNiceAxisScale` from `src/utils/chartZoom.ts` driven strictly by plotted data values (including the daily volume goal only when empty or within 15% of goal) and calculates dynamic pinned Y-axis widths (`estimateYAxisWidth`) to prevent clipping on multi-digit values.
3. **Growth Chart Summary Strip (`InteractiveGrowthChart`)**:
   - Uses a fixed height (`h-[98px]` when smoothing is enabled; `h-[76px]` otherwise) with **Logged** values on Row 2 and **Fitted / Projected** values on Row 3 so hovering, scrubbing, and resetting never trigger vertical reflow.
4. **Independent Word & Figure Zoom (`DisplayZoomSettings`)**:
   - **Word Scale**: `clamp(overallPct × wordPct / 100, 70%, 200%)` is written to `document.documentElement.style.fontSize`, fluidly scaling all Tailwind `rem` typography and spacing.
   - **Figure Scale**: `getFigureZoomScale(displayZoom)` scales chart plot heights while keeping chart widths locked to 100% of the viewing container.

---

## 7. Audio Isolation, Backup Export & Security

- **Independent Song & Alarm Audio Channels**: `GlobalSongPlayer` manages YouTube IFrame API / HTML5 `<audio>` playback with reliable looping (`Loop One` / `Loop All`) and per-song volume (`public.songs.volume`), while `AlarmModalManager` synthesizes alert tones via standalone Web Audio API oscillators (`alarmTrigger.ts`) so alarms never pause, duck, or interrupt lullaby playback.
- **Per-Profile Full Backup Export (`profileBackupExport.ts`)**: Generates a client-side `.zip` archive (`DEFLATE`) containing individual `.xlsx` workbooks for every loaded relational and polymorphic table scoped to the chosen profile (including attached prenatal records for graduated baby profiles), plus a `Backup_Summary` sheet and multi-sheet `settings_snapshot.xlsx`.
- **Environment Isolation**: `GEMINI_API_KEY` stays strictly server-side in `server.ts` (`/api/gemini`). Browser code only holds `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- **Portal Gate & Record Modification Confirmation**: Site access is gated via `PasswordGate` (`bae_site_authenticated` 30-day cookie), while in-app record edits/deletes use quick checkbox confirmation (`EditAuthModal`) to prevent accidental edits without requiring password re-entry.
- **Realtime Conflict Safety**: `AppContext` attaches Supabase Realtime listeners for `entries`, `growth`, `routine`, `notes`, `nursing`, `songs`, `alarms`, and `appConfig`, merging remote inserts/updates deterministically by ID and throttling automatic focus/visibility resyncs to `APP_CONFIG.storage.autoSyncThrottleMs` (`20s`).
