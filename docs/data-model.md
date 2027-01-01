# baeblove — Data model and datapoint audit

> **Status:** living document · **Audited against code:** 2026-12-14 (`main` @ `9b4db16`); tables in §1–§2 re-checked against `supabase/schema.sql` and the storage code on 2026-12-19 (`main` @ `0591f88`): every column the app writes is created by `schema.sql`. `songs` and `song_player_settings` re-checked on 2026-12-22 (`main` @ `cfba22a`).
> **Companion docs:** [`architecture.md`](architecture.md) §8.2 (persistence patterns, short); [`design.md`](design.md) (screens that log each field); [`supabase/schema.sql`](../supabase/schema.sql) (DDL, source of truth) and [`README.md`](../README.md) (setup and user guide; §2.6 explains how the schema is applied).
>
> **Rules for editors (AI Studio, Claude, humans):**
> 1. When you add, rename or move a logged field, update the matching table in §2–§4 in the same commit.
> 2. §5 and §6 are **proposals only**. Nothing in them exists in the database until it is added to `supabase/schema.sql` and the owner runs that file in the Supabase SQL Editor.
> 3. Code is the source of truth: mapping code is in `src/lib/careTablesStorage.ts` and `src/lib/entriesStorage.ts`; table names in `APP_CONFIG.storage.tables`; local keys in `APP_CONFIG.ui.*` and `src/utils/alarmTrigger.ts`.

---

## 1. Where data lives (summary)

| Tier | What | Shared across devices? | Code |
| :--- | :--- | :--- | :--- |
| **Supabase, relational tables** | `growth`, `routine`, `nursing`, `notes`, `songs`, `alarms`, `"appConfig"` | Yes (Realtime) | `src/lib/careTablesStorage.ts` |
| **Supabase, newer care tables (Dec 2026)** | `sleep`, `activities`, `health`, `meals`, `immunisations` (the app shows a notice until a table exists) | Yes (Realtime) | `src/lib/extraCareTables.ts`, `src/hooks/useCareTable.ts` |
| **Supabase, shared device state (Dec 2026)** | `active_timers` (running timers), `timer_drafts` (one draft per timer run), `bottle_plans`, `ai_messages` | Yes (Realtime) | `src/lib/sharedState.ts`, `src/hooks/useSharedStateSync.ts`, `src/lib/timerDrafts.ts`, `src/lib/aiMessages.ts` |
| **Supabase, about the app (Jan 2027)** | `app_versions` (version history) | Yes | `src/lib/appVersionLog.ts` |
| **Supabase, server-only** | `push_subscriptions` (devices for web push); private schema `backup.row_history` (recycle bin) | No browser access | `api/push-*.ts`; triggers in `schema.sql` |
| **Supabase Storage (private buckets)** | `photos` (Journal photos), `backups` (daily automatic backups and photo copies) | Through the server only | `api/photos.ts`, `api/_backup.ts` |
| **Supabase Auth** | Email accounts (made by the owner) and the shared "family" user (made by the server) | Yes | `src/lib/authSession.ts`, `api/_familySession.ts` |
| **Supabase, `entries` envelope table** | Profiles, checkups, fetal scans, milestones, kick sessions, wishes, milk stash, legacy nursing sessions, medicine courses, app settings, all as JSON in `entries.payload` | Yes (Realtime) | `src/lib/entriesStorage.ts` |
| **Browser `localStorage` + cookies** | Device preferences, caches of DB settings, running timers (mirrored to `active_timers`), offline queue, local alarm schedule, Apple Shortcut config, site token and database session | No (one browser) | `src/context/AppContext.tsx`, `src/lib/*TimerStore.ts`, `src/lib/offlineQueue.ts`, `src/utils/alarmTrigger.ts`, `src/utils/authConfig.ts` |
| **Browser `sessionStorage`** | Active tab and Settings page across auto-refresh; the version last reloaded for (`bae_update_tried_v1`) | No (one tab) | `src/App.tsx`, `src/hooks/useAppUpdate.ts` |
| **Memory only (lost on refresh)** | Kick counter while counting, song sleep timer | No | `FetalHubView`, `AppContext` |

