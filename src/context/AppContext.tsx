import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { initialHistoryFrom } from '../lib/historyWindow';
import {
  ChildProfile,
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
  DisplayZoomSettings,
  AutoRefreshSettings,
  BrowserPreferencesCache,
  GrowthFormulaConfig,
} from '../types';
import { useCareTable } from '../hooks/useCareTable';
import { useWithoutResumed } from '../hooks/useResumedRecord';
import { OFFLINE_SYNCED_EVENT } from '../lib/offlineQueue';
import { useUnfinishedReads } from '../lib/unfinishedReads';
import { sleepTable, activitiesTable, healthTable, mealsTable, immunisationsTable } from '../lib/extraCareTables';
import { APP_CONFIG, type MilkFormulaConfig, type ScoopPrepRow } from '../appConfig';
import { isReloadUnsafe, isTypingInField } from '../utils/reloadGuard';
import { getJSONCookie } from '../utils/cookieUtils';
import { DEFAULT_FORMULA_SETTINGS } from '../data/formulaSources';
import { setActiveGrowthStandard } from '../data/growthStandards';
import { parseBreastfeedsCount, parseFeedSizeNote } from '../utils/feedSizeLimits';
import { doesRecordMatchProfile } from '../utils/careInterpreter';
import {
  DEFAULT_GROWTH_FORMULA_CONFIG,
  sanitizeGrowthFormulaConfig,
} from '../utils/growthSmoothing';
import {
  sanitizeAlarmPreferences,
} from '../utils/alarmTrigger';
import {
  upsertEntry,
  toSettingRow,
} from '../lib/entriesStorage';
import {
  mergeMilkFreshnessConfig,
  nursingRecordToSession,
  readCachedPreferencesFromBrowser,
  sanitizeAutoRefreshSettings,
  sanitizeSongPlayerSettings,
  sanitizeZoomSettings,
  songPlayerSettingsToStore,
  writeCachedPreferencesToBrowser,
} from './appContextHelpers';
import { type AppContextType } from './appContextTypes';
import { isNightAt, sanitizeDayTimes, setActiveDayTimes } from '../lib/dayTimes';
import { applyTimeZone, deviceTimeZone, refreshDeviceTimeZone } from '../lib/timeZone';
import { usePreferenceSync } from './usePreferenceSync';
import { useCareTableActions } from './useCareTableActions';
import { useDataRefresh } from './useDataRefresh';
import { useEntryActions } from './useEntryActions';
import { useSongPlayback } from './useSongPlayback';
import { useEntriesSync } from './useEntriesSync';

