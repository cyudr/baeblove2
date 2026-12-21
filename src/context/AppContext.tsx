import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { initialHistoryFrom, isHistoryCovered } from '../lib/historyWindow';
import {
  ChildProfile,
  Gender,
  BabyMeasurement,
  FetalMeasurement,
  CompletedMilestone,
  KickSession,
  UnitSystem,
  LoveNote,
  FormulaSettings,
  ThemeMode,
  ThemePreference,
  GrowthRecord,
  NewGrowthRecordInput,
  RoutineRecord,
  NewRoutineRecordInput,
  NoteRecord,
  NewNoteRecordInput,
  NursingRecord,
  NewNursingRecordInput,
  SongRecord,
  NewSongRecordInput,
  SongPlayerSettings,
  AlarmPreferences,
  AlarmRecord,
  NewAlarmRecordInput,
  MilkFormulaTableRecord,
  NewMilkFormulaTableRecordInput,
  BreastfeedingSession,
  BreastfeedingSessionType,
  ExpressionMethod,
  BreastSide,
  MilkStorageLocation,
  BreastComfortLevel,
  MilkStashItem,
  MedicineCourse,
  BreastfeedingScheduleSettings,
  MilkFreshnessConfig,
  DisplayZoomSettings,
  AutoRefreshSettings,
  BrowserPreferencesCache,
  GrowthFormulaConfig,
  SleepRecord,
  ActivityRecord,
  HealthRecord,
  MealRecord,
  ImmunisationRecord,
} from '../types';
import { useCareTable, type CareTableState } from '../hooks/useCareTable';
import { OFFLINE_SYNCED_EVENT } from '../lib/offlineQueue';
import { sleepTable, activitiesTable, healthTable, mealsTable, immunisationsTable } from '../lib/extraCareTables';
import { APP_CONFIG, type MilkFormulaConfig, type ScoopPrepRow } from '../appConfig';
import { parseFeedTimer } from '../lib/feedTimerStore';
import { getJSONCookie, setJSONCookie } from '../utils/cookieUtils';
import { DEFAULT_FORMULA_SETTINGS } from '../data/formulaSources';
import { setActiveGrowthStandard } from '../data/growthStandards';
import { computeExactAgeFromBirth, getLocalTodayDateStr } from '../utils/ageCalculator';
import {
  fetchGrowthRecords,
  insertGrowthRecord,
  insertGrowthRecordsBulk,
  updateGrowthRecord,
  deleteGrowthRecord,
  subscribeToGrowth,
  fetchRoutineRecords,
  insertRoutineRecord,
  insertRoutineRecordsBulk,
  updateRoutineRecord,
  deleteRoutineRecord,
  subscribeToRoutine,
  fetchNoteRecords,
  insertNoteRecord,
  updateNoteRecord,
  deleteNoteRecord,
  subscribeToNotes,
  fetchNursingRecords,
  insertNursingRecord,
  updateNursingRecord,
  deleteNursingRecord,
  subscribeToNursing,
  fetchSongRecords,
  insertSongRecord,
  updateSongRecord,
  deleteSongRecord,
  subscribeToSongs,
  fetchAlarmRecords,
  insertAlarmRecord,
  updateAlarmRecord,
  deleteAlarmRecord,
  deleteAlarmRecordsByIds,
  subscribeToAlarms,
  fetchMilkFormulaRecords,
  insertMilkFormulaRecord,
  insertMilkFormulaRecordsBulk,
  updateMilkFormulaRecord,
  deleteMilkFormulaRecordsByIds,
  subscribeToMilkFormula,
  upsertAppConfigAlarmSettingsRecord,
  upsertAppConfigGrowthFormulaRecord,
} from '../lib/careTablesStorage';
import { buildFeedSizeNote, parseFeedSizeNote } from '../utils/feedSizeLimits';
import { doesRecordMatchProfile } from '../utils/careInterpreter';
import {
  DEFAULT_GROWTH_FORMULA_CONFIG,
  sanitizeGrowthFormulaConfig,
} from '../utils/growthSmoothing';
import { parseSongUrl } from '../utils/songUrlParser';
import {
  isAlarmEligibleForAutoCleanup,
  sanitizeAlarmPreferences,
} from '../utils/alarmTrigger';
import {
  type EntryRow,
  type SettingPayload,
  fetchAllEntries,
  upsertEntry,
  upsertEntries,
  deleteEntryById,
  deleteEntriesByProfileId,
  updateEntriesProfileName,
  subscribeToEntries,
  parseEntryId,
  getProfileNumericId,
  toProfileRow,
  toBabyMeasurementRow,
  toFetalMeasurementRow,
  toMilestoneRow,
  toKickSessionRow,
  toLoveNoteRow,
  toBreastfeedingSessionRow,
  toMilkStashItemRow,
  toMedicineCourseRow,
  toSettingRow,
  makeBabyMeasurementEntryId,
  makeFetalMeasurementEntryId,
  makeMilestoneEntryId,
  makeKickSessionEntryId,
  makeLoveNoteEntryId,
  makeBreastfeedingSessionEntryId,
  makeMilkStashItemEntryId,
  makeMedicineCourseEntryId,
} from '../lib/entriesStorage';

export function getSystemOrTimeTheme(): ThemeMode {
  const hour = new Date().getHours();
  const { dayStartHour, nightStartHour } = APP_CONFIG.ui.themeSchedule;
  return hour >= dayStartHour && hour < nightStartHour ? 'light' : 'dark';
}

interface AppContextType {
  profiles: ChildProfile[];
  activeProfileId: string;
  activeProfile: ChildProfile | undefined;
  setActiveProfileId: (id: string) => void;
  addProfile: (profile: Omit<ChildProfile, 'id'>) => Promise<{ id?: string; error?: string }>;
  updateProfile: (id: string, updates: Partial<ChildProfile>) => Promise<{ error?: string }>;
  deleteProfile: (id: string) => void;
  /** Profiles hidden with "Archive profile". Their records stay in the database. */
  archivedProfiles: ChildProfile[];
  /** Hides a profile without deleting anything. Refused for the last visible profile. */
  archiveProfile: (id: string) => Promise<{ error?: string }>;
  restoreProfile: (id: string) => Promise<{ error?: string }>;
  progressFetusToBaby: (params: {
    fetalProfileId: string;
    babyName: string;
    gender: Gender;
    birthDate: string;
    birthWeightKg?: number;
    birthLengthCm?: number;
    birthHeadCircumferenceCm?: number;
    notes?: string;
    loggedBy?: string;
    attachFetalHistory: boolean;
  }) => string;
  getAttachedFetalProfile: (babyProfileId: string) => ChildProfile | undefined;
  getAttachedFetalMeasurements: (babyProfileId: string) => FetalMeasurement[];
  getAttachedKickSessions: (babyProfileId: string) => KickSession[];
  getAttachedFetalLoveNotes: (babyProfileId: string) => LoveNote[];

  theme: ThemeMode;
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  systemOrTimeTheme: ThemeMode;
  isThemeOverridden: boolean;

  unitSystem: UnitSystem;
  setUnitSystem: (system: UnitSystem) => void;

  displayZoom: DisplayZoomSettings;
  updateDisplayZoom: (updates: Partial<DisplayZoomSettings>) => void;
  resetDisplayZoom: () => void;

  autoRefresh: AutoRefreshSettings;
  updateAutoRefresh: (updates: Partial<AutoRefreshSettings>) => void;
  nextAutoRefreshAt: number | null;
  resetPreferencesToDefaults: () => void;

  formulaSettings: FormulaSettings;
  updateFormulaSettings: (updates: Partial<FormulaSettings>) => void;

  babyMeasurements: BabyMeasurement[];
  activeBabyMeasurements: BabyMeasurement[];
  addBabyMeasurement: (
    measurement: Omit<BabyMeasurement, 'id' | 'profileId'>
  ) => Promise<{ error?: string }>;
  updateBabyMeasurement: (
    id: string,
    updates: Partial<BabyMeasurement>
  ) => Promise<{ error?: string }>;
  deleteBabyMeasurement: (id: string) => void;

  fetalMeasurements: FetalMeasurement[];
  activeFetalMeasurements: FetalMeasurement[];
  addFetalMeasurement: (
    measurement: Omit<FetalMeasurement, 'id' | 'profileId'>
  ) => Promise<{ error?: string }>;
  updateFetalMeasurement: (
    id: string,
    updates: Partial<FetalMeasurement>
  ) => Promise<{ error?: string }>;
  deleteFetalMeasurement: (id: string) => void;

  completedMilestones: CompletedMilestone[];
  activeCompletedMilestones: CompletedMilestone[];
  /** Ticks or unticks a milestone; resolves with an error (and undoes the tick) when the database refused it. */
  toggleMilestone: (milestoneId: string, notes?: string, photoUrl?: string, loggedBy?: string) => Promise<{ error?: string }>;
  addCustomMilestone: (milestone: {
    title: string;
    category: CompletedMilestone['customCategory'];
    dateAchieved: string;
    notes?: string;
    loggedBy?: string;
  }) => Promise<{ error?: string }>;
  /** Changes the date, caregiver or note of a ticked milestone. */
  updateCompletedMilestone: (
    milestoneId: string,
    updates: Partial<Pick<CompletedMilestone, 'dateAchieved' | 'notes' | 'loggedBy'>>
  ) => Promise<{ error?: string }>;
  removeCompletedMilestone: (milestoneId: string) => Promise<{ error?: string }>;

  kickSessions: KickSession[];
  activeKickSessions: KickSession[];
  addKickSession: (session: Omit<KickSession, 'id' | 'profileId'>) => Promise<{ error?: string }>;
  deleteKickSession: (id: string) => void;

  loveNotes: LoveNote[];
  activeLoveNotes: LoveNote[];
  addLoveNote: (note: Omit<LoveNote, 'id' | 'profileId'>) => Promise<{ error?: string }>;
  deleteLoveNote: (id: string) => void;

  breastfeedingSessions: BreastfeedingSession[];
  activeBreastfeedingSessions: BreastfeedingSession[];
  addBreastfeedingSession: (
    session: Omit<BreastfeedingSession, 'id' | 'profileId'>
  ) => Promise<{ session?: BreastfeedingSession; error?: string }>;
  updateBreastfeedingSession: (
    id: string,
    updates: Partial<BreastfeedingSession>
  ) => Promise<{ error?: string }>;
  deleteBreastfeedingSession: (id: string) => Promise<{ error?: string }>;

  milkStashItems: MilkStashItem[];
  activeMilkStashItems: MilkStashItem[];
  addMilkStashItem: (
    item: Omit<MilkStashItem, 'id' | 'profileId'>
  ) => Promise<{ item?: MilkStashItem; error?: string }>;
  updateMilkStashItem: (
    id: string,
    updates: Partial<MilkStashItem>
  ) => Promise<{ error?: string }>;
  deleteMilkStashItem: (id: string) => Promise<{ error?: string }>;

  /** Registered medicine courses, all profiles (entries rows, entry_type 'medicine_course'). */
  medicineCourses: MedicineCourse[];
  /** Courses of the active profile, newest start first. */
  activeMedicineCourses: MedicineCourse[];
  saveMedicineCourse: (
    course: Omit<MedicineCourse, 'id' | 'profileId'> & { id?: string }
  ) => Promise<{ course?: MedicineCourse; error?: string }>;
  deleteMedicineCourse: (id: string) => Promise<{ error?: string }>;

  /** Caregiver chips on every log form; edited in Settings, Family. */
  caregivers: string[];
  updateCaregivers: (names: string[]) => void;
  breastfeedingSchedule: BreastfeedingScheduleSettings;
  updateBreastfeedingSchedule: (updates: Partial<BreastfeedingScheduleSettings>) => void;

  milkFreshnessConfig: MilkFreshnessConfig;
  updateMilkFreshnessConfig: (
    updates: Partial<Omit<MilkFreshnessConfig, 'rules'>> & {
      rules?: Partial<MilkFreshnessConfig['rules']>;
    }
  ) => void;
  resetMilkFreshnessConfig: () => void;

  growthRecords: GrowthRecord[];
  routineRecords: RoutineRecord[];
  noteRecords: NoteRecord[];
  nursingRecords: NursingRecord[];
  songRecords: SongRecord[];
  activeSongs: SongRecord[];
  alarmRecords: AlarmRecord[];
  activeAlarms: AlarmRecord[];
  /** Newer care tables; each reports isMissing until the owner runs the setup SQL. */
  sleep: CareTableState<SleepRecord>;
  /** Bath and activities (Routine Activity card). */
  activities: CareTableState<ActivityRecord>;
  health: CareTableState<HealthRecord>;
  meals: CareTableState<MealRecord>;
  immunisations: CareTableState<ImmunisationRecord>;
  milkFormulaRecords: MilkFormulaTableRecord[];
  activeMilkFormulaConfig: MilkFormulaConfig;
  hasCustomMilkFormulaConfig: boolean;
  saveMilkFormulaConfig: (
    config: MilkFormulaConfig,
    loggedBy?: string
  ) => Promise<{ error?: string; roundedForInt2?: boolean }>;
  resetMilkFormulaConfigToDefaults: () => Promise<{ error?: string }>;
  activeScoopPrepRows: ScoopPrepRow[];
  hasCustomScoopPrepRows: boolean;
  saveScoopPrepRows: (
    rows: ScoopPrepRow[],
    loggedBy?: string
  ) => Promise<{ error?: string; roundedForInt2?: boolean }>;
  resetScoopPrepRowsToDefaults: () => Promise<{ error?: string }>;
  activeGrowthFormulaConfig: GrowthFormulaConfig;
  hasCustomGrowthFormulaConfig: boolean;
  saveGrowthFormulaConfig: (
    config: Partial<GrowthFormulaConfig>,
    loggedBy?: string
  ) => Promise<{ error?: string; columnsMissing?: boolean }>;
  resetGrowthFormulaConfigToDefaults: () => Promise<{ error?: string }>;
  isCareTablesLoading: boolean;
  refreshCareTables: () => Promise<void>;
  /**
   * First day (YYYY-MM-DD) from which feeds, nursing, sleep, meals and activities are
   * loaded; null = everything is loaded (src/lib/historyWindow.ts).
   */
  historyLoadedFrom: string | null;
  /** True while older rows are being fetched. */
  isOlderHistoryLoading: boolean;
  /** Loads rows from this day on ('all' = everything). Does nothing when already loaded. */
  loadOlderHistory: (target: string | 'all') => void;
  refreshAllData: () => Promise<void>;
  addGrowthRecord: (input: NewGrowthRecordInput) => Promise<{ record: GrowthRecord | null; error?: string }>;
  addGrowthRecordsBulk: (
    inputs: NewGrowthRecordInput[]
  ) => Promise<{ records: GrowthRecord[]; error?: string }>;
  editGrowthRecord: (
    id: number,
    updates: NewGrowthRecordInput
  ) => Promise<{ record: GrowthRecord | null; error?: string }>;
  removeGrowthRecord: (id: number) => Promise<{ error?: string }>;
  addRoutineRecord: (input: NewRoutineRecordInput) => Promise<{ record: RoutineRecord | null; error?: string }>;
  addRoutineRecordsBulk: (
    inputs: NewRoutineRecordInput[]
  ) => Promise<{ records: RoutineRecord[]; error?: string }>;
  editRoutineRecord: (
    id: number,
    updates: NewRoutineRecordInput
  ) => Promise<{ record: RoutineRecord | null; error?: string }>;
  removeRoutineRecord: (id: number) => Promise<{ error?: string }>;
  addNoteRecord: (input: NewNoteRecordInput) => Promise<{ record: NoteRecord | null; error?: string }>;
  editNoteRecord: (
    id: number,
    updates: NewNoteRecordInput
  ) => Promise<{ record: NoteRecord | null; error?: string }>;
  removeNoteRecord: (id: number) => Promise<{ error?: string }>;

  addSongRecord: (input: NewSongRecordInput) => Promise<{ record: SongRecord | null; error?: string }>;
  editSongRecord: (
    id: number,
    updates: NewSongRecordInput
  ) => Promise<{ record: SongRecord | null; error?: string }>;
  removeSongRecord: (id: number) => Promise<{ error?: string }>;

  addAlarmRecord: (input: NewAlarmRecordInput) => Promise<{ record: AlarmRecord | null; error?: string }>;
  editAlarmRecord: (
    id: number,
    updates: NewAlarmRecordInput
  ) => Promise<{ record: AlarmRecord | null; error?: string }>;
  removeAlarmRecord: (id: number) => Promise<{ error?: string }>;
  cleanupExpiredAlarms: () => Promise<{ removedCount: number; error?: string }>;
  alarmPreferences: AlarmPreferences;
  alarmPreferencesSyncTarget: 'appConfig' | 'entries-fallback';
  saveAlarmPreferences: (
    updates: Partial<AlarmPreferences>,
    loggedBy?: string
  ) => Promise<{ savedToAppConfig: boolean; columnsMissing?: boolean; error?: string }>;
  resetAlarmPreferences: () => Promise<{ error?: string }>;

  songPlayerSettings: SongPlayerSettings;
  updateSongPlayerSettings: (updates: Partial<SongPlayerSettings>) => void;
  resetSongPlayerSettings: () => void;
  currentSong: SongRecord | null;
  isSongPlaying: boolean;
  setIsSongPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  songPlayRequestTick: number;
  songPlayerStatus: string | null;
  setSongPlayerStatus: React.Dispatch<React.SetStateAction<string | null>>;
  /** When the lullaby sleep timer will pause playback (epoch ms), or null when it is not running. */
  sleepTimerEndsAtMs: number | null;
  showSongEmbedPreview: boolean;
  setShowSongEmbedPreview: React.Dispatch<React.SetStateAction<boolean>>;
  selectSong: (songId: number | null, autoPlay?: boolean) => void;
  togglePlayCurrentSong: () => void;
  stopSongPlayback: () => void;
  playNextSong: (fromAutoEnd?: boolean) => void;
  playPreviousSong: () => void;
  /** Pauses the song while an in-app alarm rings; remembers it so it can resume after. */
  pauseSongForAlarm: () => void;
  /** Resumes a song paused by pauseSongForAlarm. Call from the alarm's Dismiss/Snooze tap. */
  resumeSongAfterAlarm: () => void;
  registerSongPlaybackController: (
    controller: {
      play: (songUrl?: string | null, restartFromStart?: boolean, volumeOverride?: number | null) => void;
      pause: () => void;
    } | null
  ) => void;

  isEntriesLoading: boolean;
  exportDataJSON: () => string;
  isCookieStorageEnabled: boolean;
  isEditUnlocked: boolean;
  unlockEditing: () => void;
  lockEditing: () => void;
}



function upsertById<T extends { id: string }>(
  items: T[],
  item: T,
  prependOnInsert = false
): T[] {
  const existingIndex = items.findIndex((existing) => existing.id === item.id);
  if (existingIndex >= 0) {
    const next = [...items];
    next[existingIndex] = item;
    return next;
  }
  return prependOnInsert ? [item, ...items] : [...items, item];
}

function upsertMilestone(
  items: CompletedMilestone[],
  item: CompletedMilestone
): CompletedMilestone[] {
  const existingIndex = items.findIndex(
    (m) => m.profileId === item.profileId && m.milestoneId === item.milestoneId
  );
  if (existingIndex >= 0) {
    const next = [...items];
    next[existingIndex] = item;
    return next;
  }
  return [...items, item];
}

