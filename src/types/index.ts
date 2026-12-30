export type ProfileType = 'fetal' | 'baby';
export type Gender = 'boy' | 'girl' | 'undisclosed';
export type UnitSystem = 'metric' | 'imperial';
export type ThemeMode = 'light' | 'dark';

export interface PrenatalSnapshot {
  fetalProfileId: string;
  fetalName: string;
  dueDate: string;
  totalUltrasoundScans: number;
  totalKickSessions: number;
  totalKicksLogged: number;
  lastGestationalWeeks?: number;
  lastGestationalDays?: number;
  lastEfwGrams?: number;
  scanLocation?: string;
  notes?: string;
}

export interface ChildProfile {
  id: string;
  name: string;
  type: ProfileType;
  gender: Gender;
  // For baby: birthDate; for fetal: dueDate
  dateOfEvent: string; 
  /** Baby profiles: due date (YYYY-MM-DD), only for the leap calendar (src/lib/leapCalendar.ts). */
  dueDate?: string;
  prePregnancyWeightKg?: number;
  maternalHeightCm?: number;
  birthWeightKg?: number;
  birthLengthCm?: number;
  birthHeadCircumferenceCm?: number;
  notes?: string;
  loggedBy?: string; // Person who created/logged this profile entry (`entries.name`)
  avatarColor: string;
  avatarIcon: string;
  // Attached fetal profile linkage
  attachedFetalProfileId?: string; // Present on baby profiles that graduated from a pregnancy
  attachedToBabyId?: string;       // Present on fetal profiles that graduated into a baby profile
  isArchivedFetus?: boolean;       // Set to true when graduated so it acts as an in-womb history archive
  graduatedAt?: string;            // Timestamp of when graduation occurred
  prenatalSnapshot?: PrenatalSnapshot; // Quick summary snapshot of the in-womb journey
  /** Milk only, milk and meals, or meals only. Unset = follows age (src/lib/feedingStage.ts). */
  feedingStage?: FeedingStage;
  /** Show the meal cards before the age they appear by themselves (APP_CONFIG.meals.cardsFromAgeDays). */
  mealsEarly?: boolean;
  /** Words under the Day number on the Overview header; `{age}` = age in words. Unset = APP_CONFIG default. */
  overviewCaption?: string;
  /** Archived = hidden from the app but nothing is deleted; can be restored in Settings. */
  archived?: boolean;
  archivedAt?: string;
}

export type FeedingStage = 'milk' | 'mixed' | 'meals';

export interface BabyMeasurement {
  id: string;
  profileId: string;
  date: string;
  /** Clock time of a home weigh-in, when logged. Filled in when records are merged, never saved. */
  time?: string;
  ageInDays?: number;
  ageInMonths: number;
  ageInWeeks?: number;
  weightKg?: number;
  lengthCm?: number;
  headCircumferenceCm?: number;
  pediatricianVisit?: boolean;
  notes?: string;
  loggedBy?: string;
}

export type FetalFormulaId = 'hadlock4' | 'hadlock3' | 'shepard' | 'intergrowth21' | 'custom';
export type GestationalMethodId = 'naegele' | 'mittendorf' | 'customDays';
export type GrowthStandardId = 'who' | 'cdc' | 'sg';

export interface CustomFormulaConfig {
  name: string;
  equationDescription: string;
  baseIntercept: number;
  acCoeff: number;
  flCoeff: number;
  hcCoeff: number;
  bpdCoeff: number;
  acFlInteractionCoeff: number;
}

export interface FormulaSettings {
  fetalEfwFormula: FetalFormulaId;
  gestationalMethod: GestationalMethodId;
  customGestationalDays: number;
  growthStandard: GrowthStandardId;
  /** Days of fitted weight whose trend the weight projection follows; 0 = off. Missing = default. */
  projectionTrendDays?: number;
  customFormula: CustomFormulaConfig;
}

export interface FetalMeasurement {
  id: string;
  profileId: string;
  date: string;
  gestationalWeeks: number;
  gestationalDays: number;
  efwGrams?: number; // Estimated Fetal Weight
  crlMm?: number; // Crown-Rump Length
  bpdMm?: number; // Biparietal Diameter
  hcMm?: number;  // Head Circumference
  acMm?: number;  // Abdominal Circumference
  flMm?: number;  // Femur Length
  fundalHeightCm?: number;
  maternalWeightKg?: number;
  notes?: string;
  scanLocation?: string;
  loggedBy?: string;
}

