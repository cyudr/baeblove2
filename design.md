# BaeLove — Product & UI Design Specification

## 1. Vision & Design Philosophy

**BaeLove** is a warm, clinical-grade pregnancy, newborn, and infant care companion designed for parents, partners, and caregivers. It pairs authoritative pediatric and obstetric biometry (WHO 2006 Child Growth Standards, Cole 1995 conditional weight projection, Cleveland 1979 LOESS / WHO LMS Z-space smoothing, Hadlock fetal ultrasound curves, CDC/AAP breastmilk storage safety guidelines) with fast, low-friction daily logging for feeds, diapers, vitals, latching, milk expression, stored breastmilk inventory, care alarms, and lullaby playback.

### Aesthetic Direction
- **Editorial Clinical Warmth**: Warm stone neutrals (`stone-50` / `stone-950`) paired with calm semantic accents — **Emerald** (growth, milk intake, fresh stash), **Sky** (diaper hydration, hand expression), **Amber** (temperature, latching, fitted/LOESS trend badges, use-soon alerts), **Teal/Violet/Indigo** (length, cranial biometry, weight projection), and **Rose** (pregnancy mode, fever & expiration alerts).
- **Typographic Precision**: Sans-serif editorial headings paired with `font-mono tabular-nums` on every measurement, timer, volume, percentile, and timestamp so numbers remain vertically aligned during live updates.
- **Consistent Caregiver Attribution**: All logging forms, modals, and history tables uniformly label logger attribution as **Caregiver** (defaulting to `'Mum'`).
- **Automatic Circadian Theme**: Automatically shifts between **Light** (`06:00–18:59`) and **Dark** (`19:00–05:59`) local time (`APP_CONFIG.ui.themeSchedule`), with a manual override saved via the `theme` setting.
- **Zero-Overflow Fit-to-Width Visuals & Persistent Display Zoom**: Every SVG and bar chart dynamically adapts to its exact container width via `ResizeObserver` (`useChartContainerWidth`) so no horizontal page overflow occurs at any screen width, while a persistent **Display Zoom (%)** system lets each device independently scale **Overall**, **Word**, and **Figure** sizes (`75%–200%` in `5%` steps, saved in browser `localStorage` and cookies).

---

## 2. Application Shell & Navigation

### Top Navigation Bar (`Navbar`)
- **Primary Tabs (5 views)**:
  1. `Overview` — High-level daily care snapshot with interactive drill-down popups.
  2. `Growth` — Biometric WHO/fetal charts, 2×2 vitals grid, paediatric checkups & upcoming visit scheduling, and daily growth logs.
  3. `Routine` — Smoothed-weight-anchored milk intake targets, feeding & diaper trend analytics, and quick routine logging.
  4. `Nursing` — Live latching & expression timers, expression schedule, breastmilk storage & inventory tracker with configurable freshness formulas, and auto-scaled output/duration trends.
  5. `Stages & Milestones` — Developmental stages, milestone checklists, and milestone completion records.
- **Top-Right Utility Controls (Dynamic Responsive Layout)**:
  - Sticky header dynamically switches between a single-row wide desktop layout and a clean two-row layout on compact/split-screen/zoomed desktop viewports so **Brand**, **Profile Switcher**, **Song Player**, **Refresh**, **Theme**, and **Settings** always stay visible without horizontal clipping.
  - **Active Profile Switcher**: Instant toggle between pregnancy (`fetal`) and child (`baby`) profiles.
  - **Top-Bar Song Player & Song Dropdown**: Compact one-tap **Play / Pause** button paired with a **Song Selection Dropdown** showing saved song names (up to 10 from `public.songs`), per-song volume indicator & control, active playing indicator, reliable Loop/Speed/Mute toggles, and a direct shortcut to `Settings → Song List`. Audio stays alive via `GlobalSongPlayer` while switching tabs and is never interrupted by care alarms.
  - **Refresh & Theme Toggle**: Manual Supabase sync button and quick Light/Dark theme override.
  - **Settings Dropdown**:
    - Direct sub-tab shortcuts into the consolidated **7-sub-tab** `Settings & Profiles` view (`Profiles`, `History`, `Formulas & Export`, `Song List`, `Alarms`, `Security & Lock`, `Preferences`).
    - Inline **Percent Zoom (%)** control with target selector (`Overall`, `Word`, `Figure`), `-` / `+` 5% step buttons, live percentage readout, and `100%` reset.

---

## 3. View-by-View UX Design

### 3.1 Overview Tab (`GrowthDashboardView`)
- **Classic Profile Header Card**: Clean summary banner showing active profile identity, adaptive age (days / weeks+days / months+days / years+months) or gestational week progress bar, quick measurement logging, and Ask Gemini button.
- **Growth Overview Grid**:
  - Displays summary tiles for **Weight** (showing latest logged weight followed by fitted/LOESS smoothed weight and DB-configured lookback weight velocity), **Length**, **Cranial (Head Circumference)**, and **BMI & Temperature**.
  - **Interactive Detail Popups (`CardDetailPopupModal`)**: Clicking any Growth Overview tile — including **BMI & Temperature** — opens a rich detail modal containing clinical interpretation, smoothed/LOESS weight info after latest values, guidance bullets, key metrics, and the **full interactive chart** directly inside the popup rather than redirecting away from Overview.