function buildEntryRows(data: {
  profiles: ChildProfile[];
  babyMeasurements: BabyMeasurement[];
  fetalMeasurements: FetalMeasurement[];
  completedMilestones: CompletedMilestone[];
  kickSessions: KickSession[];
  loveNotes: LoveNote[];
  breastfeedingSessions: BreastfeedingSession[];
  milkStashItems: MilkStashItem[];
  medicineCourses: MedicineCourse[];
  unitSystem: UnitSystem;
  formulaSettings: FormulaSettings;
  breastfeedingSchedule: BreastfeedingScheduleSettings;
  milkFreshnessConfig: MilkFreshnessConfig;
  theme: ThemeMode;
  activeProfileId: string;
}): EntryRow[] {
  const profileNameById = new Map<string, string>();
  for (const p of data.profiles) {
    profileNameById.set(p.id, p.name);
  }
  const activeProfileName = profileNameById.get(data.activeProfileId) ?? null;

  return [
    ...data.profiles.map(toProfileRow),
    ...data.babyMeasurements.map((m) => toBabyMeasurementRow(m, profileNameById.get(m.profileId))),
    ...data.fetalMeasurements.map((m) => toFetalMeasurementRow(m, profileNameById.get(m.profileId))),
    ...data.completedMilestones.map((m) => toMilestoneRow(m, profileNameById.get(m.profileId))),
    ...data.kickSessions.map((s) => toKickSessionRow(s, profileNameById.get(s.profileId))),
    ...data.loveNotes.map((n) => toLoveNoteRow(n, profileNameById.get(n.profileId))),
    ...data.breastfeedingSessions.map((s) =>
      toBreastfeedingSessionRow(s, profileNameById.get(s.profileId))
    ),
    ...data.milkStashItems.map((item) =>
      toMilkStashItemRow(item, profileNameById.get(item.profileId))
    ),
    ...data.medicineCourses.map((c) => toMedicineCourseRow(c, profileNameById.get(c.profileId))),
    toSettingRow('units', data.unitSystem),
    toSettingRow('formula_settings', data.formulaSettings),
    toSettingRow('breastfeeding_schedule', data.breastfeedingSchedule),
    toSettingRow('breastfeeding_freshness', data.milkFreshnessConfig),
    toSettingRow('theme', data.theme),
    toSettingRow('active_profile', data.activeProfileId, activeProfileName),
  ];
}

function mergeMilkFreshnessConfig(
  incoming?: Partial<MilkFreshnessConfig> | null
): MilkFreshnessConfig {
  const def = APP_CONFIG.breastfeeding.defaultFreshnessConfig;
  if (!incoming || typeof incoming !== 'object') {
    return {
      calculationMode: def.calculationMode,
      rules: {
        room: { ...def.rules.room },
        fridge: { ...def.rules.fridge },
        freezer: { ...def.rules.freezer },
        'deep-freezer': { ...def.rules['deep-freezer'] },
        thawedInFridge: { ...def.rules.thawedInFridge },
        thawedAtRoom: { ...def.rules.thawedAtRoom },
      },
    };
  }
  const incRules = incoming.rules ?? ({} as Partial<MilkFreshnessConfig['rules']>);
  return {
    calculationMode:
      incoming.calculationMode === 'movement_anchor' ||
      incoming.calculationMode === 'cumulative_fraction'
        ? incoming.calculationMode
        : def.calculationMode,
    rules: {
      room: { ...def.rules.room, ...(incRules.room ?? {}) },
      fridge: { ...def.rules.fridge, ...(incRules.fridge ?? {}) },
      freezer: { ...def.rules.freezer, ...(incRules.freezer ?? {}) },
      'deep-freezer': { ...def.rules['deep-freezer'], ...(incRules['deep-freezer'] ?? {}) },
      thawedInFridge: { ...def.rules.thawedInFridge, ...(incRules.thawedInFridge ?? {}) },
      thawedAtRoom: { ...def.rules.thawedAtRoom, ...(incRules.thawedAtRoom ?? {}) },
    },
    roomIsWarm: incoming.roomIsWarm === true,
  };
}

function sanitizeZoomSettings(
  raw: Partial<DisplayZoomSettings> | null | undefined
): DisplayZoomSettings {
  const {
    defaultOverallPct,
    defaultWordPct,
    defaultFigurePct,
    minPct,
    maxPct,
    stepPct,
  } = APP_CONFIG.ui.zoom;
  const sanitize = (v: unknown, fb: number) => {
    const num = Number(v);
    if (!Number.isFinite(num)) return fb;
    return Math.max(minPct, Math.min(maxPct, Math.round(num / stepPct) * stepPct));
  };
  return {
    overallPct: sanitize(raw?.overallPct, defaultOverallPct),
    wordPct: sanitize(raw?.wordPct, defaultWordPct),
    figurePct: sanitize(raw?.figurePct, defaultFigurePct),
  };
}

function sanitizeAutoRefreshSettings(
  raw: Partial<AutoRefreshSettings> | null | undefined
): AutoRefreshSettings {
  const { defaultEnabled, defaultIntervalMinutes, minMinutes, maxMinutes } =
    APP_CONFIG.ui.autoRefresh;
  const parsedMin = Number(raw?.intervalMinutes);
  const intervalMinutes = Number.isFinite(parsedMin)
    ? Math.max(minMinutes, Math.min(maxMinutes, Math.round(parsedMin)))
    : defaultIntervalMinutes;
  const enabled = typeof raw?.enabled === 'boolean' ? raw.enabled : defaultEnabled;
  return { enabled, intervalMinutes };
}

function sanitizeSongPlayerSettings(
  raw: Partial<SongPlayerSettings> | null | undefined
): SongPlayerSettings {
  const def = APP_CONFIG.songs.defaultPlayerSettings;
  const allowedRates = APP_CONFIG.songs.playbackRates as readonly number[];
  const loopMode =
    raw?.loopMode === 'off' || raw?.loopMode === 'one' || raw?.loopMode === 'all'
      ? raw.loopMode
      : def.loopMode;
  const rateNum = Number(raw?.playbackRate);
  const playbackRate = allowedRates.includes(rateNum) ? rateNum : def.playbackRate;
  const volNum = Number(raw?.volume);
  const volume = Number.isFinite(volNum) ? Math.max(0, Math.min(100, Math.round(volNum))) : def.volume;
  const sleepNum = Number(raw?.sleepTimerMin);
  const sleepTimerMin =
    Number.isFinite(sleepNum) && sleepNum >= 0 && sleepNum <= 240
      ? Math.round(sleepNum)
      : def.sleepTimerMin;
  const selNum =
    raw?.selectedSongId !== null && raw?.selectedSongId !== undefined
      ? Number(raw.selectedSongId)
      : null;
  const selectedSongId = selNum !== null && Number.isFinite(selNum) ? selNum : null;

  return {
    loopMode,
    playbackRate,
    volume,
    muted: typeof raw?.muted === 'boolean' ? raw.muted : def.muted,
    shuffle: typeof raw?.shuffle === 'boolean' ? raw.shuffle : def.shuffle,
    autoNext: typeof raw?.autoNext === 'boolean' ? raw.autoNext : def.autoNext,
    sleepTimerMin,
    selectedSongId,
  };
}

function nursingRecordToSession(
  record: NursingRecord,
  fallbackProfileId: string
): BreastfeedingSession {
  const validType: BreastfeedingSessionType =
    record.sessionType === 'latch' ? 'latch' : 'expression';
  const validMethod: ExpressionMethod | undefined =
    record.method === 'hand'
      ? 'hand'
      : record.method === 'pump'
        ? 'pump'
        : validType === 'expression'
          ? 'pump'
          : undefined;
  const validSide: BreastSide =
    record.side === 'left' || record.side === 'right' || record.side === 'both'
      ? record.side
      : 'both';
  const validStorage: MilkStorageLocation | undefined =
    record.storageLocation === 'fed-fresh' ||
    record.storageLocation === 'room' ||
    record.storageLocation === 'fridge' ||
    record.storageLocation === 'freezer' ||
    record.storageLocation === 'deep-freezer'
      ? record.storageLocation
      : undefined;
  const validComfort: BreastComfortLevel | undefined =
    record.comfortLevel === 'comfortable' ||
    record.comfortLevel === 'tender' ||
    record.comfortLevel === 'engorged' ||
    record.comfortLevel === 'clogged'
      ? record.comfortLevel
      : undefined;

  return {
    id: `nursing-${record.id}`,
    dbId: record.id,
    storageSource: 'nursing',
    profileId:
      record.profile_id !== null && record.profile_id !== undefined
        ? String(record.profile_id)
        : fallbackProfileId,
    date: record.date || record.created_at.slice(0, 10),
    time: record.time ? record.time.slice(0, 5) : record.created_at.slice(11, 16),
    sessionType: validType,
    method: validMethod,
    side: validSide,
    durationMin: record.durationMin ?? 0,
    leftDurationMin: record.leftDurationMin ?? undefined,
    rightDurationMin: record.rightDurationMin ?? undefined,
    durationSec: record.durationSec ?? undefined,
    leftDurationSec: record.leftDurationSec ?? undefined,
    rightDurationSec: record.rightDurationSec ?? undefined,
    volumeMl: record.volumeMl ?? undefined,
    leftVolumeMl: record.leftVolumeMl ?? undefined,
    rightVolumeMl: record.rightVolumeMl ?? undefined,
    storageLocation: validStorage,
    stashItemId: record.stashItemId ?? undefined,
    comfortLevel: validComfort,
    loggedBy: record.name ?? undefined,
    notes: record.remark ?? undefined,
    createdAt: record.created_at,
  };
}

function sessionToNursingInput(
  session: Partial<BreastfeedingSession>,
  profileId?: string | number | null
): NewNursingRecordInput {
  const input: NewNursingRecordInput = {};
  if (profileId !== undefined) input.profile_id = profileId;
  if ('date' in session) input.date = session.date ?? null;
  if ('time' in session) input.time = session.time ?? null;
  if ('loggedBy' in session) input.name = session.loggedBy ?? null;
  if ('notes' in session) input.remark = session.notes ?? null;
  if ('sessionType' in session) input.sessionType = session.sessionType ?? null;
  if ('method' in session) input.method = session.method ?? null;
  if ('side' in session) input.side = session.side ?? null;
  if ('durationMin' in session) input.durationMin = session.durationMin ?? null;
  if ('leftDurationMin' in session) input.leftDurationMin = session.leftDurationMin ?? null;
  if ('rightDurationMin' in session) input.rightDurationMin = session.rightDurationMin ?? null;
  if ('durationSec' in session) input.durationSec = session.durationSec ?? null;
  if ('leftDurationSec' in session) input.leftDurationSec = session.leftDurationSec ?? null;
  if ('rightDurationSec' in session) input.rightDurationSec = session.rightDurationSec ?? null;
  if ('volumeMl' in session) input.volumeMl = session.volumeMl ?? null;
  if ('leftVolumeMl' in session) input.leftVolumeMl = session.leftVolumeMl ?? null;
  if ('rightVolumeMl' in session) input.rightVolumeMl = session.rightVolumeMl ?? null;
  if ('storageLocation' in session) input.storageLocation = session.storageLocation ?? null;
  if ('stashItemId' in session) input.stashItemId = session.stashItemId ?? null;
  if ('comfortLevel' in session) input.comfortLevel = session.comfortLevel ?? null;
  return input;
}

function readCachedPreferencesFromBrowser(): {
  cache: Partial<BrowserPreferencesCache> | null;
  hasExplicitUnitSystem: boolean;
} {
  const { storageKey, cookieName } = APP_CONFIG.ui.preferencesCache;
  let parsed: Partial<BrowserPreferencesCache> | null = null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const json = JSON.parse(raw);
      if (json && typeof json === 'object') {
        parsed = json as Partial<BrowserPreferencesCache>;
      }
    }
  } catch {
    // Ignore storage access errors (private mode / sandbox)
  }

  if (!parsed) {
    const cookieVal = getJSONCookie<Partial<BrowserPreferencesCache>>(cookieName);
    if (cookieVal && typeof cookieVal === 'object') {
      parsed = cookieVal;
    }
  }

  const hasExplicitUnitSystem =
    parsed?.unitSystem === 'metric' || parsed?.unitSystem === 'imperial';

  return { cache: parsed, hasExplicitUnitSystem };
}

function writeCachedPreferencesToBrowser(prefs: BrowserPreferencesCache): void {
  const { storageKey, cookieName } = APP_CONFIG.ui.preferencesCache;
  const { storageKey: legacyZoomKey, cookieName: legacyZoomCookie } = APP_CONFIG.ui.zoom;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(prefs));
    window.localStorage.setItem(legacyZoomKey, JSON.stringify(prefs.displayZoom));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  setJSONCookie(cookieName, prefs, APP_CONFIG.auth.defaultCookieDays);
  setJSONCookie(legacyZoomCookie, prefs.displayZoom, APP_CONFIG.auth.defaultCookieDays);
}

const AppContext = createContext<AppContextType | undefined>(undefined);