export type MilestoneCategory = 'social' | 'language' | 'cognitive' | 'movement';

export interface MilestoneItem {
  id: string;
  category: MilestoneCategory;
  ageMonthBracket: number; // 2, 4, 6, 9, 12, 15, 18, 24, 30, 36
  title: string;
  description: string;
  tips?: string;
  recommendation?: string;
  whenToConsult?: string;
}

export interface CompletedMilestone {
  milestoneId: string;
  profileId: string;
  dateAchieved: string;
  notes?: string;
  photoUrl?: string;
  isCustom?: boolean;
  customTitle?: string;
  customCategory?: MilestoneCategory;
  loggedBy?: string;
}

export interface KickSession {
  id: string;
  profileId: string;
  date: string;
  startTime: string;
  durationSeconds: number;
  kicksCount: number;
  targetReached: boolean;
  notes?: string;
  loggedBy?: string;
}

export interface GrowthPercentiles {
  p3: number;
  p15: number;
  p50: number;
  p85: number;
  p97: number;
}

export interface LoveNote {
  id: string;
  profileId: string;
  date: string;
  stageLabel: string; // e.g. "Week 28", "Month 6", "Birth Day"
  author: string; // e.g. "Mama & Papa"
  content: string;
  emoji?: string;
}

/**
 * Matches Supabase Postgres table: public."growth"
 * `profile_id` links to the active profile from `entries`; `name` is the person logging the entry.
 */
export interface GrowthRecord {
  id: number;
  created_at: string;
  profile_id: string | null;
  date: string | null;
  time: string | null;
  daily_weight: number | null;
  /** Scale reading with clothes on, kg. `daily_weight` = raw_weight − clothes_weight (Dec 2026). */
  raw_weight: number | null;
  /** Weight of the clothes worn on the scale, kg (0 = weighed bare). */
  clothes_weight: number | null;
  daily_length: number | null;
  temperature: number | null;
  remark: string | null;
  name: string | null;
}

export interface NewGrowthRecordInput {
  profile_id?: string | null;
  date?: string | null;
  time?: string | null;
  daily_weight?: number | null;
  raw_weight?: number | null;
  clothes_weight?: number | null;
  daily_length?: number | null;
  temperature?: number | null;
  remark?: string | null;
  name?: string | null;
}

/**
 * Matches Supabase Postgres table: public."routine"
 * `profile_id` links to the active profile from `entries`; `name` is the person logging the entry.
 */
export interface RoutineRecord {
  id: number;
  created_at: string;
  profile_id: string | null;
  date: string | null;
  time: string | null;
  emb_mL: number | null;
  formula_mL: number | null;
  diaper: string | null;
  'diaper load': number | null;
  stool: string | null;
  /** 'watery', 'loose', 'soft', 'firm' or 'hard' (APP_CONFIG.diaper.stoolTextures). */
  stool_texture?: string | null;
  name: string | null;
  remark: string | null;
  feed_duration_min: number | null;
  feeding_method: string | null;
  /** Diaper changed with a sleep, bath, activity or measure: 'sleep', 'activities' or 'growth' (src/lib/diaperLinks.ts). */
  linked_table?: string | null;
  /** Id of that sleep, activities or growth row ('nursing': the session this feed was logged with, src/lib/nursingLinks.ts). */
  linked_id?: number | null;
}

export interface NewRoutineRecordInput {
  profile_id?: string | null;
  date?: string | null;
  time?: string | null;
  emb_mL?: number | null;
  formula_mL?: number | null;
  diaper?: string | null;
  'diaper load'?: number | null;
  stool?: string | null;
  stool_texture?: string | null;
  name?: string | null;
  remark?: string | null;
  feed_duration_min?: number | null;
  feeding_method?: string | null;
  linked_table?: string | null;
  linked_id?: number | null;
}

/**
 * Matches Supabase Postgres table: public."notes"
 * `profile_id` is int8 linking to the active profile's `entries.id`;
 * `name` is the person logging the note; `notes` is the note body.
 */
export interface NoteRecord {
  id: number;
  created_at: string;
  name: string | null;
  notes: string | null;
  remark: string | null;
  profile_id: number | null;
}