- **Routine Overview — 2×2 Interactive Grid**:
  - Organized in a balanced **2×2 grid**: (1) **Milk Intake Today** (anchored on smoothed weight when smoothing is enabled), (2) **Next Feed Timing**, (3) **Diaper Output & Hydration**, and (4) **Feeding & Diaper Rhythm**.
  - Clicking any Routine Overview card opens its full detail popup with summary KPIs, clinical context, and its **full interactive chart** (Milk Intake Trend, Diaper Trend, or Feed vs Diaper Interval chart).
- **Pregnancy Mode (`fetal` profile)**:
  - Displays gestational countdown, EFW/biometry summary cards, and an integrated ACOG **"Count to 10" Kick Counter** (`APP_CONFIG.clinical.fetal.kickCounterTarget`).

### 3.2 Growth Tab (`GrowthTabView`)
- **Concise Header Card**: Focused profile & quick-log bar featuring **Log Paediatric Checkup (or Upcoming)**, which opens a dual-mode modal (`LogMeasurementModal`) that toggles between:
  - **Log Current Visit**: Saves biometric checkup measurements (`weight`, `length`, `head circumference`, notes, caregiver) into `baby_measurements`.
  - **Schedule Upcoming Visit**: Creates a scheduled care alarm in `public.alarms` with paediatric categories (`Paediatric Checkup`, `Vaccination`, etc.).
- **Primary Interactive Growth Chart (`InteractiveGrowthChart` / `FetalBiometricsChart`)**:
  - Dynamically scales to 100% of viewing width (`APP_CONFIG.charts.responsive.growthMain` / `fetalMain`).
  - Baby mode plots WHO 2006 3rd–97th and 15th–85th percentile bands, 50th median, exact logged points, hover/touch scrubber, pinch/wheel zoom, the plotted **DB-configured smoothed WHO LMS trajectory** (`growthSmooth`: `moving_average` / `loess` / `ewma` / `none` over `growthDays`), and **Cole (1995) conditional weight projection** anchored directly on the smoothed weight (`APP_CONFIG.clinical.weightProjection`).
  - **Zero-Shift Multi-Row Summary Strip**: Displays **Logged** values (Row 2) and **Fitted (LOESS / MA / EWMA) or Projected** values (Row 3) on **separate rows** (`h-[98px]` when smoothing is active; `h-[76px]` otherwise) across idle, hover, and scrubbing states, eliminating horizontal crowding and vertical layout shift.
- **Weight Metric Cards & Velocity**:
  - Every weight summary card across Overview, Growth, Routine, and Detail Popups displays the fitted/smoothed weight badge immediately after the latest logged value, and computes weight gain velocity (`g/day`) using the DB-configured `velocityDays` lookback window.
- **Always-2×2 Vitals & Biometrics Chart Grid (`GrowthSecondaryCharts`)**:
  - Permanently structured as a **2×2 grid** (`grid-cols-2`) that dynamically fits viewing width across mobile, tablet, and desktop.
  - **Card Order (Temperature First)**:
    1. **Temperature** — Normal zone (`36.0–37.4°C`), elevated band (`37.5–37.9°C`), and dashed fever line (`≥ 38.0°C`), driven by `APP_CONFIG.clinical.temperatureC`.
    2. **Length** — WHO 2006 length-for-age curve & scrubber.
    3. **BMI** — WHO 2006 BMI-for-age curve computed from matched weight + length dates.
    4. **Cranial** — WHO 2006 head circumference curve & scrubber.
- **Foldable Log Cards (Last 5 Entries Preview)**:
  - **Clinical Measurement Logs & Visit History (`Pediatric Checkups`)** displayed **above** **Logged Daily Growth Entries**.
  - Both cards are **foldable**, defaulting to the **last 5 entries** (`APP_CONFIG.ui.foldedLogPreviewCount = 5`) and expanding/collapsing smoothly with a single click anywhere on the card header or expand button.

### 3.3 Routine Tab (`RoutineView`)
- **Concise Header Card**: Clean date selector, quick log bar, Milk Prep calculator trigger, Add to Alarm action, and AI modal trigger.
- **Milk Intake vs Recommended Progress Bar & Formula Config (`MilkFormulaConfig`)**:
  - Weight-based pediatric daily range (default `150–200 mL/kg/day`, `feedsPerDay = 6`, `targetRangePct = 50%`, active from `Day 6+` via `APP_CONFIG.feeding.defaultMilkFormula`), **anchored on the profile's smoothed weight** (showing latest and smoothed/LOESS reference weight) and persisted per profile in Supabase (`public."appConfig"`) with **Save to DB** and **Reset Defaults** controls reflected across Routine, Overview, and Formula Sandbox.
  - **Milk Preparation Reference (`ScoopPrepRow[]`)**: Standard scoop-based preparation table (default 7 tin rows retained in `APP_CONFIG.feeding.milkPrep.standardScoopRows`) supports inline editing, adding/removing rows persisted to Supabase, dynamic weighed target calculator ratio derivation, and **Reset Defaults**.
  - Feeds logged within `60 min` (`APP_CONFIG.feeding.sessionMergeGapMin`) merge into a single session.
  - Displays actual EBM/Formula slices plus projected remaining feeds using the rhythm-blended **Next Feed Prediction** model (`APP_CONFIG.feeding.nextFeedPrediction`).
