import { sanitizeDayTimes } from '../lib/dayTimes';
import React, { useEffect, useCallback } from 'react';
import {
  ChildProfile,
  BabyMeasurement,
  FetalMeasurement,
  CompletedMilestone,
  KickSession,
  UnitSystem,
  LoveNote,
  FormulaSettings,
  GrowthRecord,
  RoutineRecord,
  NoteRecord,
  NursingRecord,
  SongRecord,
  SongPlayerSettings,
  AlarmPreferences,
  AlarmRecord,
  MilkFormulaTableRecord,
  BreastfeedingSession,
  MilkStashItem,
  MedicineCourse,
  BreastfeedingScheduleSettings,
  DayTimes,
  MilkFreshnessConfig,
  BrowserPreferencesCache,
} from '../types';
import { APP_CONFIG } from '../appConfig';
import {
  fetchGrowthRecords,
  subscribeToGrowth,
  fetchRoutineRecords,
  subscribeToRoutine,
  fetchNoteRecords,
  subscribeToNotes,
  fetchNursingRecords,
  subscribeToNursing,
  fetchSongRecords,
  subscribeToSongs,
  fetchAlarmRecords,
  subscribeToAlarms,
  fetchMilkFormulaRecords,
  subscribeToMilkFormula,
} from '../lib/careTablesStorage';
import {
  sanitizeAlarmPreferences,
} from '../utils/alarmTrigger';
import {
  type EntryRow,
  type SettingPayload,
  fetchAllEntries,
  subscribeToEntries,
  parseEntryId,
} from '../lib/entriesStorage';
import {
  mergeMilkFreshnessConfig,
  normalizeCaregiverList,
  mergeSharedSongPlayerSettings,
  sanitizeSongPlayerSettings,
  upsertById,
  upsertMilestone,
} from './appContextHelpers';

export interface UseEntriesSyncInput {
  hasLocalUnitPrefRef: React.RefObject<boolean>;
  historyRequestedRef: React.RefObject<string | null>;
  initialBrowserPrefsRef: React.RefObject<{
        cache: Partial<BrowserPreferencesCache> | null;
        hasExplicitUnitSystem: boolean;
    } | null>;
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
  setIsCareTablesLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setIsEntriesLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setKickSessions: React.Dispatch<React.SetStateAction<KickSession[]>>;
  setLocalAlarmPreferences: React.Dispatch<React.SetStateAction<AlarmPreferences>>;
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
  /** True once the song settings were changed on this device since the app opened. */
  songSettingsChangedRef: React.RefObject<boolean>;
  songDetachedRef: React.RefObject<boolean>;
  storedSongSettingsRef: React.RefObject<SongPlayerSettings | null>;
  setSongPlayerSettingsState: React.Dispatch<React.SetStateAction<SongPlayerSettings>>;
  setSongRecords: React.Dispatch<React.SetStateAction<SongRecord[]>>;
  setUnitSystemState: React.Dispatch<React.SetStateAction<UnitSystem>>;
}

/** Loads the entries table at start and applies live changes from other devices. Moved out of AppProvider with the code unchanged; AppProvider calls this hook at the same place. */
export function useEntriesSync({
  hasLocalUnitPrefRef,
  historyRequestedRef,
  initialBrowserPrefsRef,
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
  setIsCareTablesLoading,
  setIsEntriesLoading,
  setKickSessions,
  setLocalAlarmPreferences,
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
  songSettingsChangedRef,
  songDetachedRef,
  storedSongSettingsRef,
  setSongPlayerSettingsState,
  setSongRecords,
  setUnitSystemState,
}: UseEntriesSyncInput) {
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
          // Another device saved: only speed and mute are taken over, never its song or loop.
          const remote = sanitizeSongPlayerSettings(setting.value as Partial<SongPlayerSettings>);
          storedSongSettingsRef.current = remote;
          setSongPlayerSettingsState((prev) => mergeSharedSongPlayerSettings(prev, remote));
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
              } else if (
                setting.key === 'song_player_settings' &&
                setting.value &&
                typeof setting.value === 'object'
              ) {
                // The song and loop start from the database copy, once, when the app opens. A song
                // already playing or a change made while this loaded is kept.
                const remote = sanitizeSongPlayerSettings(
                  setting.value as Partial<SongPlayerSettings>
                );
                if (!songSettingsChangedRef.current) {
                  storedSongSettingsRef.current = remote;
                  setSongPlayerSettingsState((prev) =>
                    songDetachedRef.current ? mergeSharedSongPlayerSettings(prev, remote) : remote
                  );
                } else if (!storedSongSettingsRef.current) {
                  storedSongSettingsRef.current = remote;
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

  return {
  };
}