export interface NewNoteRecordInput {
  name?: string | null;
  notes?: string | null;
  remark?: string | null;
  profile_id?: number | null;
}

export type BreastfeedingSessionType = 'expression' | 'latch';
export type ExpressionMethod = 'pump' | 'hand';
export type BreastSide = 'left' | 'right' | 'both';
export type MilkStorageLocation = 'fed-fresh' | 'room' | 'fridge' | 'freezer' | 'deep-freezer';
export type MilkStashLocation = 'room' | 'fridge' | 'freezer' | 'deep-freezer';
export type MilkStashStatus = 'available' | 'thawing' | 'used' | 'discarded';
export type MilkContainerType =
  | 'storage-bag'
  | 'bottle'
  | 'glass-jar'
  | 'silicone-pouch'
  | 'cube-tray'
  | 'other';
export type BreastComfortLevel = 'comfortable' | 'tender' | 'engorged' | 'clogged';

export interface BreastfeedingSession {
  id: string;
  profileId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  sessionType: BreastfeedingSessionType;
  method?: ExpressionMethod; // applicable when sessionType === 'expression'
  side: BreastSide;
  durationMin: number;
  leftDurationMin?: number;
  rightDurationMin?: number;
  /** Exact timer length in seconds, saved only when the session came from the live timer. */
  durationSec?: number;
  leftDurationSec?: number;
  rightDurationSec?: number;
  volumeMl?: number; // total mL for expression
  leftVolumeMl?: number;
  rightVolumeMl?: number;
  storageLocation?: MilkStorageLocation;
  stashItemId?: string;
  comfortLevel?: BreastComfortLevel;
  loggedBy?: string;
  notes?: string;
  createdAt?: string;
  /** Numeric primary key when persisted in dedicated `public.nursing` table. */
  dbId?: number;
  /** Source table indicator for backward compatibility with legacy `entries` sessions. */
  storageSource?: 'nursing' | 'entries';
}

/**
 * Matches Supabase Postgres table: public."nursing"
 * `profile_id` is int8 linking to the active profile's numeric ID;
 * `name` is the person logging the session; `remark` is optional notes.
 */
export interface NursingRecord {
  id: number;
  created_at: string;
  remark: string | null;
  date: string | null;
  time: string | null;
  name: string | null;
  profile_id: number | null;
  sessionType: string | null;
  method: string | null;
  side: string | null;
  durationMin: number | null;
  leftDurationMin: number | null;
  rightDurationMin: number | null;
  durationSec: number | null;
  leftDurationSec: number | null;
  rightDurationSec: number | null;
  volumeMl: number | null;
  leftVolumeMl: number | null;
  rightVolumeMl: number | null;
  storageLocation: string | null;
  stashItemId: string | null;
  comfortLevel: string | null;
}

export interface NewNursingRecordInput {
  remark?: string | null;
  date?: string | null;
  time?: string | null;
  name?: string | null;
  profile_id?: string | number | null;
  sessionType?: string | null;
  method?: string | null;
  side?: string | null;
  durationMin?: number | null;
  leftDurationMin?: number | null;
  rightDurationMin?: number | null;
  durationSec?: number | null;
  leftDurationSec?: number | null;
  rightDurationSec?: number | null;
  volumeMl?: number | null;
  leftVolumeMl?: number | null;
  rightVolumeMl?: number | null;
  storageLocation?: string | null;
  stashItemId?: string | null;
  comfortLevel?: string | null;
}

/**
 * Matches Supabase Postgres table: public."songs"
 * `profile_id` is int8 linking to the active profile's numeric ID;
 * `name` is the person who added the song; `songName` is the display title; `songURL` is the playable URL;
 * `volume` is the per-song playback volume percentage (0-100, default 80);
 * `labels` are up to 5 short tags (empty when the column is missing or unset).
 */
export interface SongRecord {
  id: number;
  created_at: string;
  name: string | null;
  songName: string | null;
  songURL: string | null;
  remark: string | null;
  volume: number | null;
  labels: string[];
  profile_id: number | null;
}

export interface NewSongRecordInput {
  name?: string | null;
  songName?: string | null;
  songURL?: string | null;
  remark?: string | null;
  volume?: number | null;
  /** A list, or "Bedtime, Piano" text from a spreadsheet import. */
  labels?: string[] | string | null;
  profile_id?: string | number | null;
}

