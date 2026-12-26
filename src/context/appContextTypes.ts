import React from 'react';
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
  SongRecord,
  NewSongRecordInput,
  SongSaveResult,
  SongPlayerSettings,
  AlarmPreferences,
  AlarmRecord,
  NewAlarmRecordInput,
  MilkFormulaTableRecord,
  BreastfeedingSession,
  MilkStashItem,
  MedicineCourse,
  BreastfeedingScheduleSettings,
  DayTimes,
  MilkFreshnessConfig,
  DisplayZoomSettings,
  AutoRefreshSettings,
  GrowthFormulaConfig,
  SleepRecord,
  ActivityRecord,
  HealthRecord,
  MealRecord,
  ImmunisationRecord,
} from '../types';
import { type CareTableState } from '../hooks/useCareTable';
import { type MilkFormulaConfig, type ScoopPrepRow } from '../appConfig';

/** Everything the app context offers. Moved out of AppContext.tsx with the code unchanged. */

export interface AppContextType {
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
  /** When the day, night and week start (Settings, Day, units & display). */
  dayTimes: DayTimes;
  /** The time zone in use, for example 'Asia/Singapore' (Settings; the device's own on Automatic). */
  timeZone: string;
  updateDayTimes: (updates: Partial<DayTimes>) => void;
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

  addSongRecord: (input: NewSongRecordInput) => Promise<SongSaveResult>;
  editSongRecord: (
    id: number,
    updates: NewSongRecordInput
  ) => Promise<SongSaveResult>;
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
