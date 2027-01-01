import { sanitizeDayTimes } from '../lib/dayTimes';
import { receivePreferences } from '../lib/syncedPreferences';
import React, { useEffect, useCallback, useRef } from 'react';
import { isHistoryCovered } from '../lib/historyWindow';
import {
  ChildProfile,
  BabyMeasurement,
  FetalMeasurement,
  CompletedMilestone,
  KickSession,
  LoveNote,
  FormulaSettings,
  GrowthRecord,
  RoutineRecord,
  NoteRecord,
  NursingRecord,
  SongRecord,
  AlarmRecord,
  MilkFormulaTableRecord,
  BreastfeedingSession,
  MilkStashItem,
  MedicineCourse,
  BreastfeedingScheduleSettings,
  DayTimes,
  MilkFreshnessConfig,
} from '../types';
import { APP_CONFIG } from '../appConfig';
import { loadMainTables } from './loadMainTables';
import { getUnfinishedReads, RELOAD_TABLES_EVENT, startUnfinishedRetry } from '../lib/unfinishedReads';
import {
  type SettingPayload,
  fetchAllEntries,
} from '../lib/entriesStorage';
import {
  mergeMilkFreshnessConfig,
  normalizeCaregiverList,
} from './appContextHelpers';

export interface UseDataRefreshInput {
  activities: import("../hooks/useCareTable").CareTableState<import("../types").ActivityRecord>;
  /** The first load of the entries table while it has not come in yet, otherwise null. */
  firstEntriesLoadRef: React.RefObject<(() => Promise<void>) | null>;
  handledHistoryFailures: React.RefObject<WeakSet<object>>;
  historyLoadedFrom: string | null;
  historyRequestedFrom: string | null;
  historyRequestedRef: React.RefObject<string | null>;
  mainTablesFailedFrom: {
        from: string;
    } | undefined;
  mainTablesLoadedFrom: string | undefined;
  meals: import("../hooks/useCareTable").CareTableState<import("../types").MealRecord>;
  refreshAllDataRef: React.RefObject<(() => Promise<void>) | null>;
  setActiveProfileIdState: React.Dispatch<React.SetStateAction<string>>;
  setAlarmRecords: React.Dispatch<React.SetStateAction<AlarmRecord[]>>;
  setBabyMeasurements: React.Dispatch<React.SetStateAction<BabyMeasurement[]>>;
  setDayTimes: React.Dispatch<React.SetStateAction<DayTimes>>;
  setBreastfeedingSchedule: React.Dispatch<React.SetStateAction<BreastfeedingScheduleSettings>>;
  setBreastfeedingSessions: React.Dispatch<React.SetStateAction<BreastfeedingSession[]>>;
  setCaregivers: React.Dispatch<React.SetStateAction<string[]>>;
  setCompletedMilestones: React.Dispatch<React.SetStateAction<CompletedMilestone[]>>;
  setFetalMeasurements: React.Dispatch<React.SetStateAction<FetalMeasurement[]>>;
  setFormulaSettings: React.Dispatch<React.SetStateAction<FormulaSettings>>;
  setGrowthRecords: React.Dispatch<React.SetStateAction<GrowthRecord[]>>;
  setHistoryLoadedFrom: React.Dispatch<React.SetStateAction<string | null>>;
  setHistoryRequestedFrom: React.Dispatch<React.SetStateAction<string | null>>;
  setIsCareTablesLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setIsEntriesLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setKickSessions: React.Dispatch<React.SetStateAction<KickSession[]>>;
  setLoveNotes: React.Dispatch<React.SetStateAction<LoveNote[]>>;
  setMainTablesFailedFrom: React.Dispatch<React.SetStateAction<{
        from: string;
    } | undefined>>;
  setMainTablesLoadedFrom: React.Dispatch<React.SetStateAction<string | undefined>>;
  setMedicineCourses: React.Dispatch<React.SetStateAction<MedicineCourse[]>>;
  setMilkFormulaRecords: React.Dispatch<React.SetStateAction<MilkFormulaTableRecord[]>>;
  setMilkFreshnessConfig: React.Dispatch<React.SetStateAction<MilkFreshnessConfig>>;
  setMilkStashItems: React.Dispatch<React.SetStateAction<MilkStashItem[]>>;
  setNoteRecords: React.Dispatch<React.SetStateAction<NoteRecord[]>>;
  setNursingRecords: React.Dispatch<React.SetStateAction<NursingRecord[]>>;
  setProfiles: React.Dispatch<React.SetStateAction<ChildProfile[]>>;
  setRoutineRecords: React.Dispatch<React.SetStateAction<RoutineRecord[]>>;
  setSongRecords: React.Dispatch<React.SetStateAction<SongRecord[]>>;
  sleep: import("../hooks/useCareTable").CareTableState<import("../types").SleepRecord>;
}

