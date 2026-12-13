# BaeLove — Product & Design System

> **Status:** living document · **Last verified against code:** 2026-12-13 (`main` @ `5f253e7`)
> **Companion doc:** [`architecture.md`](architecture.md) covers system structure, data model and persistence (incl. the data dictionary).
>
> **Rules for editors (AI Studio, Claude, humans):**
> 1. §4 (tokens) and §5 (components) are the contract for UI code. New UI must use these tokens and recipes; if you need a new one, add it here in the same commit.
> 2. Describe what ships today. Ideas and gaps go in §10 (Design debt).
> 3. The live site has real users: UI changes need the owner's go-ahead.

---

## 1. Product overview

**BaeLove** helps parents and caregivers through pregnancy, the newborn months and toddlerhood. **Current focus: newborn and toddler.**

### 1.1 Users and jobs-to-be-done

| User | Context | Jobs |
| :--- | :--- | :--- |
| Primary caregiver (often "Mum") | Phone, one hand, often at night, tired | Log a feed / diaper / pump session in seconds; know when the next feed is due; see if baby is growing well. |
| Partner / family caregiver | Own phone, same household | See what was logged by others; take over a routine without asking. |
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
App shell (Navbar on md+, bottom MobileTabBar on mobile)
├── Overview            tab id: dashboard          GrowthDashboardView
├── Growth              tab id: charts             GrowthTabView
├── Routine             tab id: routine            RoutineView
├── Nursing             tab id: breastfeeding      BreastfeedingView
├── Stages              tab id: stages-milestones  StagesAndMilestonesView
│   ├── Stages          (StagesAndWishesView)
│   ├── Milestones      (FetalHubView for fetal profiles, MilestonesView for babies)
│   └── Notes           (caregiver notes, public.notes)
└── Settings            tab id: settings           SettingsAndProfilesView (via Navbar menu)
    ├── Profiles · History · Formulas & Export · Song List
    └── Alarms · Security & Lock · Preferences