/** Caregiver names from a saved setting: trimmed, no blanks, no repeats; null when unusable. */
function normalizeCaregiverList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.length > 0 ? out : null;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialBrowserPrefsRef = useRef<{
    cache: Partial<BrowserPreferencesCache> | null;
    hasExplicitUnitSystem: boolean;
  } | null>(null);
  if (initialBrowserPrefsRef.current === null) {
    initialBrowserPrefsRef.current = readCachedPreferencesFromBrowser();
  }
  const hasLocalUnitPrefRef = useRef<boolean>(initialBrowserPrefsRef.current.hasExplicitUnitSystem);

  const [profiles, setProfiles] = useState<ChildProfile[]>([]);
  const [activeProfileId, setActiveProfileIdState] = useState<string>('');

  // Theme detection: daytime (6am-7pm) = light, night (7pm-6am) = dark
  // Auto-detects based on local system time by default; user preference saved in browser cache.
  const [systemOrTimeTheme, setSystemOrTimeTheme] = useState<ThemeMode>(() =>
    getSystemOrTimeTheme()
  );
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() => {
    const cached = initialBrowserPrefsRef.current?.cache?.themePreference;
    if (cached === 'auto' || cached === 'light' || cached === 'dark') {
      return cached;
    }
    return APP_CONFIG.ui.defaultThemePreference;
  });
  const theme: ThemeMode = themePreference === 'auto' ? systemOrTimeTheme : themePreference;
  const isThemeOverridden = themePreference !== 'auto';

  const [unitSystem, setUnitSystemState] = useState<UnitSystem>(() => {
    const cached = initialBrowserPrefsRef.current?.cache?.unitSystem;
    if (cached === 'metric' || cached === 'imperial') {
      return cached;
    }
    return APP_CONFIG.ui.defaultUnitSystem;
  });
  const [formulaSettings, setFormulaSettings] = useState<FormulaSettings>(DEFAULT_FORMULA_SETTINGS);
  // Charts, percentiles and projections read the growth standard from growthStandards.ts.
  // Set it during render so children always see the current choice.
  setActiveGrowthStandard(formulaSettings.growthStandard);
  const [caregivers, setCaregivers] = useState<string[]>(() => [...APP_CONFIG.ui.caregiverPresets]);
  const [breastfeedingSchedule, setBreastfeedingSchedule] =
    useState<BreastfeedingScheduleSettings>(APP_CONFIG.breastfeeding.defaultSchedule);
  const [milkFreshnessConfig, setMilkFreshnessConfig] = useState<MilkFreshnessConfig>(() =>
    mergeMilkFreshnessConfig(null)
  );
  const [babyMeasurements, setBabyMeasurements] = useState<BabyMeasurement[]>([]);
  const [fetalMeasurements, setFetalMeasurements] = useState<FetalMeasurement[]>([]);
  const [completedMilestones, setCompletedMilestones] = useState<CompletedMilestone[]>([]);
  const [kickSessions, setKickSessions] = useState<KickSession[]>([]);
  const [loveNotes, setLoveNotes] = useState<LoveNote[]>([]);
  const [breastfeedingSessions, setBreastfeedingSessions] = useState<BreastfeedingSession[]>([]);
  const [milkStashItems, setMilkStashItems] = useState<MilkStashItem[]>([]);
  const [medicineCourses, setMedicineCourses] = useState<MedicineCourse[]>([]);
  const [growthRecords, setGrowthRecords] = useState<GrowthRecord[]>([]);
  const [routineRecords, setRoutineRecords] = useState<RoutineRecord[]>([]);
  const [noteRecords, setNoteRecords] = useState<NoteRecord[]>([]);
  const [nursingRecords, setNursingRecords] = useState<NursingRecord[]>([]);
  const [songRecords, setSongRecords] = useState<SongRecord[]>([]);
  const [alarmRecords, setAlarmRecords] = useState<AlarmRecord[]>([]);
  const [milkFormulaRecords, setMilkFormulaRecords] = useState<MilkFormulaTableRecord[]>([]);
  const [songPlayerSettings, setSongPlayerSettingsState] = useState<SongPlayerSettings>(() =>
    sanitizeSongPlayerSettings(initialBrowserPrefsRef.current?.cache?.songPlayer)
  );
  const [localAlarmPreferences, setLocalAlarmPreferences] = useState<AlarmPreferences>(() =>
    sanitizeAlarmPreferences(initialBrowserPrefsRef.current?.cache?.alarmPreferences)
  );
  const [appConfigAlarmColumnsMissing, setAppConfigAlarmColumnsMissing] = useState<boolean>(false);
  const [isSongPlaying, setIsSongPlaying] = useState<boolean>(false);
  const isSongPlayingRef = useRef<boolean>(false);
  isSongPlayingRef.current = isSongPlaying;
  const songPausedByAlarmRef = useRef<boolean>(false);
  const songPlaybackControllerRef = useRef<{
    play: (songUrl?: string | null, restartFromStart?: boolean, volumeOverride?: number | null) => void;
    pause: () => void;
  } | null>(null);
  const registerSongPlaybackController = useCallback(
    (
      controller: {
        play: (songUrl?: string | null, restartFromStart?: boolean, volumeOverride?: number | null) => void;
        pause: () => void;
      } | null
    ) => {
      songPlaybackControllerRef.current = controller;
    },
    []
  );
  const refreshAllDataRef = useRef<(() => Promise<void>) | null>(null);
  // Logs made offline were just sent: reload so temporary rows become the saved ones.
  useEffect(() => {
    const reload = () => void refreshAllDataRef.current?.();
    window.addEventListener(OFFLINE_SYNCED_EVENT, reload);
    return () => window.removeEventListener(OFFLINE_SYNCED_EVENT, reload);
  }, []);
  const [songPlayRequestTick, setSongPlayRequestTick] = useState<number>(0);
  const [songPlayerStatus, setSongPlayerStatus] = useState<string | null>(null);
  const [sleepTimerEndsAtMs, setSleepTimerEndsAtMs] = useState<number | null>(null);
  const [showSongEmbedPreview, setShowSongEmbedPreview] = useState<boolean>(false);
  const [isEntriesLoading, setIsEntriesLoading] = useState<boolean>(true);
  const [isCareTablesLoading, setIsCareTablesLoading] = useState<boolean>(false);
  // Recent-history loading: what was asked for, and what has finished loading.
  const [historyRequestedFrom, setHistoryRequestedFrom] = useState<string | null>(() => initialHistoryFrom());
  const [historyLoadedFrom, setHistoryLoadedFrom] = useState<string | null>(historyRequestedFrom);
  const historyRequestedRef = useRef<string | null>(historyRequestedFrom);
  /** Request that the feeds and nursing tables finished last ('all' or a day). */
  const [mainTablesLoadedFrom, setMainTablesLoadedFrom] = useState<string | undefined>(undefined);
  const [mainTablesFailedFrom, setMainTablesFailedFrom] = useState<{ from: string } | undefined>(undefined);
  const handledHistoryFailures = useRef(new WeakSet<object>());
  const [isEditUnlocked, setIsEditUnlocked] = useState<boolean>(false);
  const unlockEditing = useCallback(() => setIsEditUnlocked(true), []);
  const lockEditing = useCallback(() => setIsEditUnlocked(false), []);

  // Keep system-time theme up to date as local clock crosses configured day/night boundary
  useEffect(() => {
    const syncTimeTheme = () => {
      setSystemOrTimeTheme((prev) => {
        const next = getSystemOrTimeTheme();
        return prev === next ? prev : next;
      });
    };
    const intervalId = window.setInterval(syncTimeTheme, APP_CONFIG.ui.themeSchedule.pollIntervalMs);
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== 'hidden') {
        syncTimeTheme();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  const clampZoomPct = useCallback((value: unknown, fallback: number): number => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    const { minPct, maxPct, stepPct } = APP_CONFIG.ui.zoom;
    const snapped = Math.round(n / stepPct) * stepPct;
    return Math.max(minPct, Math.min(maxPct, snapped));
  }, []);

  const [displayZoom, setDisplayZoomState] = useState<DisplayZoomSettings>(() => {
    const unifiedZoom = initialBrowserPrefsRef.current?.cache?.displayZoom;
    if (unifiedZoom) {
      return sanitizeZoomSettings(unifiedZoom);
    }
    const { storageKey, cookieName } = APP_CONFIG.ui.zoom;
    try {
      const cached = window.localStorage.getItem(storageKey);
      if (cached) {
        return sanitizeZoomSettings(JSON.parse(cached) as Partial<DisplayZoomSettings>);
      }
    } catch {
      // Ignore storage access errors (private mode / sandbox)
    }
    const cookieVal = getJSONCookie<Partial<DisplayZoomSettings>>(cookieName);
    if (cookieVal) {
      return sanitizeZoomSettings(cookieVal);
    }
    return sanitizeZoomSettings(null);
  });

  const [autoRefresh, setAutoRefreshState] = useState<AutoRefreshSettings>(() =>
    sanitizeAutoRefreshSettings(initialBrowserPrefsRef.current?.cache?.autoRefresh)
  );
  const [nextAutoRefreshAt, setNextAutoRefreshAt] = useState<number | null>(null);

  // Save all Preferences tab config to browser cache (localStorage + cookie) whenever any preference changes
  const isInitialPrefsSyncRef = useRef(true);
  useEffect(() => {
    if (isInitialPrefsSyncRef.current) {
      isInitialPrefsSyncRef.current = false;
      // Ensure unified cache exists on first load without overwriting unit-sync detection
      if (initialBrowserPrefsRef.current?.cache) {
        writeCachedPreferencesToBrowser({
          unitSystem,
          themePreference,
          displayZoom,
          autoRefresh,
          songPlayer: songPlayerSettings,
          alarmPreferences: localAlarmPreferences,
        });
      }
      return;
    }
    writeCachedPreferencesToBrowser({
      unitSystem,
      themePreference,
      displayZoom,
      autoRefresh,
      songPlayer: songPlayerSettings,
      alarmPreferences: localAlarmPreferences,
    });
  }, [
    unitSystem,
    themePreference,
    displayZoom,
    autoRefresh,
    songPlayerSettings,
    localAlarmPreferences,
  ]);

  const updateDisplayZoom = useCallback(
    (updates: Partial<DisplayZoomSettings>) => {
      setDisplayZoomState((prev) => ({
        overallPct:
          updates.overallPct !== undefined
            ? clampZoomPct(updates.overallPct, prev.overallPct)
            : prev.overallPct,
        wordPct:
          updates.wordPct !== undefined
            ? clampZoomPct(updates.wordPct, prev.wordPct)
            : prev.wordPct,
        figurePct:
          updates.figurePct !== undefined
            ? clampZoomPct(updates.figurePct, prev.figurePct)
            : prev.figurePct,
      }));
    },
    [clampZoomPct]
  );

  const resetDisplayZoom = useCallback(() => {
    setDisplayZoomState(sanitizeZoomSettings(null));
  }, []);

  const updateAutoRefresh = useCallback((updates: Partial<AutoRefreshSettings>) => {
    setAutoRefreshState((prev) =>
      sanitizeAutoRefreshSettings({
        enabled: updates.enabled !== undefined ? updates.enabled : prev.enabled,
        intervalMinutes:
          updates.intervalMinutes !== undefined ? updates.intervalMinutes : prev.intervalMinutes,
      })
    );
  }, []);

  const resetPreferencesToDefaults = useCallback(() => {
    const defaultUnits = APP_CONFIG.ui.defaultUnitSystem;
    const defaultThemePref = APP_CONFIG.ui.defaultThemePreference;
    const defaultZoom = sanitizeZoomSettings(null);
    const defaultAutoRefresh = sanitizeAutoRefreshSettings(null);

    hasLocalUnitPrefRef.current = true;
    setUnitSystemState(defaultUnits);
    setThemePreferenceState(defaultThemePref);
    setDisplayZoomState(defaultZoom);
    setAutoRefreshState(defaultAutoRefresh);

    writeCachedPreferencesToBrowser({
      unitSystem: defaultUnits,
      themePreference: defaultThemePref,
      displayZoom: defaultZoom,
      autoRefresh: defaultAutoRefresh,
      songPlayer: songPlayerSettings,
      alarmPreferences: localAlarmPreferences,
    });
    void upsertEntry(toSettingRow('units', defaultUnits));
  }, [songPlayerSettings, localAlarmPreferences]);

  const updateSongPlayerSettings = useCallback((updates: Partial<SongPlayerSettings>) => {
    setSongPlayerSettingsState((prev) => {
      const next = sanitizeSongPlayerSettings({ ...prev, ...updates });
      void upsertEntry(toSettingRow('song_player_settings', next));
      return next;
    });
  }, []);

  const resetSongPlayerSettings = useCallback(() => {
    setSongPlayerSettingsState((prev) => {
      const next = sanitizeSongPlayerSettings({
        ...APP_CONFIG.songs.defaultPlayerSettings,
        selectedSongId: prev.selectedSongId,
      });
      void upsertEntry(toSettingRow('song_player_settings', next));
      return next;
    });
    setSleepTimerEndsAtMs(null);
  }, []);

  // Sleep timer for lullaby / music playback. Only the end time lives here: the screen that
  // shows the countdown ticks on its own, so the rest of the app is not redrawn every second.
  useEffect(() => {
    if (!isSongPlaying || songPlayerSettings.sleepTimerMin <= 0) {
      setSleepTimerEndsAtMs(null);
      return;
    }

    const endTime = Date.now() + songPlayerSettings.sleepTimerMin * 60_000;
    setSleepTimerEndsAtMs(endTime);

    // Checked every second against the clock (a single long timeout can fire late on phones).
    const intervalId = window.setInterval(() => {
      if (Date.now() >= endTime) {
        window.clearInterval(intervalId);
        setSleepTimerEndsAtMs(null);
        setIsSongPlaying(false);
        setSongPlayerStatus('Sleep timer ended — playback paused.');
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isSongPlaying, songPlayerSettings.sleepTimerMin]);

  // Page Auto-Refresh scheduler (default 30 min; pauses while typing, playing music or timing a feed)
  useEffect(() => {
    if (!autoRefresh.enabled) {
      setNextAutoRefreshAt(null);
      return;
    }

    const intervalMs = sanitizeAutoRefreshSettings(autoRefresh).intervalMinutes * 60_000;
    let targetTimestamp = Date.now() + intervalMs;
    let lastSoftRefreshAt = Date.now();
    setNextAutoRefreshAt(targetTimestamp);

    const isActivelyTyping = (): boolean => {
      const el = document.activeElement;
      if (!el) return false;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        return !el.readOnly && !el.disabled;
      }
      if (el instanceof HTMLSelectElement) {
        return !el.disabled;
      }
      return (el as HTMLElement).isContentEditable === true;
    };

    const isMediaActivelyPlaying = (): boolean => {
      if (isSongPlayingRef.current) return true;
      const audioEls = document.querySelectorAll('audio');
      for (const el of Array.from(audioEls)) {
        if (!el.paused && !el.ended) return true;
      }
      return false;
    };

    // A feed being timed (running or paused in the feed form): a reload would close the form.
    const isFeedTimerActive = (): boolean => {
      try {
        const raw = window.localStorage.getItem(APP_CONFIG.feedTimer.storageKey);
        const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        return Object.values(all).some((v) => parseFeedTimer(v) !== null);
      } catch {
        return false;
      }
    };

    const checkAndReload = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now < targetTimestamp) return;
      // A log form is open (it closes itself after a while of no use): a reload would lose what was entered.
      const isLogFormOpen = document.querySelector('[data-bae-open-form]') !== null;
      if (isMediaActivelyPlaying() || isFeedTimerActive() || isLogFormOpen) {
        // Never hard-reload while a song is playing, a feed is being timed or a log form is open; silently sync data instead
        if (now - lastSoftRefreshAt >= intervalMs) {
          lastSoftRefreshAt = now;
          void refreshAllDataRef.current?.();
        }
        targetTimestamp = now + APP_CONFIG.ui.autoRefresh.typingDeferMs;
        setNextAutoRefreshAt(targetTimestamp);
        return;
      }
      if (isActivelyTyping()) {
        targetTimestamp = now + APP_CONFIG.ui.autoRefresh.typingDeferMs;
        setNextAutoRefreshAt(targetTimestamp);
        return;
      }
      window.location.reload();
    };

    const timerId = window.setInterval(checkAndReload, APP_CONFIG.ui.autoRefresh.checkIntervalMs);
    document.addEventListener('visibilitychange', checkAndReload);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', checkAndReload);
    };
  }, [autoRefresh.enabled, autoRefresh.intervalMinutes]);

  useEffect(() => {
    const root = document.documentElement;
    const effectiveWordPct = Math.max(
      APP_CONFIG.ui.zoom.effectiveWordMinPct,
      Math.min(
        APP_CONFIG.ui.zoom.effectiveWordMaxPct,
        Math.round((displayZoom.overallPct * displayZoom.wordPct) / 100)
      )
    );
    const effectiveFigureScale = Math.max(
      APP_CONFIG.ui.zoom.effectiveFigureMinScale,
      Math.min(
        APP_CONFIG.ui.zoom.effectiveFigureMaxScale,
        (displayZoom.overallPct * displayZoom.figurePct) / 10000
      )
    );
    // --bae-device-scale is the automatic per-device scale (src/utils/deviceScale.ts).
    root.style.fontSize = `calc(${effectiveWordPct}% * var(--bae-device-scale, 1))`;
    root.style.setProperty('--bae-overall-zoom', String(displayZoom.overallPct / 100));
    root.style.setProperty('--bae-word-zoom', String(displayZoom.wordPct / 100));
    root.style.setProperty('--bae-figure-zoom', String(Number(effectiveFigureScale.toFixed(3))));
  }, [displayZoom]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const applyRemoteUpsert = useCallback((row: EntryRow) => {
    switch (row.entry_type) {
      case 'profile': {
        const profile = row.payload as ChildProfile;
        if (profile?.id) {
          setProfiles((prev) => upsertById(prev, profile));
        }
        break;
      }
      case 'baby_measurement': {
        const measurement = row.payload as BabyMeasurement;
        if (measurement?.id) {
          setBabyMeasurements((prev) => upsertById(prev, measurement));
        }
        break;
      }
      case 'fetal_measurement': {
        const measurement = row.payload as FetalMeasurement;
        if (measurement?.id) {
          setFetalMeasurements((prev) => upsertById(prev, measurement));
        }
        break;
      }
      case 'completed_milestone': {
        const milestone = row.payload as CompletedMilestone;
        if (milestone?.profileId && milestone?.milestoneId) {
          setCompletedMilestones((prev) => upsertMilestone(prev, milestone));
        }
        break;
      }
      case 'kick_session': {
        const session = row.payload as KickSession;
        if (session?.id) {
          setKickSessions((prev) => upsertById(prev, session, true));
        }
        break;
      }
      case 'love_note': {
        const note = row.payload as LoveNote;
        if (note?.id) {
          setLoveNotes((prev) => upsertById(prev, note, true));
        }
        break;
      }
      case 'breastfeeding_session': {
        const session = row.payload as BreastfeedingSession;
        if (session?.id) {
          setBreastfeedingSessions((prev) => upsertById(prev, session, true));
        }
        break;
      }
      case 'milk_stash_item': {
        const item = row.payload as MilkStashItem;
        if (item?.id) {
          setMilkStashItems((prev) => upsertById(prev, item, true));
        }
        break;
      }
      case 'medicine_course': {
        const course = row.payload as MedicineCourse;
        if (course?.id) {
          setMedicineCourses((prev) => upsertById(prev, course, true));
        }
        break;
      }
      case 'setting': {
        const setting = row.payload as SettingPayload | undefined;
        if (!setting) break;
        if (setting.key === 'units' && (setting.value === 'metric' || setting.value === 'imperial')) {
          if (!hasLocalUnitPrefRef.current) {
            setUnitSystemState(setting.value);
          }
        } else if (setting.key === 'formula_settings' && setting.value && typeof setting.value === 'object') {
          setFormulaSettings(setting.value as FormulaSettings);
        } else if (setting.key === 'caregivers') {
          const list = normalizeCaregiverList(setting.value);
          if (list) setCaregivers(list);
        } else if (
          setting.key === 'breastfeeding_schedule' &&
          setting.value &&
          typeof setting.value === 'object'
        ) {
          setBreastfeedingSchedule({
            ...APP_CONFIG.breastfeeding.defaultSchedule,
            ...(setting.value as Partial<BreastfeedingScheduleSettings>),
          });
        } else if (
          setting.key === 'breastfeeding_freshness' &&
          setting.value &&
          typeof setting.value === 'object'
        ) {
          setMilkFreshnessConfig(
            mergeMilkFreshnessConfig(setting.value as Partial<MilkFreshnessConfig>)
          );
        } else if (
          setting.key === 'song_player_settings' &&
          setting.value &&
          typeof setting.value === 'object'
        ) {
          setSongPlayerSettingsState(
            sanitizeSongPlayerSettings(setting.value as Partial<SongPlayerSettings>)
          );
        } else if (
          setting.key === 'alarm_preferences' &&
          setting.value &&
          typeof setting.value === 'object'
        ) {
          setLocalAlarmPreferences(
            sanitizeAlarmPreferences(setting.value as Partial<AlarmPreferences>)
          );
        }
        break;
      }
    }
  }, []);

  const applyRemoteDelete = useCallback((oldRow: Partial<EntryRow> & { id?: string }) => {
    if (!oldRow.id) return;
    const parsed = parseEntryId(oldRow.id);
    if (!parsed) return;

    switch (parsed.entryType) {
      case 'profile': {
        const deletedProfileId = parsed.itemId;
        setProfiles((prev) => {
          const remaining = prev.filter((p) => p.id !== deletedProfileId);
          setActiveProfileIdState((currentActive) =>
            currentActive === deletedProfileId ? remaining[0]?.id || '' : currentActive
          );
          return remaining;
        });
        break;
      }
      case 'baby_measurement': {
        setBabyMeasurements((prev) => prev.filter((m) => m.id !== parsed.itemId));
        break;
      }
      case 'fetal_measurement': {
        setFetalMeasurements((prev) => prev.filter((m) => m.id !== parsed.itemId));
        break;
      }
      case 'completed_milestone': {
        setCompletedMilestones((prev) =>
          prev.filter(
            (m) => !(m.profileId === parsed.itemId && m.milestoneId === parsed.secondaryId)
          )
        );
        break;
      }
      case 'kick_session': {
        setKickSessions((prev) => prev.filter((k) => k.id !== parsed.itemId));
        break;
      }
      case 'love_note': {
        setLoveNotes((prev) => prev.filter((n) => n.id !== parsed.itemId));
        break;
      }
      case 'breastfeeding_session': {
        setBreastfeedingSessions((prev) => prev.filter((s) => s.id !== parsed.itemId));
        break;
      }
      case 'milk_stash_item': {
        setMilkStashItems((prev) => prev.filter((item) => item.id !== parsed.itemId));
        break;
      }
      case 'medicine_course': {
        setMedicineCourses((prev) => prev.filter((c) => c.id !== parsed.itemId));
        break;
      }
      case 'setting':
        break;
    }
  }, []);

  // Load initial state from Supabase "entries" table and subscribe to live realtime updates
  useEffect(() => {
    let isMounted = true;

    const hydrateFromSupabase = async () => {
      setIsEntriesLoading(true);
      try {
        const rows = await fetchAllEntries();
        if (!isMounted || rows === null) return;

        const loadedProfiles: ChildProfile[] = [];
        const loadedBabyMeasurements: BabyMeasurement[] = [];
        const loadedFetalMeasurements: FetalMeasurement[] = [];
        const loadedMilestones: CompletedMilestone[] = [];
        const loadedKicks: KickSession[] = [];
        const loadedLoveNotes: LoveNote[] = [];
        const loadedBreastfeedingSessions: BreastfeedingSession[] = [];
        const loadedMilkStashItems: MilkStashItem[] = [];
        const loadedMedicineCourses: MedicineCourse[] = [];
        let loadedUnits: UnitSystem | null = null;
        let loadedFormulaSettings: FormulaSettings | null = null;
        let loadedBreastfeedingSchedule: BreastfeedingScheduleSettings | null = null;
        let loadedMilkFreshnessConfig: MilkFreshnessConfig | null = null;
        let loadedActiveProfileId: string | null = null;

        for (const row of rows) {
          switch (row.entry_type) {
            case 'profile':
              if (row.payload) loadedProfiles.push(row.payload as ChildProfile);
              break;
            case 'baby_measurement':
              if (row.payload) loadedBabyMeasurements.push(row.payload as BabyMeasurement);
              break;
            case 'fetal_measurement':
              if (row.payload) loadedFetalMeasurements.push(row.payload as FetalMeasurement);
              break;
            case 'completed_milestone':
              if (row.payload) loadedMilestones.push(row.payload as CompletedMilestone);
              break;
            case 'kick_session':
              if (row.payload) loadedKicks.push(row.payload as KickSession);
              break;
            case 'love_note':
              if (row.payload) loadedLoveNotes.push(row.payload as LoveNote);
              break;
            case 'breastfeeding_session':
              if (row.payload) loadedBreastfeedingSessions.push(row.payload as BreastfeedingSession);
              break;
            case 'milk_stash_item':
              if (row.payload) loadedMilkStashItems.push(row.payload as MilkStashItem);
              break;
            case 'medicine_course':
              if (row.payload) loadedMedicineCourses.push(row.payload as MedicineCourse);
              break;
            case 'setting': {
              const setting = row.payload as SettingPayload | undefined;
              if (!setting) break;
              if (setting.key === 'units' && (setting.value === 'metric' || setting.value === 'imperial')) {
                loadedUnits = setting.value;
              } else if (setting.key === 'formula_settings' && setting.value && typeof setting.value === 'object') {
                loadedFormulaSettings = setting.value as FormulaSettings;
              } else if (setting.key === 'caregivers') {
                const list = normalizeCaregiverList(setting.value);
                if (list) setCaregivers(list);
              } else if (
                setting.key === 'breastfeeding_schedule' &&
                setting.value &&
                typeof setting.value === 'object'
              ) {
                loadedBreastfeedingSchedule = {
                  ...APP_CONFIG.breastfeeding.defaultSchedule,
                  ...(setting.value as Partial<BreastfeedingScheduleSettings>),
                };
              } else if (
                setting.key === 'breastfeeding_freshness' &&
                setting.value &&
                typeof setting.value === 'object'
              ) {
                loadedMilkFreshnessConfig = mergeMilkFreshnessConfig(
                  setting.value as Partial<MilkFreshnessConfig>
                );
              } else if (
                setting.key === 'song_player_settings' &&
                setting.value &&
                typeof setting.value === 'object'
              ) {
                if (!initialBrowserPrefsRef.current?.cache?.songPlayer) {
                  setSongPlayerSettingsState(
                    sanitizeSongPlayerSettings(setting.value as Partial<SongPlayerSettings>)
                  );
                }
              } else if (
                setting.key === 'alarm_preferences' &&
                setting.value &&
                typeof setting.value === 'object'
              ) {
                setLocalAlarmPreferences(
                  sanitizeAlarmPreferences(setting.value as Partial<AlarmPreferences>)
                );
              } else if (setting.key === 'active_profile' && typeof setting.value === 'string') {
                loadedActiveProfileId = setting.value;
              }
              break;
            }
          }
        }

        if (!isMounted) return;

        setProfiles(loadedProfiles);
        setBabyMeasurements(loadedBabyMeasurements);
        setFetalMeasurements(loadedFetalMeasurements);
        setCompletedMilestones(loadedMilestones);
        setKickSessions(loadedKicks.reverse());
        setLoveNotes(loadedLoveNotes.reverse());
        setBreastfeedingSessions(loadedBreastfeedingSessions.reverse());
        setMilkStashItems(loadedMilkStashItems.reverse());
        setMedicineCourses(loadedMedicineCourses.reverse());
        if (loadedUnits && !hasLocalUnitPrefRef.current) setUnitSystemState(loadedUnits);
        if (loadedFormulaSettings) setFormulaSettings(loadedFormulaSettings);
        if (loadedBreastfeedingSchedule) setBreastfeedingSchedule(loadedBreastfeedingSchedule);
        if (loadedMilkFreshnessConfig) setMilkFreshnessConfig(loadedMilkFreshnessConfig);

        if (loadedActiveProfileId && loadedProfiles.some((p) => p.id === loadedActiveProfileId)) {
          setActiveProfileIdState(loadedActiveProfileId);
        } else {
          setActiveProfileIdState(loadedProfiles[0]?.id || '');
        }
      } finally {
        if (isMounted) setIsEntriesLoading(false);
      }
    };

    const loadCareTables = async () => {
      setIsCareTablesLoading(true);
      const since = historyRequestedRef.current;
      try {
        const [
          loadedGrowth,
          loadedRoutine,
          loadedNotes,
          loadedNursing,
          loadedSongs,
          loadedAlarms,
          loadedMilkFormula,
        ] = await Promise.all([
          fetchGrowthRecords(),
          fetchRoutineRecords(since),
          fetchNoteRecords(),
          fetchNursingRecords(since),
          fetchSongRecords(),
          fetchAlarmRecords(),
          fetchMilkFormulaRecords(),
        ]);
        if (!isMounted) return;
        // A wider history request may have started meanwhile; its answer must not be replaced.
        const current = since === historyRequestedRef.current;
        if (loadedGrowth !== null) setGrowthRecords(loadedGrowth);
        if (loadedRoutine !== null && current) setRoutineRecords(loadedRoutine);
        if (loadedNotes !== null) setNoteRecords(loadedNotes);
        if (loadedNursing !== null && current) setNursingRecords(loadedNursing);
        if (current) {
          if (loadedRoutine !== null && loadedNursing !== null) setMainTablesLoadedFrom(since ?? 'all');
          else setMainTablesFailedFrom({ from: since ?? 'all' });
        }
        if (loadedSongs !== null) setSongRecords(loadedSongs);
        if (loadedAlarms !== null) setAlarmRecords(loadedAlarms);
        if (loadedMilkFormula !== null) setMilkFormulaRecords(loadedMilkFormula);
      } finally {
        if (isMounted) setIsCareTablesLoading(false);
      }
    };

    void hydrateFromSupabase();
    void loadCareTables();

    const unsubscribeEntries = subscribeToEntries({
      onUpsert: applyRemoteUpsert,
      onDelete: applyRemoteDelete,
    });

    const unsubscribeGrowth = subscribeToGrowth({
      onUpsert: (record) => {
        setGrowthRecords((prev) => {
          const exists = prev.some((r) => r.id === record.id);
          const next = exists
            ? prev.map((r) => (r.id === record.id ? record : r))
            : [record, ...prev];
          return next.sort((a, b) => {
            const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
            const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
            return bKey.localeCompare(aKey);
          });
        });
      },
      onDelete: (id) => {
        setGrowthRecords((prev) => prev.filter((r) => r.id !== id));
      },
    });

    const unsubscribeRoutine = subscribeToRoutine({
      onUpsert: (record) => {
        setRoutineRecords((prev) => {
          const exists = prev.some((r) => r.id === record.id);
          const next = exists
            ? prev.map((r) => (r.id === record.id ? record : r))
            : [record, ...prev];
          return next.sort((a, b) => {
            const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
            const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
            return bKey.localeCompare(aKey);
          });
        });
      },
      onDelete: (id) => {
        setRoutineRecords((prev) => prev.filter((r) => r.id !== id));
      },
    });

    const unsubscribeNotes = subscribeToNotes({
      onUpsert: (record) => {
        setNoteRecords((prev) => {
          const exists = prev.some((n) => n.id === record.id);
          const next = exists
            ? prev.map((n) => (n.id === record.id ? record : n))
            : [record, ...prev];
          return next.sort((a, b) => b.created_at.localeCompare(a.created_at));
        });
      },
      onDelete: (id) => {
        setNoteRecords((prev) => prev.filter((n) => n.id !== id));
      },
    });

    const unsubscribeNursing = subscribeToNursing({
      onUpsert: (record) => {
        setNursingRecords((prev) => {
          const exists = prev.some((r) => r.id === record.id);
          const next = exists
            ? prev.map((r) => (r.id === record.id ? record : r))
            : [record, ...prev];
          return next.sort((a, b) => {
            const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
            const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
            return bKey.localeCompare(aKey);
          });
        });
      },
      onDelete: (id) => {
        setNursingRecords((prev) => prev.filter((r) => r.id !== id));
      },
    });

    const unsubscribeSongs = subscribeToSongs({
      onUpsert: (record) => {
        setSongRecords((prev) => {
          const exists = prev.some((s) => s.id === record.id);
          const next = exists
            ? prev.map((s) => (s.id === record.id ? record : s))
            : [...prev, record];
          return next.sort((a, b) => a.created_at.localeCompare(b.created_at));
        });
      },
      onDelete: (id) => {
        setSongRecords((prev) => prev.filter((s) => s.id !== id));
      },
    });

    const unsubscribeAlarms = subscribeToAlarms({
      onUpsert: (record) => {
        setAlarmRecords((prev) => {
          const exists = prev.some((a) => a.id === record.id);
          const next = exists
            ? prev.map((a) => (a.id === record.id ? record : a))
            : [...prev, record];
          return next.sort((a, b) =>
            (a.alarm_time ?? '99:99').localeCompare(b.alarm_time ?? '99:99')
          );
        });
      },
      onDelete: (id) => {
        setAlarmRecords((prev) => prev.filter((a) => a.id !== id));
      },
    });

    const unsubscribeMilkFormula = subscribeToMilkFormula({
      onUpsert: (record) => {
        setMilkFormulaRecords((prev) => {
          const exists = prev.some((r) => r.id === record.id);
          const next = exists
            ? prev.map((r) => (r.id === record.id ? record : r))
            : [...prev, record];
          return next.sort((a, b) => a.created_at.localeCompare(b.created_at));
        });
      },
      onDelete: (id) => {
        setMilkFormulaRecords((prev) => prev.filter((r) => r.id !== id));
      },
    });

    return () => {
      isMounted = false;
      unsubscribeEntries();
      unsubscribeGrowth();
      unsubscribeRoutine();
      unsubscribeNotes();
      unsubscribeNursing();
      unsubscribeSongs();
      unsubscribeAlarms();
      unsubscribeMilkFormula();
    };
  }, [applyRemoteUpsert, applyRemoteDelete]);

  const getProfileNameById = (id: string | null | undefined): string | null => {
    if (!id) return null;
    return profiles.find((p) => p.id === id)?.name ?? null;
  };

  const setActiveProfileId = (id: string) => {
    setActiveProfileIdState(id);
    void upsertEntry(toSettingRow('active_profile', id, getProfileNameById(id)));
  };

  const setThemePreference = (pref: ThemePreference) => {
    setSystemOrTimeTheme(getSystemOrTimeTheme());
    setThemePreferenceState(pref);
  };

  const setTheme = (newTheme: ThemeMode) => {
    setSystemOrTimeTheme(getSystemOrTimeTheme());
    setThemePreferenceState(newTheme);
  };

  const toggleTheme = () => {
    const currentAuto = getSystemOrTimeTheme();
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setSystemOrTimeTheme(currentAuto);
    setThemePreferenceState(nextTheme === currentAuto ? 'auto' : nextTheme);
  };

  // `profiles` holds every profile, archived ones included, so they keep being saved and
  // exported. Screens get `visibleProfiles` (as `profiles` in the context value).
  const visibleProfiles = useMemo(() => profiles.filter((p) => !p.archived), [profiles]);
  const archivedProfiles = useMemo(() => profiles.filter((p) => p.archived), [profiles]);
  const activeProfile =
    visibleProfiles.find((p) => p.id === activeProfileId) || visibleProfiles[0] || profiles[0];
  const sleep = useCareTable(sleepTable, activeProfile, historyRequestedFrom);
  const activities = useCareTable(activitiesTable, activeProfile, historyRequestedFrom);
  const health = useCareTable(healthTable, activeProfile);
  const meals = useCareTable(mealsTable, activeProfile, historyRequestedFrom);
  const immunisations = useCareTable(immunisationsTable, activeProfile);
  const resolvedProfileId = activeProfile?.id ?? activeProfileId;

  const activeBabyMeasurements = babyMeasurements
    .filter((m) => m.profileId === resolvedProfileId)
    .sort((a, b) => a.ageInMonths - b.ageInMonths);

  const activeFetalMeasurements = fetalMeasurements
    .filter((m) => m.profileId === resolvedProfileId)
    .sort((a, b) => a.gestationalWeeks * 7 + a.gestationalDays - (b.gestationalWeeks * 7 + b.gestationalDays));

  const activeCompletedMilestones = completedMilestones.filter((m) => m.profileId === resolvedProfileId);
  const activeKickSessions = kickSessions.filter((k) => k.profileId === resolvedProfileId);
  const activeLoveNotes = loveNotes.filter((n) => n.profileId === resolvedProfileId);
  const nursingBackedSessions: BreastfeedingSession[] = nursingRecords
    .filter((rec) =>
      rec.profile_id === null || rec.profile_id === undefined
        ? true
        : doesRecordMatchProfile({ profile_id: rec.profile_id, name: rec.name }, activeProfile)
    )
    .map((rec) => nursingRecordToSession(rec, resolvedProfileId));

  const legacyEntriesSessions: BreastfeedingSession[] = breastfeedingSessions
    .filter((s) => s.profileId === resolvedProfileId)
    .map((s) => ({ ...s, storageSource: 'entries' as const }));

  const activeBreastfeedingSessions = [...nursingBackedSessions, ...legacyEntriesSessions].sort(
    (a, b) => {
      const aKey = `${a.date}T${a.time || '00:00'}`;
      const bKey = `${b.date}T${b.time || '00:00'}`;
      return bKey.localeCompare(aKey);
    }
  );

  const activeSongs = songRecords
    .filter((song) => {
      if (song.profile_id === null || song.profile_id === undefined) return true;
      return doesRecordMatchProfile({ profile_id: song.profile_id, name: song.name }, activeProfile);
    })
    .slice(0, APP_CONFIG.songs.maxSongs);

  const activeAlarms = alarmRecords
    .filter((alarm) => {
      if (alarm.profile_id === null || alarm.profile_id === undefined) return true;
      return doesRecordMatchProfile(
        { profile_id: alarm.profile_id, name: alarm.name },
        activeProfile
      );
    })
    .sort((a, b) => (a.alarm_time ?? '99:99').localeCompare(b.alarm_time ?? '99:99'));

  const profileMilkFormulaRecords = milkFormulaRecords.filter((rec) => {
    if (rec.profile_id === null || rec.profile_id === undefined) return true;
    return doesRecordMatchProfile({ profile_id: rec.profile_id, name: rec.name }, activeProfile);
  });

  const isGrowthFormulaConfigTableRow = (rec: MilkFormulaTableRecord): boolean => {
    if (rec.remark === 'growth_formula_config') return true;
    return (
      (rec.growthSmooth !== null && rec.growthSmooth !== undefined && rec.growthSmooth.trim() !== '') ||
      (rec.growthDays !== null && rec.growthDays !== undefined) ||
      (rec.velocityDays !== null && rec.velocityDays !== undefined)
    );
  };

  const isAlarmSettingsTableRow = (rec: MilkFormulaTableRecord): boolean => {
    if (rec.remark === 'growth_formula_config') return false;
    if (rec.remark === 'alarm_settings') return true;
    return (
      rec.default_alarm_sound !== null && rec.default_alarm_sound !== undefined ||
      rec.default_alarm_volume !== null && rec.default_alarm_volume !== undefined ||
      rec.quiet_hours_enabled !== null && rec.quiet_hours_enabled !== undefined ||
      rec.auto_cleanup_enabled !== null && rec.auto_cleanup_enabled !== undefined
    );
  };

  const isFormulaConfigTableRow = (rec: MilkFormulaTableRecord): boolean => {
    if (rec.remark === 'alarm_settings' || rec.remark === 'growth_formula_config') return false;
    if (rec.remark === 'milk_formula_config') return true;
    if (rec.remark === 'scoop_prep_row') return false;
    const hasFormula =
      rec.minMlPerKg !== null ||
      rec.maxMlPerKg !== null ||
      rec.feedsPerDay !== null ||
      rec.targetRangePct !== null;
    const hasScoop =
      rec.scoops !== null ||
      rec.waterMl !== null ||
      rec.powderG !== null ||
      rec.resultantMl !== null ||
      rec.caloriesKcal !== null;
    return hasFormula && !hasScoop;
  };

  const isScoopPrepTableRow = (rec: MilkFormulaTableRecord): boolean => {
    if (rec.remark === 'alarm_settings' || rec.remark === 'growth_formula_config') return false;
    if (rec.remark === 'scoop_prep_row') return true;
    if (rec.remark === 'milk_formula_config') return false;
    return (
      rec.scoops !== null ||
      rec.waterMl !== null ||
      rec.powderG !== null ||
      rec.resultantMl !== null ||
      rec.caloriesKcal !== null
    );
  };

  const profileAlarmSettingsRows = profileMilkFormulaRecords
    .filter(isAlarmSettingsTableRow)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const latestAlarmSettingsRow =
    profileAlarmSettingsRows.length > 0
      ? profileAlarmSettingsRows[profileAlarmSettingsRows.length - 1]
      : null;

  const hasAppConfigAlarmRow = Boolean(
    latestAlarmSettingsRow &&
      (latestAlarmSettingsRow.default_alarm_sound !== null ||
        latestAlarmSettingsRow.default_alarm_volume !== null ||
        latestAlarmSettingsRow.default_snooze_minutes !== null ||
        latestAlarmSettingsRow.quiet_hours_enabled !== null ||
        latestAlarmSettingsRow.auto_cleanup_enabled !== null)
  );

  const alarmPreferences: AlarmPreferences = hasAppConfigAlarmRow && latestAlarmSettingsRow
    ? sanitizeAlarmPreferences({
        defaultSound: (latestAlarmSettingsRow.default_alarm_sound ??
          localAlarmPreferences.defaultSound) as AlarmPreferences['defaultSound'],
        defaultVolumePct:
          latestAlarmSettingsRow.default_alarm_volume ?? localAlarmPreferences.defaultVolumePct,
        defaultSnoozeMinutes:
          latestAlarmSettingsRow.default_snooze_minutes ??
          localAlarmPreferences.defaultSnoozeMinutes,
        quietHoursEnabled:
          latestAlarmSettingsRow.quiet_hours_enabled ?? localAlarmPreferences.quietHoursEnabled,
        quietHoursStart:
          latestAlarmSettingsRow.quiet_hours_start ?? localAlarmPreferences.quietHoursStart,
        quietHoursEnd:
          latestAlarmSettingsRow.quiet_hours_end ?? localAlarmPreferences.quietHoursEnd,
        quietHoursMode: (latestAlarmSettingsRow.quiet_hours_mode ??
          localAlarmPreferences.quietHoursMode) as AlarmPreferences['quietHoursMode'],
        autoCleanupEnabled:
          latestAlarmSettingsRow.auto_cleanup_enabled ?? localAlarmPreferences.autoCleanupEnabled,
        autoCleanupHours:
          latestAlarmSettingsRow.auto_cleanup_hours ?? localAlarmPreferences.autoCleanupHours,
      })
    : localAlarmPreferences;

  const alarmPreferencesSyncTarget: 'appConfig' | 'entries-fallback' =
    hasAppConfigAlarmRow && !appConfigAlarmColumnsMissing ? 'appConfig' : 'entries-fallback';

  const profileFormulaConfigRows = profileMilkFormulaRecords
    .filter(isFormulaConfigTableRow)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const latestFormulaConfigRow =
    profileFormulaConfigRows.length > 0
      ? profileFormulaConfigRows[profileFormulaConfigRows.length - 1]
      : null;

  const activeMilkFormulaConfig: MilkFormulaConfig = latestFormulaConfigRow
    ? {
        minMlPerKg:
          latestFormulaConfigRow.minMlPerKg !== null && latestFormulaConfigRow.minMlPerKg > 0
            ? latestFormulaConfigRow.minMlPerKg
            : APP_CONFIG.feeding.defaultMilkFormula.minMlPerKg,
        maxMlPerKg:
          latestFormulaConfigRow.maxMlPerKg !== null && latestFormulaConfigRow.maxMlPerKg > 0
            ? latestFormulaConfigRow.maxMlPerKg
            : APP_CONFIG.feeding.defaultMilkFormula.maxMlPerKg,
        feedsPerDay:
          latestFormulaConfigRow.feedsPerDay !== null && latestFormulaConfigRow.feedsPerDay > 0
            ? Math.min(24, latestFormulaConfigRow.feedsPerDay)
            : APP_CONFIG.feeding.defaultMilkFormula.feedsPerDay,
        targetRangePct:
          latestFormulaConfigRow.targetRangePct !== null
            ? Math.min(100, Math.max(0, latestFormulaConfigRow.targetRangePct))
            : APP_CONFIG.feeding.defaultMilkFormula.targetRangePct,
        // Minimum and maximum feed size: JSON in the row's prepNote (src/utils/feedSizeLimits.ts).
        ...parseFeedSizeNote(latestFormulaConfigRow.prepNote),
      }
    : APP_CONFIG.feeding.defaultMilkFormula;

  const hasCustomMilkFormulaConfig = profileFormulaConfigRows.length > 0;

  // Resolve GrowthFormulaConfig (`growthSmooth`, `growthDays`, `velocityDays`) from `public."appConfig"`.
  // Prioritizes dedicated `remark = 'growth_formula_config'` rows, while also picking up values
  // typed directly into any existing `appConfig` row (e.g. via Supabase Table Editor).
  const profileDedicatedGrowthConfigRows = profileMilkFormulaRecords
    .filter((rec) => rec.remark === 'growth_formula_config')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const profileAnyGrowthConfigRows = profileMilkFormulaRecords
    .filter(isGrowthFormulaConfigTableRow)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const latestDedicatedGrowthConfigRow =
    profileDedicatedGrowthConfigRows.length > 0
      ? profileDedicatedGrowthConfigRows[profileDedicatedGrowthConfigRows.length - 1]
      : null;

  const latestAnyGrowthConfigRow =
    profileAnyGrowthConfigRows.length > 0
      ? profileAnyGrowthConfigRows[profileAnyGrowthConfigRows.length - 1]
      : null;

  const resolvedGrowthConfigRow = latestDedicatedGrowthConfigRow ?? latestAnyGrowthConfigRow;

  const activeGrowthFormulaConfig: GrowthFormulaConfig = resolvedGrowthConfigRow
    ? sanitizeGrowthFormulaConfig({
        growthSmooth:
          resolvedGrowthConfigRow.growthSmooth ??
          latestAnyGrowthConfigRow?.growthSmooth ??
          DEFAULT_GROWTH_FORMULA_CONFIG.growthSmooth,
        growthDays:
          resolvedGrowthConfigRow.growthDays ??
          latestAnyGrowthConfigRow?.growthDays ??
          DEFAULT_GROWTH_FORMULA_CONFIG.growthDays,
        velocityDays:
          resolvedGrowthConfigRow.velocityDays ??
          latestAnyGrowthConfigRow?.velocityDays ??
          DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays,
      })
    : DEFAULT_GROWTH_FORMULA_CONFIG;

  const hasCustomGrowthFormulaConfig = Boolean(resolvedGrowthConfigRow);

  const profileScoopPrepRecords = profileMilkFormulaRecords.filter(isScoopPrepTableRow);
  const customScoopPrepRows: ScoopPrepRow[] = profileScoopPrepRecords
    .map((rec): ScoopPrepRow | null => {
      const waterMl = rec.waterMl ?? 0;
      const scoops = rec.scoops ?? 0;
      const powderG = rec.powderG ?? 0;
      const resultantMl = rec.resultantMl ?? 0;
      const caloriesKcal = rec.caloriesKcal ?? 0;
      if (waterMl <= 0 && scoops <= 0 && resultantMl <= 0) return null;
      return {
        waterMl,
        scoops,
        powderG,
        resultantMl,
        ...(rec.prepNote ? { note: rec.prepNote } : {}),
        caloriesKcal,
      };
    })
    .filter((row): row is ScoopPrepRow => row !== null)
    .sort((a, b) => a.scoops - b.scoops || a.waterMl - b.waterMl);

  const hasCustomScoopPrepRows = customScoopPrepRows.length > 0;
  const activeScoopPrepRows: ScoopPrepRow[] = hasCustomScoopPrepRows
    ? customScoopPrepRows
    : [...APP_CONFIG.feeding.milkPrep.standardScoopRows];

  const currentSong: SongRecord | null =
    activeSongs.find((s) => s.id === songPlayerSettings.selectedSongId) ?? activeSongs[0] ?? null;

  // Keep live player volume anchored to the currently selected song's saved `volume` column whenever
  // the user switches songs or the song's saved volume updates from settings / realtime sync.
  useEffect(() => {
    if (!currentSong) return;
    if (currentSong.volume === null || currentSong.volume === undefined) return;
    const clampedVol = Math.max(0, Math.min(100, Math.round(currentSong.volume)));
    setSongPlayerSettingsState((prev) => {
      if (prev.volume === clampedVol) return prev;
      return { ...prev, volume: clampedVol };
    });
  }, [currentSong?.id, currentSong?.volume]);

  const selectSong = useCallback(
    (songId: number | null, autoPlay = false) => {
      setSongPlayerStatus(null);
      const target = songId !== null ? activeSongs.find((s) => s.id === songId) : undefined;
      const targetVolume =
        target?.volume !== null && target?.volume !== undefined && Number.isFinite(target.volume)
          ? Math.max(0, Math.min(100, Math.round(target.volume)))
          : undefined;
      updateSongPlayerSettings(
        targetVolume !== undefined
          ? { selectedSongId: songId, volume: targetVolume }
          : { selectedSongId: songId }
      );
      if (autoPlay && songId !== null) {
        isSongPlayingRef.current = true;
        setIsSongPlaying(true);
        setSongPlayRequestTick((t) => t + 1);
        songPlaybackControllerRef.current?.play(target?.songURL ?? null, false, targetVolume ?? null);
      }
    },
    [activeSongs, updateSongPlayerSettings]
  );

  const togglePlayCurrentSong = useCallback(() => {
    if (!currentSong) return;
    songPausedByAlarmRef.current = false;
    setSongPlayerStatus(null);
    const songVol =
      currentSong.volume !== null && currentSong.volume !== undefined && Number.isFinite(currentSong.volume)
        ? Math.max(0, Math.min(100, Math.round(currentSong.volume)))
        : undefined;
    if (songPlayerSettings.selectedSongId !== currentSong.id) {
      updateSongPlayerSettings(
        songVol !== undefined
          ? { selectedSongId: currentSong.id, volume: songVol }
          : { selectedSongId: currentSong.id }
      );
    }
    const nextPlaying = !isSongPlayingRef.current;
    isSongPlayingRef.current = nextPlaying;
    setIsSongPlaying(nextPlaying);
    if (nextPlaying) {
      setSongPlayRequestTick((t) => t + 1);
      songPlaybackControllerRef.current?.play(currentSong.songURL ?? null, false, songVol ?? null);
    } else {
      songPlaybackControllerRef.current?.pause();
    }
  }, [currentSong, songPlayerSettings.selectedSongId, updateSongPlayerSettings]);

  // In-app alarms interrupt the song: pause it while the alarm rings, resume after Dismiss/Snooze.
  const pauseSongForAlarm = useCallback(() => {
    if (!isSongPlayingRef.current) return;
    songPausedByAlarmRef.current = true;
    isSongPlayingRef.current = false;
    setIsSongPlaying(false);
    songPlaybackControllerRef.current?.pause();
    setSongPlayerStatus('Paused for alarm — resumes when the alarm is dismissed or snoozed.');
  }, []);

  const resumeSongAfterAlarm = useCallback(() => {
    if (!songPausedByAlarmRef.current) return;
    songPausedByAlarmRef.current = false;
    setSongPlayerStatus(null);
    if (!currentSong || isSongPlayingRef.current) return;
    const songVol =
      currentSong.volume !== null && currentSong.volume !== undefined && Number.isFinite(currentSong.volume)
        ? Math.max(0, Math.min(100, Math.round(currentSong.volume)))
        : undefined;
    isSongPlayingRef.current = true;
    setIsSongPlaying(true);
    setSongPlayRequestTick((t) => t + 1);
    // Called synchronously inside the Dismiss/Snooze tap, so mobile browsers allow unmuted playback.
    songPlaybackControllerRef.current?.play(currentSong.songURL ?? null, false, songVol ?? null);
  }, [currentSong]);

  const stopSongPlayback = useCallback(() => {
    songPausedByAlarmRef.current = false;
    isSongPlayingRef.current = false;
    setIsSongPlaying(false);
    setSleepTimerEndsAtMs(null);
    songPlaybackControllerRef.current?.pause();
  }, []);

  const playNextSong = useCallback(
    (fromAutoEnd = false) => {
      if (activeSongs.length === 0) {
        isSongPlayingRef.current = false;
        setIsSongPlaying(false);
        return;
      }
      const currentIdx = currentSong ? activeSongs.findIndex((s) => s.id === currentSong.id) : -1;
      let nextIdx: number;

      if (songPlayerSettings.shuffle && activeSongs.length > 1) {
        let candidate = currentIdx;
        while (candidate === currentIdx) {
          candidate = Math.floor(Math.random() * activeSongs.length);
        }
        nextIdx = candidate;
      } else {
        const candidate = currentIdx + 1;
        if (candidate >= activeSongs.length) {
          if (fromAutoEnd && songPlayerSettings.loopMode !== 'all') {
            isSongPlayingRef.current = false;
            setIsSongPlaying(false);
            return;
          }
          nextIdx = 0;
        } else {
          nextIdx = candidate;
        }
      }

      const target = activeSongs[nextIdx];
      if (target) {
        const targetVol =
          target.volume !== null && target.volume !== undefined && Number.isFinite(target.volume)
            ? Math.max(0, Math.min(100, Math.round(target.volume)))
            : undefined;
        updateSongPlayerSettings(
          targetVol !== undefined
            ? { selectedSongId: target.id, volume: targetVol }
            : { selectedSongId: target.id }
        );
        isSongPlayingRef.current = true;
        setIsSongPlaying(true);
        setSongPlayRequestTick((t) => t + 1);
        songPlaybackControllerRef.current?.play(target.songURL ?? null, true, targetVol ?? null);
      }
    },
    [
      activeSongs,
      currentSong,
      songPlayerSettings.shuffle,
      songPlayerSettings.loopMode,
      updateSongPlayerSettings,
    ]
  );

  const playPreviousSong = useCallback(() => {
    if (activeSongs.length === 0) return;
    const currentIdx = currentSong ? activeSongs.findIndex((s) => s.id === currentSong.id) : 0;
    const prevIdx = currentIdx <= 0 ? activeSongs.length - 1 : currentIdx - 1;
    const target = activeSongs[prevIdx];
    if (target) {
      const targetVol =
        target.volume !== null && target.volume !== undefined && Number.isFinite(target.volume)
          ? Math.max(0, Math.min(100, Math.round(target.volume)))
          : undefined;
      updateSongPlayerSettings(
        targetVol !== undefined
          ? { selectedSongId: target.id, volume: targetVol }
          : { selectedSongId: target.id }
      );
      isSongPlayingRef.current = true;
      setIsSongPlaying(true);
      setSongPlayRequestTick((t) => t + 1);
      songPlaybackControllerRef.current?.play(target.songURL ?? null, true, targetVol ?? null);
    }
  }, [activeSongs, currentSong, updateSongPlayerSettings]);

  const activeMilkStashItems = milkStashItems
    .filter((item) => item.profileId === resolvedProfileId)
    .sort((a, b) => {
      const aKey = `${a.expressedDate}T${a.expressedTime || '00:00'}`;
      const bKey = `${b.expressedDate}T${b.expressedTime || '00:00'}`;
      return aKey.localeCompare(bKey); // FIFO: oldest first
    });

  const activeMedicineCourses = medicineCourses
    .filter((c) => c.profileId === resolvedProfileId)
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));

  const setUnitSystem = (system: UnitSystem) => {
    hasLocalUnitPrefRef.current = true;
    setUnitSystemState(system);
    void upsertEntry(toSettingRow('units', system));
  };

  const updateFormulaSettings = (updates: Partial<FormulaSettings>) => {
    const nextSettings: FormulaSettings = { ...formulaSettings, ...updates };
    setFormulaSettings(nextSettings);
    void upsertEntry(toSettingRow('formula_settings', nextSettings));
  };

  const addProfile = async (
    profileData: Omit<ChildProfile, 'id'>
  ): Promise<{ id?: string; error?: string }> => {
    const newId = `profile-${Date.now()}`;
    const newProfile: ChildProfile = { ...profileData, id: newId };
    const rowsToUpsert: EntryRow[] = [
      toProfileRow(newProfile),
      toSettingRow('active_profile', newId, newProfile.name, newProfile.loggedBy),
    ];

    let birthMeasurement: BabyMeasurement | null = null;
    if (
      newProfile.type === 'baby' &&
      (newProfile.birthWeightKg !== undefined ||
        newProfile.birthLengthCm !== undefined ||
        newProfile.birthHeadCircumferenceCm !== undefined)
    ) {
      birthMeasurement = {
        id: `bm-birth-${Date.now()}`,
        profileId: newId,
        date: newProfile.dateOfEvent,
        ageInMonths: 0,
        ageInWeeks: 0,
        weightKg: newProfile.birthWeightKg,
        lengthCm: newProfile.birthLengthCm,
        headCircumferenceCm: newProfile.birthHeadCircumferenceCm,
        pediatricianVisit: true,
        notes: 'Birth measurement',
        loggedBy: newProfile.loggedBy,
      };
      rowsToUpsert.push(toBabyMeasurementRow(birthMeasurement, newProfile.name));
    }

    const result = await upsertEntries(rowsToUpsert);
    if (result.error) {
      return { error: result.error };
    }

    setProfiles((prev) => upsertById(prev, newProfile));
    setActiveProfileIdState(newId);
    if (birthMeasurement) {
      setBabyMeasurements((prev) => upsertById(prev, birthMeasurement!));
    }

    return { id: newId };
  };

  const updateProfile = async (
    id: string,
    updates: Partial<ChildProfile>
  ): Promise<{ error?: string }> => {
    const existing = profiles.find((p) => p.id === id);
    if (!existing) return { error: 'Profile not found.' };
    const updated: ChildProfile = { ...existing, ...updates };

    const rowsToUpsert: EntryRow[] = [toProfileRow(updated)];
    const updatedMeasurementsById = new Map<string, BabyMeasurement>();

    if (updated.type === 'baby') {
      const birthDateChanged =
        updates.dateOfEvent !== undefined && updates.dateOfEvent !== existing.dateOfEvent;
      const birthStatsChanged =
        'birthWeightKg' in updates ||
        'birthLengthCm' in updates ||
        'birthHeadCircumferenceCm' in updates;

      if (birthDateChanged || birthStatsChanged) {
        const profileMeasurements = babyMeasurements.filter((m) => m.profileId === id);
        const existingBirthRecord = profileMeasurements.find((m) => m.ageInMonths === 0);

        if (existingBirthRecord) {
          const syncedBirth: BabyMeasurement = {
            ...existingBirthRecord,
            date: updated.dateOfEvent,
            weightKg:
              'birthWeightKg' in updates ? updated.birthWeightKg : existingBirthRecord.weightKg,
            lengthCm:
              'birthLengthCm' in updates ? updated.birthLengthCm : existingBirthRecord.lengthCm,
            headCircumferenceCm:
              'birthHeadCircumferenceCm' in updates
                ? updated.birthHeadCircumferenceCm
                : existingBirthRecord.headCircumferenceCm,
          };
          updatedMeasurementsById.set(syncedBirth.id, syncedBirth);
          rowsToUpsert.push(toBabyMeasurementRow(syncedBirth, updated.name));
        } else if (
          updated.birthWeightKg !== undefined ||
          updated.birthLengthCm !== undefined ||
          updated.birthHeadCircumferenceCm !== undefined
        ) {
          const newBirthRecord: BabyMeasurement = {
            id: `bm-birth-${Date.now()}`,
            profileId: id,
            date: updated.dateOfEvent,
            ageInMonths: 0,
            ageInWeeks: 0,
            weightKg: updated.birthWeightKg,
            lengthCm: updated.birthLengthCm,
            headCircumferenceCm: updated.birthHeadCircumferenceCm,
            pediatricianVisit: true,
            notes: 'Birth measurement',
            loggedBy: updated.loggedBy,
          };
          updatedMeasurementsById.set(newBirthRecord.id, newBirthRecord);
          rowsToUpsert.push(toBabyMeasurementRow(newBirthRecord, updated.name));
        }

        if (birthDateChanged) {
          for (const m of profileMeasurements) {
            if (existingBirthRecord && m.id === existingBirthRecord.id) continue;
            const exact = computeExactAgeFromBirth(updated.dateOfEvent, m.date);
            if (!exact) continue;
            const recalculated: BabyMeasurement = {
              ...m,
              ageInDays: exact.totalDays,
              ageInMonths: exact.exactMonths,
              ageInWeeks: exact.exactWeeks,
            };
            updatedMeasurementsById.set(recalculated.id, recalculated);
            rowsToUpsert.push(toBabyMeasurementRow(recalculated, updated.name));
          }
        }
      }
    }

    const result = await upsertEntries(rowsToUpsert);
    if (result.error) {
      return { error: result.error };
    }

    // If the profile name changed, keep the "profile name" column consistent across all its entries
    if (updates.name !== undefined && updates.name.trim() !== existing.name.trim()) {
      void updateEntriesProfileName(id, updated.name);
      if (activeProfileId === id) {
        void upsertEntry(toSettingRow('active_profile', id, updated.name, updated.loggedBy));
      }
    }

    setProfiles((prev) => prev.map((p) => (p.id === id ? updated : p)));
    if (updatedMeasurementsById.size > 0) {
      setBabyMeasurements((prev) => {
        const next = prev.map((m) => updatedMeasurementsById.get(m.id) ?? m);
        for (const [mId, record] of updatedMeasurementsById.entries()) {
          if (!next.some((m) => m.id === mId)) {
            next.push(record);
          }
        }
        return next;
      });
    }

    return {};
  };

  const archiveProfile = async (id: string): Promise<{ error?: string }> => {
    const others = profiles.filter((p) => p.id !== id && !p.archived);
    if (others.length === 0) {
      return { error: 'This is the only profile. Add another profile before archiving this one.' };
    }
    const result = await updateProfile(id, { archived: true, archivedAt: new Date().toISOString() });
    if (result.error) return result;
    if (activeProfileId === id || activeProfile?.id === id) {
      setActiveProfileIdState(others[0].id);
      void upsertEntry(toSettingRow('active_profile', others[0].id, others[0].name ?? null));
    }
    return {};
  };

  const restoreProfile = (id: string): Promise<{ error?: string }> =>
    updateProfile(id, { archived: false, archivedAt: undefined });

  const deleteProfile = (id: string) => {
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);

    const nextActiveId = activeProfileId === id ? remaining[0]?.id || '' : activeProfileId;
    if (activeProfileId === id) {
      setActiveProfileIdState(nextActiveId);
    }

    // Clean up stored records associated with this profile
    setBabyMeasurements((prev) => prev.filter((m) => m.profileId !== id));
    setFetalMeasurements((prev) => prev.filter((m) => m.profileId !== id));
    setCompletedMilestones((prev) => prev.filter((m) => m.profileId !== id));
    setKickSessions((prev) => prev.filter((k) => k.profileId !== id));
    setLoveNotes((prev) => prev.filter((n) => n.profileId !== id));
    setBreastfeedingSessions((prev) => prev.filter((s) => s.profileId !== id));
    setMilkStashItems((prev) => prev.filter((item) => item.profileId !== id));
    setMedicineCourses((prev) => prev.filter((c) => c.profileId !== id));

    void deleteEntriesByProfileId(id).then(() => {
      if (activeProfileId === id) {
        const nextActiveName = remaining[0]?.name ?? null;
        return upsertEntry(toSettingRow('active_profile', nextActiveId, nextActiveName));
      }
      return undefined;
    });
  };

  const progressFetusToBaby = (params: {
    fetalProfileId: string;
    babyName: string;
    gender: Gender;
    birthDate: string;
    birthWeightKg?: number;
    birthLengthCm?: number;
    birthHeadCircumferenceCm?: number;
    notes?: string;
    loggedBy?: string;
    attachFetalHistory: boolean;
  }): string => {
    const fetus = profiles.find((p) => p.id === params.fetalProfileId);
    const newBabyId = `baby-${Date.now()}`;
    const loggerName = params.loggedBy?.trim() || fetus?.loggedBy || undefined;

    // Compute prenatal snapshot from fetal measurements & kicks
    const fMeasurements = fetalMeasurements.filter((m) => m.profileId === params.fetalProfileId);
    const fKicks = kickSessions.filter((k) => k.profileId === params.fetalProfileId);
    const lastScan = fMeasurements.length > 0 ? fMeasurements[fMeasurements.length - 1] : undefined;
    const totalKicksLogged = fKicks.reduce((acc, k) => acc + (k.kicksCount || 0), 0);

    const snapshot =
      params.attachFetalHistory && fetus
        ? {
            fetalProfileId: fetus.id,
            fetalName: fetus.name,
            dueDate: fetus.dateOfEvent,
            totalUltrasoundScans: fMeasurements.length,
            totalKickSessions: fKicks.length,
            totalKicksLogged,
            lastGestationalWeeks: lastScan?.gestationalWeeks,
            lastGestationalDays: lastScan?.gestationalDays,
            lastEfwGrams: lastScan?.efwGrams,
            scanLocation: lastScan?.scanLocation,
            notes: fetus.notes,
          }
        : undefined;

    const newBaby: ChildProfile = {
      id: newBabyId,
      name: params.babyName.trim(),
      type: 'baby',
      gender: params.gender,
      dateOfEvent: params.birthDate,
      birthWeightKg: params.birthWeightKg,
      birthLengthCm: params.birthLengthCm,
      birthHeadCircumferenceCm: params.birthHeadCircumferenceCm,
      notes: params.notes?.trim() || undefined,
      loggedBy: loggerName,
      avatarColor: params.gender === 'girl' ? 'bg-rose-600' : 'bg-emerald-600',
      avatarIcon: 'Baby',
      attachedFetalProfileId: params.attachFetalHistory ? params.fetalProfileId : undefined,
      prenatalSnapshot: snapshot,
    };

    const rowsToUpsert: EntryRow[] = [
      toProfileRow(newBaby),
      toSettingRow('active_profile', newBabyId, newBaby.name, loggerName),
    ];

    const updatedFetus: ChildProfile | null =
      fetus && params.attachFetalHistory
        ? {
            ...fetus,
            attachedToBabyId: newBabyId,
            isArchivedFetus: true,
            graduatedAt: new Date().toISOString(),
          }
        : null;

    if (updatedFetus) {
      rowsToUpsert.push(toProfileRow(updatedFetus));
    }

    // Update profiles: add new baby, and if attached, update fetus with attachedToBabyId & isArchivedFetus
    setProfiles((prev) => {
      const updatedPrev = prev.map((p) => (updatedFetus && p.id === updatedFetus.id ? updatedFetus : p));
      return upsertById(updatedPrev, newBaby);
    });

    // Add baseline newborn measurement if values provided
    if (params.birthWeightKg || params.birthLengthCm || params.birthHeadCircumferenceCm) {
      const birthMeasurement: BabyMeasurement = {
        id: `bm-${Date.now()}`,
        profileId: newBabyId,
        date: params.birthDate,
        ageInMonths: 0,
        ageInWeeks: 0,
        weightKg: params.birthWeightKg,
        lengthCm: params.birthLengthCm,
        headCircumferenceCm: params.birthHeadCircumferenceCm,
        pediatricianVisit: true,
        notes: 'Birth checkup recorded upon delivery',
        loggedBy: loggerName,
      };
      setBabyMeasurements((prev) => upsertById(prev, birthMeasurement));
      rowsToUpsert.push(toBabyMeasurementRow(birthMeasurement, newBaby.name));
    }

    // Add welcome love note
    const welcomeNote: LoveNote = {
      id: `note-${Date.now()}`,
      profileId: newBabyId,
      date: params.birthDate,
      stageLabel: 'Birth Day 🎉',
      author: loggerName || 'Family',
      emoji: '🌟',
      content: `Welcome to the world, precious ${params.babyName.trim()}! You arrived safely on ${params.birthDate}, filling all our hearts with boundless love and joy.`,
    };
    setLoveNotes((prev) => upsertById(prev, welcomeNote, true));
    rowsToUpsert.push(toLoveNoteRow(welcomeNote, newBaby.name));

    // Set active profile to the newborn baby
    setActiveProfileIdState(newBabyId);
    void upsertEntries(rowsToUpsert);

    return newBabyId;
  };

  const getAttachedFetalProfile = (babyProfileId: string): ChildProfile | undefined => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return undefined;
    return profiles.find((p) => p.id === baby.attachedFetalProfileId);
  };

  const getAttachedFetalMeasurements = (babyProfileId: string): FetalMeasurement[] => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return [];
    return fetalMeasurements
      .filter((m) => m.profileId === baby.attachedFetalProfileId)
      .sort((a, b) => a.gestationalWeeks * 7 + a.gestationalDays - (b.gestationalWeeks * 7 + b.gestationalDays));
  };

  const getAttachedKickSessions = (babyProfileId: string): KickSession[] => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return [];
    return kickSessions.filter((k) => k.profileId === baby.attachedFetalProfileId);
  };

  const getAttachedFetalLoveNotes = (babyProfileId: string): LoveNote[] => {
    const baby = profiles.find((p) => p.id === babyProfileId);
    if (!baby?.attachedFetalProfileId) return [];
    return loveNotes.filter((n) => n.profileId === baby.attachedFetalProfileId);
  };

  const addBabyMeasurement = async (
    measurement: Omit<BabyMeasurement, 'id' | 'profileId'>
  ): Promise<{ error?: string }> => {
    const newM: BabyMeasurement = {
      ...measurement,
      id: `bm-${Date.now()}`,
      profileId: activeProfileId,
    };
    const result = await upsertEntry(
      toBabyMeasurementRow(newM, getProfileNameById(newM.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setBabyMeasurements((prev) => upsertById(prev, newM));
    return {};
  };

  const updateBabyMeasurement = async (
    id: string,
    updates: Partial<BabyMeasurement>
  ): Promise<{ error?: string }> => {
    const existing = babyMeasurements.find((m) => m.id === id);
    if (!existing) return { error: 'Measurement not found.' };
    const updated: BabyMeasurement = { ...existing, ...updates };
    const result = await upsertEntry(
      toBabyMeasurementRow(updated, getProfileNameById(updated.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setBabyMeasurements((prev) => prev.map((m) => (m.id === id ? updated : m)));
    return {};
  };

  const deleteBabyMeasurement = (id: string) => {
    setBabyMeasurements((prev) => prev.filter((m) => m.id !== id));
    void deleteEntryById(makeBabyMeasurementEntryId(id));
  };

  const addFetalMeasurement = async (
    measurement: Omit<FetalMeasurement, 'id' | 'profileId'>
  ): Promise<{ error?: string }> => {
    const newM: FetalMeasurement = {
      ...measurement,
      id: `fm-${Date.now()}`,
      profileId: activeProfileId,
    };
    const result = await upsertEntry(
      toFetalMeasurementRow(newM, getProfileNameById(newM.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setFetalMeasurements((prev) => upsertById(prev, newM));
    return {};
  };

  const updateFetalMeasurement = async (
    id: string,
    updates: Partial<FetalMeasurement>
  ): Promise<{ error?: string }> => {
    const existing = fetalMeasurements.find((m) => m.id === id);
    if (!existing) return { error: 'Measurement not found.' };
    const updated: FetalMeasurement = { ...existing, ...updates };
    const result = await upsertEntry(
      toFetalMeasurementRow(updated, getProfileNameById(updated.profileId) ?? activeProfile?.name)
    );
    if (result.error) return result;
    setFetalMeasurements((prev) => prev.map((m) => (m.id === id ? updated : m)));
    return {};
  };

  const deleteFetalMeasurement = (id: string) => {
    setFetalMeasurements((prev) => prev.filter((m) => m.id !== id));
    void deleteEntryById(makeFetalMeasurementEntryId(id));
  };

  const sameMilestone = (m: CompletedMilestone, profileId: string, milestoneId: string) =>
    m.profileId === profileId && m.milestoneId === milestoneId;

  /** Shows the change at once, saves it, and puts the old state back if the database refused it. */
  const saveMilestone = async (next: CompletedMilestone, previous?: CompletedMilestone): Promise<{ error?: string }> => {
    setCompletedMilestones((prev) => upsertMilestone(prev, next));
    const result = await upsertEntry(
      toMilestoneRow(next, getProfileNameById(next.profileId) ?? activeProfile?.name)
    );
    if (result.error) {
      setCompletedMilestones((prev) =>
        previous
          ? upsertMilestone(prev, previous)
          : prev.filter((m) => !sameMilestone(m, next.profileId, next.milestoneId))
      );
      return result;
    }
    return {};
  };

  const removeMilestone = async (profileId: string, milestoneId: string): Promise<{ error?: string }> => {
    const existing = completedMilestones.find((m) => sameMilestone(m, profileId, milestoneId));
    setCompletedMilestones((prev) => prev.filter((m) => !sameMilestone(m, profileId, milestoneId)));
    const result = await deleteEntryById(makeMilestoneEntryId(profileId, milestoneId));
    if (result.error) {
      if (existing) setCompletedMilestones((prev) => upsertMilestone(prev, existing));
      return result;
    }
    return {};
  };

  const toggleMilestone = async (
    milestoneId: string,
    notes?: string,
    photoUrl?: string,
    loggedBy?: string
  ): Promise<{ error?: string }> => {
    const exists = completedMilestones.find((m) => sameMilestone(m, activeProfileId, milestoneId));
    if (exists) return removeMilestone(activeProfileId, milestoneId);
    return saveMilestone({
      milestoneId,
      profileId: activeProfileId,
      dateAchieved: getLocalTodayDateStr(),
      notes,
      photoUrl,
      loggedBy: loggedBy?.trim() || undefined,
    });
  };

  const addCustomMilestone = async (milestone: {
    title: string;
    category: CompletedMilestone['customCategory'];
    dateAchieved: string;
    notes?: string;
    loggedBy?: string;
  }): Promise<{ error?: string }> =>
    saveMilestone({
      milestoneId: `custom-${Date.now()}`,
      profileId: activeProfileId,
      dateAchieved: milestone.dateAchieved,
      isCustom: true,
      customTitle: milestone.title,
      customCategory: milestone.category,
      notes: milestone.notes,
      loggedBy: milestone.loggedBy?.trim() || undefined,
    });

  const updateCompletedMilestone = async (
    milestoneId: string,
    updates: Partial<Pick<CompletedMilestone, 'dateAchieved' | 'notes' | 'loggedBy'>>
  ): Promise<{ error?: string }> => {
    const existing = completedMilestones.find((m) => sameMilestone(m, activeProfileId, milestoneId));
    if (!existing) return { error: 'This milestone is no longer ticked.' };
    const next: CompletedMilestone = { ...existing, ...updates };
    if (!next.dateAchieved) next.dateAchieved = existing.dateAchieved;
    next.notes = next.notes?.trim() || undefined;
    next.loggedBy = next.loggedBy?.trim() || undefined;
    return saveMilestone(next, existing);
  };

  const removeCompletedMilestone = (milestoneId: string) => removeMilestone(activeProfileId, milestoneId);

  const addKickSession = async (session: Omit<KickSession, 'id' | 'profileId'>): Promise<{ error?: string }> => {
    const newSession: KickSession = {
      ...session,
      id: `kick-${Date.now()}`,
      profileId: activeProfileId,
    };
    setKickSessions((prev) => upsertById(prev, newSession, true));
    const result = await upsertEntry(
      toKickSessionRow(newSession, getProfileNameById(activeProfileId) ?? activeProfile?.name)
    );
    if (result.error) {
      setKickSessions((prev) => prev.filter((k) => k.id !== newSession.id));
      return result;
    }
    return {};
  };

  const deleteKickSession = (id: string) => {
    setKickSessions((prev) => prev.filter((k) => k.id !== id));
    void deleteEntryById(makeKickSessionEntryId(id));
  };

  const addLoveNote = async (note: Omit<LoveNote, 'id' | 'profileId'>): Promise<{ error?: string }> => {
    const newNote: LoveNote = {
      ...note,
      id: `note-${Date.now()}`,
      profileId: activeProfileId,
    };
    setLoveNotes((prev) => upsertById(prev, newNote, true));
    const result = await upsertEntry(
      toLoveNoteRow(newNote, getProfileNameById(activeProfileId) ?? activeProfile?.name)
    );
    if (result.error) {
      setLoveNotes((prev) => prev.filter((n) => n.id !== newNote.id));
      return result;
    }
    return {};
  };

  const deleteLoveNote = (id: string) => {
    setLoveNotes((prev) => prev.filter((n) => n.id !== id));
    void deleteEntryById(makeLoveNoteEntryId(id));
  };

  const addBreastfeedingSession = async (
    session: Omit<BreastfeedingSession, 'id' | 'profileId'>
  ): Promise<{ session?: BreastfeedingSession; error?: string }> => {
    const targetProfileId = resolvedProfileId || activeProfileId;
    if (!targetProfileId) {
      return { error: 'Select or create a profile first before logging nursing sessions.' };
    }
    const nursingInput = sessionToNursingInput(session, targetProfileId);
    const result = await insertNursingRecord(nursingInput);
    if (result.error || !result.record) {
      return { error: result.error || 'Unable to save session to "nursing" table.' };
    }
    const createdRecord = result.record;
    setNursingRecords((prev) => {
      const exists = prev.some((r) => r.id === createdRecord.id);
      const next = exists
        ? prev.map((r) => (r.id === createdRecord.id ? createdRecord : r))
        : [createdRecord, ...prev];
      return next.sort((a, b) => {
        const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
        const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
        return bKey.localeCompare(aKey);
      });
    });
    return { session: nursingRecordToSession(createdRecord, targetProfileId) };
  };

  const updateBreastfeedingSession = async (
    id: string,
    updates: Partial<BreastfeedingSession>
  ): Promise<{ error?: string }> => {
    const nursingMatch = id.match(/^nursing-(\d+)$/);
    if (nursingMatch) {
      const dbId = Number(nursingMatch[1]);
      const result = await updateNursingRecord(dbId, sessionToNursingInput(updates));
      if (result.error) return { error: result.error };
      if (result.record) {
        const updated = result.record;
        setNursingRecords((prev) => prev.map((r) => (r.id === dbId ? updated : r)));
      }
      return {};
    }

    // Backward-compatible update for legacy rows still stored in `entries`
    const existing = breastfeedingSessions.find((s) => s.id === id);
    if (!existing) return { error: 'Session not found.' };
    const updated: BreastfeedingSession = { ...existing, ...updates, id };
    const result = await upsertEntry(
      toBreastfeedingSessionRow(
        updated,
        getProfileNameById(updated.profileId) ?? activeProfile?.name
      )
    );
    if (result.error) return { error: result.error };
    setBreastfeedingSessions((prev) => prev.map((s) => (s.id === id ? updated : s)));
    return {};
  };

  const deleteBreastfeedingSession = async (id: string): Promise<{ error?: string }> => {
    const nursingMatch = id.match(/^nursing-(\d+)$/);
    if (nursingMatch) {
      const dbId = Number(nursingMatch[1]);
      setNursingRecords((prev) => prev.filter((r) => r.id !== dbId));
      return deleteNursingRecord(dbId);
    }

    setBreastfeedingSessions((prev) => prev.filter((s) => s.id !== id));
    return deleteEntryById(makeBreastfeedingSessionEntryId(id));
  };

  const addMilkStashItem = async (
    item: Omit<MilkStashItem, 'id' | 'profileId'>
  ): Promise<{ item?: MilkStashItem; error?: string }> => {
    const targetProfileId = resolvedProfileId || activeProfileId;
    if (!targetProfileId) {
      return { error: 'Select or create a profile first before adding milk stash.' };
    }
    const newItem: MilkStashItem = {
      ...item,
      id: `stash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId: targetProfileId,
      createdAt: item.createdAt ?? new Date().toISOString(),
    };
    const result = await upsertEntry(
      toMilkStashItemRow(newItem, getProfileNameById(targetProfileId) ?? activeProfile?.name)
    );
    if (result.error) {
      return { error: result.error };
    }
    setMilkStashItems((prev) => upsertById(prev, newItem, true));
    return { item: newItem };
  };

  const updateMilkStashItem = async (
    id: string,
    updates: Partial<MilkStashItem>
  ): Promise<{ error?: string }> => {
    const existing = milkStashItems.find((item) => item.id === id);
    if (!existing) return { error: 'Stash item not found.' };
    const updated: MilkStashItem = { ...existing, ...updates, id };
    const result = await upsertEntry(
      toMilkStashItemRow(updated, getProfileNameById(updated.profileId) ?? activeProfile?.name)
    );
    if (result.error) return { error: result.error };
    setMilkStashItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
    return {};
  };

  const deleteMilkStashItem = async (id: string): Promise<{ error?: string }> => {
    setMilkStashItems((prev) => prev.filter((item) => item.id !== id));
    return deleteEntryById(makeMilkStashItemEntryId(id));
  };

  /** Adds a course, or replaces the one with the same id. */
  const saveMedicineCourse = async (
    course: Omit<MedicineCourse, 'id' | 'profileId'> & { id?: string }
  ): Promise<{ course?: MedicineCourse; error?: string }> => {
    const existing = course.id ? medicineCourses.find((c) => c.id === course.id) : undefined;
    const targetProfileId = existing?.profileId || resolvedProfileId || activeProfileId;
    if (!targetProfileId) return { error: 'Select or create a profile first.' };
    const next: MedicineCourse = {
      ...course,
      id: existing?.id ?? `course-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      profileId: targetProfileId,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    const result = await upsertEntry(
      toMedicineCourseRow(next, getProfileNameById(targetProfileId) ?? activeProfile?.name)
    );
    if (result.error) return { error: result.error };
    setMedicineCourses((prev) => upsertById(prev, next, true));
    return { course: next };
  };

  const deleteMedicineCourse = async (id: string): Promise<{ error?: string }> => {
    const result = await deleteEntryById(makeMedicineCourseEntryId(id));
    if (!result.error) setMedicineCourses((prev) => prev.filter((c) => c.id !== id));
    return result;
  };

  const updateCaregivers = (names: string[]) => {
    const next = normalizeCaregiverList(names);
    if (!next) return;
    setCaregivers(next);
    void upsertEntry(toSettingRow('caregivers', next));
  };

  const updateBreastfeedingSchedule = (updates: Partial<BreastfeedingScheduleSettings>) => {
    setBreastfeedingSchedule((prev) => {
      const next: BreastfeedingScheduleSettings = { ...prev, ...updates };
      void upsertEntry(toSettingRow('breastfeeding_schedule', next));
      return next;
    });
  };

  const updateMilkFreshnessConfig = (
    updates: Partial<Omit<MilkFreshnessConfig, 'rules'>> & {
      rules?: Partial<MilkFreshnessConfig['rules']>;
    }
  ) => {
    setMilkFreshnessConfig((prev) => {
      const next: MilkFreshnessConfig = {
        calculationMode: updates.calculationMode ?? prev.calculationMode,
        rules: {
          ...prev.rules,
          ...(updates.rules ?? {}),
        },
        roomIsWarm: updates.roomIsWarm ?? prev.roomIsWarm,
      };
      void upsertEntry(toSettingRow('breastfeeding_freshness', next));
      return next;
    });
  };

  const resetMilkFreshnessConfig = () => {
    const defaults = mergeMilkFreshnessConfig(null);
    setMilkFreshnessConfig(defaults);
    void upsertEntry(toSettingRow('breastfeeding_freshness', defaults));
  };



  const refreshCareTables = useCallback(async () => {
    setIsCareTablesLoading(true);
    const since = historyRequestedRef.current;
    try {
      const [
        loadedGrowth,
        loadedRoutine,
        loadedNotes,
        loadedNursing,
        loadedSongs,
        loadedAlarms,
        loadedMilkFormula,
      ] = await Promise.all([
        fetchGrowthRecords(),
        fetchRoutineRecords(since),
        fetchNoteRecords(),
        fetchNursingRecords(since),
        fetchSongRecords(),
        fetchAlarmRecords(),
        fetchMilkFormulaRecords(),
      ]);
      // A wider history request may have started meanwhile; its answer must not be replaced.
      const current = since === historyRequestedRef.current;
      if (loadedGrowth !== null) setGrowthRecords(loadedGrowth);
      if (loadedRoutine !== null && current) setRoutineRecords(loadedRoutine);
      if (loadedNotes !== null) setNoteRecords(loadedNotes);
      if (loadedNursing !== null && current) setNursingRecords(loadedNursing);
      if (loadedSongs !== null) setSongRecords(loadedSongs);
      if (loadedAlarms !== null) setAlarmRecords(loadedAlarms);
      if (loadedMilkFormula !== null) setMilkFormulaRecords(loadedMilkFormula);
      // A wider request may have started meanwhile: only report what this one loaded.
      if (current) {
        if (loadedRoutine !== null && loadedNursing !== null) setMainTablesLoadedFrom(since ?? 'all');
        else setMainTablesFailedFrom({ from: since ?? 'all' });
      }
    } finally {
      setIsCareTablesLoading(false);
    }
  }, []);

  const loadOlderHistory = useCallback(
    (target: string | 'all') => {
      const current = historyRequestedRef.current;
      if (isHistoryCovered(current, target)) return;
      const next = target === 'all' ? null : target;
      historyRequestedRef.current = next;
      setHistoryRequestedFrom(next);
      void refreshCareTables();
    },
    [refreshCareTables]
  );

  // The wider request counts as loaded once every busy table has answered it. If one of
  // them failed, go back to what is loaded so screens stop waiting and can ask again.
  useEffect(() => {
    const key = historyRequestedFrom ?? 'all';
    const answers = [mainTablesLoadedFrom, sleep.loadedFrom, activities.loadedFrom, meals.loadedFrom];
    const covers = (loaded: string | undefined) => loaded !== undefined && (loaded === 'all' || (key !== 'all' && loaded <= key));
    if (answers.every(covers)) {
      setHistoryLoadedFrom(historyRequestedFrom);
      return;
    }
    const failures = [mainTablesFailedFrom, sleep.failedFrom, activities.failedFrom, meals.failedFrom];
    const fresh = failures.filter(
      (f): f is { from: string } => !!f && f.from === key && !handledHistoryFailures.current.has(f)
    );
    if (fresh.length > 0 && historyLoadedFrom !== historyRequestedFrom) {
      fresh.forEach((f) => handledHistoryFailures.current.add(f));
      historyRequestedRef.current = historyLoadedFrom;
      setHistoryRequestedFrom(historyLoadedFrom);
    }
  }, [
    historyRequestedFrom,
    historyLoadedFrom,
    mainTablesLoadedFrom,
    mainTablesFailedFrom,
    sleep.loadedFrom,
    sleep.failedFrom,
    activities.loadedFrom,
    activities.failedFrom,
    meals.loadedFrom,
    meals.failedFrom,
  ]);

  const refreshAllData = useCallback(async () => {
    setIsEntriesLoading(true);
    const refreshEntriesPromise = (async () => {
      try {
        const rows = await fetchAllEntries();
        if (rows === null) return;

        const loadedProfiles: ChildProfile[] = [];
        const loadedBabyMeasurements: BabyMeasurement[] = [];
        const loadedFetalMeasurements: FetalMeasurement[] = [];
        const loadedMilestones: CompletedMilestone[] = [];
        const loadedKicks: KickSession[] = [];
        const loadedLoveNotes: LoveNote[] = [];
        const loadedBreastfeedingSessions: BreastfeedingSession[] = [];
        const loadedMilkStashItems: MilkStashItem[] = [];
        const loadedMedicineCourses: MedicineCourse[] = [];
        let loadedUnits: UnitSystem | null = null;
        let loadedFormulaSettings: FormulaSettings | null = null;
        let loadedBreastfeedingSchedule: BreastfeedingScheduleSettings | null = null;
        let loadedMilkFreshnessConfig: MilkFreshnessConfig | null = null;
        let loadedActiveProfileId: string | null = null;

        for (const row of rows) {
          switch (row.entry_type) {
            case 'profile':
              if (row.payload) loadedProfiles.push(row.payload as ChildProfile);
              break;
            case 'baby_measurement':
              if (row.payload) loadedBabyMeasurements.push(row.payload as BabyMeasurement);
              break;
            case 'fetal_measurement':
              if (row.payload) loadedFetalMeasurements.push(row.payload as FetalMeasurement);
              break;
            case 'completed_milestone':
              if (row.payload) loadedMilestones.push(row.payload as CompletedMilestone);
              break;
            case 'kick_session':
              if (row.payload) loadedKicks.push(row.payload as KickSession);
              break;
            case 'love_note':
              if (row.payload) loadedLoveNotes.push(row.payload as LoveNote);
              break;
            case 'breastfeeding_session':
              if (row.payload) loadedBreastfeedingSessions.push(row.payload as BreastfeedingSession);
              break;
            case 'milk_stash_item':
              if (row.payload) loadedMilkStashItems.push(row.payload as MilkStashItem);
              break;
            case 'medicine_course':
              if (row.payload) loadedMedicineCourses.push(row.payload as MedicineCourse);
              break;
            case 'setting': {
              const setting = row.payload as SettingPayload | undefined;
              if (!setting) break;
              if (setting.key === 'units' && (setting.value === 'metric' || setting.value === 'imperial')) {
                loadedUnits = setting.value;
              } else if (setting.key === 'formula_settings' && setting.value && typeof setting.value === 'object') {
                loadedFormulaSettings = setting.value as FormulaSettings;
              } else if (setting.key === 'caregivers') {
                const list = normalizeCaregiverList(setting.value);
                if (list) setCaregivers(list);
              } else if (
                setting.key === 'breastfeeding_schedule' &&
                setting.value &&
                typeof setting.value === 'object'
              ) {
                loadedBreastfeedingSchedule = {
                  ...APP_CONFIG.breastfeeding.defaultSchedule,
                  ...(setting.value as Partial<BreastfeedingScheduleSettings>),
                };
              } else if (
                setting.key === 'breastfeeding_freshness' &&
                setting.value &&
                typeof setting.value === 'object'
              ) {
                loadedMilkFreshnessConfig = mergeMilkFreshnessConfig(
                  setting.value as Partial<MilkFreshnessConfig>
                );
              } else if (setting.key === 'active_profile' && typeof setting.value === 'string') {
                loadedActiveProfileId = setting.value;
              }
              break;
            }
          }
        }

        setProfiles(loadedProfiles);
        setBabyMeasurements(loadedBabyMeasurements);
        setFetalMeasurements(loadedFetalMeasurements);
        setCompletedMilestones(loadedMilestones);
        setKickSessions(loadedKicks.reverse());
        setLoveNotes(loadedLoveNotes.reverse());
        setBreastfeedingSessions(loadedBreastfeedingSessions.reverse());
        setMilkStashItems(loadedMilkStashItems.reverse());
        setMedicineCourses(loadedMedicineCourses.reverse());

        if (loadedUnits && !hasLocalUnitPrefRef.current) setUnitSystemState(loadedUnits);
        if (loadedFormulaSettings) setFormulaSettings(loadedFormulaSettings);
        if (loadedBreastfeedingSchedule) setBreastfeedingSchedule(loadedBreastfeedingSchedule);
        if (loadedMilkFreshnessConfig) setMilkFreshnessConfig(loadedMilkFreshnessConfig);

        setActiveProfileIdState((current) => {
          if (current && loadedProfiles.some((p) => p.id === current)) return current;
          if (loadedActiveProfileId && loadedProfiles.some((p) => p.id === loadedActiveProfileId)) {
            return loadedActiveProfileId;
          }
          return loadedProfiles[0]?.id || '';
        });
      } finally {
        setIsEntriesLoading(false);
      }
    })();

    await Promise.all([refreshEntriesPromise, refreshCareTables()]);
  }, [refreshCareTables]);
  refreshAllDataRef.current = refreshAllData;

  // Keep synced data up to date when returning to the tab, focusing the window, or reconnecting online
  const lastAutoSyncRef = useRef<number>(Date.now());
  useEffect(() => {
    const AUTO_SYNC_THROTTLE_MS = APP_CONFIG.storage.autoSyncThrottleMs;
    const maybeSyncLatest = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastAutoSyncRef.current < AUTO_SYNC_THROTTLE_MS) return;
      lastAutoSyncRef.current = now;
      void refreshAllData();
    };

    window.addEventListener('focus', maybeSyncLatest);
    window.addEventListener('online', maybeSyncLatest);
    document.addEventListener('visibilitychange', maybeSyncLatest);
    return () => {
      window.removeEventListener('focus', maybeSyncLatest);
      window.removeEventListener('online', maybeSyncLatest);
      document.removeEventListener('visibilitychange', maybeSyncLatest);
    };
  }, [refreshAllData]);

  const addGrowthRecord = async (
    input: NewGrowthRecordInput
  ): Promise<{ record: GrowthRecord | null; error?: string }> => {
    const resolvedInput: NewGrowthRecordInput = {
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    };
    const result = await insertGrowthRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setGrowthRecords((prev) => {
        const exists = prev.some((r) => r.id === created.id);
        const next = exists ? prev.map((r) => (r.id === created.id ? created : r)) : [created, ...prev];
        return next.sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
    }
    return result;
  };

  const addGrowthRecordsBulk = async (
    inputs: NewGrowthRecordInput[]
  ): Promise<{ records: GrowthRecord[]; error?: string }> => {
    const resolvedInputs: NewGrowthRecordInput[] = inputs.map((input) => ({
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    }));
    const result = await insertGrowthRecordsBulk(resolvedInputs);
    if (result.records.length > 0) {
      setGrowthRecords((prev) => {
        const byId = new Map<number, GrowthRecord>();
        for (const r of prev) byId.set(r.id, r);
        for (const r of result.records) byId.set(r.id, r);
        return Array.from(byId.values()).sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
      void refreshCareTables();
    }
    return result;
  };

  const editGrowthRecord = async (
    id: number,
    updates: NewGrowthRecordInput
  ): Promise<{ record: GrowthRecord | null; error?: string }> => {
    const result = await updateGrowthRecord(id, updates);
    const sortGrowth = (list: GrowthRecord[]) =>
      [...list].sort((a, b) => {
        const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
        const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
        return bKey.localeCompare(aKey);
      });

    if (result.record) {
      const updated = result.record;
      setGrowthRecords((prev) => sortGrowth(prev.map((r) => (r.id === id ? updated : r))));
    } else if (!result.error) {
      setGrowthRecords((prev) =>
        sortGrowth(
          prev.map((r) =>
            r.id === id
              ? {
                  ...r,
                  profile_id: 'profile_id' in updates ? (updates.profile_id ?? null) : r.profile_id,
                  date: 'date' in updates ? (updates.date ?? null) : r.date,
                  time: 'time' in updates ? (updates.time ?? null) : r.time,
                  daily_weight: 'daily_weight' in updates ? (updates.daily_weight ?? null) : r.daily_weight,
                  raw_weight: 'raw_weight' in updates ? (updates.raw_weight ?? null) : r.raw_weight,
                  clothes_weight: 'clothes_weight' in updates ? (updates.clothes_weight ?? null) : r.clothes_weight,
                  daily_length: 'daily_length' in updates ? (updates.daily_length ?? null) : r.daily_length,
                  temperature: 'temperature' in updates ? (updates.temperature ?? null) : r.temperature,
                  remark: 'remark' in updates ? (updates.remark ?? null) : r.remark,
                  name: 'name' in updates ? (updates.name ?? null) : r.name,
                }
              : r
          )
        )
      );
    }
    return result;
  };

  const removeGrowthRecord = async (id: number): Promise<{ error?: string }> => {
    setGrowthRecords((prev) => prev.filter((r) => r.id !== id));
    return deleteGrowthRecord(id);
  };

  const addRoutineRecord = async (
    input: NewRoutineRecordInput
  ): Promise<{ record: RoutineRecord | null; error?: string }> => {
    const resolvedInput: NewRoutineRecordInput = {
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    };
    const result = await insertRoutineRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setRoutineRecords((prev) => {
        const exists = prev.some((r) => r.id === created.id);
        const next = exists ? prev.map((r) => (r.id === created.id ? created : r)) : [created, ...prev];
        return next.sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
    }
    return result;
  };

  const addRoutineRecordsBulk = async (
    inputs: NewRoutineRecordInput[]
  ): Promise<{ records: RoutineRecord[]; error?: string }> => {
    const resolvedInputs: NewRoutineRecordInput[] = inputs.map((input) => ({
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    }));
    const result = await insertRoutineRecordsBulk(resolvedInputs);
    if (result.records.length > 0) {
      setRoutineRecords((prev) => {
        const byId = new Map<number, RoutineRecord>();
        for (const r of prev) byId.set(r.id, r);
        for (const r of result.records) byId.set(r.id, r);
        return Array.from(byId.values()).sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
      void refreshCareTables();
    }
    return result;
  };

  const editRoutineRecord = async (
    id: number,
    updates: NewRoutineRecordInput
  ): Promise<{ record: RoutineRecord | null; error?: string }> => {
    const result = await updateRoutineRecord(id, updates);
    if (result.record) {
      const updated = result.record;
      setRoutineRecords((prev) => prev.map((r) => (r.id === id ? updated : r)));
    } else if (!result.error) {
      setRoutineRecords((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                profile_id: 'profile_id' in updates ? (updates.profile_id ?? null) : r.profile_id,
                date: 'date' in updates ? (updates.date ?? null) : r.date,
                time: 'time' in updates ? (updates.time ?? null) : r.time,
                emb_mL: 'emb_mL' in updates ? (updates.emb_mL ?? null) : r.emb_mL,
                formula_mL:
                  'formula_mL' in updates ? (updates.formula_mL ?? null) : r.formula_mL,
                diaper: 'diaper' in updates ? (updates.diaper ?? null) : r.diaper,
                'diaper load':
                  'diaper load' in updates ? (updates['diaper load'] ?? null) : r['diaper load'],
                stool: 'stool' in updates ? (updates.stool ?? null) : r.stool,
                name: 'name' in updates ? (updates.name ?? null) : r.name,
                remark: 'remark' in updates ? (updates.remark ?? null) : r.remark,
                feed_duration_min:
                  'feed_duration_min' in updates
                    ? (updates.feed_duration_min ?? null)
                    : r.feed_duration_min,
                feeding_method:
                  'feeding_method' in updates
                    ? (updates.feeding_method ?? null)
                    : r.feeding_method,
              }
            : r
        )
      );
    }
    return result;
  };

  const removeRoutineRecord = async (id: number): Promise<{ error?: string }> => {
    setRoutineRecords((prev) => prev.filter((r) => r.id !== id));
    return deleteRoutineRecord(id);
  };

  const addNoteRecord = async (
    input: NewNoteRecordInput
  ): Promise<{ record: NoteRecord | null; error?: string }> => {
    const resolvedInput: NewNoteRecordInput = {
      ...input,
      profile_id:
        input.profile_id !== undefined
          ? input.profile_id
          : activeProfile
            ? getProfileNumericId(activeProfile.id)
            : null,
    };
    const result = await insertNoteRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setNoteRecords((prev) => {
        const exists = prev.some((n) => n.id === created.id);
        const next = exists ? prev.map((n) => (n.id === created.id ? created : n)) : [created, ...prev];
        return next.sort((a, b) => b.created_at.localeCompare(a.created_at));
      });
    }
    return result;
  };

  const editNoteRecord = async (
    id: number,
    updates: NewNoteRecordInput
  ): Promise<{ record: NoteRecord | null; error?: string }> => {
    const result = await updateNoteRecord(id, updates);
    if (result.record) {
      const updated = result.record;
      setNoteRecords((prev) => prev.map((n) => (n.id === id ? updated : n)));
    } else if (!result.error) {
      setNoteRecords((prev) =>
        prev.map((n) =>
          n.id === id
              ? {
                  ...n,
                  name: 'name' in updates ? (updates.name ?? null) : n.name,
                  notes: 'notes' in updates ? (updates.notes ?? null) : n.notes,
                  remark: 'remark' in updates ? (updates.remark ?? null) : n.remark,
                  profile_id: 'profile_id' in updates ? (updates.profile_id ?? null) : n.profile_id,
                }
            : n
        )
      );
    }
    return result;
  };

  const removeNoteRecord = async (id: number): Promise<{ error?: string }> => {
    setNoteRecords((prev) => prev.filter((n) => n.id !== id));
    return deleteNoteRecord(id);
  };

  const addSongRecord = async (
    input: NewSongRecordInput
  ): Promise<{ record: SongRecord | null; error?: string }> => {
    if (activeSongs.length >= APP_CONFIG.songs.maxSongs) {
      return {
        record: null,
        error: `You can store up to ${APP_CONFIG.songs.maxSongs} songs. Remove a song before adding another.`,
      };
    }
    const cleanName = (input.songName ?? '').trim();
    if (!cleanName) {
      return { record: null, error: 'Please enter a song name.' };
    }
    const parsedUrl = parseSongUrl(input.songURL);
    if (!parsedUrl.isValid) {
      return { record: null, error: parsedUrl.error || 'Please enter a valid song URL.' };
    }

    const resolvedVolume =
      input.volume !== undefined && input.volume !== null && Number.isFinite(Number(input.volume))
        ? Math.max(0, Math.min(100, Math.round(Number(input.volume))))
        : APP_CONFIG.songs.defaultPlayerSettings.volume;

    const resolvedInput: NewSongRecordInput = {
      ...input,
      songName: cleanName,
      songURL: parsedUrl.normalizedUrl,
      name: (input.name ?? '').trim() || APP_CONFIG.songs.defaultLoggedBy,
      volume: resolvedVolume,
      profile_id:
        input.profile_id !== undefined
          ? input.profile_id
          : activeProfile
            ? getProfileNumericId(activeProfile.id)
            : null,
    };

    const result = await insertSongRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setSongRecords((prev) => {
        const exists = prev.some((s) => s.id === created.id);
        const next = exists
          ? prev.map((s) => (s.id === created.id ? created : s))
          : [...prev, created];
        return next.sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
      if (songPlayerSettings.selectedSongId === null) {
        updateSongPlayerSettings({
          selectedSongId: created.id,
          ...(created.volume !== null && created.volume !== undefined
            ? { volume: created.volume }
            : {}),
        });
      }
    }
    return result;
  };

  const editSongRecord = async (
    id: number,
    updates: NewSongRecordInput
  ): Promise<{ record: SongRecord | null; error?: string }> => {
    const resolvedUpdates: NewSongRecordInput = { ...updates };
    if ('songName' in updates) {
      const cleanName = (updates.songName ?? '').trim();
      if (!cleanName) return { record: null, error: 'Song name cannot be empty.' };
      resolvedUpdates.songName = cleanName;
    }
    if ('songURL' in updates) {
      const parsedUrl = parseSongUrl(updates.songURL);
      if (!parsedUrl.isValid) {
        return { record: null, error: parsedUrl.error || 'Please enter a valid song URL.' };
      }
      resolvedUpdates.songURL = parsedUrl.normalizedUrl;
    }
    if ('volume' in updates) {
      resolvedUpdates.volume =
        updates.volume !== null && updates.volume !== undefined && Number.isFinite(Number(updates.volume))
          ? Math.max(0, Math.min(100, Math.round(Number(updates.volume))))
          : APP_CONFIG.songs.defaultPlayerSettings.volume;
    }

    const result = await updateSongRecord(id, resolvedUpdates);
    if (result.record) {
      const updated = result.record;
      setSongRecords((prev) => prev.map((s) => (s.id === id ? updated : s)));
    } else if (!result.error) {
      setSongRecords((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                name: 'name' in resolvedUpdates ? (resolvedUpdates.name ?? null) : s.name,
                songName:
                  'songName' in resolvedUpdates ? (resolvedUpdates.songName ?? null) : s.songName,
                songURL:
                  'songURL' in resolvedUpdates ? (resolvedUpdates.songURL ?? null) : s.songURL,
                remark:
                  'remark' in resolvedUpdates ? (resolvedUpdates.remark ?? null) : s.remark,
                volume:
                  'volume' in resolvedUpdates ? (resolvedUpdates.volume ?? null) : s.volume,
              }
            : s
        )
      );
    }
    return result;
  };

  const removeSongRecord = async (id: number): Promise<{ error?: string }> => {
    setSongRecords((prev) => prev.filter((s) => s.id !== id));
    if (songPlayerSettings.selectedSongId === id) {
      setIsSongPlaying(false);
      updateSongPlayerSettings({ selectedSongId: null });
    }
    return deleteSongRecord(id);
  };

  const addAlarmRecord = async (
    input: NewAlarmRecordInput
  ): Promise<{ record: AlarmRecord | null; error?: string }> => {
    const cleanTime = (input.alarm_time ?? '').trim();
    if (!cleanTime) {
      return { record: null, error: 'Please select an alarm time.' };
    }
    const cleanLabel = (input.alarm_label ?? '').trim();
    if (!cleanLabel) {
      return { record: null, error: 'Please enter an alarm label.' };
    }

    const resolvedInput: NewAlarmRecordInput = {
      ...input,
      alarm_time: cleanTime,
      alarm_label: cleanLabel,
      alarm_sound: (input.alarm_sound ?? '').trim() || alarmPreferences.defaultSound,
      alarmVolume:
        input.alarmVolume !== undefined && input.alarmVolume !== null && Number.isFinite(Number(input.alarmVolume))
          ? Math.max(0, Math.min(100, Math.round(Number(input.alarmVolume))))
          : (alarmPreferences.defaultVolumePct ?? APP_CONFIG.alarms.defaultVolume),
      status: (input.status ?? '').trim() || APP_CONFIG.alarms.defaultStatus,
      alarm_date: input.alarm_date !== undefined ? input.alarm_date : null,
      repeat_rule: (input.repeat_rule ?? '').trim() || APP_CONFIG.alarms.defaultRepeatRule,
      category: (input.category ?? '').trim() || APP_CONFIG.alarms.defaultCategory,
      snooze_minutes:
        input.snooze_minutes !== undefined && input.snooze_minutes !== null
          ? input.snooze_minutes
          : alarmPreferences.defaultSnoozeMinutes,
      last_triggered_at: input.last_triggered_at !== undefined ? input.last_triggered_at : null,
      name: (input.name ?? '').trim() || APP_CONFIG.alarms.defaultLoggedBy,
      profile_id:
        input.profile_id !== undefined
          ? input.profile_id
          : activeProfile
            ? getProfileNumericId(activeProfile.id)
            : null,
    };

    const result = await insertAlarmRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setAlarmRecords((prev) => {
        const exists = prev.some((a) => a.id === created.id);
        const next = exists
          ? prev.map((a) => (a.id === created.id ? created : a))
          : [...prev, created];
        return next.sort((a, b) =>
          `${a.alarm_date ?? '9999-99-99'}T${a.alarm_time ?? '99:99'}`.localeCompare(
            `${b.alarm_date ?? '9999-99-99'}T${b.alarm_time ?? '99:99'}`
          )
        );
      });
    }
    return result;
  };

  const editAlarmRecord = async (
    id: number,
    updates: NewAlarmRecordInput
  ): Promise<{ record: AlarmRecord | null; error?: string }> => {
    const resolvedUpdates: NewAlarmRecordInput = { ...updates };
    if ('alarm_label' in updates) {
      const cleanLabel = (updates.alarm_label ?? '').trim();
      if (!cleanLabel) return { record: null, error: 'Alarm label cannot be empty.' };
      resolvedUpdates.alarm_label = cleanLabel;
    }

    const result = await updateAlarmRecord(id, resolvedUpdates);
    if (result.record) {
      const updated = result.record;
      setAlarmRecords((prev) =>
        prev
          .map((a) => (a.id === id ? updated : a))
          .sort((a, b) =>
            `${a.alarm_date ?? '9999-99-99'}T${a.alarm_time ?? '99:99'}`.localeCompare(
              `${b.alarm_date ?? '9999-99-99'}T${b.alarm_time ?? '99:99'}`
            )
          )
      );
    } else if (!result.error) {
      setAlarmRecords((prev) =>
        prev
          .map((a) =>
            a.id === id
              ? {
                  ...a,
                  name: 'name' in resolvedUpdates ? (resolvedUpdates.name ?? null) : a.name,
                  remark: 'remark' in resolvedUpdates ? (resolvedUpdates.remark ?? null) : a.remark,
                  alarm_time:
                    'alarm_time' in resolvedUpdates
                      ? (resolvedUpdates.alarm_time?.slice(0, 5) ?? null)
                      : a.alarm_time,
                  alarm_label:
                    'alarm_label' in resolvedUpdates
                      ? (resolvedUpdates.alarm_label ?? null)
                      : a.alarm_label,
                  alarm_sound:
                    'alarm_sound' in resolvedUpdates
                      ? (resolvedUpdates.alarm_sound ?? null)
                      : a.alarm_sound,
                  alarmVolume:
                    'alarmVolume' in resolvedUpdates
                      ? (resolvedUpdates.alarmVolume ?? null)
                      : a.alarmVolume,
                  status: 'status' in resolvedUpdates ? (resolvedUpdates.status ?? null) : a.status,
                  alarm_date:
                    'alarm_date' in resolvedUpdates
                      ? (resolvedUpdates.alarm_date ?? null)
                      : a.alarm_date,
                  repeat_rule:
                    'repeat_rule' in resolvedUpdates
                      ? (resolvedUpdates.repeat_rule ?? null)
                      : a.repeat_rule,
                  category:
                    'category' in resolvedUpdates ? (resolvedUpdates.category ?? null) : a.category,
                  snooze_minutes:
                    'snooze_minutes' in resolvedUpdates
                      ? (resolvedUpdates.snooze_minutes ?? null)
                      : a.snooze_minutes,
                  last_triggered_at:
                    'last_triggered_at' in resolvedUpdates
                      ? (resolvedUpdates.last_triggered_at ?? null)
                      : a.last_triggered_at,
                }
              : a
          )
          .sort((a, b) =>
            `${a.alarm_date ?? '9999-99-99'}T${a.alarm_time ?? '99:99'}`.localeCompare(
              `${b.alarm_date ?? '9999-99-99'}T${b.alarm_time ?? '99:99'}`
            )
          )
      );
    }
    return result;
  };

  const removeAlarmRecord = async (id: number): Promise<{ error?: string }> => {
    setAlarmRecords((prev) => prev.filter((a) => a.id !== id));
    return deleteAlarmRecord(id);
  };

  const cleanupExpiredAlarms = async (): Promise<{ removedCount: number; error?: string }> => {
    const nowMs = Date.now();
    const expiredIds = activeAlarms
      .filter((a) => isAlarmEligibleForAutoCleanup(a, alarmPreferences, nowMs))
      .map((a) => a.id);

    if (expiredIds.length === 0) return { removedCount: 0 };

    const idSet = new Set(expiredIds);
    setAlarmRecords((prev) => prev.filter((a) => !idSet.has(a.id)));
    const res = await deleteAlarmRecordsByIds(expiredIds);
    return { removedCount: expiredIds.length, error: res.error };
  };

  const saveAlarmPreferences = async (
    updates: Partial<AlarmPreferences>,
    loggedBy?: string
  ): Promise<{ savedToAppConfig: boolean; columnsMissing?: boolean; error?: string }> => {
    const next = sanitizeAlarmPreferences({ ...alarmPreferences, ...updates });
    setLocalAlarmPreferences(next);
    void upsertEntry(toSettingRow('alarm_preferences', next, activeProfile?.name, loggedBy));

    const res = await upsertAppConfigAlarmSettingsRecord(latestAlarmSettingsRow?.id ?? null, {
      name: (loggedBy ?? '').trim() || APP_CONFIG.alarms.defaultLoggedBy,
      profile_id: activeProfile ? getProfileNumericId(activeProfile.id) : null,
      remark: 'alarm_settings',
      default_alarm_sound: next.defaultSound,
      default_alarm_volume: next.defaultVolumePct,
      default_snooze_minutes: next.defaultSnoozeMinutes,
      quiet_hours_enabled: next.quietHoursEnabled,
      quiet_hours_start: next.quietHoursStart,
      quiet_hours_end: next.quietHoursEnd,
      quiet_hours_mode: next.quietHoursMode,
      auto_cleanup_enabled: next.autoCleanupEnabled,
      auto_cleanup_hours: next.autoCleanupHours,
    });

    if (res.columnsMissing) {
      setAppConfigAlarmColumnsMissing(true);
      return { savedToAppConfig: false, columnsMissing: true };
    }
    if (res.error) {
      return { savedToAppConfig: false, error: res.error };
    }
    if (res.record) {
      setAppConfigAlarmColumnsMissing(false);
      const saved = res.record;
      setMilkFormulaRecords((prev) => {
        const exists = prev.some((r) => r.id === saved.id);
        return exists
          ? prev.map((r) => (r.id === saved.id ? saved : r))
          : [...prev, saved];
      });
    }
    return { savedToAppConfig: true };
  };

  const resetAlarmPreferences = async (): Promise<{ error?: string }> => {
    const res = await saveAlarmPreferences(APP_CONFIG.alarms.defaultPreferences);
    return res.error ? { error: res.error } : {};
  };

  const saveMilkFormulaConfig = async (
    config: MilkFormulaConfig,
    loggedBy?: string
  ): Promise<{ error?: string; roundedForInt2?: boolean }> => {
    const cleanMin =
      Number.isFinite(config.minMlPerKg) && config.minMlPerKg > 0
        ? config.minMlPerKg
        : APP_CONFIG.feeding.defaultMilkFormula.minMlPerKg;
    const cleanMax =
      Number.isFinite(config.maxMlPerKg) && config.maxMlPerKg > 0
        ? config.maxMlPerKg
        : APP_CONFIG.feeding.defaultMilkFormula.maxMlPerKg;
    const cleanFeeds =
      Number.isFinite(config.feedsPerDay) && config.feedsPerDay > 0
        ? Math.min(24, config.feedsPerDay)
        : APP_CONFIG.feeding.defaultMilkFormula.feedsPerDay;
    const cleanTargetPct = Number.isFinite(config.targetRangePct)
      ? Math.min(100, Math.max(0, config.targetRangePct))
      : APP_CONFIG.feeding.defaultMilkFormula.targetRangePct;

    const payload: NewMilkFormulaTableRecordInput = {
      name: (loggedBy ?? '').trim() || APP_CONFIG.breastfeeding.defaultLoggedBy,
      profile_id: activeProfile ? getProfileNumericId(activeProfile.id) : null,
      remark: 'milk_formula_config',
      minMlPerKg: cleanMin,
      maxMlPerKg: cleanMax,
      feedsPerDay: cleanFeeds,
      targetRangePct: cleanTargetPct,
      waterMl: null,
      scoops: null,
      powderG: null,
      resultantMl: null,
      prepNote: buildFeedSizeNote(config),
      caloriesKcal: null,
    };

    if (latestFormulaConfigRow) {
      const result = await updateMilkFormulaRecord(latestFormulaConfigRow.id, payload);
      if (result.error) {
        return { error: result.error };
      }
      if (result.record) {
        const saved = result.record;
        setMilkFormulaRecords((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
      }
      return { roundedForInt2: result.roundedForInt2 };
    }

    const result = await insertMilkFormulaRecord(payload);
    if (result.error || !result.record) {
      return { error: result.error || 'Unable to save milk formula config.' };
    }
    const created = result.record;
    setMilkFormulaRecords((prev) => {
      const exists = prev.some((r) => r.id === created.id);
      const next = exists
        ? prev.map((r) => (r.id === created.id ? created : r))
        : [...prev, created];
      return next.sort((a, b) => a.created_at.localeCompare(b.created_at));
    });
    return { roundedForInt2: result.roundedForInt2 };
  };

  const resetMilkFormulaConfigToDefaults = async (): Promise<{ error?: string }> => {
    const idsToDelete = profileFormulaConfigRows.map((r) => r.id);
    if (idsToDelete.length === 0) return {};
    const res = await deleteMilkFormulaRecordsByIds(idsToDelete);
    if (res.error) return res;
    const idSet = new Set(idsToDelete);
    setMilkFormulaRecords((prev) => prev.filter((r) => !idSet.has(r.id)));
    return {};
  };

  const saveGrowthFormulaConfig = async (
    updates: Partial<GrowthFormulaConfig>,
    loggedBy?: string
  ): Promise<{ error?: string; columnsMissing?: boolean }> => {
    const next = sanitizeGrowthFormulaConfig({
      ...activeGrowthFormulaConfig,
      ...updates,
    });

    // If a dedicated `growth_formula_config` row exists, update it.
    // Else if the user already populated growth columns on an existing row (e.g. milk_formula_config),
    // update ONLY those 3 columns on that row so we preserve its remark & milk columns.
    // Otherwise insert a new dedicated `growth_formula_config` row.
    const targetRow = latestDedicatedGrowthConfigRow ?? latestAnyGrowthConfigRow;
    const preserveExistingRowMeta = Boolean(
      targetRow && targetRow.remark !== 'growth_formula_config'
    );

    const res = await upsertAppConfigGrowthFormulaRecord(
      targetRow?.id ?? null,
      {
        name: (loggedBy ?? '').trim() || APP_CONFIG.breastfeeding.defaultLoggedBy,
        profile_id: activeProfile ? getProfileNumericId(activeProfile.id) : null,
        growthSmooth: next.growthSmooth,
        growthDays: next.growthDays,
        velocityDays: next.velocityDays,
      },
      { preserveExistingRowMeta }
    );

    if (res.columnsMissing) {
      return {
        columnsMissing: true,
        error:
          'Columns growthSmooth, growthDays, or velocityDays were not found in public."appConfig".',
      };
    }
    if (res.error) {
      return { error: res.error };
    }
    if (res.record) {
      const saved = res.record;
      setMilkFormulaRecords((prev) => {
        const exists = prev.some((r) => r.id === saved.id);
        const updated = exists
          ? prev.map((r) => (r.id === saved.id ? saved : r))
          : [...prev, saved];
        return updated.sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
    }
    return {};
  };

  const resetGrowthFormulaConfigToDefaults = async (): Promise<{ error?: string }> => {
    const res = await saveGrowthFormulaConfig(DEFAULT_GROWTH_FORMULA_CONFIG);
    return res.error ? { error: res.error } : {};
  };

  const saveScoopPrepRows = async (
    rows: ScoopPrepRow[],
    loggedBy?: string
  ): Promise<{ error?: string; roundedForInt2?: boolean }> => {
    const validRows = rows.filter(
      (r) =>
        Number.isFinite(r.waterMl) &&
        r.waterMl > 0 &&
        Number.isFinite(r.scoops) &&
        r.scoops > 0 &&
        Number.isFinite(r.resultantMl) &&
        r.resultantMl > 0
    );
    if (validRows.length === 0) {
      return { error: 'Add at least one valid scoop preparation row (water, scoops, and resultant volume > 0).' };
    }

    const profileNumericId = activeProfile ? getProfileNumericId(activeProfile.id) : null;
    const author = (loggedBy ?? '').trim() || APP_CONFIG.breastfeeding.defaultLoggedBy;
    const inputs: NewMilkFormulaTableRecordInput[] = validRows.map((row) => ({
      name: author,
      profile_id: profileNumericId,
      remark: 'scoop_prep_row',
      minMlPerKg: null,
      maxMlPerKg: null,
      feedsPerDay: null,
      targetRangePct: null,
      waterMl: row.waterMl,
      scoops: row.scoops,
      powderG: Number.isFinite(row.powderG) ? row.powderG : 0,
      resultantMl: row.resultantMl,
      prepNote: row.note?.trim() || null,
      caloriesKcal: Number.isFinite(row.caloriesKcal) ? row.caloriesKcal : 0,
    }));

    const oldIds = profileScoopPrepRecords.map((r) => r.id);
    const insertRes = await insertMilkFormulaRecordsBulk(inputs);
    if (insertRes.error || insertRes.records.length === 0) {
      return { error: insertRes.error || 'Unable to save scoop preparation rows.' };
    }

    if (oldIds.length > 0) {
      const delRes = await deleteMilkFormulaRecordsByIds(oldIds);
      if (delRes.error) {
        console.warn('Inserted new scoop prep rows, but failed to clean up previous rows:', delRes.error);
      }
    }

    const oldIdSet = new Set(oldIds);
    setMilkFormulaRecords((prev) => {
      const remaining = prev.filter((r) => !oldIdSet.has(r.id));
      const byId = new Map<number, MilkFormulaTableRecord>();
      for (const r of remaining) byId.set(r.id, r);
      for (const r of insertRes.records) byId.set(r.id, r);
      return Array.from(byId.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
    });

    return { roundedForInt2: insertRes.roundedForInt2 };
  };

  const resetScoopPrepRowsToDefaults = async (): Promise<{ error?: string }> => {
    const idsToDelete = profileScoopPrepRecords.map((r) => r.id);
    if (idsToDelete.length === 0) return {};
    const res = await deleteMilkFormulaRecordsByIds(idsToDelete);
    if (res.error) return res;
    const idSet = new Set(idsToDelete);
    setMilkFormulaRecords((prev) => prev.filter((r) => !idSet.has(r.id)));
    return {};
  };

  const exportDataJSON = (): string => {
    const fullData = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      profiles,
      babyMeasurements,
      fetalMeasurements,
      completedMilestones,
      kickSessions,
      loveNotes,
      breastfeedingSessions: activeBreastfeedingSessions,
      nursingRecords,
      songRecords,
      milkFormulaRecords,
      songPlayerSettings,
      milkStashItems,
      medicineCourses,
      breastfeedingSchedule,
      milkFreshnessConfig,
      growthRecords,
      routineRecords,
      noteRecords,
      // Reminders are included so a backup holds everything; import leaves alarms untouched.
      alarmRecords,
      sleepRecords: sleep.records,
      activityRecords: activities.records,
      healthRecords: health.records,
      mealRecords: meals.records,
      immunisationRecords: immunisations.records,
      unitSystem,
    };
    return JSON.stringify(fullData, null, 2);
  };

  return (
    <AppContext.Provider
      value={{
        profiles: visibleProfiles,
        archivedProfiles,
        archiveProfile,
        restoreProfile,
        activeProfileId,
        activeProfile,
        setActiveProfileId,
        addProfile,
        updateProfile,
        deleteProfile,
        progressFetusToBaby,
        getAttachedFetalProfile,
        getAttachedFetalMeasurements,
        getAttachedKickSessions,
        getAttachedFetalLoveNotes,
        theme,
        themePreference,
        setThemePreference,
        setTheme,
        toggleTheme,
        systemOrTimeTheme,
        isThemeOverridden,
        unitSystem,
        setUnitSystem,
        displayZoom,
        updateDisplayZoom,
        resetDisplayZoom,
        autoRefresh,
        updateAutoRefresh,
        nextAutoRefreshAt,
        resetPreferencesToDefaults,
        formulaSettings,
        updateFormulaSettings,
        babyMeasurements,
        activeBabyMeasurements,
        addBabyMeasurement,
        updateBabyMeasurement,
        deleteBabyMeasurement,
        fetalMeasurements,
        activeFetalMeasurements,
        addFetalMeasurement,
        updateFetalMeasurement,
        deleteFetalMeasurement,
        completedMilestones,
        activeCompletedMilestones,
        toggleMilestone,
        addCustomMilestone,
        updateCompletedMilestone,
        removeCompletedMilestone,
        kickSessions,
        activeKickSessions,
        addKickSession,
        deleteKickSession,
        loveNotes,
        activeLoveNotes,
        addLoveNote,
        deleteLoveNote,
        breastfeedingSessions,
        activeBreastfeedingSessions,
        addBreastfeedingSession,
        updateBreastfeedingSession,
        deleteBreastfeedingSession,
        milkStashItems,
        activeMilkStashItems,
        addMilkStashItem,
        updateMilkStashItem,
        deleteMilkStashItem,
        medicineCourses,
        activeMedicineCourses,
        saveMedicineCourse,
        deleteMedicineCourse,
        caregivers,
        updateCaregivers,
        breastfeedingSchedule,
        updateBreastfeedingSchedule,
        milkFreshnessConfig,
        updateMilkFreshnessConfig,
        resetMilkFreshnessConfig,
        growthRecords,
        routineRecords,
        noteRecords,
        nursingRecords,
        songRecords,
        activeSongs,
        alarmRecords,
        activeAlarms,
        sleep,
        activities,
        health,
        meals,
        immunisations,
        milkFormulaRecords,
        activeMilkFormulaConfig,
        hasCustomMilkFormulaConfig,
        saveMilkFormulaConfig,
        resetMilkFormulaConfigToDefaults,
        activeScoopPrepRows,
        hasCustomScoopPrepRows,
        saveScoopPrepRows,
        resetScoopPrepRowsToDefaults,
        activeGrowthFormulaConfig,
        hasCustomGrowthFormulaConfig,
        saveGrowthFormulaConfig,
        resetGrowthFormulaConfigToDefaults,
        isCareTablesLoading,
        refreshCareTables,
        historyLoadedFrom,
        isOlderHistoryLoading: historyLoadedFrom !== historyRequestedFrom,
        loadOlderHistory,
        refreshAllData,
        addGrowthRecord,
        addGrowthRecordsBulk,
        editGrowthRecord,
        removeGrowthRecord,
        addRoutineRecord,
        addRoutineRecordsBulk,
        editRoutineRecord,
        removeRoutineRecord,
        addNoteRecord,
        editNoteRecord,
        removeNoteRecord,
        addSongRecord,
        editSongRecord,
        removeSongRecord,
        addAlarmRecord,
        editAlarmRecord,
        removeAlarmRecord,
        cleanupExpiredAlarms,
        alarmPreferences,
        alarmPreferencesSyncTarget,
        saveAlarmPreferences,
        resetAlarmPreferences,
        songPlayerSettings,
        updateSongPlayerSettings,
        resetSongPlayerSettings,
        currentSong,
        isSongPlaying,
        setIsSongPlaying,
        songPlayRequestTick,
        songPlayerStatus,
        setSongPlayerStatus,
        sleepTimerEndsAtMs,
        showSongEmbedPreview,
        setShowSongEmbedPreview,
        selectSong,
        togglePlayCurrentSong,
        stopSongPlayback,
        playNextSong,
        playPreviousSong,
        pauseSongForAlarm,
        resumeSongAfterAlarm,
        registerSongPlaybackController,
        isEntriesLoading,
        exportDataJSON,
        isCookieStorageEnabled: false,
        isEditUnlocked,
        unlockEditing,
        lockEditing,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