/** `warning`: the song was saved, but part of it was not. */
export interface SongSaveResult {
  record: SongRecord | null;
  error?: string;
  warning?: string;
}

export type AlarmSoundPreset =
  | 'nursery-chime'
  | 'gentle-bell'
  | 'lullaby-box'
  | 'soft-pulse'
  | 'silent';

export type AlarmStatus = 'active' | 'paused' | 'snoozed' | 'triggered' | 'dismissed';

export type AlarmRepeatRule =
  | 'once'
  | 'daily'
  | 'every_2h'
  | 'every_3h'
  | 'every_4h'
  | 'weekdays'
  | 'weekends';

export type AlarmCategoryType =
  | 'feed'
  | 'expression'
  | 'checkup'
  | 'vaccination'
  | 'medication'
  | 'supplement'
  | 'routine'
  | 'custom';

export type QuietHoursMode = 'visual-only' | 'gentle-low';

/** When the day, the night and the week start, for the whole family (Settings, Day, units & display). */
export interface DayTimes {
  /** HH:MM the day starts, which is also when the night ends. */
  dayStart: string;
  /** HH:MM the night starts. */
  nightStart: string;
  /** HH:MM the daily numbers start again (totals, feed plans, chart days); its own setting. */
  dayBreak: string;
  /** First day of the week, 0 = Sunday ... 6 = Saturday. */
  weekStart: number;
  /** Minutes: feeds logged within this of the one before are counted as the same feed. */
  feedGroupMin: number;
  /** Reminder quiet hours take their times from the night instead of having their own. */
  quietHoursFollowNight: boolean;
  /** 'auto' = the time zone of each device; or one zone for every device, for example 'Asia/Singapore'. */
  timeZone: string;
}

export interface AlarmPreferences {
  defaultSound: AlarmSoundPreset;
  defaultVolumePct: number; // 0-100
  defaultSnoozeMinutes: number; // e.g. 5, 10, 15, 20, 30
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string; // HH:MM
  quietHoursMode: QuietHoursMode;
  autoCleanupEnabled: boolean;
  autoCleanupHours: number; // delete triggered/dismissed one-off alarms older than N hours
}

/**
 * Matches Supabase Postgres table: public."alarms"
 * Columns: id, created_at, name, remark, profile_id, alarm_time (time), alarm_label,
 *          alarm_sound, alarmVolume (0-100, default 80), status, alarm_date (date),
 *          repeat_rule, category, snooze_minutes (int2), last_triggered_at (timestamptz)
 */
export interface AlarmRecord {
  id: number;
  created_at: string;
  name: string | null;
  remark: string | null;
  profile_id: number | null;
  alarm_time: string | null; // Normalized HH:MM (stored as PostgreSQL `time`, e.g. HH:MM:00)
  alarm_label: string | null;
  alarm_sound: string | null;
  alarmVolume: number | null; // 0-100 volume percentage for this specific alarm (default 80)
  status: string | null;
  alarm_date: string | null; // YYYY-MM-DD (stored as PostgreSQL `date`)
  repeat_rule: string | null; // 'once' | 'daily' | 'every_2h' | 'every_3h' | 'every_4h' | 'weekdays' | 'weekends'
  category: string | null; // 'feed' | 'expression' | 'medication' | 'supplement' | 'routine' | 'custom'
  snooze_minutes: number | null; // int2
  last_triggered_at: string | null; // ISO timestamptz
}

export interface NewAlarmRecordInput {
  name?: string | null;
  remark?: string | null;
  profile_id?: string | number | null;
  alarm_time?: string | null;
  alarm_label?: string | null;
  alarm_sound?: string | null;
  alarmVolume?: number | null;
  status?: string | null;
  alarm_date?: string | null;
  repeat_rule?: string | null;
  category?: string | null;
  snooze_minutes?: number | null;
  last_triggered_at?: string | null;
}

export type GrowthSmoothingMethod = 'moving_average' | 'loess' | 'ewma' | 'none';

export interface GrowthFormulaConfig {
  growthSmooth: GrowthSmoothingMethod;
  growthDays: number;
  velocityDays: number;
}

