# baeblove — Product & Design System

> **Status:** living document · **Last verified against code:** 2026-12-19 (`main` @ `0591f88`); Lullabies 2026-12-22 (`main` @ `cfba22a`)
> **Companion docs:** [`architecture.md`](architecture.md) covers system structure and persistence; [`data-model.md`](data-model.md) lists every datapoint a screen logs and where it is stored; [`README.md`](../README.md) is the user guide.
>
> **Rules for editors (AI Studio, Claude, humans):**
> 1. §4 (tokens) and §5 (components) are the contract for UI code. New UI must use these tokens and recipes; if you need a new one, add it here in the same commit.
> 2. Describe what ships today. Ideas and gaps go in §10 (Design debt).
> 3. The live site has real users: UI changes need the owner's go-ahead.

---

## 1. Product overview

Product goals and scope: [`architecture.md`](architecture.md) §1. **Current focus: newborn and toddler.** This section covers who uses the app and the design principles.

### 1.1 Users and jobs-to-be-done

| User | Context | Jobs |
| :--- | :--- | :--- |
| Primary caregiver (often "Mum") | Phone, one hand, often at night, tired | Log a feed / diaper / sleep / pump session in seconds; know when and how much the next feed should be; see if baby is growing well. |
| Partner / family caregiver | Own phone, same household | See what was logged by others and which timers are running; take over a routine without asking. |
| Parent before a check-up | Desktop or tablet | Review growth percentiles and trends; export a report or backup. |
| Expecting parent | Phone | Track scans, gestational progress, kick counts. |

### 1.2 Design principles

1. **Log first, analyse second.** Every tab leads with the quickest way to record something; charts come after.
2. **Calm, not clinical-cold.** Warm neutrals, soft surfaces, plain-language guidance next to every clinical number.
3. **Numbers you can trust.** Every measurement is monospaced and tabular; every clinical claim cites its standard (WHO 2006, Cole 1995, CDC/AAP, Hadlock, ACOG).
4. **Works at 3 a.m.** Automatic dark theme at night, large readable figures, no layout jumps while timers tick.
5. **Shared household.** Every record shows which caregiver logged it; changes from other devices appear live.
6. **Configurable, with safe defaults.** Clinical defaults come from `APP_CONFIG`; users can tune formulas per profile and always "Reset defaults".

---

## 2. Information architecture

```text
App shell (Navbar on md+, bottom MobileTabBar on mobile, floating + quick log button)
├── Overview            tab id: dashboard          GrowthDashboardView (babies: overview/BabyOverview)
├── Growth              tab id: charts             GrowthTabView
├── Routine             tab id: routine            RoutineView
├── Nursing             tab id: breastfeeding      BreastfeedingView
├── Stages              tab id: stages-milestones  StagesAndMilestonesView
│   ├── This stage      (stage guidance, Singapore booklet card, expectations)
│   ├── Milestones      (FetalHubView for fetal profiles, MilestonesView for babies)
│   └── Journal         (notes in public.notes + wishes, with photos)
└── Settings            tab id: settings           SettingsAndProfilesView (via Navbar gear)
    home: grouped list → Family · Data and History · Reports & backup · Reminders
                         Lullabies · Display & units · Privacy & lock
```

- Tab ids are internal and **must not be renamed** (they are persisted in `sessionStorage` and referenced across views). Labels can change. Settings page labels live in `SETTINGS_PAGE_LABELS` (`SettingsAndProfilesView.tsx`); the old sub-tab ids (`profiles`, `history`, `clinical`, `alarms`, `songs`, `preferences`, `security`) are kept.
- Mobile bottom bar shows the five primary tabs; Settings is reached from the top bar.
- Global, always-mounted surfaces: song player (`GlobalSongPlayer`), alarm ringer (`AlarmModalManager`), quick log + button (`QuickLogButton`, opens any log form), running-timer pills (`SleepTimerPill`, `NursingTimerPill`), offline banner, undo toast.

---

## 3. Screen specifications

Short functional specs. Thresholds and defaults are in `src/appConfig.ts` (named in brackets).