```

- Tab ids are internal and **must not be renamed** (they are persisted in `sessionStorage` and referenced across views). Labels can change.
- Mobile bottom bar shows the five primary tabs; Settings is reached from the top bar.
- Global, always-mounted surfaces: song player (`GlobalSongPlayer`), alarm ringer (`AlarmModalManager`).

---

## 3. Screen specifications

Short functional specs. Thresholds and defaults are in `src/appConfig.ts` (named in brackets).

### 3.1 Overview (`GrowthDashboardView`)
- **Profile header:** name, adaptive age (days → weeks+days → months+days → years+months) or gestational week progress; quick actions (log measurement, Ask Gemini).
- **Growth tiles:** Weight (latest, smoothed "fitted" badge, velocity g/day), Length, Head circumference, BMI & Temperature. Tapping a tile opens `CardDetailPopupModal` with interpretation, guidance and the full chart in place.
- **Routine 2×2 grid:** Milk intake today vs target, Next feed timing, Diaper output & hydration, Feeding & diaper rhythm. Each opens a detail popup with its chart.
- **Fetal profiles:** gestational countdown, EFW/biometry summary, "Count to 10" kick counter (`clinical.fetal.kickCounterTarget`).

### 3.2 Growth (`GrowthTabView`)
- Header action **Log Paediatric Checkup (or Upcoming)** → `LogMeasurementModal` in two modes: log a visit (weight, length, head, notes) or schedule a visit (creates an alarm).
- **Main chart:** WHO 2006 bands (3rd–97th, 15th–85th, median), logged points, smoothed trajectory (`growthSmooth` over `growthDays`), Cole 1995 projection, hover/touch scrubber, pinch/wheel zoom. Fetal profiles show `FetalBiometricsChart`.
- **Summary strip** under the chart has a fixed height: row 2 = logged values, row 3 = fitted/projected values. It never changes height on hover.
- **Vitals 2×2 grid** (`GrowthSecondaryCharts`), fixed order: Temperature, Length, BMI, Head circumference.
- **Log cards:** Checkups above Daily growth entries; both foldable, showing the last 5 (`ui.foldedLogPreviewCount`).

### 3.3 Routine (`RoutineView`)
- Date selector, quick log bar, milk-prep calculator, add-to-alarm.
- **Intake vs target bar:** smoothed weight × 150–200 mL/kg/day, 6 feeds, from day 6 (`feeding.defaultMilkFormula`); per-profile overrides saved to the DB with **Save** / **Reset defaults**. Feeds within 30 min (`feeding.sessionMergeGapMin`) merge into one session; the same gap is the minimum interval used by next-feed prediction. (Changed from 60 min in PR #5.)
- **Milk prep reference:** editable scoop table (`feeding.milkPrep.standardScoopRows`).
- **Charts:** milk intake (stacked EBM/formula, weekly/monthly box plots), diaper output (with ≥ 6 wet/day benchmark), feed vs diaper interval comparison.
- Foldable routine log (last 5), with filter, edit (checkbox confirmation) and delete.

### 3.4 Nursing (`BreastfeedingView`)
- **Live timer card:** caregiver field (default "Mum"); *Latch* mode with independent left/right stopwatches and next-side hint; *Expression* mode with pump/hand, side, volume and storage destination.
- **Expression schedule:** interval, first session, sessions/day, daily volume goal; live countdown; add slots to alarms.
- **Milk stash:** batches with container type and auto label (`Bag_20261208-0930`), move/thaw with editable time and caregiver, use/deduct (optionally logs an EBM feed), freshness from CDC/AAP shelf lives with two formulas (weighted shelf-life budget, latest-movement anchor), editable per-condition limits.
- **Charts:** expression output (pump vs hand, goal line, L/R balance) and duration (latch vs expression).
- Foldable stash and session logs (last 5).

### 3.5 Stages (`StagesAndMilestonesView`)
- **Stages** (`StagesAndWishesView`): age-stage expectations, wishes and love notes.
- **Milestones:** for fetal profiles, the pregnancy hub (`FetalHubView`: scans, kick counter); for babies, CDC-based checklists, custom milestones and completion records (`MilestonesView`).
- **Notes:** ad-hoc caregiver notes (stored in `public.notes`) with add, edit and delete.

### 3.6 Settings (`SettingsAndProfilesView`)
- **Profiles:** create, edit, switch, graduate fetal → baby, delete (typed confirmation), per-profile **Export all** (.zip of .xlsx).
- **History:** unified log history with edit shortcuts.
- **Formulas & Export:** fetal EFW formula, gestational method, growth standard, growth smoothing method/window and velocity window (saved per profile), report export, JSON backup/restore.
- **Song List:** up to 10 songs (YouTube, YouTube Music, Spotify, SoundCloud, Vimeo, direct audio), per-song volume, transport, loop off/one/all, speed 0.5–2×, shuffle, auto-next, sleep timer.
- **Alarms:** categories, repeat rules, synthesised sounds, per-alarm volume, list filtered to Active by default; global preferences (default sound/volume/snooze, quiet hours, auto-cleanup).
- **Security & Lock:** site lock and edit-confirmation behaviour. (The lock is a privacy screen, not real security; see `architecture.md` §8.5.)
- **Preferences** (this device only): units (metric/imperial), appearance (Auto / Light / Dark), page auto-refresh (default 30 min), display zoom.

---

## 4. Design tokens

The app uses **Tailwind CSS v4 default tokens directly** (no custom theme in `src/index.css`). The tables below define the *semantic* meaning of each raw token, so the UI stays consistent. When a custom `@theme` layer is introduced, these semantic names are the ones to create.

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

| Accent | Meaning in BaeLove | Examples |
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

System sans-serif stack (Tailwind `font-sans`); `font-mono tabular-nums` for **every** number, time, volume, percentile and timer.

| Role | Classes | Notes |
| :--- | :--- | :--- |
| Page / card title | `text-lg`–`text-2xl font-bold` | |
| Section label | `text-xs font-semibold uppercase tracking-wide` | |
| Body / control text | `text-xs`–`text-sm` | `text-xs` is the most used size. |
| Dense table / chart label | `text-[11px]`, `text-[10px]` | Minimum for new UI is `text-[11px]`. Do not add new `8–9px` text. |
| Key metric | `text-xl`–`text-3xl font-bold font-mono tabular-nums` | |

All type is `rem`-based so **Word zoom** scales it (see §6).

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

`lucide-react` only. 14–16 px inside buttons and labels, 18–20 px for tab icons. Icons accompany text; an icon-only button must have an `aria-label`.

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
| **Modal** | Backdrop `fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs overflow-y-auto`; panel = Card recipe with `shadow-xl`, max width by content. Must have `role="dialog"`, `aria-modal="true"`, a labelled title, Esc to close, and focus returned to the trigger. |
| **Segmented toggle / pill tabs** | Group in `surface.control rounded-full p-1`; active pill = `surface.card` + `shadow-xs` + `text.primary`. |
| **Metric tile** | Card with label (section-label style), value (key-metric style) + unit (`text.muted`), optional fitted badge (amber) and trend/velocity line. Whole tile is a button that opens a detail popup. |
| **Foldable log card** | Card whose header toggles expand; collapsed shows the last 5 rows (`ui.foldedLogPreviewCount`); rows show date/time, values, caregiver, remark tooltip (`RemarkTooltipCell`), edit/delete. |
| **Mobile tab bar** | `md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-t`, height 64 px, each item `min-h-[44px]`, safe-area bottom padding. |

Shared building blocks live in `src/components/common/` (`FeedingMethodSelect`, `StoolSelect`, `DiaperLoadControl`, `RemarkTooltipCell`). Reuse them instead of re-implementing selects.

---

## 6. Data visualisation

- **Custom SVG charts**, no chart library. Each chart sits in a `min-w-0 overflow-hidden` wrapper measured with `useChartContainerWidth`; SVG width = container width, so there is never horizontal page scroll.
- **Axes:** "nice" 1–2–2.5–5 scales from `computeNiceAxisScale`; Y axis width sized to its labels; X labels thinned to avoid overlap; ranges trimmed to the data within the selected span.
- **Series colours** follow §4.2 (e.g. EBM emerald, formula amber; wet sky, dirty amber; pump emerald, hand sky; fitted line amber; projection indigo).
- **Reference lines:** dashed for thresholds (fever, hydration benchmark, daily goal); shaded bands for normal ranges and percentile bands.
- **Interaction:** hover on desktop, touch-scrub on mobile, pinch/wheel zoom on growth charts. A fixed-height readout strip shows the scrubbed values (no layout shift).
- **Time spans:** Daily / Weekly / Monthly toggles; weekly and monthly views use box plots (quartiles), daily uses bars.
- **Zoom:** Display zoom has three independent factors, 75–200 % in 5 % steps, presets 80/90/100/110/120 % (`ui.zoom`): *Overall* and *Word* set the root font size (`rem` scaling), *Figure* scales chart heights only. Saved per device.

---

## 7. Theming

- Dark mode is class-based (`.dark` on `<html>`, `@custom-variant dark` in `src/index.css`).
- **Auto** (default): light 06:00–18:59, dark 19:00–05:59 local time (`ui.themeSchedule`). Manual Light/Dark override is saved as the `theme` setting.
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
| Dialogs | `role="dialog"`, `aria-modal`, labelled title, focus trap, Esc closes, focus returns. | Only some modals declare `role="dialog"`; focus handling is inconsistent. |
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
| D2 | Very small text (`8–10px`) in dense charts and tables. | Raise to ≥ 11 px when touching those components. |
| D3 | Modal accessibility inconsistent (see §9). | Extract one shared `Modal` component implementing the §5 recipe and a11y rules. |
| D4 | No `prefers-reduced-motion` handling. | Add `motion-reduce:` variants to spinners/pulses. |
| D5 | Product name inconsistency: "BaeLove" in the app vs "Sprout & Bloom" in `index.html` / `metadata.json`. | Owner to choose; update title, meta and manifest together. |
| D6 | Button recipes vary slightly (`font-semibold` vs `font-bold`, with/without shadow). | Converge on §5 recipes, ideally via a shared `Button` component. |
| D7 | ~100 `text-stone-500` usages without a `dark:` variant (low contrast in dark mode). | Add `dark:text-stone-400` when touching those components. |