/**
 * Matches Supabase Postgres table `public."appConfig"` for MilkFormulaConfig, ScoopPrepRow,
 * AlarmPreferences (`remark = 'alarm_settings'`), and GrowthFormulaConfig (`remark = 'growth_formula_config'`).
 * `profile_id` is int8 linking to the active profile's numeric ID (`entries.id`).
 * `remark` discriminates row kind: `'milk_formula_config'`, `'scoop_prep_row'`, `'alarm_settings'`, or `'growth_formula_config'`.
 */
export interface MilkFormulaTableRecord {
  id: number;
  created_at: string;
  name: string | null;
  profile_id: number | null;
  remark: string | null;
  minMlPerKg: number | null;
  maxMlPerKg: number | null;
  feedsPerDay: number | null;
  targetRangePct: number | null;
  waterMl: number | null;
  scoops: number | null;
  powderG: number | null;
  resultantMl: number | null;
  prepNote: string | null;
  caloriesKcal: number | null;
  // Pre-coded Alarm Preferences columns on `public."appConfig"` (remark = 'alarm_settings')
  default_alarm_sound?: string | null;
  default_alarm_volume?: number | null;
  default_snooze_minutes?: number | null;
  quiet_hours_enabled?: boolean | null;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  quiet_hours_mode?: string | null;
  auto_cleanup_enabled?: boolean | null;
  auto_cleanup_hours?: number | null;
  // Growth smoothing & weight velocity columns on `public."appConfig"`
  growthSmooth?: string | null;
  growthDays?: number | null;
  velocityDays?: number | null;
}

export interface NewMilkFormulaTableRecordInput {
  name?: string | null;
  profile_id?: string | number | null;
  remark?: string | null;
  minMlPerKg?: number | null;
  maxMlPerKg?: number | null;
  feedsPerDay?: number | null;
  targetRangePct?: number | null;
  waterMl?: number | null;
  scoops?: number | null;
  powderG?: number | null;
  resultantMl?: number | null;
  prepNote?: string | null;
  caloriesKcal?: number | null;
  default_alarm_sound?: string | null;
  default_alarm_volume?: number | null;
  default_snooze_minutes?: number | null;
  quiet_hours_enabled?: boolean | null;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  quiet_hours_mode?: string | null;
  auto_cleanup_enabled?: boolean | null;
  auto_cleanup_hours?: number | null;
  growthSmooth?: string | null;
  growthDays?: number | null;
  velocityDays?: number | null;
}

export type SongLoopMode = 'off' | 'one' | 'all' | 'label';
/** Label loop: songs with all of the picked labels, or with any of them. */
export type SongLabelMatch = 'all' | 'any';

export interface SongPlayerSettings {
  loopMode: SongLoopMode;
  playbackRate: number;
  volume: number; // 0-100
  muted: boolean;
  shuffle: boolean;
  autoNext: boolean;
  sleepTimerMin: number; // 0 = off
  selectedSongId: number | null;
  loopLabels: string[];
  loopLabelMatch: SongLabelMatch;
}

export interface MilkStashMovement {
  id: string;
  fromLocation: MilkStashLocation;
  toLocation: MilkStashLocation;
  movedAt: string; // YYYY-MM-DDTHH:mm local timestamp or ISO string
  loggedBy?: string;
  note?: string;
}

export interface MilkStashItem {
  id: string;
  profileId: string;
  expressedDate: string; // YYYY-MM-DD
  expressedTime: string; // HH:MM
  initialVolumeMl: number;
  remainingVolumeMl: number;
  containerType?: MilkContainerType;
  containerCount?: number;
  containerLabel?: string; // defaults to `${type}_${time}` (user can override)
  location: MilkStashLocation;
  status: MilkStashStatus;
  lastMovedAt?: string; // latest inventory movement timestamp
  movementHistory?: MilkStashMovement[];
  thawedAt?: string; // timestamp when moved from freezer/deep-freezer to fridge or room
  usedAt?: string; // timestamp when fully consumed or discarded
  sourceSessionId?: string;
  sourceMethod?: ExpressionMethod;
  loggedBy?: string;
  notes?: string;
  createdAt?: string;
}

export interface MilkStorageConditionRule {
  /** Maximum safe storage duration in hours for this condition. */
  maxHours: number;
  /** Remaining hours threshold at or below which batch status becomes "Use Soon". */
  warnHours: number;
}