### 3.1 Overview (`GrowthDashboardView`, babies: `BabyOverview`)
- **Hero:** profile icon (§4.5), name, age in words; Install app button; one-tap feed logging.
- **Quick log** tiles (the same forms as the + button), **Coming up** (next medicine dose allowed; next vaccines stay on Growth only).
- **Feeding:** intake so far against the daily range, last feed, today's feed strip with the next feed marked.
- **Growth:** latest weight, and length once one is logged.
- **Day at a glance:** one timeline across feeds, meals, diapers and sleep.
- **Hub cards:** Diapers, Sleep, Nursing, Meals (when on meals), This week; each opens its tab.
- **Fetal profiles:** gestational countdown, EFW/biometry summary, "Count to 10" kick counter (`clinical.fetal.kickCounterTarget`).

### 3.2 Growth (`GrowthTabView`)
- `TabHeader`, Now strip (next vaccines), log tiles **Weight**, **Vaccine**, **Visit** (paediatric check-up, or schedule one as a reminder). Weight and length use sliders centred on the last record (`SliderNumberField`), tap the number to type.
- **Latest tiles** double as chart tabs. **Main chart:** WHO 2006 or Singapore HPB bands, logged points, smoothed trajectory (`growthSmooth` over `growthDays`), Cole 1995 projection, touch scrubber, pinch/wheel zoom. Fetal profiles show `FetalBiometricsChart`.
- **Summary strip** under the chart has a fixed height and never changes height on hover. Weight trend insight, temperature and the secondary charts (length, BMI, head circumference).
- **Vaccines** card (`ImmunisationCard`): Singapore national schedule with due windows, given dates and the family's own additions.
- **Records:** daily logs and paediatrician visits in one list, folded to the latest few.

### 3.3 Routine (`RoutineView`)
- `TabHeader`, **status** (Next feed or Feed in progress, Last feed, Last diaper), Now strip (next medicine dose).
- **Log tiles:** Feed, Diaper, Sleep, Medicine, with Repeat last / Edit last. The Feed form has the Milk / Meal / Both switch (by feeding stage), a feed stopwatch (`FeedTimer`; the form stays open while it runs), sliders for mL, optional diaper change and medicine doses given with the feed (`FeedCourseDoses`).
- **Next feed:** suggested amount (within about 20 % of the usual, leaning toward the daily target) and time (learnt from the day shape and recent rhythm), with a suggested chip on the form.
- **Milk intake:** today against the daily range (weight × mL/kg/day, capped at 1200 mL), a sideways-scrolling day timeline with tomorrow's plan; tap a feed to edit, tap a planned feed to change or skip it. The formula pop-up has a How it works tab.
- **Activity** card (folded): Sleep, Bath, Activity sub tabs, each with a timer (shared across devices), Log a past one, Finish later, and Unfinished drafts. A diaper change can be logged with a sleep, bath or activity.
- **Meals** (from the milk-and-meals stage): foods tried, allergens, reactions. **Medicine:** doses, when the next is allowed, registered courses.
- **Rhythms:** day timeline and Daily / Weekly / Monthly charts as sideways strips; floating tips show values and who logged them, with a pencil to edit the record.
- **Records:** milk feeds, meals, diapers, sleep and medicine in one list with the kind toggle and multi-select caregiver and kind filters (`CaregiverFilter`).

### 3.4 Nursing (`BreastfeedingView`)
- `TabHeader` with Schedule and Freshness, **status** (next expression, last expression, last latch), log tiles **Pump**, **Latch**.
- **Live timer card** (always open, shared across devices): *Latch* with left/right stopwatches and next-side hint; *Pump* with pump/hand, side, volume and stash destination; guided **power pump**; **night dim** screen while a timer runs. Finish opens the log sheet filled in from the timer. Caregiver is Mum only.
- **Today strip**, **Milk stash:** compact summary with batches, container types, auto labels, move/thaw, use/deduct (optionally logs a feed), freshness from CDC/AAP shelf lives (two formulas, editable limits), "Bottles for tomorrow" plan.
- **Charts:** expression output and duration; insights. **Records:** sessions in one list, folded to the latest few.

### 3.5 Stages (`StagesAndMilestonesView`)
- **This stage:** age-timeline for the current stage (`utils/stageTimeline.ts`), sourced AAP/CDC/WHO guidance (`StageGuidanceCard`, `data/stageGuidance.ts`; every item names its source), Singapore Child Health Booklet card (`data/sgChildHealthBooklet.ts`) and expectations.
- **Milestones:** for fetal profiles, the pregnancy hub (`FetalHubView`: scans, kick counter); for babies, CDC 2022 checklists (old ids kept so saved ticks survive), custom milestones and completion records (`MilestonesView`).
- **Journal:** caregiver notes (`public.notes`) and wishes (`love_note` entries) in one list, filterable, with add, edit, delete and one photo per entry (`EntryPhoto`). Wishes are set in `font-serif italic`.
- Cards open folded (`FoldCard`).

