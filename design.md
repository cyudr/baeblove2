# BaeLove — Product & UI Design Specification

## 1. Vision & Design Philosophy

**BaeLove** is a warm, clinical-grade pregnancy, newborn, and infant care companion designed for parents, partners, and caregivers. It pairs authoritative pediatric and obstetric biometry (WHO 2006 Child Growth Standards, Hadlock fetal ultrasound curves, CDC/AAP breastmilk storage safety guidelines) with fast, low-friction daily logging for feeds, diapers, vitals, latching, milk expression, and stored breastmilk inventory.

### Aesthetic Direction
- **Editorial Clinical Warmth**: Warm stone neutrals (`stone-50` / `stone-950`) paired with calm semantic accents — **Emerald** (growth, milk intake, fresh stash), **Sky** (diaper hydration, hand expression), **Amber** (temperature, latching, use-soon alerts), **Teal/Violet** (length & cranial biometry), and **Rose** (pregnancy mode, fever & expiration alerts).
- **Typographic Precision**: Sans-serif editorial headings paired with `font-mono tabular-nums` on every measurement, timer, volume, percentile, and timestamp so numbers remain vertically aligned during live updates.
- **Automatic Circadian Theme**: Automatically shifts between **Light** (`06:00–18:59`) and **Dark** (`19:00–05:59`) local time (`APP_CONFIG.ui.themeSchedule`), with a manual override saved via the `theme` setting.
- **Zero-Overflow Fit-to-Width Visuals & Persistent Display Zoom**: Every SVG and bar chart dynamically adapts to its exact container width via `ResizeObserver` (`useChartContainerWidth`) so no horizontal page overflow occurs at any screen width, while a persistent **Display Zoom (%)** system lets each device independently scale **Overall**, **Word**, and **Figure** sizes (`75%–130%` in `5%` steps, saved in browser `localStorage` and cookies).

---

## 2. Application Shell & Navigation

### Top Navigation Bar (`Navbar`)
- **Primary Tabs (5 views)**:
  1. `Overview` — High-level daily care snapshot with interactive drill-down popups.
  2. `Growth` — Biometric WHO/fetal charts, 2×2 vitals grid, pediatric checkups, and daily growth logs.
  3. `Routine` — Milk intake targets, feeding & diaper trend analytics, and quick routine logging.
  4. `Nursing` — Live latching & expression timers, expression schedule, breastmilk storage & inventory tracker with configurable freshness formulas, and output trends.
  5. `Stages & Milestones` — Developmental stages, milestone checklists, and milestone completion records.
- **Top-Right Utility Controls**:
  - **Active Profile Switcher**: Instant toggle between pregnancy (`fetal`) and child (`baby`) profiles.
  - **Quick Action Triggers**: Formula/Reference Guide, Ask Gemini AI, Mass Import, Love Notes.
  - **Settings Dropdown**:
    - Direct sub-tab shortcuts into the consolidated `Settings & Profiles` view (`Overview`, `Preferences`, `Profiles`, `History`, `Settings`).
    - Inline **Percent Zoom (%)** control with target selector (`Overall`, `Word`, `Figure`), `-` / `+` 5% step buttons, live percentage readout, and `100%` reset.
    - Quick Light/Dark theme toggle and sync status.

---

## 3. View-by-View UX Design

### 3.1 Overview Tab (`GrowthDashboardView`)
- **Classic Profile Header Card**: Clean summary banner showing active profile identity, adaptive age (days / weeks+days / months+days / years+months) or gestational week progress bar, quick measurement logging, and Ask Gemini button.
- **Growth Overview Grid**:
  - Displays summary tiles for **Weight**, **Length**, **Cranial (Head Circumference)**, and **BMI & Temperature**.
  - **Interactive Detail Popups**: Clicking any Growth Overview tile — including **BMI & Temperature** — opens a rich detail modal containing clinical interpretation, guidance bullets, key metrics, and the **full interactive chart** directly inside the popup rather than redirecting away from Overview.
- **Routine Overview — 2×2 Interactive Grid**:
  - Organized in a balanced **2×2 grid**: (1) **Milk Intake Today**, (2) **Next Feed Timing**, (3) **Diaper Output & Hydration**, and (4) **Feeding & Diaper Rhythm**.
  - Clicking any Routine Overview card opens its full detail popup with summary KPIs, clinical context, and its **full interactive chart** (Milk Intake Trend, Diaper Trend, or Feed vs Diaper Interval chart).