- **Dynamic Fit-to-Width Routine Trend Charts (`RoutineTrendCharts`)**:
  - **Milk Intake Trend** (Daily stacked EBM/Formula bars + target overlays; Weekly/Monthly quartiles box plots).
  - **Diaper Output Trend** (Daily stacked Wet/Mixed/Dirty bars + dashed `≥ 6 wet+mixed/day` hydration benchmark line from `APP_CONFIG.diaper.dailyWetHydrationBenchmark`; Weekly/Monthly box plots).
  - **Feeding vs Diaper Interval Comparison** (Dual box plot / scatter comparison with smart X-axis label thinning driven by `APP_CONFIG.charts.responsive.routine`).
- **Foldable Logged Routine Entries Card**:
  - Defaults to the **last 5 entries** (`APP_CONFIG.ui.foldedLogPreviewCount = 5`), expandable with one click; supports filter, edit (protected by quick checkbox confirmation in `EditAuthModal`), and delete.

### 3.4 Nursing Tab (`BreastfeedingView` + `BreastfeedingTrendCharts`)
Harmonized visually with the Routine tab's rounded card surfaces, pill toggles, and tabular-numeric hierarchy (nav label **Nursing**, preserving internal tab ID `'breastfeeding'` and Supabase storage keys for seamless data continuity):
- **Live Session Timer Card**:
  - Includes a quick **Caregiver** input defaulting to **`Mum`** (`APP_CONFIG.breastfeeding.defaultLoggedBy`).
  - **Latching Mode**: Independent **Left** and **Right** live stopwatch clocks (`1s` active tick), automatic side switching, **Next Recommended Side** hint based on the last latch session, and one-tap save.
  - **Expression Mode**: Live stopwatch for **Pump** or **Hand Expression**, side selector (`Left`, `Right`, `Both`), quick volume input (`mL`), and direct storage destination (`Fed Fresh`, `Room Temp`, `Fridge`, `Freezer`, `Deep Freezer`).
- **Expression Schedule & Cadence Modal**:
  - Configures interval hours (`1–8h`, default `3h`), first session time (`06:00`), daily sessions target (`1–16`, default `8`), daily output goal (`50–3000 mL`, default `600 mL`), and preferred expression method (`pump` / `hand`).
  - Displays live countdown to the next scheduled expression, today's generated time slots, and one-tap **Add to Alarm** scheduling.
- **Breastmilk Storage & Inventory Tracker**:
  - **Container Type & Auto `type_time` Batch Labels**: Add & Edit Stash Batch supports selecting a **Container Type** (`Storage Bag`, `Bottle`, `Glass Jar`, `Silicone Pouch`, `Freezer Cube Tray`, `Other`). Batch labels automatically default to `type_time` (e.g., `Bag_20261208-0930`, `Bottle_20261208-0930`) and stay synced with Container Type, Expressed Date, and Expressed Time unless manually overridden by the user (with an `"Auto"` reset button).
  - **Configurable Freshness Formula & Per-Condition Rules (`MilkFreshnessConfig`)**:
    - Accessible from both the header (**Freshness Config**) and Inventory card (**Freshness Formula**), persisted to Supabase (`setting:breastfeeding_freshness`) with a **Reset to CDC / AAP Defaults** action.
    - Supports two selectable calculation formulas:
      - **Weighted Shelf-Life Budget** (`cumulative_fraction`, default): `Remaining = (1 − Σ Δtᵢ / Lᵢ) × L_current` — deducts fractional shelf life consumed across every recorded movement condition and caps thawed batches at their thawed window.
      - **Latest-Movement Anchor** (`movement_anchor`): `Remaining = L_active − (Now − t_anchor)` — calculates remaining time from the latest recorded movement/thaw timestamp (or expression time if unmoved).
    - Editable **Max Shelf Life (hours)** and **Use Soon Warn (hours)** for all 6 storage conditions (CDC/AAP defaults: Room `4h` / warn `1h`, Fridge `96h` / warn `24h`, Freezer `4380h` / warn `336h`, Deep Freezer `8760h` / warn `720h`, Thawed in Fridge `24h` / warn `6h`, Thawed at Room `2h` / warn `0.5h`).
  - **Inventory Movement Time Records & Lifecycle Actions**:
    - Both the inline **Move / Thaw** bar and changing Location inside **Edit Stash Batch** provide an editable **Movement Date & Time** (defaulting to current time, user-overridable) and **Caregiver** (default `Mum`). Each move appends to `movementHistory` (`MilkStashMovement[]`), updates `lastMovedAt`, and drives freshness calculation directly.
    - Moving from Freezer/Deep Freezer to Fridge/Room automatically flags thawing (`thawedAt = movedAt`) and enforces the thawed shelf-life rule; refreezing after thawing displays a caution indicator.
    - **Use / Deduct**: Supports partial or full volume deduction with editable **Use Date/Time** and **Caregiver** (`Mum`), plus optional auto-sync of an EBM bottle entry into `public.routine`.
    - Auto-creation link: Logging an expression stored in Room/Fridge/Freezer/Deep Freezer automatically creates a linked stash batch (`sourceSessionId` ↔ `stashItemId`) with inferred `containerType` and `type_time` batch label.