### 3.6 Settings (`SettingsAndProfilesView`)
Home is a grouped list of pages:
- **Family:** create, edit, switch, graduate fetal → baby, delete (site password or typed confirmation), change icon, feeding stage per child (`FeedingStagePicker`), caregivers list (`CaregiversEditor`), per-profile **Export all** (.zip of .xlsx) and restore.
- **Data and History:** unified log history (all / routine / growth / clinical) with kind and caregiver filters and edit shortcuts; **History tools**: Import many logs (Gemini), Optimise History (Gemini proposals, approved one by one), Site diagnostics (settings keys, services, database check against `schema.sql`).
- **Reports & backup:** fetal EFW formula, gestational method, growth standard (WHO or Singapore HPB booklet charts), growth smoothing method/window and velocity window (saved per profile), report export, JSON backup/restore and import, automatic backups (`AutoBackupCard`).
- **Lullabies:** up to 30 songs (YouTube, YouTube Music, Spotify, SoundCloud, Vimeo, direct audio), each with up to 5 labels (`songs.maxSongs`, `songs.maxLabelsPerSong`).
  - *Player card* (`SongPlayerCard`, dark): play, previous, next; **Loop** Off / One / All / Labels (One is the default); with Labels, label chips with song counts, "Looping 2 of 6 songs" and a Has all / Has any switch; sleep timer; **speed** drag bar 0.5x to 2x in steps of 0.05 with presets 0.5x, 0.75x, 1x, 1.25x, 1.5x, 2x. Volume (saved per song), shuffle, video player and reset are under More.
  - *Playlist:* tap a row to play or pause. A row shows the name, labels and note, never the link; a loop icon marks songs in the label loop. One pencil opens the song form.
  - *Song form* (`SongFormSheet`): name, link (with "Open in …"), labels (chips used before, or typed), volume, caregiver, note, Save, Delete (asks first).
  - The top bar song menu lists songs with their labels.
  - The YouTube player stays hidden unless "Show video player" is on. This conflicts with YouTube's policy; the owner chose to keep it (`architecture.md` R10), so do not change it without asking.
- **Reminders:** categories, repeat rules, synthesised sounds, per-alarm volume, list filtered to Active by default; global preferences (default sound/volume/snooze, quiet hours, auto-cleanup); reminders while the app is closed (`PushReminderToggle`).
- **Privacy & lock:** Lock now, edit confirmation, and the account card (email sign-in: sign out, change password).
- **Display & units** (this device only): units (metric/imperial), appearance (Auto / Light / Dark), page auto-refresh (default 30 min), display zoom.

---

## 4. Design tokens

The app uses **Tailwind CSS v4 default tokens directly** (the `@theme` block in `src/index.css` only sets the fonts). The tables below define the *semantic* meaning of each raw token, so the UI stays consistent. When a custom `@theme` layer is introduced, these semantic names are the ones to create.

### 4.1 Colour — neutrals and surfaces

| Semantic token | Light | Dark | Use |
| :--- | :--- | :--- | :--- |
| `surface.page` | `stone-50` | `stone-950` | App background. |
| `surface.card` | `white` | `stone-900` | Cards, modals. |
| `surface.inset` | `stone-50/70` | `stone-950/40` | Nested panels inside a card. |
| `surface.control` | `stone-100` | `stone-800` | Secondary buttons, pills, inputs. |
| `border.default` | `stone-200` | `stone-800` | Card and divider borders. |
| `border.control` | `stone-200` | `stone-700` | Inputs, secondary buttons. |
| `text.primary` | `stone-900` | `white` / `stone-100` | Headings, key numbers. |
| `text.secondary` | `stone-600` | `stone-400` | Body, labels. |
| `text.muted` | `stone-500` | `stone-400` | Hints, captions, units. |
| `scrim` | `stone-900/60` | `black/75` | Modal backdrop, with `backdrop-blur-xs`. |

### 4.2 Colour — semantic accents

