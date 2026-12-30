import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { APP_CONFIG } from '../../appConfig';
import type {
  BabyMeasurement,
  ChildProfile,
  FetalMeasurement,
  GrowthRecord,
  RoutineRecord,
} from '../../types';
import { calculateGestationalAge } from '../../data/fetalStandards';
import {
  computeExactAgeFromBirth,
  formatAdaptiveAgeFromDays,
  getLocalTodayDateStr,
} from '../../utils/ageCalculator';
import {
  doesRecordMatchProfile,
  getGrowthRecordDate,
  getRoutineCareDay,
} from '../../utils/careInterpreter';
import { UnitConverter } from '../../data/growthStandards';
import { findNextLiveAlarm, isAlarmLive } from '../../utils/alarmTrigger';
import { HistoryLogsView } from './HistoryLogsView';
import { SongListSettingsTab } from './SongListSettingsTab';
import { AlarmsSettingsTab } from './AlarmsSettingsTab';
import { DeleteProfileModal } from '../modals/DeleteProfileModal';
import { GraduateFetalModal } from '../modals/GraduateFetalModal';
import { AttachedPrenatalHistoryModal } from '../modals/AttachedPrenatalHistoryModal';
import { shiftYmd } from '../../utils/dayLabel';
import { toLocalYmd } from '../../utils/nursingInsights';
import { careToday, nightRangeText, startOfWeek } from '../../lib/dayTimes';
import { APP_VERSION_LABEL } from '../../utils/appVersion';
import { EditAuthModal } from '../modals/EditAuthModal';
import { exportProfileBackupZip } from '../../utils/profileBackupExport';
import { BackupImportModal } from '../modals/BackupImportModal';
import {
  AlarmClock,
  ChevronLeft,
  ChevronRight,
  FileText,
  History,
  ListChecks,
  Music2,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';

/** `home` is the Settings landing list; the others are its pages (ids kept for saved links). */
import { SETTINGS_PAGE_LABELS, type SettingsSubTab } from './settingsPages';
import { scrollAppToTop } from '../../utils/appScroll';
export { SETTINGS_PAGE_LABELS, type SettingsSubTab };

interface SettingsAndProfilesViewProps {
  subTab: SettingsSubTab;
  setSubTab: (tab: SettingsSubTab) => void;
  onOpenProfileModal: () => void;
  onOpenEditProfileModal: (profile: ChildProfile) => void;
  onOpenFormulaModal: () => void;
  onOpenExportModal: (tab?: 'report' | 'backup') => void;
  onNavigateTab: (tab: string) => void;
  isPasswordProtected?: boolean;
  onLockPortal?: () => void;
  /** Email of the signed-in person; null when email sign-in is off or the site password was used. */
  signedInEmail?: string | null;
  onSignOut?: () => void;
  // HistoryLogsView callbacks
  onOpenLogModal: () => void;
  onEditBabyMeasurement?: (measurement: BabyMeasurement) => void;
  onEditFetalMeasurement?: (measurement: FetalMeasurement) => void;
  onEditRoutineRecord?: (record: RoutineRecord) => void;
  onEditGrowthRecord?: (record: GrowthRecord) => void;
}
import {
  DAY_MS,
  type ReportRange,
  cardCls,
  formatAgo,
} from './settings/settingsViewShared';
import { SettingsDisplayPage } from './settings/SettingsDisplayPage';
import { SettingsChecksPage } from './settings/SettingsChecksPage';
import { SettingsPrivacyPage } from './settings/SettingsPrivacyPage';
import { SettingsReportsPage } from './settings/SettingsReportsPage';
import { SettingsFamilyPage } from './settings/SettingsFamilyPage';

export const SettingsAndProfilesView: React.FC<SettingsAndProfilesViewProps> = ({
  subTab,
  setSubTab,
  onOpenProfileModal,
  onOpenEditProfileModal,
  onOpenFormulaModal,
  onOpenExportModal,
  onNavigateTab,
  isPasswordProtected = false,
  onLockPortal,
  signedInEmail = null,
  onSignOut,
  onOpenLogModal,
  onEditBabyMeasurement,
  onEditFetalMeasurement,
  onEditRoutineRecord,
  onEditGrowthRecord,
}) => {
  const {
    profiles,
    activeProfileId,
    activeProfile,
    setActiveProfileId,
    updateProfile,
    archivedProfiles,
    restoreProfile,
    historyLoadedFrom,
    unitSystem,
    setUnitSystem,
    displayZoom,
    updateDisplayZoom,
    autoRefresh,
    isSongPlaying,
    currentSong,
    updateAutoRefresh,
    nextAutoRefreshAt,
    resetPreferencesToDefaults,
    formulaSettings,
    themePreference,
    setThemePreference,
    systemOrTimeTheme,
    isThemeOverridden,
    isEntriesLoading,
    isCareTablesLoading,
    refreshAllData,
    isEditUnlocked,
    unlockEditing,
    lockEditing,
    growthRecords,
    routineRecords,
    nursingRecords,
    noteRecords,
    songRecords,
    alarmRecords,
    milkFormulaRecords,
    babyMeasurements,
    fetalMeasurements,
    completedMilestones,
    kickSessions,
    loveNotes,
    breastfeedingSessions,
    milkStashItems,
    medicineCourses,
    breastfeedingSchedule,
    dayTimes,
    milkFreshnessConfig,
    songPlayerSettings,
    alarmPreferences,
    activeSongs,
    activeAlarms,
    activeBabyMeasurements,
    activeCompletedMilestones,
    exportDataJSON,
    sleep,
    activities,
    health,
    meals,
    immunisations,
  } = useApp();

  const [openProfileId, setOpenProfileId] = useState<string | null>(activeProfileId ?? null);
  const [iconPickerProfileId, setIconPickerProfileId] = useState<string | null>(null);
  const [savingIconProfileId, setSavingIconProfileId] = useState<string | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);
  const [profileToDelete, setProfileToDelete] = useState<ChildProfile | null>(null);
  const [showArchivedProfiles, setShowArchivedProfiles] = useState(false);
  const [restoringProfileId, setRestoringProfileId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [fetalProfileToGraduate, setFetalProfileToGraduate] = useState<ChildProfile | null>(null);
  const [babyProfileForHistory, setBabyProfileForHistory] = useState<ChildProfile | null>(null);
  const [isUnlockEditModalOpen, setIsUnlockEditModalOpen] = useState(false);
  const [exportingProfileId, setExportingProfileId] = useState<string | null>(null);
  const [exportedProfileId, setExportedProfileId] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [customRefreshDraft, setCustomRefreshDraft] = useState<string>(
    String(autoRefresh.intervalMinutes)
  );
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [reportRange, setReportRange] = useState<ReportRange>('last-visit');
  const [backupStatus, setBackupStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [, setNowTick] = useState(0);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const isRefreshing = isEntriesLoading || isCareTablesLoading;
  const wasRefreshingRef = useRef(isRefreshing);
  useEffect(() => {
    if (wasRefreshingRef.current && !isRefreshing) setLastSyncedAt(Date.now());
    wasRefreshingRef.current = isRefreshing;
  }, [isRefreshing]);

  // Keep "synced x min ago" and the next reminder fresh while Settings is open.
  useEffect(() => {
    const id = window.setInterval(() => setNowTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setCustomRefreshDraft(String(autoRefresh.intervalMinutes));
  }, [autoRefresh.intervalMinutes]);

  useEffect(() => {
    scrollAppToTop();
  }, [subTab]);

  // Exports hold the whole history. When only the recent months are loaded, the export
  // waits until the older records have arrived, then runs by itself.
  const [queuedExport, setQueuedExport] = useState<{ kind: 'zip'; profile: ChildProfile } | { kind: 'json' } | null>(null);
  const exportHistory = useHistoryNeed(queuedExport ? 'all' : null);
  const exportSawLoading = useRef(false);
  const requestProfileExport = (profile: ChildProfile) => {
    if (historyLoadedFrom === null) void handleExportProfileBackup(profile);
    else {
      exportSawLoading.current = false;
      setExportFeedback(null);
      setQueuedExport({ kind: 'zip', profile });
    }
  };
  const requestBackupDownload = () => {
    if (historyLoadedFrom === null) handleDownloadBackup();
    else {
      exportSawLoading.current = false;
      setBackupStatus({ ok: true, text: 'Loading older records first...' });
      setQueuedExport({ kind: 'json' });
    }
  };
  useEffect(() => {
    if (!queuedExport) return;
    if (exportHistory.ready) {
      const queued = queuedExport;
      setQueuedExport(null);
      if (queued.kind === 'zip') void handleExportProfileBackup(queued.profile);
      else handleDownloadBackup();
      return;
    }
    if (exportHistory.loading) exportSawLoading.current = true;
    else if (exportSawLoading.current) {
      // The older records did not arrive: do not export a partial history.
      const queued = queuedExport;
      setQueuedExport(null);
      const text = 'Older records could not be loaded, so nothing was exported. Check the connection and try again.';
      if (queued.kind === 'zip') setExportFeedback({ type: 'error', message: text });
      else setBackupStatus({ ok: false, text });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queuedExport, exportHistory.ready, exportHistory.loading]);

  const handleExportProfileBackup = async (profile: ChildProfile) => {
    if (exportingProfileId) return;
    setExportingProfileId(profile.id);
    setExportFeedback(null);
    try {
      const result = await exportProfileBackupZip({
        profile,
        allProfiles: profiles,
        growthRecords,
        routineRecords,
        nursingRecords,
        noteRecords,
        songRecords,
        alarmRecords,
        milkFormulaRecords,
        babyMeasurements,
        fetalMeasurements,
        completedMilestones,
        kickSessions,
        loveNotes,
        breastfeedingSessions,
        milkStashItems,
        medicineCourses,
        breastfeedingSchedule,
        dayTimes,
        milkFreshnessConfig,
        formulaSettings,
        songPlayerSettings,
        alarmPreferences,
        unitSystem,
        sleepRecords: sleep.records,
        activityRecords: activities.records,
        healthRecords: health.records,
        mealRecords: meals.records,
        immunisationRecords: immunisations.records,
      });
      setExportedProfileId(profile.id);
      setExportFeedback({
        type: 'success',
        message: `Saved ${result.spreadsheetCount} spreadsheets (${result.totalRows} rows) in ${result.fileName}.`,
      });
      window.setTimeout(() => {
        setExportedProfileId((curr) => (curr === profile.id ? null : curr));
      }, 2800);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate backup ZIP.';
      setExportFeedback({ type: 'error', message: `Export failed for ${profile.name}: ${msg}` });
    } finally {
      setExportingProfileId(null);
    }
  };

  const commitCustomRefreshMinutes = () => {
    const parsed = Number(customRefreshDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setCustomRefreshDraft(String(autoRefresh.intervalMinutes));
      return;
    }
    const clamped = Math.max(
      APP_CONFIG.ui.autoRefresh.minMinutes,
      Math.min(APP_CONFIG.ui.autoRefresh.maxMinutes, Math.round(parsed))
    );
    updateAutoRefresh({ enabled: true, intervalMinutes: clamped });
    setCustomRefreshDraft(String(clamped));
  };

  const handleDownloadBackup = () => {
    const json = exportDataJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baelove_backup_${getLocalTodayDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupStatus({ ok: true, text: 'Backup downloaded.' });
  };

  const isAllPreferencesDefault =
    unitSystem === APP_CONFIG.ui.defaultUnitSystem &&
    themePreference === APP_CONFIG.ui.defaultThemePreference &&
    displayZoom.overallPct === APP_CONFIG.ui.zoom.defaultOverallPct &&
    displayZoom.wordPct === APP_CONFIG.ui.zoom.defaultWordPct &&
    displayZoom.figurePct === APP_CONFIG.ui.zoom.defaultFigurePct &&
    autoRefresh.enabled === APP_CONFIG.ui.autoRefresh.defaultEnabled &&
    autoRefresh.intervalMinutes === APP_CONFIG.ui.autoRefresh.defaultIntervalMinutes;

  const formattedNextRefreshTime = nextAutoRefreshAt
    ? new Date(nextAutoRefreshAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : null;

  const todayStr = getLocalTodayDateStr();
  const isPregnancyProfile = activeProfile?.type === 'fetal';
  const formulasSummary = isPregnancyProfile
    ? `${formulaSettings.fetalEfwFormula.toUpperCase()} EFW · ${formulaSettings.gestationalMethod} dating`
    : `${formulaSettings.growthStandard === 'sg' ? 'Singapore (HPB booklet)' : 'WHO 2006'} growth percentiles · daily feeding targets`;

  const getProfileAgeSummary = (p: ChildProfile): string => {
    if (p.type === 'baby') {
      const exact = computeExactAgeFromBirth(p.dateOfEvent, todayStr);
      const ageText = exact
        ? exact.totalDays >= 0
          ? formatAdaptiveAgeFromDays(exact.totalDays)
          : 'Not born yet'
        : 'Newborn';
      return `${ageText} · born ${p.dateOfEvent.slice(0, 10)}`;
    }
    const ga = calculateGestationalAge(p.dateOfEvent);
    return `Week ${ga.weeks}, day ${ga.days} · due ${p.dateOfEvent.slice(0, 10)}`;
  };

  const getProfileLine = (p: ChildProfile): string => {
    const gender = p.gender === 'undisclosed' ? 'Surprise' : p.gender;
    const kind = p.type === 'baby' ? gender.charAt(0).toUpperCase() + gender.slice(1) : 'Pregnancy';
    return `${kind} · ${getProfileAgeSummary(p)}`;
  };

  /* ---------- summaries for the home list ---------- */

  const weekFirstDay = toLocalYmd(startOfWeek(new Date(`${careToday(dayTimes)}T12:00`), dayTimes));

  const profileRoutine = useMemo(
    () => (activeProfile ? routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)) : routineRecords),
    [routineRecords, activeProfile]
  );
  const profileGrowth = useMemo(
    () => (activeProfile ? growthRecords.filter((g) => doesRecordMatchProfile(g, activeProfile)) : growthRecords),
    [growthRecords, activeProfile]
  );

  const logsThisWeek = useMemo(
    () =>
      profileRoutine.filter((r) => getRoutineCareDay(r) >= weekFirstDay).length +
      profileGrowth.filter((g) => getGrowthRecordDate(g) >= weekFirstDay).length,
    [profileRoutine, profileGrowth, weekFirstDay]
  );

  const liveAlarmCount = activeAlarms.filter((a) => isAlarmLive(a)).length;
  const nextAlarm = findNextLiveAlarm(activeAlarms);
  const nextAlarmText = nextAlarm
    ? `Next ${nextAlarm.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}${
        nextAlarm.at.toDateString() === new Date().toDateString() ? '' : ' tomorrow'
      } · ${nextAlarm.alarm.alarm_label?.trim() || 'Reminder'}`
    : activeAlarms.length > 0
      ? 'All reminders are off'
      : 'No reminders yet';

  const songText = currentSong
    ? `${currentSong.songName?.trim() || 'Untitled song'}${isSongPlaying ? ' · playing' : ''}`
    : activeSongs.length > 0
      ? 'Loop, speed and sleep timer'
      : 'Add a lullaby or white-noise link';

  const themeLabel =
    themePreference === 'auto' ? 'Auto theme' : themePreference === 'dark' ? 'Dark' : 'Light';
  const displaySummary = `Night ${nightRangeText(dayTimes)} · ${unitSystem === 'metric' ? 'kg, cm' : 'lb, in'} · ${themeLabel}`;

  /* ---------- visit summary numbers for Reports ---------- */

  const reportStats = useMemo(() => {
    if (!activeProfile || activeProfile.type !== 'baby') return null;
    const visits = activeBabyMeasurements
      .filter((m) => m.pediatricianVisit && m.date)
      .map((m) => m.date.slice(0, 10))
      .sort();
    const lastVisit = visits.length > 0 ? visits[visits.length - 1] : null;
    const birth = activeProfile.dateOfEvent.slice(0, 10);
    let from: string;
    if (reportRange === 'all') from = birth;
    else if (reportRange === '30d') {
      from = shiftYmd(todayStr, -29);
    } else from = lastVisit ?? birth;

    const weights: Array<{ date: string; kg: number }> = [];
    for (const g of profileGrowth) {
      if (g.daily_weight !== null && g.daily_weight > 0) weights.push({ date: getGrowthRecordDate(g), kg: g.daily_weight });
    }
    for (const m of activeBabyMeasurements) {
      if (m.weightKg && m.date) weights.push({ date: m.date.slice(0, 10), kg: m.weightKg });
    }
    weights.sort((a, b) => a.date.localeCompare(b.date));
    const latest = weights.length > 0 ? weights[weights.length - 1] : null;
    const before = [...weights].reverse().find((w) => w.date <= from) ?? weights.find((w) => w.date >= from) ?? null;
    const gainKg = latest && before && latest.date > before.date ? latest.kg - before.kg : null;

    const feeds = profileRoutine.filter(
      (r) => getRoutineCareDay(r) >= from && ((r.formula_mL ?? 0) > 0 || (r.emb_mL ?? 0) > 0)
    );
    const days = Math.max(
      1,
      Math.round((new Date(`${todayStr}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / DAY_MS) + 1
    );
    const milestones = activeCompletedMilestones.filter((m) => (m.dateAchieved || '').slice(0, 10) >= from).length;

    return {
      fromLabel:
        reportRange === 'last-visit'
          ? lastVisit
            ? `Since the visit on ${lastVisit}`
            : 'No checkup logged yet, so this covers everything since birth'
          : reportRange === '30d'
            ? `Last 30 days, from ${from}`
            : `Since birth on ${birth}`,
      weight: latest ? UnitConverter.formatWeight(latest.kg, unitSystem) : '—',
      gain:
        gainKg === null
          ? '—'
          : `${gainKg >= 0 ? '+' : '−'}${UnitConverter.formatWeight(Math.abs(gainKg), unitSystem)}`,
      feedsPerDay: feeds.length > 0 ? (feeds.length / days).toFixed(1) : '—',
      milestones: String(milestones),
    };
  }, [activeProfile, activeBabyMeasurements, activeCompletedMilestones, profileGrowth, profileRoutine, reportRange, todayStr, unitSystem]);

  /* ---------- page header ---------- */

  const isHome = subTab === 'home';
  const pageTitle = isHome ? 'Settings' : SETTINGS_PAGE_LABELS[subTab];
  const pageSub: Partial<Record<SettingsSubTab, string>> = {
    profiles: `${profiles.length} ${profiles.length === 1 ? 'profile' : 'profiles'}`,
    history: activeProfile?.name ?? '',
    clinical: activeProfile?.name ?? '',
    checks: activeProfile?.name ?? '',
    alarms: `${liveAlarmCount} on`,
    songs: `${activeSongs.length} of ${APP_CONFIG.songs.maxSongs} saved`,
  };

  const homeGroups: Array<{
    title: string;
    rows: Array<{
      id: Exclude<SettingsSubTab, 'home'>;
      icon: React.ComponentType<{ className?: string }>;
      tint: string;
      sub: string;
      pill?: string;
      pillCls?: string;
    }>;
  }> = [
    {
      title: 'Records',
      rows: [
        {
          id: 'history',
          icon: History,
          tint: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
          sub: 'Everything logged, day by day',
          pill: `${logsThisWeek} this week`,
        },
        {
          id: 'clinical',
          icon: FileText,
          tint: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
          sub: 'Visit summary · backup · formulas',
        },
        {
          id: 'checks',
          icon: ListChecks,
          tint: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300',
          sub: 'Logs that look like a slip, each with its fix',
        },
      ],
    },
    {
      title: 'Sound & reminders',
      rows: [
        {
          id: 'alarms',
          icon: AlarmClock,
          tint: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300',
          sub: nextAlarmText,
          pill: `${liveAlarmCount} on`,
          pillCls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300',
        },
        {
          id: 'songs',
          icon: Music2,
          tint: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
          sub: songText,
          pill: `${activeSongs.length} of ${APP_CONFIG.songs.maxSongs}`,
        },
      ],
    },
    {
      title: 'App',
      rows: [
        {
          id: 'preferences',
          icon: SlidersHorizontal,
          tint: 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200',
          sub: displaySummary,
        },
        {
          id: 'security',
          icon: ShieldCheck,
          tint: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
          sub: 'Who can change past records',
          pill: isEditUnlocked ? 'Unlocked' : 'Locked',
          pillCls: isEditUnlocked
            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
        },
      ],
    },
  ];

  const subtleBtn =
    'h-11 px-4 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-bold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5';
  const darkBtn =
    'h-11 px-4 rounded-2xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-bold hover:bg-stone-800 dark:hover:bg-white transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5';

  return (
    <>
      <div className="space-y-3.5 max-w-3xl mx-auto">
        {/* Header */}
        {isHome ? (
          <header className="flex items-baseline justify-between gap-2 px-0.5">
            <h1 className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">Settings</h1>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              {isRefreshing ? 'Syncing…' : `Synced ${formatAgo(lastSyncedAt)}`}
            </span>
          </header>
        ) : (
          <header className="space-y-1 px-0.5">
            <button
              type="button"
              onClick={() => setSubTab('home')}
              className="-ml-1 h-9 pr-2 inline-flex items-center gap-0.5 text-sm font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Settings</span>
            </button>
            <div className="flex items-baseline justify-between gap-2">
              <h1 className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">{pageTitle}</h1>
              {pageSub[subTab] && (
                <span className="text-xs text-stone-500 dark:text-stone-400 truncate">{pageSub[subTab]}</span>
              )}
            </div>
          </header>
        )}

        {/* ============================ HOME ============================ */}
        {isHome && (
          <>
            <section className="rounded-3xl bg-stone-900 dark:bg-stone-950 text-stone-50 border border-stone-900 dark:border-stone-800 p-4 space-y-3">
              {activeProfile ? (
                <div className="flex items-center gap-3">
                  <span className="w-12 h-12 rounded-2xl bg-amber-400 text-stone-900 flex items-center justify-center text-xl font-bold shrink-0">
                    {activeProfile.name.trim().charAt(0).toUpperCase() || '?'}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-300">Active profile</div>
                    <div className="text-xl font-black break-words">{activeProfile.name}</div>
                    <div className="text-xs text-stone-300 tabular-nums">{getProfileLine(activeProfile)}</div>
                  </div>
                </div>
              ) : (
                <div className="text-sm text-stone-200">
                  No profile yet. Add a baby or pregnancy to start logging.
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('profiles')}
                  className="flex-1 h-11 rounded-2xl bg-stone-50 text-stone-900 text-sm font-bold hover:bg-white cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Users className="w-4 h-4" />
                  <span>
                    Family · {profiles.length} {profiles.length === 1 ? 'profile' : 'profiles'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenProfileModal}
                  className="h-11 px-4 rounded-2xl border border-stone-600 text-stone-50 text-sm font-bold hover:bg-stone-800 cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add</span>
                </button>
              </div>
            </section>

            {homeGroups.map((group) => (
              <section key={group.title} className="space-y-1.5">
                <h2 className="px-1.5 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  {group.title}
                </h2>
                <div className={`${cardCls} overflow-hidden divide-y divide-stone-100 dark:divide-stone-800`}>
                  {group.rows.map((row) => {
                    const Icon = row.icon;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => setSubTab(row.id)}
                        className="w-full min-h-16 px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors cursor-pointer"
                      >
                        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${row.tint}`}>
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                            {SETTINGS_PAGE_LABELS[row.id]}
                          </span>
                          <span className="text-xs text-stone-500 dark:text-stone-400 break-words line-clamp-2">
                            {row.sub}
                          </span>
                        </span>
                        {row.pill && (
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums ${
                              row.pillCls ?? 'text-stone-500 dark:text-stone-400'
                            }`}
                          >
                            {row.pill}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}

            <button
              type="button"
              onClick={() => void refreshAllData()}
              disabled={isRefreshing}
              className="w-full h-12 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-sm font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950/70 disabled:opacity-70 transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Syncing…' : 'Sync now'}</span>
            </button>
            <p className="text-center text-xs text-stone-500 dark:text-stone-400">
              Data also syncs each time the app opens.
            </p>
            <p className="text-center text-xs text-stone-500 dark:text-stone-400">{APP_VERSION_LABEL}</p>
          </>
        )}

        {/* ============================ FAMILY ============================ */}
        <SettingsFamilyPage
          activeProfileId={activeProfileId}
          archivedProfiles={archivedProfiles}
          exportFeedback={exportFeedback}
          exportedProfileId={exportedProfileId}
          exportingProfileId={exportingProfileId}
          getProfileLine={getProfileLine}
          iconError={iconError}
          iconPickerProfileId={iconPickerProfileId}
          meals={meals}
          onOpenEditProfileModal={onOpenEditProfileModal}
          onOpenProfileModal={onOpenProfileModal}
          openProfileId={openProfileId}
          profiles={profiles}
          queuedExport={queuedExport}
          requestProfileExport={requestProfileExport}
          restoreError={restoreError}
          restoreProfile={restoreProfile}
          restoringProfileId={restoringProfileId}
          savingIconProfileId={savingIconProfileId}
          setActiveProfileId={setActiveProfileId}
          setBabyProfileForHistory={setBabyProfileForHistory}
          setExportFeedback={setExportFeedback}
          setFetalProfileToGraduate={setFetalProfileToGraduate}
          setIconError={setIconError}
          setIconPickerProfileId={setIconPickerProfileId}
          setOpenProfileId={setOpenProfileId}
          setProfileToDelete={setProfileToDelete}
          setRestoreError={setRestoreError}
          setRestoringProfileId={setRestoringProfileId}
          setSavingIconProfileId={setSavingIconProfileId}
          setShowArchivedProfiles={setShowArchivedProfiles}
          showArchivedProfiles={showArchivedProfiles}
          subTab={subTab}
          updateProfile={updateProfile}
        />

        {/* ============================ HISTORY ============================ */}
        {subTab === 'history' && (
          <HistoryLogsView
            onOpenLogModal={onOpenLogModal}
            onEditBabyMeasurement={onEditBabyMeasurement}
            onEditFetalMeasurement={onEditFetalMeasurement}
            onEditRoutineRecord={onEditRoutineRecord}
            onEditGrowthRecord={onEditGrowthRecord}
            onNavigateTab={onNavigateTab}
            onOpenEditProfileModal={activeProfile ? () => onOpenEditProfileModal(activeProfile) : undefined}
          />
        )}

        {/* ======================= REPORTS & BACKUP ======================= */}
        <SettingsReportsPage
          activeProfile={activeProfile}
          backupStatus={backupStatus}
          darkBtn={darkBtn}
          formulasSummary={formulasSummary}
          onOpenExportModal={onOpenExportModal}
          onOpenFormulaModal={onOpenFormulaModal}
          queuedExport={queuedExport}
          reportRange={reportRange}
          reportStats={reportStats}
          requestBackupDownload={requestBackupDownload}
          setIsImportOpen={setIsImportOpen}
          setReportRange={setReportRange}
          subTab={subTab}
          subtleBtn={subtleBtn}
        />

        {/* ============================ LULLABIES / REMINDERS ============================ */}
        {subTab === 'songs' && <SongListSettingsTab />}
        {subTab === 'alarms' && <AlarmsSettingsTab />}

        {/* ============================ PRIVACY & LOCK ============================ */}
        {subTab === 'checks' && <SettingsChecksPage onNavigateTab={onNavigateTab} />}

        <SettingsPrivacyPage
          darkBtn={darkBtn}
          isEditUnlocked={isEditUnlocked}
          isPasswordProtected={isPasswordProtected}
          lockEditing={lockEditing}
          onLockPortal={onLockPortal}
          onSignOut={onSignOut}
          setIsUnlockEditModalOpen={setIsUnlockEditModalOpen}
          signedInEmail={signedInEmail}
          subTab={subTab}
          subtleBtn={subtleBtn}
        />

        {/* ============================ DAY, UNITS & DISPLAY ============================ */}
        <SettingsDisplayPage
          autoRefresh={autoRefresh}
          commitCustomRefreshMinutes={commitCustomRefreshMinutes}
          customRefreshDraft={customRefreshDraft}
          dayTimes={dayTimes}
          displayZoom={displayZoom}
          formattedNextRefreshTime={formattedNextRefreshTime}
          isAdvancedOpen={isAdvancedOpen}
          isAllPreferencesDefault={isAllPreferencesDefault}
          isSongPlaying={isSongPlaying}
          isThemeOverridden={isThemeOverridden}
          resetPreferencesToDefaults={resetPreferencesToDefaults}
          setCustomRefreshDraft={setCustomRefreshDraft}
          setIsAdvancedOpen={setIsAdvancedOpen}
          setThemePreference={setThemePreference}
          setUnitSystem={setUnitSystem}
          subTab={subTab}
          subtleBtn={subtleBtn}
          systemOrTimeTheme={systemOrTimeTheme}
          themePreference={themePreference}
          unitSystem={unitSystem}
          updateAutoRefresh={updateAutoRefresh}
          updateDisplayZoom={updateDisplayZoom}
        />

      </div>

      {/* Unlock Editing Modal */}
      <EditAuthModal
        isOpen={isUnlockEditModalOpen}
        title="Unlock editing"
        description="Check the box below to unlock editing across Growth, Routine, History and Notes until you lock it again."
        onClose={() => setIsUnlockEditModalOpen(false)}
        onAuthenticated={() => {
          unlockEditing();
          setIsUnlockEditModalOpen(false);
        }}
      />

      {profileToDelete && (
        <DeleteProfileModal
          isOpen={!!profileToDelete}
          onClose={() => setProfileToDelete(null)}
          profileToDelete={profileToDelete}
        />
      )}

      {fetalProfileToGraduate && (
        <GraduateFetalModal
          isOpen={!!fetalProfileToGraduate}
          onClose={() => setFetalProfileToGraduate(null)}
          fetalProfile={fetalProfileToGraduate}
          onGraduated={() => {
            setFetalProfileToGraduate(null);
            onNavigateTab('dashboard');
          }}
        />
      )}

      {babyProfileForHistory && (
        <AttachedPrenatalHistoryModal
          isOpen={!!babyProfileForHistory}
          onClose={() => setBabyProfileForHistory(null)}
          babyProfile={babyProfileForHistory}
        />
      )}

      <BackupImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} />
    </>
  );
};