- **Auto-Scaled Nursing Trend Charts (`BreastfeedingTrendCharts`)**:
  - **Expression Output Trend** (stacked Pump vs Hand mL + daily goal line when relevant + Left/Right balance).
  - **Latching & Expression Duration Trend** (stacked Latching vs Expression minutes + Left/Right latch balance + Next Latch Side indicator).
  - **Auto-Scaling X & Y Axes**: Both charts automatically trim X-axis bounds to the active date/period span within the selected timeframe (`Daily` / `Weekly` / `Monthly`), fit smoothly to the card's container width with dynamic bar widths and non-overlapping tick thinning, and auto-scale the Y-axis tightly to plotted data via `computeNiceAxisScale` with dynamically sized pinned Y-axis widths.
- **Foldable Inventory & Session Log Cards**:
  - Both **Milk Stash Inventory** and **Logged Nursing Sessions** default to the **last 5 rows** (`APP_CONFIG.ui.foldedLogPreviewCount = 5`) and expand on click.

### 3.5 Settings & Profiles (`SettingsAndProfilesView`)
- Consolidated **7-sub-tab** hub (`Profiles`, `History`, `Formulas & Export`, `Song List`, `Alarms`, `Security & Lock`, `Preferences`).
- **Profiles Sub-Tab**:
  - Create, switch, edit, graduate (fetal → baby with prenatal history linkage), or delete profiles.
  - **Per-Profile "Export All" ZIP Backup**: Every profile row includes a one-click **Export All** button (`profileBackupExport.ts`) that compiles all loaded tables scoped to that profile into a downloadable `.zip` archive of individual `.xlsx` spreadsheets (`profile.xlsx` + `Backup_Summary`, `growth.xlsx`, `routine.xlsx`, `nursing.xlsx`, `notes.xlsx`, `songs.xlsx`, `alarms.xlsx`, `appConfig.xlsx`, `baby_measurements.xlsx`, `milk_stash.xlsx`, `milestones.xlsx`, `love_notes.xlsx`, prenatal tables when applicable, and `settings_snapshot.xlsx`).
- **Formulas & Export Sub-Tab**:
  - Configure fetal EFW formula, gestational calculation method, growth standard, and **DB-persisted Growth Smoothing & Weight Velocity** settings (`growthSmooth`, `growthDays`, `velocityDays` synced to `public."appConfig"`), plus clinical report export and JSON backup/restore.