Each accent has one meaning. Use 50/100 for tinted backgrounds, 200 for tinted borders, 600–700 for text and solid fills in light mode, 300–400 for text in dark mode, 950/30–40 for tinted backgrounds in dark mode.

| Accent | Meaning in baeblove | Examples |
| :--- | :--- | :--- |
| **Emerald** | Growth, milk intake, success, fresh stash, primary "save" | Weight, intake bar, Save buttons. |
| **Sky** | Hydration, diapers, hand expression, informational focus | Diaper charts, focus rings on inputs. |
| **Amber** | Temperature, latching, smoothed/fitted values, "use soon" warnings | Fitted weight badge, temperature, warnings. |
| **Rose** | Pregnancy mode, fever, expired milk, destructive actions | Fever line, delete, expired stash. |
| **Teal / Indigo / Violet** | Secondary biometrics: length, head circumference, projection | Length and cranial charts, projection line. |

Rules:
- Never use an accent for a meaning other than its own (e.g. no rose "success").
- Status must not rely on colour alone: pair it with a label or icon (e.g. "Fever ≥ 38.0 °C").
- Gradients (`from-emerald-* to-teal-*`, etc.) are reserved for hero/header highlights.

### 4.3 Typography

Bundled web fonts (`@fontsource-variable`, set in the `@theme` block of `src/index.css`):

- **Figtree** for all UI text (`font-sans`) and for numbers (`font-mono` maps to Figtree too; `.font-mono` adds `tabular-nums`). Use `font-mono tabular-nums` for **every** number, time, volume, percentile and timer so digits line up.
- **Lora italic** (`font-serif italic`) only for wishes, love notes and the stage growth note.

| Role | Classes | Notes |
| :--- | :--- | :--- |
| Page hero (Overview baby name, Settings, Stages titles) | `font-black tracking-tight` | |
| Tab / card / sheet title, buttons | `text-lg`–`text-2xl font-bold` (buttons `text-xs`–`text-sm font-bold`) | |
| Section label | `text-xs font-bold uppercase tracking-wider` | |
| Body / control text | `text-xs`–`text-sm` | `text-xs` is the most used size. |
| Dense table / chart label | `text-[0.6875rem]` (11 px at scale 1), `text-[0.625rem]` | Minimum for new UI is `text-[0.6875rem]`. Do not add smaller text. |
| Key metric / timer | `text-xl`–`text-3xl font-black font-mono tabular-nums` | |

Do not use `font-extrabold`. All sizes are `rem` (never `px`), so the device scale and **Word zoom** scale them (see §6 and `AGENTS.md` rule 7).

### 4.4 Shape, elevation, spacing, motion

| Token | Value | Use |
| :--- | :--- | :--- |
| `radius.control` | `rounded-xl` | Buttons, inputs, pills (most common radius). |
| `radius.small` | `rounded-lg` | Chips, small badges, table cells. |
| `radius.card` | `rounded-2xl` (mobile) → `rounded-3xl` (md+) | Cards, modals. |
| `radius.pill` | `rounded-full` | Toggles, avatars, dots. |
| `elevation.card` | `shadow-xs` | Default; borders do most of the separation. |
| `elevation.overlay` | `shadow-xl` | Modals, popovers. |
| Card padding | `p-4` (mobile) / `p-5`–`p-6` (md+) | |
| Stack gap | `space-y-4` inside cards, `gap-3`–`gap-4` in grids | |
| Page gutter | `px-2.5 sm:px-5 lg:px-8`, max width `max-w-7xl` | Bottom padding `pb-24` on mobile clears the tab bar. |
| Motion | `transition-colors` on interactive surfaces; `animate-spin` for loading; `animate-pulse` for live/recording states | Keep motion functional; no decorative animation. |

### 4.5 Iconography

`lucide-react` for UI icons: `w-3.5`–`w-4` inside buttons and labels, `w-5` for tab icons. Icons accompany text; an icon-only button must have an `aria-label`.

**Profile icons** are the one exception: original flat SVG art (pastel rounded tile + shared face kit) in `components/common/profileIconArt.tsx`, keyed by preset id from `data/profileIcons.ts` (Chinese zodiac, Western star signs, baby faces). Default is the Chinese zodiac animal of the birth (or due) date, with the year boundary at Lunar New Year. **Never use emoji for profile icons.** Shown in the Navbar switcher, the Overview header and Settings → Family.