- **Pregnancy Mode (`fetal` profile)**:
  - Displays gestational countdown, EFW/biometry summary cards, and an integrated ACOG **"Count to 10" Kick Counter** (`APP_CONFIG.clinical.fetal.kickCounterTarget`).

### 3.2 Growth Tab (`GrowthTabView`)
- **Concise Header Card**: Focused profile & quick-log bar (interpretation text removed for visual clarity).
- **Primary Interactive Growth Chart (`InteractiveGrowthChart` / `FetalBiometricsChart`)**:
  - Dynamically scales to 100% of viewing width (`APP_CONFIG.charts.responsive.growthMain` / `fetalMain`).
  - Baby mode plots WHO 2006 3rd–97th and 15th–85th percentile bands, 50th median, exact logged points, hover/touch scrubber, pinch/wheel zoom, and **Cole (1995) conditional weight projection** (`APP_CONFIG.clinical.weightProjection`).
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
- **Concise Header Card**: Clean date selector, quick log bar, Milk Prep calculator trigger, and AI modal trigger (interpretation block removed).
- **Milk Intake vs Recommended Progress Bar**:
  - Weight-based pediatric daily range (`150–200 mL/kg/day`, `feedsPerDay = 6`, default `targetRangePct = 50%`, active from `Day 6+` via `APP_CONFIG.feeding.defaultMilkFormula`).
  - Feeds logged within `60 min` (`APP_CONFIG.feeding.sessionMergeGapMin`) merge into a single session.
  - Displays actual EBM/Formula slices plus projected remaining feeds using the rhythm-blended **Next Feed Prediction** model (`APP_CONFIG.feeding.nextFeedPrediction`).
- **Dynamic Fit-to-Width Routine Trend Charts (`RoutineTrendCharts`)**:
  - **Milk Intake Trend** (Daily stacked EBM/Formula bars + target overlays; Weekly/Monthly quartiles box plots).
  - **Diaper Output Trend** (Daily stacked Wet/Mixed/Dirty bars + dashed `≥ 6 wet+mixed/day` hydration benchmark line from `APP_CONFIG.diaper.dailyWetHydrationBenchmark`; Weekly/Monthly box plots).
  - **Feeding vs Diaper Interval Comparison** (Dual box plot / scatter comparison with smart X-axis label thinning driven by `APP_CONFIG.charts.responsive.routine`).
- **Foldable Logged Routine Entries Card**:
  - Defaults to the **last 5 entries** (`APP_CONFIG.ui.foldedLogPreviewCount = 5`), expandable with one click; supports filter, edit (protected by `EditAuthModal` / `bae_Key`), and delete.

### 3.4 Nursing Tab (`BreastfeedingView` + `BreastfeedingTrendCharts`)
Harmonized visually with the Routine tab's rounded card surfaces, pill toggles, and tabular-numeric hierarchy (nav label **Nursing**, preserving internal tab ID `'breastfeeding'` and Supabase storage keys for seamless data continuity):
- **Live Session Timer Card**:
  - Includes a quick **Logged By** input defaulting to **`Mum`** (`APP_CONFIG.breastfeeding.defaultLoggedBy`).
  - **Latching Mode**: Independent **Left** and **Right** live stopwatch clocks (`1s` active tick), automatic side switching, **Next Recommended Side** hint based on the last latch session, and one-tap save.
  - **Expression Mode**: Live stopwatch for **Pump** or **Hand Expression**, side selector (`Left`, `Right`, `Both`), quick volume input (`mL`), and direct storage destination (`Fed Fresh`, `Room Temp`, `Fridge`, `Freezer`, `Deep Freezer`).
- **Expression Schedule & Cadence Modal**:
  - Configures interval hours (`1–8h`, default `3h`), first session time (`06:00`), daily sessions target (`1–16`, default `8`), daily output goal (`50–3000 mL`, default `600 mL`), and preferred expression method (`pump` / `hand`).
  - Displays live countdown to the next scheduled expression and today's generated time slots.