- **Song List Sub-Tab (`SongListSettingsTab`)**:
  - Manage up to **10 custom songs** (`APP_CONFIG.songs.maxSongs = 10`) stored in Supabase `public.songs`, each with custom **Song Name**, **Song URL** (YouTube, YouTube Music, direct MP3/WAV/OGG/M4A audio links, Spotify, SoundCloud, Vimeo), **Per-Song Volume (`0–100%`, persisted in `songs.volume`)**, **Caregiver** (default `Mum`), and optional **Remark**.
  - **Playback Settings & Controls**: **Now Playing** transport (Play/Pause, Previous, Next, Stop, Show/Hide embed preview), reliable **Looping** (`No Loop`, `Loop One`, `Loop All`), **Playback Speed** (`0.5×`–`2×`), **Volume Slider & Mute** (synced with the active song's saved volume), **Shuffle**, **Auto-Next**, and **Sleep Timer** (`Off`, `15m`, `30m`, `45m`, `60m`) with live countdown and **Reset Controls**.
- **Alarms Sub-Tab (`AlarmsSettingsTab`)**:
  - Manage scheduled care alarms persisted in `public.alarms` across categories (`Feed`, `Expression`, `Paediatric Checkup`, `Vaccination`, `Medication`, `Supplement`, `Routine`, `Custom`), repeat rules (`Once`, `Daily`, `Every 2h/3h/4h`, `Weekdays`, `Weekends`), and synthesized sound presets (`Nursery Chime`, `Gentle Bell`, `Lullaby Box`, `Soft Pulse`, `Silent`).
  - Defaults the alarm list filter to **Active** alarms (with quick switches for All, Snoozed, Paused, Triggered/Dismissed).
  - Clicking the **sound icon** on any scheduled alarm row opens an inline **per-alarm volume popover (`alarmVolume` 0–100%)** with live chime preview, persisted directly to `public.alarms."alarmVolume"`.
  - **Global Alarm Preferences** (default sound, default volume, default snooze, Quiet Hours schedule & mode, Auto-Cleanup of old one-off alarms) persisted to `public."appConfig"` (`remark = 'alarm_settings'`).
  - Ringing alarm modals (`AlarmModalManager`) play via independent Web Audio API oscillators so they never pause or interrupt active song playback.
- **Security & Lock Sub-Tab**:
  - Manages site-level access lock (`PasswordGate`) and quick edit confirmation workflow (`EditAuthModal` checkbox confirmation).
- **Preferences Sub-Tab** (all settings persisted to browser cache `localStorage` + cookie, with a top-level **Reset Defaults** button):
  - **Measurement Units** toggle (`Metric` kg/cm/°C vs `Imperial` lb/in/°F).
  - **Appearance** selector (`Auto` local-time schedule vs manual `Light` / `Dark`).
  - **Page Auto-Refresh** control (`On` / `Off`, default **30 min**, quick interval presets `5m`–`2h` plus custom minutes input `1–1440 min`, pauses briefly while typing, restores active tab via `sessionStorage`).
  - **Display Zoom (%)** card with quick presets (`80%`, `90%`, `100%`, `110%`, `120%`), independent sliders & `±5%` buttons (`75%–200%`) for **Overall**, **Word**, and **Figure** zoom, and `Reset zoom to 100%`.

---

## 4. Tabulated Datapoint Persistence & 1-to-1 App-to-Database Mapping

### Table A — High-Level Feature → Persistence Overview

| Feature / UI Surface | Persistence Layer & Target | Storage Key / Table | Config Reference (`src/appConfig.ts`) |
| :--- | :--- | :--- | :--- |
| **Nursing Tab — Expression & Latching Sessions** (`BreastfeedingView`) | **Supabase Postgres** — Dedicated table `public.nursing` + Realtime (legacy `entries` rows read-compatible) | `public.nursing` | `APP_CONFIG.storage.tables.nursing`, `APP_CONFIG.breastfeeding.*` |
| **Song List & Top-Bar Player** (`SongListSettingsTab`, `Navbar`, `GlobalSongPlayer`) | **Supabase Postgres** — Dedicated table `public.songs` (incl. per-song `volume`) + Realtime; playback controls cached in browser + synced in `entries` | `public.songs`; `setting:song_player_settings`; `localStorage['bae_preferences_v1']` | `APP_CONFIG.storage.tables.songs`, `APP_CONFIG.songs.*` |
| **Care Alarms & Reminders** (`AlarmsSettingsTab`, `AlarmModalManager`, `LogMeasurementModal`, `RoutineView`, `BreastfeedingView`) | **Supabase Postgres** — Dedicated table `public.alarms` (incl. per-alarm `alarmVolume`) + Realtime; global preferences in `public."appConfig"` | `public.alarms`; `public."appConfig"` (`remark = 'alarm_settings'`) | `APP_CONFIG.storage.tables.alarms`, `APP_CONFIG.alarms.*` |
| **Growth Smoothing & Velocity Formula Config** (`InteractiveGrowthChart`, `GrowthDashboardView`, `GrowthTabView`, `RoutineView`, `SettingsAndProfilesView`) | **Supabase Postgres** — Dedicated table `public."appConfig"` + Realtime | `public."appConfig"` (`remark = 'growth_formula_config'`, cols `growthSmooth`, `growthDays`, `velocityDays`) | `APP_CONFIG.storage.tables.milkFormula`, `APP_CONFIG.clinical.weightProjection.*` |
| **Nursing Tab — Milk Stash Inventory & Movements** (`BreastfeedingView`) | **Supabase Postgres** (`public.entries` JSON envelope) + Realtime | `milk_stash_item:<id>` | `APP_CONFIG.breastfeeding.containerTypes`, `defaultFreshnessConfig` |
| **Nursing Schedule & Freshness Formula Settings** (`BreastfeedingView`) | **Supabase Postgres** (`public.entries` JSON envelope) + Realtime | `setting:breastfeeding_schedule`, `setting:breastfeeding_freshness` | `APP_CONFIG.breastfeeding.defaultSchedule`, `defaultFreshnessConfig` |
| **Daily Growth & Vitals** (`GrowthTabView`, `GrowthSecondaryCharts`, `Overview`) | **Supabase Postgres** — Dedicated table `public.growth` + Realtime | `public.growth` | `APP_CONFIG.storage.tables.growth`, `APP_CONFIG.clinical.temperatureC` |
| **Daily Feeding & Diaper Routine** (`RoutineView`, `RoutineTrendCharts`, `Overview`) | **Supabase Postgres** — Dedicated table `public.routine` + Realtime | `public.routine` | `APP_CONFIG.storage.tables.routine`, `APP_CONFIG.feeding.*`, `APP_CONFIG.diaper.*` |
| **Milk Intake Formula & Scoop Preparation** (`RoutineView`, `MilkPrepReferenceModal`, `Overview`, `FormulaSourceModal`) | **Supabase Postgres** — Dedicated table `public."appConfig"` + Realtime; defaults retained in `APP_CONFIG` | `public."appConfig"` (`remark`: `'milk_formula_config'` / `'scoop_prep_row'`) | `APP_CONFIG.storage.tables.milkFormula`, `APP_CONFIG.feeding.defaultMilkFormula`, `APP_CONFIG.feeding.milkPrep.standardScoopRows` |
| **Caregiver Notes** (`HistoryLogsView`) | **Supabase Postgres** — Dedicated table `public.notes` + Realtime | `public.notes` | `APP_CONFIG.storage.tables.notes` |
| **Profiles, Clinical Checkups, Fetal Scans, Milestones, Kicks, Love Notes** | **Supabase Postgres** (`public.entries` JSON envelope) + Realtime | `public.entries` | `APP_CONFIG.storage.tables.entries` |
| **Per-Profile Full Backup Export** (`SettingsAndProfilesView`, `profileBackupExport.ts`) | **Client-Side Archive Download** (`JSZip` + `SheetJS / xlsx`) | `<profile>-backup-<YYYY-MM-DD>.zip` | Compiles all loaded tables scoped to the selected profile into `.xlsx` files |
| **Browser Preferences Cache & Page Auto-Refresh** (`SettingsAndProfilesView`, `Navbar`) | **Browser Cache & Cookies** (`localStorage` + Cookie + `sessionStorage`) | `bae_preferences_v1`, `bae_active_tab_v1` | `APP_CONFIG.ui.preferencesCache`, `APP_CONFIG.ui.autoRefresh`, `APP_CONFIG.ui.zoom` |

---

### Table B — One-to-One Datapoint Name Matching (App → Database) & Data Types

#### 1. Dedicated Table: `public.nursing` (`BreastfeedingSession` / `NursingRecord`)

| App Datapoint Name (`BreastfeedingSession`) | App TypeScript Type | Database Table & Column (`public.nursing`) | PostgreSQL Data Type | Notes / Schema Review |
| :--- | :--- | :--- | :--- | :--- |
| `dbId` (UI `id = 'nursing-' + id`) | `number` (`string` in UI) | `nursing.id` | `int8` (`bigint` PK) | Auto-increment identity primary key |
| `createdAt` | `string` (ISO timestamp) | `nursing.created_at` | `timestamptz` | Default `now()` |
| `profileId` | `string` (bridged to numeric ID) | `nursing.profile_id` | `int8` (`bigint`) | Links to active profile's numeric `entries.id` |
| `date` | `string` (`YYYY-MM-DD`) | `nursing.date` | `date` | Session calendar date |
| `time` | `string` (`HH:MM`) | `nursing.time` | `time` | Session local clock time |
| `loggedBy` | `string \| undefined` | `nursing.name` | `varchar` | Caregiver (default `'Mum'`) |
| `notes` | `string \| undefined` | `nursing.remark` | `text` | Optional free-text remark |
| `sessionType` | `'expression' \| 'latch'` | `nursing."sessionType"` | `varchar` | Expression vs direct latching |
| `method` | `'pump' \| 'hand' \| undefined` | `nursing.method` | `varchar` | Expression method (`null` for latch) |
| `side` | `'left' \| 'right' \| 'both'` | `nursing.side` | `varchar` | Breast side(s) |
| `durationMin` | `number` | `nursing."durationMin"` | `int2` (`smallint`) | Total duration in whole minutes |
| `leftDurationMin` | `number \| undefined` | `nursing."leftDurationMin"` | `int2` (`smallint`) | Left breast duration (min) |
| `rightDurationMin` | `number \| undefined` | `nursing."rightDurationMin"` | `int2` (`smallint`) | Right breast duration (min) |
| `volumeMl` | `number \| undefined` | `nursing."volumeMl"` | `int2` (`smallint`) | Total expressed volume (mL) |
| `leftVolumeMl` | `number \| undefined` | `nursing."leftVolumeMl"` | `int2` (`smallint`) | Left expressed volume (mL) |
| `rightVolumeMl` | `number \| undefined` | `nursing."rightVolumeMl"` | `int2` (`smallint`) | Right expressed volume (mL) |
| `storageLocation` | `'fed-fresh' \| 'room' \| 'fridge' \| 'freezer' \| 'deep-freezer'` | `nursing."storageLocation"` | `varchar` | Milk storage destination |
| `stashItemId` | `string \| undefined` | `nursing."stashItemId"` | `varchar` | Cross-link to `milk_stash_item` in `entries` |
| `comfortLevel` | `'comfortable' \| 'tender' \| 'engorged' \| 'clogged'` | `nursing."comfortLevel"` | `varchar` | Maternal comfort state |

#### 2. Dedicated Table: `public.songs` (`SongRecord`)

| App Datapoint Name (`SongRecord`) | App TypeScript Type | Database Table & Column (`public.songs`) | PostgreSQL Data Type | Notes / Schema Review |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `songs.id` | `int8` (`bigint` PK) | Auto-increment identity primary key |
| `created_at` | `string` (ISO timestamp) | `songs.created_at` | `timestamptz` | Default `now()` |
| `name` | `string \| null` | `songs.name` | `varchar` | Caregiver who added the song (default `'Mum'`) |
| `songName` | `string \| null` | `songs."songName"` | `varchar` | Custom display title shown in top-bar dropdown |
| `songURL` | `string \| null` | `songs."songURL"` | `text` *(legacy `json` supported)* | Validated http(s) YouTube/YT Music/audio URL |
| `volume` | `number \| null` | `songs.volume` | `int2` (`smallint`) | Per-song volume percentage (`0–100`, default `80`) |
| `remark` | `string \| null` | `songs.remark` | `text` | Optional note (e.g. bedtime lullaby) |
| `profile_id` | `number \| null` | `songs.profile_id` | `int8` (`bigint`) | Links to profile numeric ID (`null` = shared across profiles) |

#### 2B. Dedicated Table: `public.alarms` (`AlarmRecord`)

| App Datapoint Name (`AlarmRecord`) | App TypeScript Type | Database Table & Column (`public.alarms`) | PostgreSQL Data Type | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `alarms.id` | `int8` (`bigint` PK) | Auto-increment identity primary key |
| `created_at` | `string` (ISO timestamp) | `alarms.created_at` | `timestamptz` | Default `now()` |
| `profile_id` | `number \| null` | `alarms.profile_id` | `int8` (`bigint`) | Active profile numeric ID (`null` = shared) |
| `name` | `string \| null` | `alarms.name` | `varchar` | Caregiver (default `'Mum'`) |
| `alarm_label` | `string \| null` | `alarms.alarm_label` | `text` | Reminder label (e.g. `'Paediatric Checkup'`, `'Next Feed'`) |
| `alarm_date` | `string \| null` | `alarms.alarm_date` | `date` | Optional target date (`YYYY-MM-DD`) for one-off/scheduled visits |
| `alarm_time` | `string \| null` | `alarms.alarm_time` | `time` | Scheduled local clock time (`HH:MM`) |
| `repeat_rule` | `string \| null` | `alarms.repeat_rule` | `varchar` | `'once'`, `'daily'`, `'every_2h'`, `'every_3h'`, `'every_4h'`, `'weekdays'`, `'weekends'` |
| `category` | `string \| null` | `alarms.category` | `varchar` | `'feed'`, `'expression'`, `'checkup'`, `'vaccination'`, `'medication'`, `'supplement'`, `'routine'`, `'custom'` |
| `alarm_sound` | `string \| null` | `alarms.alarm_sound` | `varchar` | `'nursery-chime'`, `'gentle-bell'`, `'lullaby-box'`, `'soft-pulse'`, `'silent'` |
| `alarmVolume` | `number \| null` | `alarms."alarmVolume"` | `int2` (`smallint`) | Per-alarm volume percentage (`0–100`, default `80`) |
| `status` | `string \| null` | `alarms.status` | `varchar` | `'active'`, `'paused'`, `'snoozed'`, `'triggered'`, `'dismissed'` |
| `snooze_minutes` | `number \| null` | `alarms.snooze_minutes` | `int2` (`smallint`) | Per-alarm snooze duration in minutes |
| `last_triggered_at` | `string \| null` | `alarms.last_triggered_at` | `timestamptz` | Last fire timestamp for deduplication & auto-cleanup |
| `remark` | `string \| null` | `alarms.remark` | `text` | Optional visit/alarm notes |

#### 2C. Dedicated Table: `public."appConfig"` (`MilkFormulaConfig`, `ScoopPrepRow`, `GrowthFormulaConfig`, `AlarmPreferences`)

| App Datapoint Name | App TypeScript Type | Database Table & Column | PostgreSQL Data Type | Notes / Row Kind (`remark`) |
| :--- | :--- | :--- | :--- | :--- |
| `id` / `created_at` / `name` / `profile_id` | `number` / `string` / `string \| null` / `number \| null` | `"appConfig".id`, `created_at`, `name`, `profile_id` | `int8`, `timestamptz`, `varchar`, `int8` | Profile-scoped config row metadata |
| `remark` | `string \| null` | `"appConfig".remark` | `text` | Row kind discriminator: `'milk_formula_config'`, `'scoop_prep_row'`, `'growth_formula_config'`, or `'alarm_settings'` |
| `MilkFormulaConfig.*` (`minMlPerKg`, `maxMlPerKg`, `feedsPerDay`, `targetRangePct`) | `number` | `"minMlPerKg"`, `"maxMlPerKg"`, `"feedsPerDay"`, `"targetRangePct"` | `int2`, `int2`, `float4`, `int2` | Defaults: `150–200 mL/kg`, `6 feeds/day`, `50%` |
| `ScoopPrepRow.*` (`waterMl`, `scoops`, `powderG`, `resultantMl`, `note`, `caloriesKcal`) | `number` / `string \| undefined` | `"waterMl"`, `scoops`, `"powderG"`, `"resultantMl"`, `"prepNote"`, `"caloriesKcal"` | `int2`, `int2`, `float4`, `float4`, `text`, `float4` | Standard tin preparation rows (`30..210 mL`) |
| `GrowthFormulaConfig.growthSmooth` | `'moving_average' \| 'loess' \| 'ewma' \| 'none'` | `"appConfig"."growthSmooth"` | `varchar` | Growth chart & weight smoothing method (default `'moving_average'`) |
| `GrowthFormulaConfig.growthDays` | `number` | `"appConfig"."growthDays"` | `int2` (`smallint`) | Smoothing lookback/bandwidth window in days (`1–365`, default `14`) |
| `GrowthFormulaConfig.velocityDays` | `number` | `"appConfig"."velocityDays"` | `int2` (`smallint`) | Weight gain velocity lookback window in days (`1–365`, default `14`) |
| `AlarmPreferences.*` (`default_alarm_sound`, `default_alarm_volume`, `default_snooze_minutes`, `quiet_hours_*`, `auto_cleanup_*`) | `string` / `number` / `boolean` | `default_alarm_sound`, `default_alarm_volume`, `default_snooze_minutes`, `quiet_hours_enabled`, `quiet_hours_start`, `quiet_hours_end`, `quiet_hours_mode`, `auto_cleanup_enabled`, `auto_cleanup_hours` | `varchar`, `int2`, `int2`, `boolean`, `time`, `time`, `varchar`, `boolean`, `int2` | Profile-scoped global alarm defaults & quiet hours |

#### 3. Dedicated Table: `public.growth` (`GrowthRecord`)

| App Datapoint Name (`GrowthRecord`) | App TypeScript Type | Database Table & Column (`public.growth`) | PostgreSQL Data Type | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `growth.id` | `int8` (`bigint` PK) | Primary key |
| `created_at` | `string` | `growth.created_at` | `timestamptz` | Default `now()` |
| `profile_id` | `string \| null` | `growth.profile_id` | `int8` (`bigint`) | Numeric profile ID |
| `date` | `string \| null` | `growth.date` | `date` | Measurement date |
| `time` | `string \| null` | `growth.time` | `time` | Measurement time |
| `daily_weight` | `number \| null` | `growth.daily_weight` | `float4` (`real`) | Body weight in kg |
| `daily_length` | `number \| null` | `growth.daily_length` | `float4` (`real`) | Length/height in cm |
| `temperature` | `number \| null` | `growth.temperature` | `float4` (`real`) | Body temperature in °C |
| `remark` | `string \| null` | `growth.remark` | `text` | Optional remark |
| `name` | `string \| null` | `growth.name` | `varchar` | Caregiver |

#### 4. Dedicated Table: `public.routine` (`RoutineRecord`)

| App Datapoint Name (`RoutineRecord`) | App TypeScript Type | Database Table & Column (`public.routine`) | PostgreSQL Data Type | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `routine.id` | `int8` (`bigint` PK) | Primary key |
| `created_at` | `string` | `routine.created_at` | `timestamptz` | Default `now()` |
| `profile_id` | `string \| null` | `routine.profile_id` | `int8` (`bigint`) | Numeric profile ID |
| `date` | `string \| null` | `routine.date` | `date` | Event date |
| `time` | `string \| null` | `routine.time` | `time` | Event time |
| `emb_mL` | `number \| null` | `routine."emb_mL"` | `int4` (`integer`) | Expressed breast milk volume (mL) |
| `formula_mL` | `number \| null` | `routine."formula_mL"` | `int4` (`integer`) | Formula volume (mL) |
| `feed_duration_min` | `number \| null` | `routine.feed_duration_min` | `int4` (`integer`) | Feeding / latching duration (min) |
| `feeding_method` | `string \| null` | `routine.feeding_method` | `varchar` | `bottle`, `latch`, `cup`, `stringe` |
| `diaper` | `string \| null` | `routine.diaper` | `varchar` | `Wet`, `Dirty`, `Mixed` |
| `'diaper load'` | `number \| null` | `routine."diaper load"` | `int2` (`smallint`) | Load multiplier (`1`, `2`, ...) |
| `stool` | `string \| null` | `routine.stool` | `varchar` | Stool color code (`M`, `G`, `GY`, `Y`) |
| `name` | `string \| null` | `routine.name` | `varchar` | Caregiver |
| `remark` | `string \| null` | `routine.remark` | `text` | Optional note |

#### 5. Dedicated Table: `public.notes` (`NoteRecord`)

| App Datapoint Name (`NoteRecord`) | App TypeScript Type | Database Table & Column (`public.notes`) | PostgreSQL Data Type | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `number` | `notes.id` | `int8` (`bigint` PK) | Primary key |
| `created_at` | `string` | `notes.created_at` | `timestamptz` | Default `now()` |
| `profile_id` | `number \| null` | `notes.profile_id` | `int8` (`bigint`) | Numeric profile ID |
| `name` | `string \| null` | `notes.name` | `varchar` | Caregiver |
| `notes` | `string \| null` | `notes.notes` | `text` | Note body |
| `remark` | `string \| null` | `notes.remark` | `text` | Additional remark |

#### 6. Polymorphic Table (`public.entries`) & Browser Cache

| App Datapoint / Entity | App TypeScript Type | Database / Browser Store Path | Storage Data Type | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `EntryRow.id` | `string` (hashed to `number`) | `entries.id` | `int8` (`bigint` PK) | 52-bit deterministic hash of `__entry_key` |
| `EntryRow.profile_id` | `string \| null` | `entries.profile_id` | `text` | Logical profile ID (`''` for global settings) |
| `EntryRow.profile_name` | `string \| null` | `entries."profile name"` | `text` | Active child/fetal profile display name |
| `EntryRow.logged_by` | `string \| null` | `entries.name` | `text` | Caregiver |
| `EntryRow.remark` | `string \| null` | `entries.remark` | `text` | Summary note/remark |
| `EntryRow.payload` | `ChildProfile` / `BabyMeasurement` / `FetalMeasurement` / `CompletedMilestone` / `KickSession` / `LoveNote` / `MilkStashItem` / `SettingPayload` | `entries.payload` (`{ __entry_key, __entry_type, data }`) | `json` | Holds profiles, checkups, fetal scans, milestones, kicks, love notes, milk stash batches & movements, and synced settings (`units`, `formula_settings`, `active_profile`, `theme`, `breastfeeding_schedule`, `breastfeeding_freshness`, `song_player_settings`) |
| `EntryRow.created_at` / `updated_at` | `string` (ISO timestamp) | `entries.created_at` / `entries.updated_at` | `timestamptz` | Record timestamps |
| `BrowserPreferencesCache` (`unitSystem`, `themePreference`, `displayZoom`, `autoRefresh`, `songPlayer`, `alarmPreferences`) | `BrowserPreferencesCache` | `localStorage['bae_preferences_v1']` + Cookie `bae_preferences_v1` | JSON string | Device-local preferences, song playback state, and alarm preferences cache |
| `isAuthenticated` | `'true'` | Cookie `bae_site_authenticated` | `string` | 30-day site password gate session |