export type MilkStorageConditionKey =
  | 'room'
  | 'fridge'
  | 'freezer'
  | 'deep-freezer'
  | 'thawedInFridge'
  | 'thawedAtRoom';

export type MilkFreshnessCalculationMode = 'cumulative_fraction' | 'movement_anchor';

export interface MilkFreshnessConfig {
  /**
   * 'cumulative_fraction': Deducts fractional shelf-life consumed in each storage segment
   *   (1 - Σ segmentHours / maxHours(segmentLocation)), capped by thawed limits once thawed.
   * 'movement_anchor': Measures shelf life directly from the latest movement (or expressed) timestamp.
   */
  calculationMode: MilkFreshnessCalculationMode;
  rules: Record<MilkStorageConditionKey, MilkStorageConditionRule>;
  /** Room is warmer than 25°C (no air-con): the room-temperature guide does not apply. */
  roomIsWarm?: boolean;
}

/** A power pump recipe the owner named and saved (up to APP_CONFIG.breastfeeding.powerPump.maxRecipes). */
export interface PowerPumpRecipe {
  /** Stable slot id: "custom1", "custom2", "custom3". */
  id: string;
  name: string;
  /** Minutes per step. */
  stepsMin: number[];
  /** What happens in each step, same length as `stepsMin`. */
  kinds: Array<'both' | 'left' | 'right' | 'rest'>;
}

export interface BreastfeedingScheduleSettings {
  intervalHours: number;
  dailySessionsTarget: number;
  dailyVolumeTargetMl: number;
  /** True: goals follow the last 7 days; false: typed in Schedule. Missing: follows the week while both numbers are the defaults. */
  goalsFromWeek?: boolean;
  preferredMethod: ExpressionMethod;
  firstSessionTime: string; // HH:MM
  /**
   * Power pump steps in minutes, alternating pump, rest, pump, ... (the single "Custom" mode
   * before named recipes). Kept as is; read as the first recipe until `powerPumpRecipes` is saved.
   */
  powerPumpStepsMin?: number[];
  /** Named power pump recipes the owner saved (up to 3). */
  powerPumpRecipes?: PowerPumpRecipe[];
  /** Longer gap after expressions that start in the night (DayTimes: Settings, Day, units & display). */
  nightIntervalHours?: number;
  /** Night times of this schedule before Dec 2026; kept in saved rows, no longer read. */
  nightStart?: string;
  nightEnd?: string;
  /** A latch counts like a pump for the next pump time: the gap runs from whichever was last. Off when missing. */
  latchCountsForNextPump?: boolean;
  /** Weaning: one session fewer from `startDate`, then one fewer every `stepDays`. */
  weaning?: { startDate: string; stepDays: number; fromSessions: number } | null;
  /** Last chosen power pump mode (id from APP_CONFIG.breastfeeding.powerPump.modes, a recipe id, or the older "custom"). */
  powerPumpModeId?: string;
  /** Softer chime and no vibration at power pump step changes (night). */
  powerPumpSoftChime?: boolean;
  /** Power pump course: one session a day for `days` days from `startDate` (YYYY-MM-DD). */
  powerPumpCourse?: { startDate: string; days: number; reminderTime?: string } | null;
}

export type ThemePreference = 'auto' | ThemeMode;

export type DisplayZoomTarget = 'overall' | 'word' | 'figure';

export interface DisplayZoomSettings {
  overallPct: number;
  wordPct: number;
  figurePct: number;
}

export interface AutoRefreshSettings {
  enabled: boolean;
  intervalMinutes: number;
}

export interface BrowserPreferencesCache {
  unitSystem: UnitSystem;
  themePreference: ThemePreference;
  displayZoom: DisplayZoomSettings;
  autoRefresh: AutoRefreshSettings;
  songPlayer?: SongPlayerSettings;
  alarmPreferences?: AlarmPreferences;
  dayTimes?: DayTimes;
}

/** Row of `public.sleep` (Routine sleep log). `date`/`time` = when sleep started. */
export interface SleepRecord {
  id: number;
  created_at: string;
  profile_id: string | null;
  date: string | null;
  time: string | null;
  end_date: string | null;
  end_time: string | null;
  duration_min: number | null;
  sleep_type: string | null; // 'nap' | 'night'
  place: string | null;
  name: string | null;
  remark: string | null;
}