- **Breastmilk Storage & Inventory Tracker**:
  - **Container Type & Auto `type_time` Batch Labels**: Add & Edit Stash Batch supports selecting a **Container Type** (`Storage Bag`, `Bottle`, `Glass Jar`, `Silicone Pouch`, `Freezer Cube Tray`, `Other`). Batch labels automatically default to `type_time` (e.g., `Bag_20261208-0930`, `Bottle_20261208-0930`) and stay synced with Container Type, Expressed Date, and Expressed Time unless manually overridden by the user (with an `"Auto"` reset button).
  - **Configurable Freshness Formula & Per-Condition Rules (`MilkFreshnessConfig`)**:
    - Accessible from both the header (**Freshness Config**) and Inventory card (**Freshness Formula**), persisted to Supabase (`setting:breastfeeding_freshness`) with a **Reset to CDC / AAP Defaults** action.
    - Supports two selectable calculation formulas:
      - **Weighted Shelf-Life Budget** (`cumulative_fraction`, default): `Remaining = (1 − Σ Δtᵢ / Lᵢ) × L_current` — deducts fractional shelf life consumed across every recorded movement condition and caps thawed batches at their thawed window.
      - **Latest-Movement Anchor** (`movement_anchor`): `Remaining = L_active − (Now − t_anchor)` — calculates remaining time from the latest recorded movement/thaw timestamp (or expression time if unmoved).
    - Editable **Max Shelf Life (hours)** and **Use Soon Warn (hours)** for all 6 storage conditions (CDC/AAP defaults: Room `4h` / warn `1h`, Fridge `96h` / warn `24h`, Freezer `4380h` / warn `336h`, Deep Freezer `8760h` / warn `720h`, Thawed in Fridge `24h` / warn `6h`, Thawed at Room `2h` / warn `0.5h`).
  - **Inventory Movement Time Records & Lifecycle Actions**:
    - Both the inline **Move / Thaw** bar and changing Location inside **Edit Stash Batch** provide an editable **Movement Date & Time** (defaulting to current time, user-overridable) and **Logged By** (default `Mum`). Each move appends to `movementHistory` (`MilkStashMovement[]`), updates `lastMovedAt`, and drives freshness calculation directly.
    - Moving from Freezer/Deep Freezer to Fridge/Room automatically flags thawing (`thawedAt = movedAt`) and enforces the thawed shelf-life rule; refreezing after thawing displays a caution indicator.
    - **Use / Deduct**: Supports partial or full volume deduction with editable **Use Date/Time** and **Logged By** (`Mum`), plus optional auto-sync of an EBM bottle entry into `public.routine`.
    - Auto-creation link: Logging an expression stored in Room/Fridge/Freezer/Deep Freezer automatically creates a linked stash batch (`sourceSessionId` ↔ `stashItemId`) with inferred `containerType` and `type_time` batch label.
- **Fit-to-Width Nursing Trend Charts (`BreastfeedingTrendCharts`)**:
  - **Expression Output Trend** (stacked Pump vs Hand mL + daily goal line + Left/Right balance).
  - **Latching & Expression Duration Trend** (stacked Latching vs Expression minutes + Left/Right latch balance + Next Latch Side indicator).
  - Both support `Daily` / `Weekly` / `Monthly` granularities and dynamically fit viewing width with automatic X-axis label thinning.
- **Foldable Inventory & Session Log Cards**:
  - Both **Milk Stash Inventory** and **Logged Nursing Sessions** default to the **last 5 rows** (`APP_CONFIG.ui.foldedLogPreviewCount = 5`) and expand on click.

### 3.5 Settings & Profiles (`SettingsAndProfilesView`)
- Consolidated 5-sub-tab hub (`Profiles`, `History`, `Formulas & Export`, `Security & Lock`, `Preferences`).
- **Preferences Sub-Tab** (all settings persisted to browser cache `localStorage` + cookie, with a top-level **Reset Defaults** button):
  - **Measurement Units** toggle (`Metric` kg/cm/°C vs `Imperial` lb/in/°F).
  - **Appearance** selector (`Auto` local-time schedule vs manual `Light` / `Dark`).
  - **Page Auto-Refresh** control (`On` / `Off`, default **30 min**, quick interval presets `5m`–`2h` plus custom minutes input `1–1440 min`, pauses briefly while typing, restores active tab via `sessionStorage`).
  - **Display Zoom (%)** card with quick presets (`80%`, `90%`, `100%`, `110%`, `120%`), independent sliders & `±5%` buttons (`75%–200%`) for **Overall**, **Word**, and **Figure** zoom, and `Reset zoom to 100%`.