Every relational table has `id bigint identity`, `created_at timestamptz default now()`, `name` (= **caregiver who logged it**, not a person's name), `remark` (free text) and `profile_id bigint` (the numeric `entries.id` of the profile row; see §6.1).

---

## 2. Supabase relational tables (audited)

Type = Postgres type in `schema.sql`. "App field" = TypeScript field in `src/types/index.ts`.

Each column also carries a one-line description in the database itself (`schema.sql` part 7, Dec 2026), visible in the Supabase Table Editor. They are notes only and hold no data.

### 2.1 `growth` — daily weight, length, temperature (Growth tab, Log measurement, Import many logs)

| Column | Type | App field | Logged datapoint |
| :--- | :--- | :--- | :--- |
| `date` | `date` | `date` | Day of the reading (local date). |
| `time` | `time` | `time` | Time of the reading. |
| `daily_weight` | `real` | `daily_weight` | Baby's weight in **kg**. From the weigh-in form it is `raw_weight − clothes_weight` (rounded to the gram). |
| `raw_weight` | `real` | `raw_weight` | Scale reading with clothes on, **kg** (added Dec 2026 with `add column if not exists`; older rows empty). |
| `clothes_weight` | `real` | `clothes_weight` | Weight of the clothes worn on the scale, stored in **kg** (the form takes grams by default, kg on request); `0` when the clothes field was left empty (weighed bare). Added Dec 2026. Until both columns exist the app saves the weight and writes "Scale … kg, clothes … kg" into `remark` instead. |
| `daily_length` | `real` | `daily_length` | Length in **cm**. |
| `temperature` | `real` | `temperature` | Body temperature in **°C**. |
| `name` | `varchar` | `name` | Caregiver. |
| `remark` | `text` | `remark` | Note. |
| `profile_id` | `bigint` | `profile_id` | Profile. |

Reads also accept legacy spellings `weight_kg`/`weight`, `length_cm`/`length`, `temp_c`/`temp`.

### 2.2 `routine` — feeds and diapers (Routine tab, Nursing latch "also log feed" and stash use, Import many logs)

| Column | Type | App field | Logged datapoint |
| :--- | :--- | :--- | :--- |
| `date`, `time` | `date`, `time` | same | When the feed/diaper happened. |
| `"emb_mL"` | `numeric(10,1)` (was `integer` until the Dec 2026 SQL, `schema.sql` section 6) | `emb_mL` | Expressed breast milk fed, mL, one decimal (column name has the historical `emb` typo). |
| `"formula_mL"` | `numeric(10,1)` (was `integer`) | `formula_mL` | Formula fed, mL, one decimal. |
| `feed_duration_min` | `integer` | `feed_duration_min` | How long the feed took, minutes. Never means breastfeeding by itself: only `feeding_method` = `latch` makes a feed a breastfeed (owner, 19 Dec 2026). A latch logged only in `nursing` is never counted as a feed (owner, 27 Dec 2026). |
| `feeding_method` | `varchar` | `feeding_method` | `bottle` / `latch` / `cup` / `stringe` (`APP_CONFIG.feeding.methodOptions`; free text allowed). |
| `diaper` | `varchar` | `diaper` | Free text; presets `Wet` / `Dirty` / `Mixed`, classified by `classifyDiaperValue`. |
| `"diaper load"` | `smallint` | `'diaper load'` | Load multiplier (x1, x2 …). Column name has a space. |
| `stool` | `varchar` | `stool` | Stool colour code `M` / `G` / `GY` / `Y` / `BR` / `P` / `R` / `BL` (`APP_CONFIG.diaper.stoolTypeOptions`; shown as words via `stoolTypeWords`; `P`, `R`, `BL` show a talk-to-your-doctor note). |
| `stool_texture` | `varchar` | `stool_texture` | How the stool was: `watery` / `loose` / `soft` / `firm` / `hard` (`APP_CONFIG.diaper.stoolTextures`, Dec 2026, `schema.sql` part 11). Until the SQL is run, the word is kept at the start of `remark` ("Watery stool · …") and read back from there (`src/utils/stoolTexture.ts`). |
| `name`, `remark`, `profile_id` | | | Caregiver, note, profile. |
| `linked_table`, `linked_id` | `varchar`, `bigint` | same | Diaper changed with a sleep, bath, activity, measure or feed (logged from that form): `sleep`, `activities`, `growth` or `routine` and that row's id. A diaper logged with a feed at the same time stays on the feed's row; one with its own time is a row of its own, linked to the feed. Diaper-only rows without a link are matched by time (inside a finished sleep, bath or activity; a measure or feed needs the saved link). See `src/lib/diaperLinks.ts`. Until the SQL is run, writes skip these columns. Backup import does not restore them (row ids change); the time match covers those rows. A feed logged from the Nursing tab ("Also log in Routine") holds `nursing` and that session's id, so editing the session updates the feed and can remove it, and deleting the session deletes the feed; feeds from before 28 Dec 2026 are found by the same date, time and kind (`src/lib/nursingLinks.ts`). |

### 2.3 `nursing` — latch and expression sessions (Nursing tab)

| Column | Type | App field (`BreastfeedingSession`) | Logged datapoint |
| :--- | :--- | :--- | :--- |
| `date`, `time` | `date`, `time` | `date`, `time` | Session start. |
| `"sessionType"` | `varchar` | `sessionType` | `latch` / `expression`. |
| `method` | `varchar` | `method` | `pump` / `hand` (expression only). |
| `side` | `varchar` | `side` | `left` / `right` / `both`. |
| `"durationMin"`, `"leftDurationMin"`, `"rightDurationMin"` | `smallint` | same | Minutes (rounded to whole minutes). |
| `"durationSec"`, `"leftDurationSec"`, `"rightDurationSec"` | `integer` | same | Exact live-timer length in seconds. Written only for sessions saved from the timer; dropped if the minutes are later edited by hand. Until `schema.sql` is run, writes skip these columns. |
| `"volumeMl"`, `"leftVolumeMl"`, `"rightVolumeMl"` | `numeric(10,1)` (was `smallint` until the Dec 2026 SQL, `schema.sql` section 6) | same | Expressed volume, mL, one decimal. Until the SQL is run, a refused decimal makes the app save whole mL for that session (`careTablesStorage.ts`). |
| `"storageLocation"` | `varchar` | `storageLocation` | `fed-fresh` / `room` / `fridge` / `freezer` / `deep-freezer`. |
| `"stashItemId"` | `varchar` | `stashItemId` | Logical id of the `milk_stash_item` created from this session (lives in `entries`). |
| `"comfortLevel"` | `varchar` | `comfortLevel` | `comfortable` / `tender` / `engorged` / `clogged`. |
| `name`, `remark`, `profile_id` | | `loggedBy`, `notes` | Caregiver, note, profile. A power pump session starts its `remark` with `Power pump` (`APP_CONFIG.breastfeeding.powerPump.noteTag`). A latch weighed before and after has `Weighed 5.960 to 6.010 kg, about 50 mL` in its `remark` (`src/lib/weighedLatch.ts`); the mL are also saved as `emb_mL` of the linked `routine` feed. |

Writes fall back to legacy column spellings `volumeMI`, `leftVolumeMI`, `rightVolumeml`/`rightVolumeMI` if the DB has them.

### 2.4 `notes` — Journal notes (Stages → Journal)

| Column | Type | Logged datapoint |
| :--- | :--- | :--- |
| `notes` | `text` | Note body. A question for the doctor has `remark` = `Question for the doctor` (open) or `Question for the doctor, answered YYYY-MM-DD`; its answer follows the question after a line starting with `Answer: ` (`src/lib/doctorQuestions.ts`). |
| `name` | `varchar` | Author / caregiver. |
| `remark` | `text` | Optional short remark. |
| `profile_id` | `bigint` | Profile; `null` = shown for every profile. |

### 2.5 `songs` — Lullabies list (Settings → Lullabies)

| Column | Type | Logged datapoint |
| :--- | :--- | :--- |
| `"songName"` | `varchar` | Display name. |
| `"songURL"` | `text` | YouTube / Spotify / SoundCloud / Vimeo / direct audio URL (older DBs: `json`; both read). |
| `volume` | `smallint` | Per-song volume 0–100. |
| `labels` | `jsonb` | Up to 5 short labels, e.g. `["Bedtime", "Piano"]` (Dec 2026, schema part 8). `null` = none; the app works without the column but cannot save labels. Added to the live database by the owner on 22 Dec 2026. |
| `name`, `remark` | | Who added it, note. |
| `profile_id` | `bigint` | `null` = shared by all profiles. Legacy column `profileID` is still accepted. |

At most 30 songs per child, shared songs included (`APP_CONFIG.songs.maxSongs`). Only the link is stored, never the audio or video.

### 2.6 `alarms` — reminders (Settings → Reminders, "Add to alarm" in Routine/Nursing, checkup scheduling)

| Column | Type | Logged datapoint |
| :--- | :--- | :--- |
| `alarm_date` | `date` | Date for one-off alarms. |
| `alarm_time` | `time` | Time (`HH:MM:00`). |
| `alarm_label` | `text` | Title. |
| `alarm_sound` | `varchar` | `nursery-chime` / `gentle-bell` / `lullaby-box` / `soft-pulse` / `silent`. |
| `"alarmVolume"` | `smallint` | Volume 0–100. |
| `status` | `varchar` | `active` / `paused` / `snoozed` / `triggered` / `dismissed`. |
| `repeat_rule` | `varchar` | `once` / `daily` / `every_2h` / `every_3h` / `every_4h` / `weekdays` / `weekends`. |
| `category` | `varchar` | `feed` / `expression` / `checkup` / `vaccination` / `medication` / `supplement` / `routine` / `custom`. |
| `snooze_minutes` | `smallint` | Snooze length. |
| `last_triggered_at` | `timestamptz` | Last time it rang. |
| `name`, `remark`, `profile_id` | | Caregiver, notes, profile. |

### 2.7 `"appConfig"` — per-profile config rows, discriminated by `remark`

| `remark` value | Columns used | Datapoints |
| :--- | :--- | :--- |
| `milk_formula_config` | `"minMlPerKg"` smallint, `"maxMlPerKg"` smallint, `"feedsPerDay"` real, `"targetRangePct"` smallint, `"prepNote"` text holding JSON `{"minFeedMl": n, "maxFeedMl": n, "breastfeedsCountForNextFeed": false}` (every key optional; null when none is set) | Daily milk target formula (Routine → Intake vs target). The min and max feed size (Dec 21 2026) are an additional clamp on the per-feed range, the suggested next feed and the planned feeds; read and written by `src/utils/feedSizeLimits.ts`, no schema change. `breastfeedsCountForNextFeed` (Dec 28 2026) is saved only when switched off: breastfeeds without millilitres are then left out of the next feed and the planned feeds; missing = they count. |
| `scoop_prep_row` (many rows) | `"waterMl"` smallint, `scoops` smallint, `"powderG"` real, `"resultantMl"` real, `"caloriesKcal"` real, `"prepNote"` text | Milk prep reference table rows. |
| `growth_formula_config` | `"growthSmooth"` varchar, `"growthDays"` smallint, `"velocityDays"` smallint | Growth smoothing method/window and velocity window. |
| `alarm_settings` | `default_alarm_sound` varchar, `default_alarm_volume` smallint, `default_snooze_minutes` smallint, `quiet_hours_enabled` boolean, `quiet_hours_start`/`quiet_hours_end` time, `quiet_hours_mode` varchar, `auto_cleanup_enabled` boolean, `auto_cleanup_hours` smallint | Reminder defaults, quiet hours, auto-cleanup. |

All rows also carry `name`, `profile_id`. Columns not used by a row kind are left `null`. The app also reads `minMIPerKg`, `maxMIPerKg`, `waterMI`, `resultantMI`, and lowercase/snake_case spellings of the growth columns. Fallback table names: `milk_formula`, `milk_prep`.

### 2.8 `sleep` — sleeps (Routine → Activity card, Sleep sub tab: timer, "Log a past sleep", edit)

| Column | Type | Logged datapoint |
| :--- | :--- | :--- |
| `date`, `time` | `date`, `time` | When the baby fell asleep. |
| `end_date`, `end_time` | `date`, `time` | When the baby woke up. |
| `duration_min` | `integer` | Length in minutes (saved with the row; recomputed from start/end when shown). |
| `sleep_type` | `varchar` | `nap` / `night` (picked from the start hour: night 9 PM to 4 AM, `APP_CONFIG.sleep.nightStartHour`/`nightEndHour`; tap to change). |
| `place` | `varchar` | `Cot` / `Bed` / `Bouncer` / `Pram` / `Arms` / `Carrier` / `Car seat` (`APP_CONFIG.sleep.places`), or any place the family types under "Other" (up to `APP_CONFIG.sleep.placeMaxLength` characters). New sleep forms start on `Bed` (`APP_CONFIG.sleep.defaultPlace`); tap it again to leave the place empty. |
| `name`, `remark`, `profile_id` | | Caregiver, notes, profile. |

A sleep that moves to another place is one row per place (the **Moved** button on the running timer; the time picked there ends one row and starts the next). Rows that start within `APP_CONFIG.sleep.joinGapMin` minutes of the one before ending count as one sleep in nap counts, the Align sequence, Ask Gemini and the Claude connector (`joinSleeps` in `src/utils/sleepSummary.ts`); nothing extra is stored.

### 2.8b `activities` — bath, activities and fussy spells (Routine → Activity card, Bath, Activity and Fussy sub tabs; Dec 2026)

One table for both sub tabs, so a new kind of activity never needs a schema change. Created by the owner with the activities SQL; until then the sub tabs show a notice and the timers still work on the device.

| Column | Type | Logged datapoint |
| :--- | :--- | :--- |
| `date`, `time` | `date`, `time` | When it started. |
| `end_date`, `end_time` | `date`, `time` | When it ended. |
| `duration_min` | `integer` | Length in minutes (saved with the row). |
| `kind` | `varchar` | `bath` / `activity` / `fussy` (which sub tab logged it; `fussy` needs no SQL, the column takes any word). |
| `activity` | `varchar` | What it was: `APP_CONFIG.activities.activityKinds` (Tummy time, Tummy exercise, Play, Reading, Singing, Outdoor walk, Massage, Swimming) or `bathKinds` (Bath, Sponge bath, Wipe down, Hair wash, Shower), or a name typed under Other. On a `fussy` row: what helped, optional (`APP_CONFIG.activities.fussyHelps`: Feeding, Burping, Diaper change, Carrying, Rocking, Pacifier, White noise, Sleep, Nothing, or typed). |
| `name`, `remark`, `profile_id` | | Caregiver, notes, profile. |

Shown in: Activity card (today's total, last one), Routine Records (Baths, Activities chips), Settings Data and History timeline, Ask Gemini context, backups (`activities.xlsx`, JSON key `activityRecords`) and backup import (insert only).

### 2.9 `health`, `meals`, `immunisations` — created with `sleep`, used by later updates

| Table | Columns (besides `id`, `created_at`, `profile_id`, `name`, `remark`) | Use |
| :--- | :--- | :--- |
| `health` | `date`, `time`, `kind` (`medicine`/`symptom`), `medicine`, `dose` real, `dose_unit` (mL, µL, mg, drops, tablets, or a unit typed under Others), `symptom`, `interval_hours` real (added later with `add column if not exists`; hours to wait before the next dose, entered by the parent), `feed_table` varchar + `feed_id` bigint (added Dec 2026 with `add column if not exists`; the feed a dose was given with: `routine` row or `meals` row, set by the Routine feed form) | Medicine doses (Routine tab Medicine card, `src/components/views/routine/MedicineCard.tsx`; also in Routine Rhythms and Records) and symptoms. Temperature stays in `growth`. The app saves without `interval_hours`, `feed_table` and `feed_id` when the columns are not there yet. Records shows a dose under its feed by `feed_id`, or for older doses by matching a feed-tied course's dose time (`src/lib/feedDoseLinks.ts`). |
| `meals` | `date`, `time`, `food`, `amount`, `first_time` boolean, `allergen`, `reaction`, `recipe_id` | Solids and first foods: Routine Meals card (`src/components/views/routine/MealsCard.tsx`, summary in `src/utils/mealSummary.ts`), Overview Meals card, and "Mark as tried" on Stages recipes (sets `recipe_id`, values from `src/data/recipeData.ts`). `amount`, `allergen` and `reaction` hold the chip labels from `APP_CONFIG.meals`. |
| `push_subscriptions` (private, server only) | `endpoint`, `p256dh`, `auth`, `time_zone`, `label`, `updated_at` | Devices that turned on reminders when the app is closed. No access for the browser key (RLS on, no policies, no grants; skipped by `sync_app_table_access()`); written by `api/push-subscribe.ts`, read by `api/push-run.ts` with the service role key. |
| Storage bucket `photos` (private, server only; not a table) | file `<profileId>/<entry key>.jpg` | One photo per Journal entry. Entry key: `w-<wish id>`, `n-<notes id>`, `m-<milestone id>`. No database column links them: the file name is the link (`CompletedMilestone.photoUrl` stays unused). Read and written only by `api/photos.ts` with the service role key; the browser gets one-hour links. Not part of the zip backup. |
| `alarms` (added Dec 2026) | `push_sent_at` | When the server last sent a push for the reminder, so it is not sent twice. Written only by `api/push-run.ts`. |
| `immunisations` | `vaccine`, `dose_label`, `due_date`, `due_date_to`, `given_date`, `place`, `batch`, `stage`, `tag` (plus `name`, `remark`) | Immunisation record (`ImmunisationCard`, Growth tab). The default list is not stored: it comes from `src/data/sgImmunisationSchedule.ts` (HPB Child Health Booklet page 73, National Childhood Immunisation Schedule), with the due date worked out from the birth date. A row is written only when the family records something: `vaccine` + `dose_label` (`D1`-`D3`, `B1`, `B2`) match a schedule dose, `due_date` is the family's own due date (overrides the default) and the optional `due_date_to` is the end of their own due window (added Dec 2026; saves still work without the column, see `optionalColumns`), `given_date` marks it as given. Rows with other vaccine names are the family's own additions: `stage` (an id from `VACCINE_STAGES`, such as `6m` or `3y`) places them in a stage of the schedule, or without it the due or given date does. `tag` is `required` / `recommended` / `optional`; empty on a schedule dose means the default from `defaultDoseTag`, so a row can hold only a changed tag. `stage` and `tag` were added Dec 2026 (`schema.sql` part 9). |

### 2.10 `active_timers`, `bottle_plans`, `ai_messages` — shared device state (Dec 2026)

Created by the owner with `device-data-tables.sql` (16 Dec 2026). The app works without them (the data then stays on the device as before).

| Table | Columns | What it holds | Written by |
| --- | --- | --- | --- |
| `active_timers` | `profile_id` `bigint`, `timer_type` `varchar` (`sleep` / `bath` / `activity` / `fussy` / `feed` / `latch` / `pump` / `milk_plan`; `nursing` = older single nursing row, no longer read), `started_at` `timestamptz`, `state` `jsonb`, `updated_at` `timestamptz`, `name`, `remark` | A timer that is running right now. Sleep: one row per profile, `state` = `{startMs, type, place}` (`place` optional, picked under the running timer, Dec 19 2026). Bath and activity: one row per profile and kind, `state` = `{startMs, activity}`. Feed stopwatch (Routine feed form): one row per profile, `state` = `{startedAt, baseMs, firstStartMs}`. Nursing (since Dec 2026): one row for the latch timer and one for the pump timer, for the family (`profile_id` empty); `state` = that timer's fields of `bae_nursing_timer_v1` (latch: `latchLeft`, `latchRight`, `latchStartedAt`; pump: `exprLeft`, `exprRight`, `exprTotal`, `exprStartedAt`, `power`, `exprWasPower`), so a change to one never overwrites the other. The row is deleted when the timer is saved or reset. Newest `updated_at` wins. **Resumed record (Jan 2027):** `state` also holds `resumeOf` (sleep, bath, activity, fussy, feed: the saved row's id) or `latchResumeOf` / `exprResumeOf` (session id) when the timer carries on with a saved record; saving then changes that record (`src/lib/timerResume.ts`). The same fields are in the timers' browser keys (section 4) and in `timer_drafts.state`. Milk plan (`milk_plan`, Dec 2026, not a timer): one row per profile, `state` = `{ "YYYY-MM-DD": [{ time: 'HH:MM', ml, savedAt, seq }] }`, the planned feeds changed by hand on the Milk intake bar (same as `bae_milk_plan_edits_v1` for that profile); deleted when no changes are left. | `src/lib/sharedState.ts`, `src/hooks/useSharedStateSync.ts` |
| `bottle_plans` | `profile_id` `bigint` (empty: family), `bottle_count` `integer`, `bottle_ml` `real`, `ticked_on` `date`, `ticked` `jsonb`, `updated_at` | Milk stash "Bottles for tomorrow" plan. One row; written only after someone changes the plan. | same |
| `ai_messages` | `profile_id` `bigint`, `conversation_id` `varchar`, `role` `varchar` (`user` / `model`), `content` `text`, `model`, `name`, `remark` | Ask Gemini chat, one row per message. The last conversation of the profile is shown again when the pop-up opens; "new chat" starts a new `conversation_id` and keeps the old rows. | `src/lib/aiMessages.ts` |

| `timer_drafts` | `draft_key` `varchar` (unique), `profile_id` `bigint` (empty: nursing), `form` `varchar` (`sleep` / `bath` / `activity` / `fussy` / `feed` / `latch` / `pump`), `status` `varchar` (`running` / `stopped` / `completed` / `discarded`), `started_at`, `ended_at` `timestamptz`, `duration_sec` `integer`, `state` `jsonb`, `fields` `jsonb`, `record_table` `varchar`, `record_id` `varchar`, `updated_at`, `name`, `remark` | Draft record per timer run (added 18 Dec 2026, owner runs `timer-drafts.sql`). Written as soon as a timer starts, updated on every pause, resume or start change (`state` = the timer's clocks, `duration_sec` = time counted), then `completed` with the saved row's `record_table`/`record_id`, `discarded` on reset, or `stopped` by "Finish later" (`ended_at` and `fields` = what the form held). Stopped drafts, and running ones whose timer is gone, show as "Unfinished" on the Routine Activity card and are completed from there. One running draft per `form` and profile. Rows are never deleted. A `discarded` draft can be resumed or finished for 3 days from Recently deleted (Jan 2027): the same row goes back to `running` or `stopped`. Without the table, drafts stay on the device. | `src/lib/timerDrafts.ts` (called from the timer stores) |

`name`, `remark`, `model` and `active_timers.started_at` for nursing are not written yet. These tables are not part of the zip backup or the import.


Each of these tables carries the table comment `baelove:<table>`, so the setup SQL can tell a table it made from an unrelated one with the same name.

### 2.11 `backup.row_history` — private recycle bin (Dec 2026)

Switched on by the owner on 17 Dec 2026 (`supabase/schema.sql`, part 4). Not app data: the app never reads or writes it and the browser keys cannot reach the `backup` schema.

| Column | Type | What it holds |
| --- | --- | --- |
| `id` | `bigint` identity | Row number. |
| `changed_at` | `timestamptz` | When the edit or delete happened. |
| `table_name` | `text` | The public table the row came from. |
| `operation` | `text` | `UPDATE` or `DELETE`. |
| `row_id` | `text` | The `id` of the changed row. |
| `old_row` | `jsonb` | The whole row exactly as it was before the change. |

Filled by the trigger `keep_old_row` on every public table except `push_subscriptions` and `active_timers`. A table created later gets the trigger the next time `schema.sql` is run. To restore, read `old_row` in the Supabase SQL Editor. Nothing empties this table yet.

---

### 2.12 Times in GMT and the time zone (Dec 2026, `schema.sql` part 10)

| Column | Tables | Meaning |
| :--- | :--- | :--- |
| `time_zone` `varchar` | Every app table | IANA zone the clock times of the row are in, for example `Asia/Singapore`. Empty on rows saved before the column: read as `APP_CONFIG.storage.gmtTimes.olderRowsZone`. |
| `logged_at` `timestamptz` | `growth`, `routine`, `nursing`, `sleep`, `activities`, `meals`, `health` | The moment of `date` + `time`, in GMT. |
| `ended_at` `timestamptz` | `sleep`, `activities` | The moment of `end_date` + `end_time`, in GMT. |
| `alarm_at` `timestamptz` | `alarms` | The moment of `alarm_date` + `alarm_time`, in GMT. Reminders ring by the clock, so they are not moved when the zone changes. |

`date` and `time` stay the clock time as typed in `time_zone`. Every insert and edit is stamped in one place (`stampWrite` in `src/lib/gmtTimes.ts`, called by `offlineQueue.ts`) and every row is shown in the zone in use (`toActiveZone`). The trigger `keep_gmt_times` corrects the GMT column when only a clock column is changed. Until the SQL has run, the app saves without these columns. Milk stash items and older nursing sessions in `entries` carry the same in their JSON (`timeZone`, `expressedAt` / `loggedAt`).

### 2.13 `app_versions` — version history of the app (Jan 2027, `schema.sql` part 12)

One row per release after 1.0.0: `version` (unique), `released_at` `timestamptz`, `kind` (`big change` / `feature` / `fix`), `title`, `pull_request`, `commit_id`, and `created_at` (when the app wrote the row). The build makes the list from the history of `main` and puts it beside the app as `version-history.json`, on the real site only. The first device that runs a new version adds the rows the table does not have; rows are never changed. `localStorage` `bae_version_logged_v1` holds the version a device last did this for. Without the table the app works as before and tries again at the next start.

---

## 3. Supabase `entries` table (JSON envelope)

Columns: `id bigint` (52-bit hash of the logical key), `profile_id text` (logical profile id, `''` for app-wide settings), `"profile name" text`, `name text` (caregiver), `remark text`, `icon varchar` (profile rows only), `payload json`, `created_at`, `updated_at timestamptz`.

`payload` = `{ "__entry_key": "<type>:<id>", "__entry_type": "<type>", "data": { … } }`. The datapoints live inside `payload->'data'`. "Mirrored to" = also copied into a real column on write.

| `__entry_type` (key) | Where logged in the UI | Datapoints in `payload.data` | Mirrored to |
| :--- | :--- | :--- | :--- |
| `profile` (`profile:<id>`) | Settings → Family, profile modal, graduate | `id`, `name`, `type` (`fetal`/`baby`), `gender`, `dateOfEvent` (birth or due date), `dueDate` (baby, optional: the leap calendar counts from it), `prePregnancyWeightKg`, `maternalHeightCm`, `birthWeightKg`, `birthLengthCm`, `birthHeadCircumferenceCm`, `notes`, `loggedBy`, `avatarColor`, `avatarIcon`, `attachedFetalProfileId`, `attachedToBabyId`, `isArchivedFetus`, `graduatedAt`, `prenatalSnapshot{…}`, `feedingStage` (`milk`/`mixed`/`meals`; unset = by age, Dec 2026), `mealsEarly` (show the meal cards before about 4 months, Dec 2026), `archived` + `archivedAt` (Dec 2026: "Archive profile" hides the profile and deletes nothing; restore in Settings → Family), `overviewCaption` (Dec 2026: words under the Day number on the Overview header, `{age}` = age in words; unset = "{age} of loving you") | `"profile name"`, `name`, `icon` |
| `baby_measurement` | Growth → Log paediatric checkup; birth record | `id`, `profileId`, `date`, `ageInDays`, `ageInWeeks`, `ageInMonths`, `weightKg`, `lengthCm`, `headCircumferenceCm`, `pediatricianVisit`, `notes`, `loggedBy` | `name`, `remark` |
| `fetal_measurement` | Pregnancy hub → scans | `id`, `profileId`, `date`, `gestationalWeeks`, `gestationalDays`, `efwGrams`, `crlMm`, `bpdMm`, `hcMm`, `acMm`, `flMm`, `fundalHeightCm`, `maternalWeightKg`, `scanLocation`, `notes`, `loggedBy` | `name`, `remark` |
| `completed_milestone` (`completed_milestone:<profileId>:<milestoneId>`) | Stages → "Skills to look for" (This stage and Milestones; CDC and Singapore lists as one, pairs in `src/lib/skills.ts`) and family milestones | `milestoneId` (a CDC id from `milestonesData.ts`, `custom-<ms>` for the family's own, or `sg-<key>` for a Singapore Child Health Booklet item, keys in `ITEMS` of `sgChildHealthBooklet.ts`, Dec 2026; a skill in both lists is saved under its CDC id, and a tick under either id counts), `profileId`, `dateAchieved` (today on a tick; can be changed afterwards), `notes`, `photoUrl`, `isCustom`, `customTitle`, `customCategory`, `loggedBy` (caregiver; set in the modal or afterwards on the ticked row) | `name`, `remark` |
| `kick_session` | Pregnancy hub → Count to 10 | `id`, `profileId`, `date`, `startTime`, `durationSeconds`, `kicksCount`, `targetReached`, `notes`, `loggedBy` | `name`, `remark` |
| `love_note` | Stages → Journal (wishes) | `id`, `profileId`, `date`, `stageLabel`, `author`, `content`, `emoji` | `name` (= author), `remark` (= content) |
| `milk_stash_item` | Nursing → Milk stash | `id`, `profileId`, `expressedDate`, `expressedTime`, `initialVolumeMl`, `remainingVolumeMl`, `containerType`, `containerCount`, `containerLabel`, `location`, `status` (`available`/`thawing`/`used`/`discarded`), `lastMovedAt`, `movementHistory[]` (`id`, `fromLocation`, `toLocation`, `movedAt`, `loggedBy`, `note`), `thawedAt`, `usedAt`, `sourceSessionId`, `sourceMethod`, `notes`, `createdAt`, `loggedBy` | `name`, `remark` |
| `medicine_course` | Routine → Medicine → Courses | `id`, `profileId`, `medicine`, `dose`, `doseUnit`, `timesPerDay`, `times[]` (HH:MM), `intervalHours`, `asNeeded`, `maxPer24h` (only when needed: most doses in any 24 hours, empty = no limit), `feedTiming` (`none`/`with`/`relative`; older rows `before`/`after`), `feedOffsetMin`, `feedOffsetMaxMin` (`relative`: window in signed minutes, negative = before the feed starts, positive = after it ends; older `before`/`after` rows: unsigned minutes), `startDate`, `endDate`, `stoppedAt` (first day the course no longer runs), `remark`, `loggedBy`, `createdAt` | `name`, `remark` |
| `deleted_record` (`deleted_record:<table>:<id>:<ms>`) | Any Delete button (Jan 2027) | `table`, `id`, `deletedAtMs`, `row` (the whole row as the database held it). Written just before the row is deleted; if it cannot be written, the row is not deleted. Shown in **Recently deleted** for `APP_CONFIG.recentlyDeleted.keepDays` (3) days, then removed the next time the list is read. Restore inserts `row` again with its own id and removes the copy. `src/lib/recentlyDeleted.ts` | None |
| `breastfeeding_session` | **Legacy only.** New sessions go to `nursing`; old rows are still read, edited and deleted here. | Same fields as `nursing` (§2.3) | `name`, `remark` |
| `setting` (`setting:<key>`) | See §3.1 | `{ key, value }` | `"profile name"`, `name` |

Stages tab writes (`completed_milestone`, `love_note`, `kick_session`) wait for the database answer: if it refuses, the tick or entry is taken back off the screen and the error is shown, so nothing looks saved that is not (Dec 2026). Everything a user records in the Stages tab is in Supabase: milestones and wishes here, Journal notes in `notes` (§2.4), "Mark as tried" recipes in `meals` (§2.9), "Log this visit" in `baby_measurement`, photos in the `photos` bucket. Only the kick counter while it is counting is held in memory; the finished session is saved.

### 3.1 `setting:*` rows (app-wide, **not** per profile: `profile_id` is `''`)

| Key | Value | Written when | Also stored |
| :--- | :--- | :--- | :--- |
| `units` | `metric` / `imperial` | Day, units & display change, reset | `localStorage` preferences |
| `theme_preference` | `auto` / `light` / `dark` | Theme changed (Dec 2026) | `localStorage` preferences |
| `display_zoom` | `{ phone?, tablet?, laptop?, desktop?, wide? }`, each `{ overallPct, wordPct, figurePct }`: one set per kind of device (Dec 2026) | A size changed | `localStorage` preferences |
| `auto_refresh` | `enabled`, `intervalMinutes` (Dec 2026) | Auto-reload changed | `localStorage` preferences |
| `optimize_history`, `align_rhythm`, `activity_tab`, `apple_shortcut` | The value of the browser key of the same feature, see §4 (Dec 2026) | That choice changed | The browser key |
| `answered_sleep_gaps` | `[startMs, endMs, profileId][]`: quiet times answered in "Was baby asleep?", newest 200 (Dec 2026) | Save in that sheet | The browser key `bae_answered_sleep_gaps_v1` |
| `answered_record_checks` | `string[]`: record checks marked "This is right", newest 200 (Dec 2026) | Settings → Check records | The browser key `bae_answered_record_checks_v1` |
| `answered_feed_limits` | `{ profileId, weightKg, feeds, maxFeedMl }[]`: feed limits kept although they fall short of the recommended amount, newest 200; asked again after 0.5 kg or when the limits change (Dec 2026) | Routine → Feed plan → Keep | The browser key `bae_answered_feed_limits_v1` |
| `day_times` | `DayTimes`: `dayStart`, `nightStart` (HH:MM; night runs from `nightStart` to `dayStart`), `dayBreak` (HH:MM the daily numbers start again, default `00:00`; separate from `dayStart`, only changes how records are counted, never the records), `weekStart` (0 = Sunday … 6 = Saturday), `feedGroupMin` (minutes, default 30: feeds logged within this of the one before count as the same feed; only changes how records are counted), `quietHoursFollowNight`, `timeZone` (`auto` = each device's own, or one IANA zone for every device; applied by `src/lib/timeZone.ts`). Read everywhere through `src/lib/dayTimes.ts`; defaults in `APP_CONFIG.dayTimes` (Dec 2026) | Settings → Day, units & display (`updateDayTimes`). With `quietHoursFollowNight` and quiet hours on, also writes `quiet_hours_start`/`quiet_hours_end` of the `"appConfig"` `alarm_settings` row | `localStorage` preferences (cache only) |
| `caregivers` | `string[]`: caregiver names shown as one-tap chips on the log forms (defaults to `APP_CONFIG.ui.caregiverPresets` until first edited) | Settings, Family, Caregivers: a name is added or removed (`updateCaregivers`) | none |
| `formula_settings` | `FormulaSettings`: `fetalEfwFormula`, `gestationalMethod`, `customGestationalDays`, `growthStandard` (`who`/`sg`; type also allows `cdc`), `projectionTrendDays` (days of fitted weight trend the weight projection follows, 0 = off, missing = 30), `customFormula{…}` | Reports & backup → formulas | — |
| `active_profile` | profile id | Profile switch / create | — |
| `breastfeeding_schedule` | `intervalHours`, `dailySessionsTarget`, `dailyVolumeTargetMl`, `goalsFromWeek` (true: both goals follow the last 7 days; false: typed; missing: follow the week while both numbers are still the defaults 8 and 600, Dec 2026), `preferredMethod`, `firstSessionTime`, `powerPumpStepsMin[]` (older single custom mode minutes, pump/rest in turn; kept, shown as the first recipe until recipes are saved), `powerPumpRecipes[]{id (`custom1`–`custom3`), name, stepsMin[], kinds[] (`both`/`left`/`right`/`rest`)}` (up to 3 named recipes, Dec 2026), `powerPumpModeId` (built-in mode or recipe id), `powerPumpSoftChime`, `powerPumpCourse{startDate, days, reminderTime}`, `latchCountsForNextPump` (a latch also starts the gap to the next pump; missing = off), `nightIntervalHours`, `nightStart`/`nightEnd` (older rows only; the night now comes from `day_times`), `weaning{startDate, stepDays, fromSessions}` | Nursing → schedule | — |
| `breastfeeding_freshness` | `calculationMode`, `rules{room, fridge, freezer, deep-freezer, thawedInFridge, thawedAtRoom → maxHours, warnHours}`, `roomIsWarm` | Nursing → freshness rules | — |
| `song_player_settings` | `loopMode`, `playbackRate`, `volume`, `muted`, `shuffle`, `autoNext`, `sleepTimerMin`, `selectedSongId`, `loopLabels[]`, `loopLabelMatch` (`all`/`any`, used when `loopMode` is `label`) | Song player controls. Loaded once when the app opens. While the app is open, only `playbackRate` and `muted` follow other devices; once a song has played, only those two are saved, and the rest stays on the device until the app is opened again. | `localStorage` preferences (cache only: the database copy wins when the app opens) |
| `alarm_preferences` | `AlarmPreferences` (same fields as `"appConfig"` `alarm_settings`) | Reminders → preferences | `"appConfig"` row **and** `localStorage` |
| `theme` | `light` / `dark` | Only by the old backup restore (`importDataJSON` → `replaceAllEntries`), which no screen calls since the import review replaced it | **Never read back** (theme is device-only) |

The keys from `units` to `answered_feed_limits` go through `src/lib/syncedPreferences.ts`: the newest change wins, and a row older than the last change made on the device (`bae_preferences_changed_v1`) is ignored.

### 3.2 Backup files and import (no new storage)

- **Exports:** the full backup JSON (`exportDataJSON`, keys `growthRecords`, `routineRecords`, `nursingRecords`, `breastfeedingSessions`, `noteRecords`, `songRecords`, `alarmRecords`, `sleepRecords`, `activityRecords`, `healthRecords`, `mealRecords`, `immunisationRecords`, `babyMeasurements`, `fetalMeasurements`, `completedMilestones`, `kickSessions`, `loveNotes`, `milkStashItems`, `medicineCourses`, `profiles`, plus settings) and the per-child zip (`utils/profileBackupExport.ts`: one `<table>.xlsx` per table with the DB column names, now including `sleep`, `activities`, `health`, `meals`, `immunisations`, `medicine_courses`; `profile.xlsx`; `settings_snapshot.xlsx`).
- **Import** (`utils/backupImport.ts` reads and matches, `lib/backupImportWriter.ts` writes; Settings → Reports → Backup → Import): reads those files or user-made `.xlsx`/`.csv` with the same column names, maps rows to a child, drops rows already saved, flags rows that share a saved row's date/time (or name) but differ, and after the user confirms **only inserts** new rows with new ids. Saved rows are never updated or deleted, settings are not imported, and milestones (one row per milestone) never overwrite.

---

**Automatic daily backup (Dec 2026).** `api/backup-run.ts` (Vercel Cron, 18:00 UTC = 2 AM Singapore) and "Back up now" in Settings (`api/backups.ts`) save every row of every public table except `push_subscriptions` as `baelove-backup-<YYYY-MM-DD>.json.gz` (`{ app, createdAt, tables: { <table>: rows[] } }`) in the private Supabase Storage bucket `backups`, made on first use. The newest 60 files are kept, and the first of each month. The browser key cannot reach the bucket; Settings gets a one-hour download link from the server. Photos (bucket `photos`) are copied to `photos/<profileId>/<key>.jpg` in the same bucket, and stay there when deleted in the app.

## 4. Browser-only data (audited)

| Store | Key | Datapoints | Read/written by |
| :--- | :--- | :--- | :--- |
| `localStorage` + cookie (365 d) | `bae_preferences_v1` | `unitSystem`, `themePreference` (`auto`/`light`/`dark`), `displayZoom{overallPct, wordPct, figurePct}`, `autoRefresh{enabled, intervalMinutes}`, `songPlayer{…}` (cache of the DB setting, with this device's own song and loop), `alarmPreferences{…}` (cache of the DB setting), `dayTimes{…}` (cache of the DB setting) | `AppContext` `read/writeCachedPreferencesToBrowser` |
| `localStorage` + cookie | `bae_display_zoom_v1` | Legacy copy of `displayZoom` | `AppContext` (fallback read, still written) |
| `localStorage` | `baelove_scheduled_alarms_v1` | Ringing schedule: `id`, `dbId` (→ `alarms.id`), `category`, `title`, `notes`, `sound`, `repeatRule`, `snoozeMinutes`, `quietModeApplied`, `volumePct`, `timeLabel`, `dateLabel`, `triggerAtMs`, `createdAtMs` | `utils/alarmTrigger.ts` |
| `localStorage` | `baelove_apple_shortcut_cfg_v1` | `shortcutName`, `isConfigured` (iOS Shortcuts alarm hand-off). Also saved as `setting:apple_shortcut`. | `utils/alarmTrigger.ts` |
| `localStorage` | `bae_optimize_history_v1` (`APP_CONFIG.ai.optimizeHistory.storageKey`) | Optimise History with Gemini job choice: `presets` (`notes` / `tidy` / `missing`), `custom` (own instruction, up to 600 characters), `useCustom`. Also saved as a `setting:*` row (§3.1). | `OptimizeHistoryModal` |
| `localStorage` | `bae_nursing_timer_v1` (`APP_CONFIG.breastfeeding.timerStorageKey`) | Running Nursing live timer: `latchLeft`/`latchRight`/`exprLeft`/`exprRight`/`exprTotal` clocks (`accumMs`, `runningSince`), `latchStartedAt`/`exprStartedAt` (`date`, `time`, `atMs`), `latchLead`/`exprLead` (side it began on) and `latchLast`/`exprLast` (side Resume starts), `left`/`right`/`both`, `power{startedAtMs, stepsMin[], kinds[], pausedAtMs, modeId, label}`, `exprWasPower`. This device only. Mirrored to `active_timers` (types `latch` and `pump`, one row each), see 2.10. | `src/lib/nursingTimerStore.ts` |
| `localStorage` | `bae_sleep_timer_v1` (`APP_CONFIG.sleep.timerStorageKey`) | Running sleep timer per profile id: `startMs`, `type` (`nap`/`night`), `place` (optional, the "Where" chips under the timer; fills the Woke up form and is saved to `sleep.place`). Cleared when the sleep is saved or cancelled. This device only. Mirrored to `active_timers` (type `sleep`), see 2.10. | `src/components/views/routine/SleepCard.tsx` |
| `localStorage` | `bae_app_installed_v1` (`APP_CONFIG.ui.preferencesCache.installedStorageKey`) | `1` once the app detects baeblove is installed on this device (browser install accepted, or opened as the installed app); removed if the browser offers install again. `manual` when the user tapped "I have installed it" (fallback, any device); kept until site data is cleared. Either value hides the "Install app" button. This device only. | `src/hooks/useInstallPrompt.ts` |
| `localStorage` | `bae_growth_chart_hint_seen_v1` | `1` once the Growth chart has shown its "Pinch to zoom · tap to inspect" hint; the hint then stays hidden. This device only. | `src/components/charts/InteractiveGrowthChart.tsx` |
| `localStorage` | `bae_worth_checking_hidden_v1` (`APP_CONFIG.worthChecking.hiddenStorageKey`) | What was hidden on the Overview's Worth checking card: `profileId|date|ids`. Counts for that profile and day only. This device only. | `src/components/overview/WorthCheckingCard.tsx` |
| `localStorage` | `bae_auth_session_v1` (`APP_CONFIG.auth.sessionStorageKey`) | Database session written by Supabase Auth (access token, refresh token, the user's email). Either an email sign-in (`VITE_REQUIRE_SIGN_IN=1`), or, since Dec 2026, the shared family session a device gets from `/api/login` after the site password (user `baelove-family@<project host>`, created by the server, see `api/_familySession.ts`). Removed on Sign out or Lock now. The accounts themselves live in Supabase Auth (`auth.users`), managed by the owner in the dashboard, not in any app table. This device only. | `src/lib/authSession.ts`, `src/lib/familySession.ts`, `src/lib/supabase.ts` |
| `localStorage` | `bae_weigh_before_v1` (`APP_CONFIG.breastfeeding.weighedLatch.storageKey`) | Weight before a latch, `{kg, at}`, until the weight after is typed or 3 hours pass. |
| `localStorage` | `bae_activity_timer_v1` (`APP_CONFIG.activities.timerStorageKey`) | Running bath, activity and fussy timers per profile id: `{bath?: {startMs, activity}, activity?: {startMs, activity}, fussy?: {startMs, activity}}`. Cleared when saved or cancelled. Mirrored to `active_timers` (types `bath`, `activity`). | `src/lib/activityTimerStore.ts` |
| `localStorage` | `bae_feed_timer_v1` (`APP_CONFIG.feedTimer.storageKey`) | Feed stopwatch of the Routine feed form per profile id: `{startedAt, baseMs, firstStartMs}`. Cleared when the feed is saved, reset or the minutes are set by hand. Mirrored to `active_timers` (type `feed`). | `src/lib/feedTimerStore.ts` |
| `localStorage` | `bae_timer_drafts_v1` (`APP_CONFIG.timerDrafts.storageKey`) | Timer drafts known on this device, keyed by `draft_key`, with a `pending` flag for changes not yet in `timer_drafts`. Closed drafts are dropped once sent. | `src/lib/timerDrafts.ts` |
| `localStorage` | `bae_activity_card_tab_v1` (`APP_CONFIG.activities.tabStorageKey`) | Last sub tab opened on the Activity card (`sleep` / `bath` / `activity` / `fussy`). Also saved as a `setting:*` row (§3.1). | `src/components/views/routine/ActivityCard.tsx` |
| `localStorage` | `bae_align_rhythm_v1` (`APP_CONFIG.charts.alignRhythm.storageKey`) | Rhythms, Align: `kinds[]` shown (`milk`, `meal`, `diaper`, `sleep`, `bath`, `activity`, `fussy`, `medicine`), `axis` (`date` / `day` / `weekday`) and `colour` (`number` = order on the day / `kind`; optional), `layers[]` (kinds in the order they were switched on, the last is drawn on top; optional) and `stoolOnly` (leave out wet diapers; optional). Also saved as a `setting:*` row (§3.1). | `src/components/views/routine/rhythm/AlignRhythm.tsx` |
| `localStorage` | `bae_shared_sync_v1` (`APP_CONFIG.storage.sharedState.syncStorageKey`) | Per shared item (sleep, bath and activity timers of a profile, nursing timers, bottle plan): when it last changed on this device and whether that change reached the database. Bookkeeping only. This device only. | `src/lib/sharedState.ts` |
| `localStorage` | `bae_offline_queue_v1` (`APP_CONFIG.storage.offline.queueStorageKey`) | New rows logged while the device is offline, waiting to be sent: table, request, the rows as they will be sent, and the same rows with a temporary negative `id` for display. An item is removed only after the database accepted it; refused items stay with their error. Since Dec 2026 new rows of the logging tables carry `client_id` (see §6.6), so a save with no answer within 8 seconds is also kept here and sent again without creating a duplicate. This device only. | `src/lib/offlineQueue.ts`, `src/lib/clientId.ts` |
| `localStorage` | `bae_gmt_missing_v1` (`APP_CONFIG.storage.gmtTimes.missingStateKey`) | Per table, when the database last said it has no time zone or GMT columns (asked again after 6 hours). This device only. | `src/lib/gmtTimes.ts` |
| `localStorage` | `bae_preferences_changed_v1` (`APP_CONFIG.storage.syncedPreferences.changedStorageKey`) | Per synced setting, when it was last changed on this device (ms). Bookkeeping only. This device only. | `src/lib/syncedPreferences.ts` |
| `localStorage` | `bae_client_id_state_v1` (`APP_CONFIG.storage.offline.clientIdStateKey`) | Whether the database has the `client_id` column: `yes`, or `no:<time>` (asked again after 6 hours). This device only. | `src/lib/offlineQueue.ts` |
| Cache Storage | `bae-data-v1` (last answers of database reads, used while offline), `bae-shell-v1` (the app's own files, written by `public/sw.js`) | Copies only; the database stays the source of truth. This device only. | `src/lib/offlineQueue.ts`, `public/sw.js` |
| `localStorage` | `bae_milk_plan_edits_v1` (`APP_CONFIG.feeding.milkPlanEdits.storageKey`) | Planned feeds changed by hand on the Routine Milk intake bar (tap a projected slice for today, or a forecast slice for tomorrow), per profile id and day: `{ [profileId]: { [YYYY-MM-DD]: [{ time: 'HH:MM', ml, savedAt, seq, added }] } }`; `added` true (since Dec 23 2026) = an extra planned feed on top of the suggested ones (**Plan feed** button or a tap on an empty part of the bar), later feeds move up one number; `ml` 0 = skip that suggested feed; `savedAt` (ms, since Dec 20 2026) = when it was saved: a feed logged within 90 minutes before the planned time, after `savedAt`, uses the change up. `seq` (since Dec 20 2026) = which feed of the day it is (1 = first): once that many feeds are logged that day (top-ups within 30 minutes counted once), the change is used up, whatever the time. An `added` feed stays past its number while it is at least 0.75 of the usual gap after the last logged feed (Dec 27 2026). Changes are matched to planned feeds by `time`; `seq` only tells when they are used up and which feed a moved one replaces. Today's changes also override the Next feed card (Routine header, Overview). Days older than 2 days are dropped. No logged data. Mirrored to `active_timers` (type `milk_plan`, one row per profile), see 2.10. | `src/lib/milkPlanEdits.ts`, `src/utils/milkPlan.ts` |
| `localStorage` | `bae_nursing_bottle_plan_v1` (`APP_CONFIG.breastfeeding.bottlePlan.storageKey`) | Milk stash "Bottles for tomorrow": `count`, `ml`, `tickedOn` (date), `ticked[]` (bottle indexes prepared; cleared on a new day). This device only. Mirrored to `bottle_plans`, see 2.10. | `src/components/views/nursing/StashPlanner.tsx` |
| Cookie (30 d) | `bae_site_authenticated` | `1` once the site password was entered | `utils/authConfig.ts` |
| `localStorage` | `bae_site_token_v1` (`APP_CONFIG.auth.siteTokenStorageKey`) | `token`, `expiresAt`: signed proof from `/api/login` that the site password was entered on this device (30 days). Sent as `x-site-password` to `/api/photos` and `/api/push-subscribe`. Removed on lock or sign out. Never the password itself. This device only. | `utils/authConfig.ts`, `lib/siteAuthHeaders.ts` |
| `localStorage` | `bae_db_session_none_until_v1` | A time (ms). Set when the server had no family database session to give, so the next starts do not wait for one; the app still asks quietly and reloads once when one arrives. This device only. | `src/lib/familySession.ts` |
| `sessionStorage` | `bae_active_tab_v1`, `bae_settings_subtab_v1` | Current tab and Settings page | `App.tsx` |
| Memory | — | Kick counter `kickCount`/elapsed; song `sleepTimerRemainingSec`; Ask Gemini `messages` (also saved to `ai_messages`, see 2.10) | Views / `AppContext` |

---

## 5. Proposal: database home for browser-only data

**Proposal only, not in `schema.sql`**, except where marked *Done*. *Done another way (Dec 2026):* units, theme, sizes, auto-reload and the Apple Shortcut are saved as `setting:*` rows (§3.1), so `device_preferences` is no longer needed for them. *Done since (Dec 2026), so no longer listed here:* running timers and the Ask Gemini chat have database homes (`active_timers`, `ai_messages`, see §2.10), and the site-unlock cookie is backed by a server-checked token and a database session (see §4). Types follow the existing schema's conventions. Each row links to the profile the same way as the other care tables (`profile_id bigint`) unless noted.

| Local datapoint | Proposed table | Column | Type | Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| `unitSystem` | `device_preferences` *(new)* | `unit_system` | `varchar` (`metric`/`imperial`) | Already mirrored to `setting:units`; move the setting here and drop the duplicate. |
| `themePreference` | `device_preferences` | `theme_preference` | `varchar` (`auto`/`light`/`dark`) | Optional sync; drop the dead `setting:theme` row. |
| `displayZoom.overallPct` / `wordPct` / `figurePct` | `device_preferences` | `zoom_overall_pct`, `zoom_word_pct`, `zoom_figure_pct` | `smallint` | Keep per device (zoom depends on the screen): key rows by `device_id`. |
| `autoRefresh.enabled` / `intervalMinutes` | `device_preferences` | `auto_refresh_enabled`, `auto_refresh_minutes` | `boolean`, `smallint` | Per device. |
| Apple Shortcut `shortcutName` / `isConfigured` | `device_preferences` | `apple_shortcut_name`, `apple_shortcut_configured` | `varchar`, `boolean` | Per device (only iOS devices have it). |
| Active tab / Settings page | `device_preferences` | `last_tab`, `last_settings_page` | `varchar` | Low value; fine to keep in `sessionStorage`. |
| — (row identity) | `device_preferences` | `id` `bigint identity` PK, `device_id` `text` unique (random UUID kept in `localStorage`), `name` `varchar` (caregiver), `created_at`/`updated_at` `timestamptz` | | — |
| Scheduled alarm `triggerAtMs` | `alarms` *(existing)* | `next_trigger_at` | `timestamptz` | Lets every device ring the same occurrence; the local list becomes a cache. |
| Scheduled alarm `quietModeApplied` | `alarms` | `quiet_mode_applied` | `varchar` | Same. |
| Scheduled alarm `createdAtMs`, `title`, `sound`, `volumePct`, `repeatRule`, `snoozeMinutes`, `dateLabel`, `timeLabel` | `alarms` | already `created_at`, `alarm_label`, `alarm_sound`, `"alarmVolume"`, `repeat_rule`, `snooze_minutes`, `alarm_date`, `alarm_time` | — | No new columns. |
| `bae_display_zoom_v1` legacy key | — | — | — | Stop writing it; read once to migrate, then remove. |

Sketch (for review, not applied):

```sql
create table if not exists public.device_preferences (
  id bigint generated by default as identity primary key,
  device_id text not null unique,
  name varchar,
  unit_system varchar,
  theme_preference varchar,
  zoom_overall_pct smallint,
  zoom_word_pct smallint,
  zoom_figure_pct smallint,
  auto_refresh_enabled boolean,
  auto_refresh_minutes smallint,
  apple_shortcut_name varchar,
  apple_shortcut_configured boolean,
  last_tab varchar,
  last_settings_page varchar,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.alarms add column if not exists next_trigger_at timestamptz;
alter table public.alarms add column if not exists quiet_mode_applied varchar;
```

---

## 6. Optimisation proposals for the current data structures

**Proposals only.** Ordered by value to the owner. None of these rename or drop a column that holds data; where a rename would help, the proposal adds a new column or a view and keeps the old one until the owner approves removal.

### 6.1 One real profile id

*Today:* `entries.profile_id` is text (`profile-1795…`); care tables store a `bigint` that is either the hash of `profile:<id>`, the hash of `<id>`, or the trailing digits. `getAllProfileNumericIds` tries all four on every read.
*Proposal:* add a `profiles` table (`id bigint identity`, `logical_id text unique`, plus the profile fields from §3 as typed columns) and make every `profile_id bigint` a foreign key to `profiles.id` (`on delete cascade`). Backfill with one `update … set profile_id = …` per table. Removes the hash bridge and makes "delete profile" one statement.

### 6.2 Split `"appConfig"` by row kind

*Today:* four kinds of rows share one wide table, picked by `remark`; most columns are `null` on any row, nothing stops two `milk_formula_config` rows for one profile, and `remark` loses its usual "note" meaning.
*Proposal:* `profile_settings` (one row per profile, `unique (profile_id)`) with the milk-formula, growth-smoothing and alarm-default columns; `milk_prep_rows` for scoop rows (`profile_id`, `water_ml real`, `scoops real`, `powder_g real`, `resultant_ml real`, `calories_kcal real`, `prep_note text`, `sort_order smallint`). Upserts become `on conflict (profile_id)`.

### 6.3 Move app-wide settings out of `entries`

*Today:* `setting:*` rows are app-wide (one per key for the whole database), stored as JSON, and some are duplicated (`alarm_preferences` in `entries` **and** `"appConfig"` **and** `localStorage`; `units` and `song_player_settings` in `entries` and `localStorage`). `setting:theme` is written but never read.
*Proposal:* per-profile settings (`formula_settings`, `breastfeeding_schedule`, `breastfeeding_freshness`, alarm preferences) go into `profile_settings` (§6.2) as `jsonb` or typed columns; household settings (`units`, `active_profile`, `song_player_settings`) go into `household_settings (key varchar primary key, value jsonb, name varchar, updated_at timestamptz)`; keep `localStorage` as a read cache only; stop writing `setting:theme`.

### 6.4 Give high-volume `entries` types their own tables

*Today:* checkups, milestones, kick sessions, wishes and the milk stash are JSON in `entries`; they can't be filtered, indexed, range-checked or exported with SQL, and every load pulls every row of every type.
*Proposal (in order of value):*
- `milk_stash` (columns = §3 `milk_stash_item` fields, `status`/`location` as `varchar`) + `milk_stash_movements` (`stash_id`, `from_location`, `to_location`, `moved_at timestamptz`, `name`, `note`) instead of the nested `movementHistory` array. `nursing."stashItemId"` becomes a `bigint` FK.
- `checkups` (`date`, `weight_kg`, `length_cm`, `head_circumference_cm`, `pediatrician_visit boolean`, `remark`, `name`, `profile_id`). Age fields are derivable from the birth date and should not be stored.
- `milestones_completed` (`profile_id`, `milestone_id varchar`, `date_achieved date`, `is_custom boolean`, `custom_title text`, `custom_category varchar`, `photo_url text`, `unique (profile_id, milestone_id)`).
- `kick_sessions` and `fetal_scans` (typed columns as in §3).
- Wishes can join `notes` with a `kind varchar` (`note`/`wish`) plus `stage_label varchar`, `emoji varchar`.
- Migrate the legacy `breastfeeding_session` rows into `nursing` once and remove that read path.

Until then, cheap wins on `entries`: change `payload` from `json` to `jsonb`, add an `entry_type varchar` column (today the type is only inside the JSON) with an index on `(entry_type, profile_id)`.

### 6.5 Timestamps

*Done (Dec 2026, `schema.sql` part 10):* see §2.12. Still open: `updated_at` on every table.

### 6.6 Indexes for the queries the app actually runs

*Done (Dec 2026, `schema.sql` part 5a):* `(profile_id, date desc, time desc)` on `growth`, `routine`, `nursing`, `sleep`, `activities`, `meals`, `health`; `(profile_id, due_date)` on `immunisations`; `(profile_id, status, alarm_date)` on `alarms`. Part 5b adds a nullable, unique `client_id uuid` column to `growth`, `routine`, `nursing`, `notes`, `sleep`, `activities`, `meals`, `health`, `immunisations` for duplicate-safe saves (old rows keep it empty; the app fills it for every new row in `src/lib/clientId.ts` and inserts with `on_conflict=client_id`, ignore duplicates).

*Original proposal:* Every table had only `(profile_id)`. Add `(profile_id, date desc, time desc)` on `growth`, `routine`, `nursing`; `(profile_id, status, alarm_date)` on `alarms`; `(profile_id, remark)` on `"appConfig"` (until §6.2). Then load recent windows per profile (for example the last 90 days) instead of every row of every table on start-up, and page older history on demand.

### 6.7 Value checks and precise numeric types

- `check` constraints for enum-like columns: `routine.feeding_method`, `routine.stool`, `nursing."sessionType"`, `side`, `method`, `"storageLocation"`, `"comfortLevel"`, `alarms.status`, `repeat_rule`, `category`, `alarm_sound` (added `not valid` so old rows are kept).
- Range checks: `growth.temperature between 30 and 45`, `daily_weight > 0`, volumes `>= 0`, `"alarmVolume" between 0 and 100`.
- `real` (float4, ~7 digits) for kg/cm/°C shows rounding noise; `numeric(6,3)` for weight, `numeric(5,1)` for length, `numeric(4,1)` for temperature are exact.
- Done: `nursing` keeps timer seconds in `"durationSec"`, `"leftDurationSec"`, `"rightDurationSec"` (`integer`) next to the minute columns.
- `routine.diaper` is free text classified by regex; add `diaper_kind varchar` (`wet`/`dirty`/`mixed`) written alongside it.

### 6.8 Naming

Quoted camelCase and spaces (`"diaper load"`, `"emb_mL"`, `"profile name"`, `"sessionType"`, `"appConfig"`) need quoting in every SQL statement and caused the legacy spelling fallbacks (`volumeMI`, `profileID`, …). The full list of quirks is in §7. Proposal: add snake_case views (`routine_v` with `ebm_ml`, `diaper_load`, …) for SQL and exports now; if the owner later approves a rename, do it table by table and then delete the column-spelling fallback code in `careTablesStorage.ts`.

### 6.9 Security (links to ADR-008)

*Done (Dec 2026):* the tables are closed to the public key; `sync_app_table_access()` in `schema.sql` gives them to signed-in sessions only (email sign-in, or the shared family session after the site password; see `README.md` §2.6).

*Still a proposal:* every signed-in session sees every row. For more than one household, add `household_id uuid` to every table (and the new ones above) and switch RLS from `using (true)` to `household_id = (auth.jwt() ->> 'household_id')::uuid`. The proposals above should include the column from the start so the later security change does not need another migration.

### 6.10 Layering (owner's rule: config in `appConfig.ts`, connections in one place)

- Two `localStorage` key names are hard-coded in `src/utils/alarmTrigger.ts` (`baelove_scheduled_alarms_v1`, `baelove_apple_shortcut_cfg_v1`); move them to `APP_CONFIG` next to `ui.preferencesCache`.
- The `"appConfig"` row kinds (`milk_formula_config`, `scoop_prep_row`, `growth_formula_config`, `alarm_settings`) and the `setting:*` keys are string literals spread over `AppContext.tsx` and `careTablesStorage.ts`; list them once in `APP_CONFIG.storage`.
- Browser-storage reads/writes live in `AppContext.tsx`, `App.tsx`, `alarmTrigger.ts` and `authConfig.ts`; DB access lives in `src/lib/`. Per ADR-007 these would all sit under one data-connection folder. Moving files is a structural change: only on the owner's request, coordinated with AI Studio.

### 6.11 Suggested order

1. §6.4 `jsonb` + `entry_type` (no app change needed). §6.6 indexes: done.
2. §5 `alarms.next_trigger_at` (user-visible benefit).
3. §6.1 `profiles` + §6.2/§6.3 settings tables.
4. §6.4 stash / checkups / milestones tables.
5. §6.5, §6.7, §6.8 clean-ups; §6.9 with Supabase Auth.

Each step: additive change in `schema.sql`, app reads new and old for one release, owner runs `schema.sql`, then a follow-up removes the old path.

---

## 7. Column naming quirks

Full DDL: `supabase/schema.sql`. Domain types: `src/types/index.ts`. Mapping code: `src/lib/careTablesStorage.ts`, `src/lib/entriesStorage.ts`. This table lists only where app names and DB names differ or need care.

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
| `routine.linked_table` / `linked_id` | diaper or nursing link | A diaper logged with a sleep, bath, activity or measure, or with a feed but at its own time, points to that row. A feed logged with a latch or a pump fed fresh points to its `nursing` row. |
| `health.feed_table` / `feed_id` | dose link | A medicine dose given with a feed points to that `routine` or `meals` row. |
| `*.client_id` | — | Random UUID per new row, unique; stops duplicate saves. Old rows are empty. |
| `songs.labels` | `labels` (`string[]`) | `jsonb` list; also accepts comma-separated text, as written by the spreadsheet export. |
| `songs."songURL"` | `songURL` | `text` (older DBs may have `json`; both read). |
| `"appConfig"` | — | Table name is camelCase and must be quoted. |
| `alarms.alarm_time` | `HH:MM` | Stored as `time` (`HH:MM:00`). |