export function getSystemOrTimeTheme(): ThemeMode {
  return isNightAt(new Date()) ? 'dark' : 'light';
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialBrowserPrefsRef = useRef<{
    cache: Partial<BrowserPreferencesCache> | null;
  } | null>(null);
  if (initialBrowserPrefsRef.current === null) {
    initialBrowserPrefsRef.current = readCachedPreferencesFromBrowser();
  }

  const [profiles, setProfiles] = useState<ChildProfile[]>([]);
  const [activeProfileId, setActiveProfileIdState] = useState<string>('');

  // When the day, night and week start. Calculations outside components read them from
  // lib/dayTimes.ts, so set them during render, before anything below uses them.
  const [dayTimes, setDayTimes] = useState<DayTimes>(() =>
    sanitizeDayTimes(initialBrowserPrefsRef.current?.cache?.dayTimes)
  );
  setActiveDayTimes(dayTimes);

  // The time zone clock times are shown and typed in: the device's own, or the one picked in Settings.
  const [, setSeenDeviceZone] = useState(deviceTimeZone);
  const timeZone = applyTimeZone(dayTimes.timeZone);

  // Theme detection: day = light, night = dark (the family's own day and night, see dayTimes)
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
  const songSettingsChangedRef = useRef<boolean>(false);
  /** The song player settings as last seen in the database. */
  const storedSongSettingsRef = useRef<SongPlayerSettings | null>(null);
  /** True once a song has played since the app opened: the song and loop then stay on this device. */
  const songDetachedRef = useRef<boolean>(false);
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
  const firstEntriesLoadRef = useRef<(() => Promise<void>) | null>(null);
  const unfinishedReads = useUnfinishedReads();
  // Logs made offline were just sent: reload so temporary rows become the saved ones.
  useEffect(() => {
    const reload = () => void refreshAllDataRef.current?.();
    window.addEventListener(OFFLINE_SYNCED_EVENT, reload);
    return () => window.removeEventListener(OFFLINE_SYNCED_EVENT, reload);
  }, []);
  // Another time zone (picked in Settings, on another device, or after landing): records are shown in
  // the zone that was in use when they were read, so read them again.
  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== 'hidden') setSeenDeviceZone(refreshDeviceTimeZone());
    };
    window.addEventListener('focus', look);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.removeEventListener('focus', look);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  const readInZoneRef = useRef(timeZone);
  useEffect(() => {
    if (readInZoneRef.current === timeZone) return;
    readInZoneRef.current = timeZone;
    window.dispatchEvent(new CustomEvent(OFFLINE_SYNCED_EVENT));
  }, [timeZone]);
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
    syncTimeTheme();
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
  }, [dayTimes]);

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
          dayTimes,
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
      dayTimes,
    });
  }, [
    unitSystem,
    themePreference,
    displayZoom,
    autoRefresh,
    songPlayerSettings,
    localAlarmPreferences,
    dayTimes,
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

  usePreferenceSync({
    unitSystem,
    setUnitSystem: setUnitSystemState,
    themePreference,
    setThemePreference: setThemePreferenceState,
    displayZoom,
    setDisplayZoom: setDisplayZoomState,
    autoRefresh,
    setAutoRefresh: setAutoRefreshState,
  });

  const resetPreferencesToDefaults = useCallback(() => {
    const defaultUnits = APP_CONFIG.ui.defaultUnitSystem;
    const defaultThemePref = APP_CONFIG.ui.defaultThemePreference;
    const defaultZoom = sanitizeZoomSettings(null);
    const defaultAutoRefresh = sanitizeAutoRefreshSettings(null);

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
      dayTimes,
    });
  }, [songPlayerSettings, localAlarmPreferences, dayTimes]);

  // From the first play until the app is opened again, the song and loop belong to this device.
  useEffect(() => {
    if (isSongPlaying) songDetachedRef.current = true;
  }, [isSongPlaying]);

  const storeSongPlayerSettings = useCallback(
    (prev: SongPlayerSettings, next: SongPlayerSettings) => {
      const toStore = songPlayerSettingsToStore(
        prev,
        next,
        storedSongSettingsRef.current,
        songDetachedRef.current
      );
      if (!toStore) return;
      storedSongSettingsRef.current = toStore;
      void upsertEntry(toSettingRow('song_player_settings', toStore));
    },
    []
  );

  const updateSongPlayerSettings = useCallback((updates: Partial<SongPlayerSettings>) => {
    songSettingsChangedRef.current = true;
    setSongPlayerSettingsState((prev) => {
      const next = sanitizeSongPlayerSettings({ ...prev, ...updates });
      storeSongPlayerSettings(prev, next);
      return next;
    });
  }, []);

  const resetSongPlayerSettings = useCallback(() => {
    songSettingsChangedRef.current = true;
    setSongPlayerSettingsState((prev) => {
      const next = sanitizeSongPlayerSettings({
        ...APP_CONFIG.songs.defaultPlayerSettings,
        selectedSongId: prev.selectedSongId,
      });
      storeSongPlayerSettings(prev, next);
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

    const checkAndReload = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now < targetTimestamp) return;
      if (isReloadUnsafe(isSongPlayingRef.current)) {
        // Never hard-reload while a song is playing, a feed is being timed or a form is open; silently sync data instead
        if (now - lastSoftRefreshAt >= intervalMs) {
          lastSoftRefreshAt = now;
          void refreshAllDataRef.current?.();
        }
        targetTimestamp = now + APP_CONFIG.ui.autoRefresh.typingDeferMs;
        setNextAutoRefreshAt(targetTimestamp);
        return;
      }
      if (isTypingInField()) {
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

  const {
  } = useEntriesSync({
    firstEntriesLoadRef,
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
  });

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
  const sleep = useWithoutResumed('sleep', useCareTable(sleepTable, activeProfile, historyRequestedFrom), activeProfile?.id);
  const activities = useWithoutResumed('activities', useCareTable(activitiesTable, activeProfile, historyRequestedFrom), activeProfile?.id);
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

  const storedAlarmPreferences: AlarmPreferences = hasAppConfigAlarmRow && latestAlarmSettingsRow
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
  // Quiet hours can take their times from the night (Settings, Day, units & display).
  // Kept as one object until a value changes, so an open preferences form is not reset.
  const alarmPreferencesKey = JSON.stringify(
    dayTimes.quietHoursFollowNight
      ? { ...storedAlarmPreferences, quietHoursStart: dayTimes.nightStart, quietHoursEnd: dayTimes.dayStart }
      : storedAlarmPreferences
  );
  const alarmPreferences = useMemo(() => JSON.parse(alarmPreferencesKey) as AlarmPreferences, [alarmPreferencesKey]);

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
        // Minimum and maximum feed size, and whether breastfeeds count: JSON in the row's prepNote (src/utils/feedSizeLimits.ts).
        ...parseFeedSizeNote(latestFormulaConfigRow.prepNote),
        breastfeedsCountForNextFeed: parseBreastfeedsCount(latestFormulaConfigRow.prepNote),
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

  const {
    activeMedicineCourses,
    activeMilkStashItems,
    pauseSongForAlarm,
    playNextSong,
    playPreviousSong,
    resumeSongAfterAlarm,
    selectSong,
    stopSongPlayback,
    togglePlayCurrentSong,
  } = useSongPlayback({
    activeSongs,
    currentSong,
    isSongPlayingRef,
    medicineCourses,
    milkStashItems,
    resolvedProfileId,
    setIsSongPlaying,
    setSleepTimerEndsAtMs,
    setSongPlayRequestTick,
    setSongPlayerSettingsState,
    setSongPlayerStatus,
    songPausedByAlarmRef,
    songPlaybackControllerRef,
    songPlayerSettings,
    updateSongPlayerSettings,
  });

  const setUnitSystem = (system: UnitSystem) => {
    setUnitSystemState(system);
  };

  const updateFormulaSettings = (updates: Partial<FormulaSettings>) => {
    const nextSettings: FormulaSettings = { ...formulaSettings, ...updates };
    setFormulaSettings(nextSettings);
    void upsertEntry(toSettingRow('formula_settings', nextSettings));
  };

  const {
    addBabyMeasurement,
    addBreastfeedingSession,
    addCustomMilestone,
    addFetalMeasurement,
    addKickSession,
    addLoveNote,
    addMilkStashItem,
    addProfile,
    archiveProfile,
    deleteBabyMeasurement,
    deleteBreastfeedingSession,
    deleteFetalMeasurement,
    deleteKickSession,
    deleteLoveNote,
    deleteMedicineCourse,
    deleteMilkStashItem,
    deleteProfile,
    getAttachedFetalLoveNotes,
    getAttachedFetalMeasurements,
    getAttachedFetalProfile,
    getAttachedKickSessions,
    progressFetusToBaby,
    removeCompletedMilestone,
    resetMilkFreshnessConfig,
    restoreProfile,
    saveMedicineCourse,
    toggleMilestone,
    updateBabyMeasurement,
    updateBreastfeedingSchedule,
    updateBreastfeedingSession,
    updateCaregivers,
    updateCompletedMilestone,
    updateFetalMeasurement,
    updateMilkFreshnessConfig,
    updateMilkStashItem,
    updateProfile,
  } = useEntryActions({
    activeProfile,
    activeProfileId,
    babyMeasurements,
    breastfeedingSessions,
    completedMilestones,
    fetalMeasurements,
    getProfileNameById,
    kickSessions,
    loveNotes,
    medicineCourses,
    milkStashItems,
    profiles,
    resolvedProfileId,
    setActiveProfileIdState,
    setBabyMeasurements,
    setBreastfeedingSchedule,
    setBreastfeedingSessions,
    setCaregivers,
    setCompletedMilestones,
    setFetalMeasurements,
    setKickSessions,
    setLoveNotes,
    setMedicineCourses,
    setMilkFreshnessConfig,
    setMilkStashItems,
    setNursingRecords,
    setProfiles,
  });



  const {
    loadOlderHistory,
    refreshAllData,
    refreshCareTables,
  } = useDataRefresh({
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
  });

  const {
    addAlarmRecord,
    addGrowthRecord,
    addGrowthRecordsBulk,
    addNoteRecord,
    addRoutineRecord,
    addRoutineRecordsBulk,
    addSongRecord,
    cleanupExpiredAlarms,
    editAlarmRecord,
    editGrowthRecord,
    editNoteRecord,
    editRoutineRecord,
    editSongRecord,
    removeAlarmRecord,
    removeGrowthRecord,
    removeNoteRecord,
    removeRoutineRecord,
    removeSongRecord,
    resetAlarmPreferences,
    resetGrowthFormulaConfigToDefaults,
    resetMilkFormulaConfigToDefaults,
    resetScoopPrepRowsToDefaults,
    saveAlarmPreferences,
    saveGrowthFormulaConfig,
    saveMilkFormulaConfig,
    saveScoopPrepRows,
  } = useCareTableActions({
    activeAlarms,
    activeGrowthFormulaConfig,
    activeProfile,
    activeSongs,
    alarmPreferences,
    latestAlarmSettingsRow,
    latestAnyGrowthConfigRow,
    latestDedicatedGrowthConfigRow,
    latestFormulaConfigRow,
    profileFormulaConfigRows,
    profileScoopPrepRecords,
    refreshCareTables,
    setAlarmRecords,
    setAppConfigAlarmColumnsMissing,
    setGrowthRecords,
    setIsSongPlaying,
    setLocalAlarmPreferences,
    setMilkFormulaRecords,
    setNoteRecords,
    setRoutineRecords,
    setSongRecords,
    songPlayerSettings,
    updateSongPlayerSettings,
  });

  const updateDayTimes = (updates: Partial<DayTimes>) => {
    const next = sanitizeDayTimes({ ...dayTimes, ...updates });
    setDayTimes(next);
    void upsertEntry(toSettingRow('day_times', next));
    // Reminders sent to a closed phone read the quiet hours from their own row, so keep it in step.
    if (
      next.quietHoursFollowNight &&
      alarmPreferences.quietHoursEnabled &&
      (alarmPreferences.quietHoursStart !== next.nightStart ||
        alarmPreferences.quietHoursEnd !== next.dayStart ||
        !dayTimes.quietHoursFollowNight)
    ) {
      void saveAlarmPreferences({ quietHoursStart: next.nightStart, quietHoursEnd: next.dayStart });
    }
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
      dayTimes,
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
        dayTimes,
        timeZone,
        updateDayTimes,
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
        // Profiles not in yet is not the same as no profile: screens keep saying "loading".
        isEntriesLoading:
          isEntriesLoading || (profiles.length === 0 && unfinishedReads.includes(APP_CONFIG.storage.tables.entries)),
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