---

## 4. Tabulated Feature & Datapoint Persistence Map

### Table A — New Features & Datapoints → Database & Browser Storage Connections

| Feature / UI Surface | New Datapoints Captured | Persistence Layer & Target | Storage Key / Table Column | Cross-Feature Links | Config Reference (`src/appConfig.ts`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Nursing Tab — Session Logger & Live Timers** (`BreastfeedingView`) | `sessionType` (`expression` \| `latch`), `method` (`pump` \| `hand`), `side` (`left` \| `right` \| `both`), `durationMin`, `leftDurationMin`, `rightDurationMin`, `volumeMl`, `leftVolumeMl`, `rightVolumeMl`, `storageLocation`, `stashItemId`, `comfortLevel`, `date`, `time`, `loggedBy` (default `Mum`), `notes` | **Supabase Postgres** (`public.entries` JSON envelope) + Realtime sync | `payload.__entry_type = 'breastfeeding_session'`; `payload.__entry_key = 'breastfeeding_session:<id>'`; top-level `profile_id`, `"profile name"`, `name`, `remark` | Auto-creates linked `milk_stash_item` (`stashItemId`) with `containerType` & `type_time` label when stored; optional EBM/latch sync to `public.routine` | `APP_CONFIG.breastfeeding.*`, `defaultLoggedBy`, `APP_CONFIG.ui.foldedLogPreviewCount` |
| **Nursing Tab — Milk Stash Inventory & Movements** (`BreastfeedingView`) | `expressedDate`, `expressedTime`, `initialVolumeMl`, `remainingVolumeMl`, `containerCount`, `containerType` (`storage-bag` \| `bottle` \| `glass-jar` \| `silicone-pouch` \| `cube-tray` \| `other`), `containerLabel` (default `type_time`, overridable), `location` (`room` \| `fridge` \| `freezer` \| `deep-freezer`), `status` (`available` \| `thawing` \| `used` \| `discarded`), `thawedAt`, `lastMovedAt`, `movementHistory[]` (`fromLocation`, `toLocation`, `movedAt`, `loggedBy`), `usedAt`, `sourceSessionId`, `sourceMethod`, `loggedBy` (default `Mum`), `notes` | **Supabase Postgres** (`public.entries` JSON envelope) + Realtime sync | `payload.__entry_type = 'milk_stash_item'`; `payload.__entry_key = 'milk_stash_item:<id>'`; top-level `profile_id`, `"profile name"`, `name`, `remark` | Links back to originating expression via `sourceSessionId`; `movementHistory` timestamps feed `computeStashFreshness`; **Use / Deduct** optionally writes an EBM feed into `public.routine` (`emb_mL`, `feeding_method`, `date`, `time`, `name`) | `APP_CONFIG.breastfeeding.containerTypes`, `defaultLoggedBy`, `defaultFreshnessConfig`, `stashLocations` |
| **Nursing Tab — Storage Freshness Formula Config** (`BreastfeedingView`) | `calculationMode` (`cumulative_fraction` \| `movement_anchor`), `rules.{room,fridge,freezer,deep-freezer,thawedInFridge,thawedAtRoom}.{maxHours,warnHours}` | **Supabase Postgres** (`public.entries` JSON envelope) + Realtime sync | `payload.__entry_type = 'setting'`; `payload.__entry_key = 'setting:breastfeeding_freshness'` | Drives live FIFO expiry sorting, status badges (`Fresh` / `Use Soon` / `Expired`), and 4-location limit labels across all devices | `APP_CONFIG.breastfeeding.defaultFreshnessConfig`, `storageShelfLifeHours`, `expiringSoonThresholdHours` |
| **Nursing Tab — Expression Schedule** (`BreastfeedingView`) | `intervalHours`, `dailySessionsTarget`, `dailyVolumeTargetMl`, `preferredMethod`, `firstSessionTime` | **Supabase Postgres** (`public.entries` JSON envelope) + Realtime sync | `payload.__entry_type = 'setting'`; `payload.__entry_key = 'setting:breastfeeding_schedule'` | Drives live next-session countdown, daily schedule slots, and Daily Goal line on `BreastfeedingTrendCharts` | `APP_CONFIG.breastfeeding.defaultSchedule`, `intervalHoursBounds`, `sessionsTargetBounds`, `volumeTargetBounds` |
| **Settings Preferences Tab — Browser-Cached Config & Page Auto-Refresh** (`SettingsAndProfilesView`, `Navbar`, `AppContext`, `App`) | `unitSystem` (`metric` \| `imperial`), `themePreference` (`auto` \| `light` \| `dark`), `autoRefresh` (`enabled`, `intervalMinutes`, default `30` min), `displayZoom` (`overallPct`, `wordPct`, `figurePct`, `75–200%`, step `5%`), plus active tab session restore | **Browser Cache & Cookies** (`localStorage` + cookie fallback; active tab in `sessionStorage`) | `localStorage['bae_preferences_v1']` + Cookie `bae_preferences_v1` (`365d`, `SameSite=Lax`; mirrors legacy `bae_display_zoom_v1`); `sessionStorage['bae_active_tab_v1']` | Drives root font-size (`70–200%`), chart CSS zoom vars, local theme mode, automatic periodic page reloads (pausing while typing), and one-click **Reset Defaults** | `APP_CONFIG.ui.preferencesCache`, `APP_CONFIG.ui.autoRefresh`, `APP_CONFIG.ui.zoom`, `APP_CONFIG.ui.defaultThemePreference` |
| **Dynamic Fit-to-Width Charts & 2×2 Vitals Grid** (`InteractiveGrowthChart`, `FetalBiometricsChart`, `GrowthSecondaryCharts`, `RoutineTrendCharts`, `BreastfeedingTrendCharts`) | Runtime measured container width (`ResizeObserver`), effective figure zoom scale, Temperature-first 2×2 card order | **Ephemeral UI State** (computed live from DB records + `DisplayZoomSettings`) | React state in `useChartContainerWidth` | Reads live DB tables (`growth`, `routine`, `entries`) and scales dynamically with `--bae-figure-zoom` | `APP_CONFIG.charts.responsive.*`, `APP_CONFIG.clinical.temperatureC` |

### Table B — Existing Features & Datapoints → Existing Database Connections

| Feature / UI Surface | Existing Datapoints | Persistence Layer & Target | Table Columns / Envelope Key | Cross-Feature Links | Config Reference (`src/appConfig.ts`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Daily Growth & Vitals** (`GrowthTabView`, `GrowthSecondaryCharts`, `Overview`) | `date`, `time`, `daily_weight` (kg), `daily_length` (cm), `temperature` (°C), `remark`, `name` (logger) | **Supabase Postgres** — Dedicated table `public.growth` | `id`, `created_at`, `profile_id` (bigint), `date`, `time`, `daily_weight`, `daily_length`, `temperature`, `remark`, `name` | Drives Weight/Length/BMI/Temperature charts, daily weight-gain velocity, and weight-based daily milk intake targets | `APP_CONFIG.storage.tables.growth`, `APP_CONFIG.clinical.temperatureC`, `APP_CONFIG.ui.foldedLogPreviewCount` |
| **Daily Feeding & Diaper Routine** (`RoutineView`, `RoutineTrendCharts`, `Overview`) | `date`, `time`, `emb_mL`, `formula_mL`, `feed_duration_min`, `feeding_method`, `diaper`, `diaper load`, `stool`, `name`, `remark` | **Supabase Postgres** — Dedicated table `public.routine` | `id`, `created_at`, `profile_id` (bigint), `date`, `time`, `"emb_mL"`, `"formula_mL"`, `feed_duration_min`, `feeding_method`, `diaper`, `"diaper load"`, `stool`, `name`, `remark` | Feeds Routine 2×2 Overview popups, Intake vs Target bar, Diaper hydration chart, Interval chart; receives synced EBM rows from Milk Stash | `APP_CONFIG.storage.tables.routine`, `APP_CONFIG.feeding.*`, `APP_CONFIG.diaper.*` |
| **Care Notes** (`Notes`, `HistoryLogsView`) | `notes`, `remark`, `name` (logger), `created_at` | **Supabase Postgres** — Dedicated table `public.notes` | `id`, `created_at`, `profile_id` (bigint), `name`, `notes`, `remark` | Surfaced in History & Gemini context builder | `APP_CONFIG.storage.tables.notes`, `APP_CONFIG.ai.contextLimits.maxNotes` |
| **Child & Pregnancy Profiles** (`ProfileSwitcher`, `SettingsAndProfilesView`) | `id`, `name`, `type` (`fetal` \| `baby`), `dateOfEvent`, `gender`, `avatarColor`, `notes`, `createdAt`, `birthWeightKg`, `birthLengthCm`, `birthHeadCircumferenceCm` | **Supabase Postgres** (`public.entries` JSON envelope) | `payload.__entry_type = 'profile'`; `payload.__entry_key = 'profile:<id>'`; numeric `entries.id` bridges `profile_id` in dedicated tables | Master parent key for all measurements, milestones, sessions, stash, growth, routine, and notes | `APP_CONFIG.storage.tables.entries` |
| **Clinical Pediatric Checkups** (`GrowthTabView`, `HistoryLogsView`, `InteractiveGrowthChart`) | `date`, `ageInMonths`, `ageInDays`, `weightKg`, `lengthCm`, `headCircumferenceCm`, `notes`, `loggedBy` | **Supabase Postgres** (`public.entries` JSON envelope) | `payload.__entry_type = 'baby_measurement'`; `payload.__entry_key = 'baby_measurement:<id>'` | Merged with `public.growth` on WHO charts; displayed in foldable **Pediatric Checkups** card above Daily Growth Entries | `APP_CONFIG.charts.*`, `APP_CONFIG.ui.foldedLogPreviewCount` |
| **Fetal Ultrasound Scans** (`GrowthTabView`, `FetalBiometricsChart`) | `date`, `gestationalWeeks`, `gestationalDays`, `efwGrams`, `bpdMm`, `hcMm`, `acMm`, `flMm`, `crlMm`, `notes`, `loggedBy` | **Supabase Postgres** (`public.entries` JSON envelope) | `payload.__entry_type = 'fetal_measurement'`; `payload.__entry_key = 'fetal_measurement:<id>'` | Plots Hadlock/custom EFW and biometry curves (`12–40w`) | `APP_CONFIG.clinical.fetal.*`, `APP_CONFIG.clinical.defaultFormulaSettings` |
| **Milestones, Kicks & Love Notes** (`MilestonesView`, `Overview`, `LoveNotesModal`) | `milestoneId`/`achievedDate`/`notes`; `kicksCount`/`durationMinutes`; `author`/`message`/`emoji` | **Supabase Postgres** (`public.entries` JSON envelope) | `completed_milestone:<profileId>:<milestoneId>`, `kick_session:<id>`, `love_note:<id>` | Profile-scoped developmental progress and keepsake notes | `APP_CONFIG.ui.loveNotes`, `APP_CONFIG.clinical.fetal.kickCounterTarget` |
| **Synced App Settings** (`SettingsAndProfilesView`, `Navbar`, `FormulaSourceModal`) | `units` (`metric` \| `imperial`), `formula_settings` (EFW/gestation/WHO config), `active_profile`, `theme` (`light` \| `dark`) | **Supabase Postgres** (`public.entries` JSON envelope) | `payload.__entry_type = 'setting'`; keys `setting:units`, `setting:formula_settings`, `setting:active_profile`, `setting:theme` | Global workspace preferences synchronized across devices via Supabase Realtime | `APP_CONFIG.ui.defaultUnitSystem`, `APP_CONFIG.ui.themeSchedule`, `APP_CONFIG.clinical.defaultFormulaSettings` |
| **Password Gate Session** (`PasswordGate`) | Authenticated boolean token (`'true'`) | **Browser Cookie** | Cookie `bae_site_authenticated` (`30d`, `SameSite=Lax`) | Unlocks workspace when `VITE_SITE_PASSWORD` / `bae_Key` gate is enabled | `APP_CONFIG.auth.cookieName`, `APP_CONFIG.auth.sessionDurationDays` |