/** Reloading data: care tables, older history, the full refresh and the refresh on returning to the app. Moved out of AppProvider with the code unchanged; AppProvider calls this hook at the same place. */
export function useDataRefresh({
  activities,
  firstEntriesLoadRef,
  handledHistoryFailures,
  historyLoadedFrom,
  historyRequestedFrom,
  historyRequestedRef,
  mainTablesFailedFrom,
  mainTablesLoadedFrom,
  meals,
  refreshAllDataRef,
  setActiveProfileIdState,
  setAlarmRecords,
  setBabyMeasurements,
  setDayTimes,
  setBreastfeedingSchedule,
  setBreastfeedingSessions,
  setCaregivers,
  setCompletedMilestones,
  setFetalMeasurements,
  setFormulaSettings,
  setGrowthRecords,
  setHistoryLoadedFrom,
  setHistoryRequestedFrom,
  setIsCareTablesLoading,
  setIsEntriesLoading,
  setKickSessions,
  setLoveNotes,
  setMainTablesFailedFrom,
  setMainTablesLoadedFrom,
  setMedicineCourses,
  setMilkFormulaRecords,
  setMilkFreshnessConfig,
  setMilkStashItems,
  setNoteRecords,
  setNursingRecords,
  setProfiles,
  setRoutineRecords,
  setSongRecords,
  sleep,
}: UseDataRefreshInput) {
  const refreshCareTables = useCallback(async (only?: ReadonlySet<string>) => {
    setIsCareTablesLoading(true);
    try {
      await loadMainTables(
        {
          historyRequestedRef,
          setAlarmRecords,
          setGrowthRecords,
          setMainTablesFailedFrom,
          setMainTablesLoadedFrom,
          setMilkFormulaRecords,
          setNoteRecords,
          setNursingRecords,
          setRoutineRecords,
          setSongRecords,
        },
        only
      );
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

  const refreshEntries = useCallback(async () => {
    // The first load at start never came in: do that one, it also brings in the song settings.
    if (firstEntriesLoadRef.current) return firstEntriesLoadRef.current();
    setIsEntriesLoading(true);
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
            if (setting.key === 'formula_settings' && setting.value && typeof setting.value === 'object') {
              loadedFormulaSettings = setting.value as FormulaSettings;
            } else if (setting.key === 'day_times' && setting.value && typeof setting.value === 'object') {
              setDayTimes(sanitizeDayTimes(setting.value as Partial<DayTimes>));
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

      receivePreferences(rows);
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
  }, []);

  const refreshAllData = useCallback(async () => {
    window.dispatchEvent(new CustomEvent(RELOAD_TABLES_EVENT));
    await Promise.all([refreshEntries(), refreshCareTables()]);
  }, [refreshEntries, refreshCareTables]);
  refreshAllDataRef.current = refreshAllData;

  // Tables that did not come in (weak signal, app paused halfway) are asked again until they do.
  useEffect(
    () =>
      startUnfinishedRetry(async (tables) => {
        window.dispatchEvent(new CustomEvent(RELOAD_TABLES_EVENT, { detail: { tables } }));
        await Promise.all([
          tables.has(APP_CONFIG.storage.tables.entries) ? refreshEntries() : undefined,
          refreshCareTables(tables),
        ]);
      }),
    [refreshEntries, refreshCareTables]
  );

  // Keep synced data up to date when returning to the tab, focusing the window, or reconnecting online
  const lastAutoSyncRef = useRef<number>(Date.now());
  useEffect(() => {
    const AUTO_SYNC_THROTTLE_MS = APP_CONFIG.storage.autoSyncThrottleMs;
    const maybeSyncLatest = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      const wait = getUnfinishedReads().length > 0 ? APP_CONFIG.storage.reads.retryDelaysMs[0] : AUTO_SYNC_THROTTLE_MS;
      if (now - lastAutoSyncRef.current < wait) return;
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

  return {
    loadOlderHistory,
    refreshAllData,
    refreshCareTables,
  };
}