---

## 5. Components

Canonical recipes (light / dark). Copy these instead of inventing variants.

| Component | Recipe |
| :--- | :--- |
| **Card** | `bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-5 md:p-6 shadow-xs transition-colors` |
| **Inset panel** | `rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 p-3.5` |
| **Tinted callout** (e.g. warning) | `bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/80 dark:border-amber-900/40` |
| **Primary button** | `px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white rounded-xl shadow-xs` |
| **Confirm / save button** | `px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-stone-950 rounded-xl shadow-xs disabled:opacity-50` |
| **Secondary button** | `px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl` |
| **Ghost button** | `px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-xl` |
| **Destructive button** | Secondary or confirm recipe with `rose` instead of `stone` / `emerald`. |
| **Input** | Surface `surface.control` or card, `border.control`, `rounded-xl`, `focus:ring-2 focus:ring-<accent>-500` using the field's domain accent. |
| **Modal / bottom sheet** | Backdrop `fixed inset-0 z-50 bae-overlay … bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs`; panel = Card recipe with `shadow-xl` plus `bae-panel`; the close x uses `bae-close`. These classes (`src/index.css`) keep the panel and its x on screen, scroll the panel not the page, and lock the page behind. Must have `role="dialog"`, `aria-modal="true"`, a labelled title, Esc to close, and focus returned to the trigger. Record deletes use the shared Confirm Record Deletion pop-up (`DeleteConfirmModal`, `lib/deleteConfirm.ts`). |
| **Segmented toggle / pill tabs** | Group in `surface.control rounded-full p-1`; active pill = `surface.card` + `shadow-xs` + `text.primary`. |
| **Metric tile** | Card with label (section-label style), value (key-metric style) + unit (`text.muted`), optional fitted badge (amber) and trend/velocity line. Whole tile is a button that opens a detail popup. |
| **Fold card** | `FoldCard`: cards open folded and the header toggles them (Stages, Activity). |
| **Sub tabs** | Compact one-row toggle from `subTabStyles.ts` (`SUB_TAB_TRACK`), kind chips `2rem` high. |
| **Number entry** | `SliderNumberField`: slider first, centred on the last value, tap the number to type. |
| **Foldable log card** | Card whose header toggles expand; collapsed shows the last 5 rows (`ui.foldedLogPreviewCount`); rows show date/time, values, caregiver, remark tooltip (`RemarkTooltipCell`), edit/delete. |
| **Mobile tab bar** | `md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-t`, height `h-16`, each item `min-h-[2.75rem]`, safe-area bottom padding. |
| **Caregiver chips** | `CaregiverChips`: one-tap preset chips (`ui.caregiverPresets`, e.g. Mum, Dad; several can be on, saved as "Mum & Dad") plus a text box for any other name. Used on every log form; Nursing offers Mum only. |

Shared building blocks live in `src/components/common/` (`CaregiverChips`, `CaregiverFilter`, `KindToggle`, `FeedPartSwitch`, `FoldCard`, `SliderNumberField`, `TimeShortcuts`, `TabHeader`, `FeedingMethodSelect`, `StoolSelect`, `DiaperLoadControl`, `DoseUnitPicker`, `RemarkTooltipCell`, `ProfileIcon`, `EntryPhoto`, `InstallAppButton`, `PullToRefresh`) and `src/components/charts/ChartTip.tsx` (floating chart tips). Reuse them instead of re-implementing selects.


### 5.1 Cross-tab style rules (harmonisation, Dec 2026)

Agreed with the owner in the Dec 2026 harmonisation review (codes H1–H16). New screens follow these.