/** Row of `public.activities` (Routine Activity card): a bath or an activity such as tummy time. */
export interface ActivityRecord {
  id: number;
  created_at: string;
  profile_id: string | null;
  date: string | null; // start date
  time: string | null; // start time
  end_date: string | null;
  end_time: string | null;
  duration_min: number | null;
  kind: string | null; // 'bath' | 'activity' | 'fussy'
  activity: string | null; // Tummy time, Reading, Sponge bath ...
  name: string | null;
  remark: string | null;
}

/** Row of `public.health`: medicine doses and symptoms (temperature stays in `growth`). */
export interface HealthRecord {
  id: number;
  created_at: string;
  profile_id: string | null;
  date: string | null;
  time: string | null;
  kind: string | null; // 'medicine' | 'symptom'
  medicine: string | null;
  dose: number | null;
  dose_unit: string | null;
  symptom: string | null;
  /** Medicine rows: hours to wait before the next dose, as entered by the parent. */
  interval_hours: number | null;
  /** Medicine given with a feed: the feed's table ('routine' or 'meals') and row id. */
  feed_table?: string | null;
  feed_id?: number | null;
  name: string | null;
  remark: string | null;
}

/** When a course's dose is given relative to a feed. 'none' = not tied to feeds. */
/**
 * When a course's dose is given relative to a feed. 'none' = not tied to feeds; 'relative' = a time
 * window around the feed (feedOffsetMin to feedOffsetMaxMin, minutes; negative = before the feed).
 * 'before' / 'after' are older courses (unsigned minutes) and still read the same.
 */
export type MedicineFeedTiming = 'none' | 'with' | 'relative' | 'before' | 'after';

/**
 * A registered medicine course for one child (row in `entries`, entry_type 'medicine_course').
 * Everything is what the parent enters from the label or the doctor; baeblove suggests nothing.
 * Doses given are still logged as `health` rows (kind 'medicine') with the same medicine name.
 */
export interface MedicineCourse {
  id: string;
  profileId: string;
  medicine: string;
  dose?: number | null;
  doseUnit?: string | null;
  /** Doses per day (1-12). Ignored when `asNeeded`. */
  timesPerDay: number;
  /** Planned clock times (HH:MM), optional. */
  times?: string[];
  /** Hours to wait between doses, optional; copied to each logged dose. */
  intervalHours?: number | null;
  /** Only when needed (no daily count, never "due"). */
  asNeeded?: boolean;
  /** Only when needed: most doses allowed in any 24 hours (rolling), optional. */
  maxPer24h?: number | null;
  feedTiming: MedicineFeedTiming;
  /**
   * 'relative': window from `feedOffsetMin` to `feedOffsetMaxMin` minutes, negative = before the
   * feed starts, positive = after it ends (for example -30 to -15 = 30 to 15 minutes before).
   * Older 'before' / 'after' courses: unsigned minutes before / after.
   */
  feedOffsetMin?: number | null;
  feedOffsetMaxMin?: number | null;
  startDate: string; // YYYY-MM-DD
  /** Last day of the course (inclusive); empty = until stopped. */
  endDate?: string | null;
  /** Set when the parent stops the course early. */
  stoppedAt?: string | null;
  remark?: string | null;
  loggedBy?: string | null;
  createdAt?: string;
}

/** Row of `public.meals`: solids from about 6 months. */
export interface MealRecord {
  id: number;
  created_at: string;
  profile_id: string | null;
  date: string | null;
  time: string | null;
  food: string | null;
  amount: string | null;
  first_time: boolean | null;
  allergen: string | null;
  reaction: string | null;
  recipe_id: string | null;
  name: string | null;
  remark: string | null;
}

/** Row of `public.immunisations`: Singapore immunisation record. */
export interface ImmunisationRecord {
  id: number;
  created_at: string;
  profile_id: string | null;
  vaccine: string | null;
  dose_label: string | null;
  due_date: string | null;
  /** Optional end of the family's own due window (`due_date` is its start). */
  due_date_to?: string | null;
  given_date: string | null;
  place: string | null;
  batch: string | null;
  /** Stage the family put its own vaccine in: an id from `VACCINE_STAGES` ('6m', '3y'). */
  stage?: string | null;
  /** 'required', 'recommended' or 'optional'; empty = the schedule's own tag. */
  tag?: string | null;
  name: string | null;
  remark: string | null;
}