| Area | Rule |
| :--- | :--- |
| **Tab header** (H1) | `TabHeader`: title `text-2xl font-black tracking-tight`, name and age line under it, neutral tool buttons (`TAB_TOOL_BUTTON`, icon in the kind colour, text in stone), Ask Gemini as the round button on the right. |
| **Log tiles** (H3) | One row of tiles under the status card: `h-[4.5rem] rounded-2xl`, the kind's `DATA_KINDS[kind].solid` colour, icon over the name. Routine: Feed, Diaper, Sleep, Medicine. Nursing: Pump, Latch. Growth: Weight, Vaccine, Visit. Repeat last / Edit last sit under the tiles. |
| **Log forms** (H5, H6) | Bottom sheet with `bae-overlay` / `bae-panel` / `bae-close`. Title "Log <kind>" in sentence case; the shared kind toggle (`KindToggle` / `RoutineLogToggle`) at the top; Date and Time first, then Caregiver, then values; one full-width Save (`h-12 rounded-2xl`, kind colour); no Cancel (the close x does that). Confirmation dialogs keep Cancel. |
| **Feed** (owner, Dec 2026) | Milk and meals are one Feed kind with a Milk / Meal / Both switch (`FeedPartSwitch`). The child's feeding stage (Milk only, Milk and meals, Meals only; `src/lib/feedingStage.ts`) decides which parts the Feed tile, form, Records and Rhythms offer. |
| **Caregivers** (H14) | `CaregiverChips` on every log form; Nursing offers Mum only (never Dad). Record filters use `CaregiverFilter` (Mum, Dad, Mum & Dad, then Others). |
| **Colours** (H4) | One colour per kind from `DATA_KINDS` (`src/lib/dataKinds.ts`): milk and pump green, latch violet, formula amber, meal orange, diaper blue, sleep indigo, medicine rose, weight teal, vaccine cyan, visit and note neutral. Left and right breast are two greens. |
| **Names** (H16) | One name per kind everywhere: Feed, Milk, Meal, Diaper, Sleep, Medicine, Pump, Latch, Stash, Weight, Vaccine, Visit, Note. |
| **Card titles** (H10) | Sentence case, `text-[0.9375rem] font-bold`, no icon. Section labels inside cards: `text-xs font-bold uppercase tracking-wider`. No `font-extrabold` (H15). |
| **Records and Rhythms** (H7, H11) | One Records card and one Rhythms card per tab, each with the kind toggle; records grouped by day with the day's totals. More than four Rhythms tabs wrap into rows of three. The charts inside are sideways-scrolling day strips; chart tips name who logged the point and offer a pencil to edit it. |
| **Day timelines** | Dot sizes scale with the day (`timelineDotScale`); a feed with a duration is drawn stretched over it; wet diapers dodger blue, stool dots filled with the stool colour. |
| **Ages** (H2) | Words: "Day 118 · 3 months 26 days", "1 year 3 months", "16 weeks 3 days pregnant" (`formatProfileAge`, `formatAgeWords`). Chart axes may use short ticks (1m, 2m). |
| **Dates and times** (H8) | British English: "16 December" (year only when not this year), chart days "16/12", 24-hour clock (`src/utils/formatDate.ts`). |
| **Numbers** (H9) | "47th percentile" (`formatPercentile`); fitted weights two decimals; durations "3 h 5 min"; diaper load "×2"; no shortcuts (avg, rec., L/R, tmr): write the words. |
| **Empty states** (H12) | "No <things> logged yet. Tap <tile> to add one." naming the tile that exists on that tab. |

---

## 6. Data visualisation

- **Custom SVG charts**, no chart library. Each chart sits in a `min-w-0 overflow-hidden` wrapper measured with `useChartContainerWidth`; SVG width = container width, so there is never horizontal page scroll.
- **Axes:** "nice" 1–2–2.5–5 scales from `computeNiceAxisScale`; Y axis width sized to its labels; X labels thinned to avoid overlap; ranges trimmed to the data within the selected span.
- **Series colours** follow §4.2 and `DATA_KINDS` (e.g. EBM emerald, formula amber; wet diapers dodger blue, stool in its own colour; pump emerald, hand sky; fitted line amber; projection indigo).
- **Reference lines:** dashed for thresholds (fever, hydration benchmark, daily goal); shaded bands for normal ranges and percentile bands.
- **Interaction:** hover on desktop, touch-scrub on mobile, pinch/wheel zoom on growth charts. A fixed-height readout strip shows the scrubbed values (no layout shift). Routine charts use floating tips (`ChartTip`) and a date selector with Today.
- **Time spans:** Daily / Weekly / Monthly toggles; weekly and monthly views use box plots (quartiles), daily uses bars.
- **Device scale:** `utils/deviceScale.ts` multiplies the root font size by a factor interpolated from the viewport width (`ui.viewport.deviceScale`: 0.95 at 320 px up to 1.3 at 2560 px; landscape phones 0.95). Chart heights pick it up through `getFigureZoomScale`.
- **Zoom:** On top of the device scale, display zoom has three independent factors, 75–200 % in 5 % steps, presets 80/90/100/110/120 % (`ui.zoom`): *Overall* and *Word* set the root font size (`rem` scaling), *Figure* scales chart heights only. Saved per device.

---

## 7. Theming

- Dark mode is class-based (`.dark` on `<html>`, `@custom-variant dark` in `src/index.css`).
- **Auto** (default): light 06:00–18:59, dark 19:00–05:59 local time (`ui.themeSchedule`). Manual Light/Dark override is saved on this device only (`localStorage` `bae_preferences_v1.themePreference`).
- Every surface, border and text colour must have a `dark:` counterpart from §4.1.

---

## 8. Content and voice

- Plain, warm, second-person ("Next feed in about 40 min"), never alarmist. Pair every clinical flag with a plain-language next step.
- Units always shown, with a thin space convention: `3.42 kg`, `120 mL`, `37.2 °C`. Respect the metric/imperial preference.
- Caregiver attribution is labelled **Caregiver** everywhere (default "Mum").
- Spelling: "Paediatric" in UI copy (existing choice); keep consistent.
- Cite the standard behind a number in its detail popup (WHO 2006, Cole 1995, CDC/AAP, Hadlock, ACOG).
- The app gives information, not diagnosis. When guidance touches on health concerns, point the caregiver to their paediatrician or healthcare provider.

---

## 9. Accessibility

Target: **WCAG 2.2 AA**.

| Area | Requirement | Current state |
| :--- | :--- | :--- |
| Contrast | Text ≥ 4.5:1 (≥ 3:1 for large text and UI boundaries). | Muted text is mostly `text-stone-500 dark:text-stone-400`, which passes. About 100 places use `text-stone-500` with no dark variant, which is below 4.5:1 on dark surfaces. Tinted callouts need a per-accent check. |
| Target size | ≥ 24×24 px (2.5.8 AA); aim for 44×44 on primary mobile actions. | Tab bar meets 44 px; many inline buttons are 32–36 px (`h-8`/`h-9`), acceptable for AA. |
| Dialogs | `role="dialog"`, `aria-modal`, labelled title, focus trap, Esc closes, focus returns. | Pop-ups share the `bae-overlay` / `bae-panel` / `bae-close` layout; `role="dialog"` and focus handling are still inconsistent. |
| Icon buttons | `aria-label` on every icon-only button. | Partially done. |
| Charts | Provide a text summary of the key values next to each chart; never encode status by colour alone. | Summary strips exist for growth charts; others rely on visuals. |
| Motion | Respect `prefers-reduced-motion`. | Not implemented. |
| Zoom | Content usable at 200 % text zoom without loss. | Supported via Word zoom and `rem` sizing. |
| Language | `<html lang="en">`. | Done. |

---

## 10. Design debt

| ID | Item | Suggested fix |
| :--- | :--- | :--- |
| D1 | No semantic token layer; raw Tailwind classes repeated across ~30 components. | Add a Tailwind v4 `@theme` block in `src/index.css` with the §4 semantic names, then migrate gradually. |
| D2 | Very small text (below `0.6875rem`) in dense charts and tables. | Raise to ≥ `text-[0.6875rem]` when touching those components. |
| D3 | Modal accessibility inconsistent (see §9). Layout is shared (`bae-*` classes); behaviour is not. | Extract one shared `Modal` component implementing the §5 recipe and a11y rules. |
| D4 | No `prefers-reduced-motion` handling. | Add `motion-reduce:` variants to spinners/pulses. |
| D5 | Product name: "baeblove" in the app, `index.html` and the web manifest; `metadata.json` (AI Studio) still says "Sprout & Bloom". | `metadata.json` is AI Studio's file: change it there if the owner wants. |
| D6 | Button recipes vary slightly (`font-semibold` vs `font-bold`, with/without shadow). | Converge on §5 recipes, ideally via a shared `Button` component. |
| D8 | YouTube lullabies play from a hidden player, against YouTube's policy (`architecture.md` R10). | Accepted by the owner (2026-12-22). If revisited: a small visible player, at least 200×200 px, while a YouTube song plays. |
| D7 | ~100 `text-stone-500` usages without a `dark:` variant (low contrast in dark mode). | Add `dark:text-stone-400` when touching those components. |
