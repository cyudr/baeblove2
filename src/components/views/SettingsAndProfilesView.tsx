import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import { formatDateWords } from '../../utils/formatDate';
import { CaregiversEditor } from '../common/CaregiversEditor';
import { FeedingStagePicker } from '../common/FeedingStagePicker';
import { resolveFeedingStage } from '../../lib/feedingStage';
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
  getRoutineRecordDate,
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
import { APP_VERSION_LABEL } from '../../utils/appVersion';
import { EditAuthModal } from '../modals/EditAuthModal';
import { exportProfileBackupZip } from '../../utils/profileBackupExport';
import { BackupImportModal } from '../modals/BackupImportModal';
import { AccountCard } from './settings/AccountCard';
import { AutoBackupCard } from './settings/AutoBackupCard';
import { isSignInRequired } from '../../lib/authSession';
import { ProfileIcon, ProfileIconPicker } from '../common/ProfileIcon';
import {
  AlarmClock,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  History,
  Loader2,
  Lock,
  Minus,
  Music2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Unlock,
  Upload,
  Users,
  Archive,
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

type ReportRange = 'last-visit' | '30d' | 'all';

const DAY_MS = 86_400_000;

/* ---------- small shared pieces ---------- */

const cardCls =
  'bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 transition-colors';

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-2xl"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={`h-10 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              on
                ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-white shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const { minPct, maxPct, stepPct } = APP_CONFIG.ui.zoom;
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => onChange(value - stepPct)}
        disabled={value <= minPct}
        aria-label={`Smaller ${label}`}
        className="w-11 h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Minus className="w-4 h-4" />
      </button>
      <input
        type="range"
        min={minPct}
        max={maxPct}
        step={stepPct}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="w-full accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
      />
      <button
        type="button"
        onClick={() => onChange(value + stepPct)}
        disabled={value >= maxPct}
        aria-label={`Larger ${label}`}
        className="w-11 h-11 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}

function formatAgo(ts: number | null): string {
  if (!ts) return 'on open';
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  return `${hrs} h ago`;
}

/* ---------- main view ---------- */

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
    resetDisplayZoom,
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

  const formatScheduleHour = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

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

  const weekAgoStr = useMemo(() => {
    return shiftYmd(todayStr, -6);
  }, [todayStr]);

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
      profileRoutine.filter((r) => getRoutineRecordDate(r) >= weekAgoStr).length +
      profileGrowth.filter((g) => getGrowthRecordDate(g) >= weekAgoStr).length,
    [profileRoutine, profileGrowth, weekAgoStr]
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
  const displaySummary = `${themeLabel} · ${unitSystem === 'metric' ? 'kg, cm' : 'lb, in'} · text ${displayZoom.overallPct}%`;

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
      (r) => getRoutineRecordDate(r) >= from && ((r.formula_mL ?? 0) > 0 || (r.emb_mL ?? 0) > 0)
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
    alarms: `${liveAlarmCount} on`,
    songs: `${activeSongs.length} of ${APP_CONFIG.songs.maxSongs} saved`,
    preferences: 'this device',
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
        {subTab === 'profiles' && (
          <div className="space-y-2.5">
            {exportFeedback && (
              <div
                className={`rounded-2xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
                  exportFeedback.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
                }`}
              >
                <span>{exportFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setExportFeedback(null)}
                  className="text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            <CaregiversEditor />

            {profiles.map((p) => {
              const isActive = p.id === activeProfileId;
              const isOpen = openProfileId === p.id;
              const isBabyProfile = p.type === 'baby';
              const actionCls =
                'h-11 px-3 rounded-xl border text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60';
              const plainAction = `${actionCls} border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-700`;
              return (
                <section
                  key={p.id}
                  className={`${cardCls} p-3.5 space-y-3 ${isActive ? 'border-emerald-300 dark:border-emerald-800' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenProfileId(isOpen ? null : p.id)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center gap-3 text-left cursor-pointer"
                  >
                    <ProfileIcon profile={p} className="w-11 h-11" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-base font-bold text-stone-900 dark:text-white break-words">{p.name}</span>
                        {isActive && (
                          <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            Active
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-stone-500 dark:text-stone-400 tabular-nums">{getProfileLine(p)}</span>
                      {p.attachedFetalProfileId && (
                        <span className="block text-xs text-amber-700 dark:text-amber-400 font-medium">
                          Pregnancy history attached
                        </span>
                      )}
                    </span>
                    <ChevronRight
                      className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <div className="grid grid-cols-2 gap-2">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => setActiveProfileId(p.id)}
                          className={`${actionCls} col-span-2 border-stone-900 dark:border-stone-100 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:bg-stone-800`}
                        >
                          <Check className="w-4 h-4" />
                          <span>Make active</span>
                        </button>
                      )}
                      <button type="button" onClick={() => onOpenEditProfileModal(p)} className={plainAction}>
                        <Pencil className="w-4 h-4" />
                        <span>Edit details</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIconError(null);
                          setIconPickerProfileId(iconPickerProfileId === p.id ? null : p.id);
                        }}
                        aria-expanded={iconPickerProfileId === p.id}
                        className={plainAction}
                      >
                        <ProfileIcon profile={p} className="w-6 h-6" />
                        <span>Change icon</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => requestProfileExport(p)}
                        disabled={exportingProfileId !== null || queuedExport !== null}
                        title={`Export all data for ${p.name} as spreadsheets in a ZIP`}
                        className={plainAction}
                      >
                        {exportingProfileId === p.id || (queuedExport?.kind === 'zip' && queuedExport.profile.id === p.id) ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : exportedProfileId === p.id ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>
                          {exportingProfileId === p.id ? 'Exporting…' : exportedProfileId === p.id ? 'Exported' : 'Export'}
                        </span>
                      </button>
                      {p.type === 'fetal' && (
                        <button type="button" onClick={() => setFetalProfileToGraduate(p)} className={plainAction}>
                          <Sparkles className="w-4 h-4" />
                          <span>Born! Move to baby</span>
                        </button>
                      )}
                      {isBabyProfile && p.attachedFetalProfileId && (
                        <button type="button" onClick={() => setBabyProfileForHistory(p)} className={plainAction}>
                          <History className="w-4 h-4" />
                          <span>In-womb history</span>
                        </button>
                      )}
                      {isBabyProfile && (() => {
                        const { stage, chosen } = resolveFeedingStage(
                          p,
                          meals.records.some((r) => String(r.profile_id) === String(p.id))
                        );
                        return (
                          <div className="col-span-2 space-y-1.5 pt-1">
                            <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                              Feeding stage
                            </div>
                            <FeedingStagePicker
                              stage={stage}
                              chosen={chosen}
                              onChange={(next) => void updateProfile(p.id, { feedingStage: next ?? undefined })}
                            />
                          </div>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => setProfileToDelete(p)}
                        className={`${actionCls} border-rose-200 dark:border-rose-900 bg-white dark:bg-stone-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40`}
                      >
                        <Archive className="w-4 h-4" />
                        <span>Archive</span>
                      </button>
                    </div>
                  )}

                  {isOpen && iconPickerProfileId === p.id && (
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/60 p-3 space-y-2">
                      <ProfileIconPicker
                        profile={p}
                        disabled={savingIconProfileId === p.id}
                        onSelect={async (avatarIcon) => {
                          setIconError(null);
                          setSavingIconProfileId(p.id);
                          try {
                            const res = await updateProfile(p.id, { avatarIcon });
                            if (res.error) setIconError(res.error);
                          } finally {
                            setSavingIconProfileId(null);
                          }
                        }}
                      />
                      {iconError && (
                        <p className="text-xs font-medium text-rose-700 dark:text-rose-400">{iconError}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => setIconPickerProfileId(null)}
                        className="w-full h-10 rounded-xl text-sm font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
            {archivedProfiles.length > 0 && (
              <section className={`${cardCls} p-3.5 space-y-2`}>
                <button
                  type="button"
                  onClick={() => setShowArchivedProfiles((v) => !v)}
                  aria-expanded={showArchivedProfiles}
                  className="w-full min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="text-sm font-bold text-stone-900 dark:text-white">
                    Archived profiles ({archivedProfiles.length})
                  </span>
                  <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    {showArchivedProfiles ? 'Hide' : 'Show'}
                  </span>
                </button>
                {showArchivedProfiles && (
                  <>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Hidden from the app. Their records are still saved.
                    </p>
                    {archivedProfiles.map((p) => (
                      <div key={p.id} className="flex items-center gap-3">
                        <ProfileIcon profile={p} className="w-9 h-9" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-stone-900 dark:text-white truncate">{p.name}</div>
                          {p.archivedAt && (
                            <div className="text-xs text-stone-500 dark:text-stone-400">
                              Archived {formatDateWords(p.archivedAt.slice(0, 10))}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={restoringProfileId === p.id}
                          onClick={async () => {
                            setRestoringProfileId(p.id);
                            const result = await restoreProfile(p.id);
                            setRestoringProfileId(null);
                            if (result.error) setRestoreError(result.error);
                            else setRestoreError(null);
                          }}
                          className="h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-bold text-stone-800 dark:text-stone-100 cursor-pointer disabled:opacity-60"
                        >
                          {restoringProfileId === p.id ? 'Restoring...' : 'Restore'}
                        </button>
                      </div>
                    ))}
                    {restoreError && (
                      <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">{restoreError}</p>
                    )}
                  </>
                )}
              </section>
            )}

            <button
              type="button"
              onClick={onOpenProfileModal}
              className="w-full h-13 rounded-3xl border-2 border-dashed border-stone-300 dark:border-stone-700 text-sm font-bold text-stone-700 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-900 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add a baby or pregnancy</span>
            </button>
            <p className="px-1 text-xs text-stone-500 dark:text-stone-400">
              Tap a profile for its actions. Make active switches every tab to that child. Delete always asks for
              confirmation first.
            </p>
          </div>
        )}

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
        {subTab === 'clinical' && (
          <div className="space-y-3">
            <section className={`${cardCls} p-4 space-y-3`}>
              <div>
                <div className="text-xs font-bold text-amber-700 dark:text-amber-400">For the pediatrician</div>
                <h2 className="text-lg font-bold text-stone-900 dark:text-white">Visit summary</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Growth percentiles, checkups and milestones in one printable page.
                </p>
              </div>
              {reportStats && (
                <>
                  <Segmented
                    label="Summary period"
                    value={reportRange}
                    onChange={setReportRange}
                    options={[
                      { id: 'last-visit', label: 'Since last visit' },
                      { id: '30d', label: '30 days' },
                      { id: 'all', label: 'All' },
                    ]}
                  />
                  <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/40 p-3 space-y-2">
                    <div className="text-xs text-stone-500 dark:text-stone-400">{reportStats.fromLabel}</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { k: 'Latest weight', v: reportStats.weight },
                        { k: 'Weight change', v: reportStats.gain },
                        { k: 'Feeds per day', v: reportStats.feedsPerDay },
                        { k: 'Milestones', v: reportStats.milestones },
                      ].map((s) => (
                        <div key={s.k}>
                          <div className="text-xs text-stone-500 dark:text-stone-400">{s.k}</div>
                          <div className="font-mono tabular-nums text-base font-bold text-stone-900 dark:text-white">{s.v}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
              <button
                type="button"
                onClick={() => onOpenExportModal('report')}
                disabled={!activeProfile}
                className={`${darkBtn} w-full`}
              >
                <FileText className="w-4 h-4" />
                <span>Preview &amp; print</span>
              </button>
            </section>

            <section className={`${cardCls} p-4 space-y-3`}>
              <div>
                <h2 className="text-base font-bold text-stone-900 dark:text-white">Backup</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Everything for all profiles as one JSON file. Spreadsheet export per child is under Family. Import
                  reads either one, or your own spreadsheet, and shows new, duplicate and conflicting rows before
                  adding anything.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={requestBackupDownload} disabled={queuedExport !== null} className={`${subtleBtn} border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300`}>
                  <Download className="w-4 h-4" />
                  <span>Download</span>
                </button>
                <button type="button" onClick={() => setIsImportOpen(true)} className={subtleBtn}>
                  <Upload className="w-4 h-4" />
                  <span>Import…</span>
                </button>
              </div>
              {backupStatus && (
                <p
                  className={`text-xs font-semibold ${
                    backupStatus.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {backupStatus.text}
                </p>
              )}
            </section>

            <AutoBackupCard cardCls={cardCls} subtleBtn={subtleBtn} />

            <button
              type="button"
              onClick={onOpenFormulaModal}
              className={`${cardCls} w-full min-h-16 px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-stone-50 dark:hover:bg-stone-800/50 cursor-pointer`}
            >
              <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm sm:text-base font-bold text-stone-900 dark:text-white">Formulas &amp; sources</span>
                <span className="block text-xs text-stone-500 dark:text-stone-400">{formulasSummary}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
            </button>
          </div>
        )}

        {/* ============================ LULLABIES / REMINDERS ============================ */}
        {subTab === 'songs' && <SongListSettingsTab />}
        {subTab === 'alarms' && <AlarmsSettingsTab />}

        {/* ============================ PRIVACY & LOCK ============================ */}
        {subTab === 'security' && (
          <div className="space-y-3">
            <section
              className={`rounded-3xl border p-4 space-y-2.5 ${
                isEditUnlocked
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900'
              }`}
            >
              <div
                className={`text-xs font-bold ${
                  isEditUnlocked ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                Editing past records
              </div>
              <div className="text-xl font-bold text-stone-900 dark:text-white">
                {isEditUnlocked ? 'Unlocked on this device' : 'Locked'}
              </div>
              <p className="text-sm text-stone-700 dark:text-stone-300">
                {isEditUnlocked
                  ? 'Anyone using this device can edit or delete earlier growth, routine and note records until you lock it again.'
                  : 'New logs can be added freely. Editing earlier records asks for confirmation first.'}
              </p>
              <button
                type="button"
                onClick={isEditUnlocked ? lockEditing : () => setIsUnlockEditModalOpen(true)}
                className={`${darkBtn} w-full`}
              >
                {isEditUnlocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                <span>{isEditUnlocked ? 'Lock now' : 'Unlock editing'}</span>
              </button>
            </section>

            {signedInEmail !== null && onSignOut && (
              <AccountCard email={signedInEmail} onSignOut={onSignOut} cardCls={cardCls} subtleBtn={subtleBtn} darkBtn={darkBtn} />
            )}

            <section className={`${cardCls} px-4 divide-y divide-stone-100 dark:divide-stone-800`}>
              <div className="min-h-16 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">Site password</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    {isSignInRequired
                      ? isPasswordProtected
                        ? 'This device was opened with the site password. Lock now to show the sign-in screen again.'
                        : 'A second way in, shown below the email sign-in.'
                      : isPasswordProtected
                        ? 'Asks for the password before the app opens. Lock now to ask again on this device.'
                        : 'Off for this site, so the app opens without a password.'}
                  </div>
                </div>
                {isPasswordProtected && onLockPortal ? (
                  <button type="button" onClick={onLockPortal} className={`${subtleBtn} shrink-0`}>
                    <Lock className="w-4 h-4" />
                    <span>Lock now</span>
                  </button>
                ) : (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 shrink-0">
                    {isSignInRequired ? 'Available' : 'Off'}
                  </span>
                )}
              </div>
              <div className="min-h-16 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">Deleting a profile</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">Always asks for confirmation first</div>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                  Protected
                </span>
              </div>
              <div className="min-h-16 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">Where data is kept</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    Logs sync to the cloud database. Display choices stay on this device.
                  </div>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                  Cloud
                </span>
              </div>
            </section>
          </div>
        )}

        {/* ============================ DISPLAY & UNITS ============================ */}
        {subTab === 'preferences' && (
          <div className="space-y-3">
            <section className={`${cardCls} p-4 space-y-4`}>
              <div className="space-y-1.5">
                <div className="text-sm font-bold text-stone-900 dark:text-white">Theme</div>
                <Segmented
                  label="Theme"
                  value={themePreference}
                  onChange={setThemePreference}
                  options={[
                    { id: 'auto', label: 'Auto' },
                    { id: 'light', label: 'Light' },
                    { id: 'dark', label: 'Dark' },
                  ]}
                />
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {isThemeOverridden
                    ? `Set by hand. Auto would be ${systemOrTimeTheme} right now.`
                    : `Light from ${formatScheduleHour(APP_CONFIG.ui.themeSchedule.dayStartHour)}, dark from ${formatScheduleHour(APP_CONFIG.ui.themeSchedule.nightStartHour)}`}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-sm font-bold text-stone-900 dark:text-white">Units</div>
                <Segmented
                  label="Units"
                  value={unitSystem}
                  onChange={setUnitSystem}
                  options={[
                    { id: 'metric', label: 'kg · cm · °C' },
                    { id: 'imperial', label: 'lb · in · °F' },
                  ]}
                />
                <p className="text-xs text-stone-500 dark:text-stone-400">Weight, length, head and temperature</p>
              </div>
            </section>

            <section className={`${cardCls} p-4 space-y-3`}>
              <div>
                <div className="text-sm font-bold text-stone-900 dark:text-white">Fits this screen</div>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Text, spacing and charts scale to this device automatically. Text size below adds to that on this
                  device only.
                </p>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-stone-900 dark:text-white">Text size</span>
                <span className="font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  {displayZoom.overallPct}%
                </span>
              </div>
              <Stepper
                label="text size"
                value={displayZoom.overallPct}
                onChange={(v) => updateDisplayZoom({ overallPct: v })}
              />
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.ui.zoom.presets.map((pct) => {
                  const on = displayZoom.overallPct === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={on}
                      onClick={() => updateDisplayZoom({ overallPct: pct })}
                      className={`h-9 px-3 rounded-full border text-xs font-bold tabular-nums cursor-pointer ${
                        on
                          ? 'bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:border-stone-100'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
              <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/40 px-3 py-2.5 text-sm text-stone-800 dark:text-stone-200">
                Preview: this is how text reads across the app.
              </div>

              <button
                type="button"
                onClick={() => setIsAdvancedOpen((v) => !v)}
                aria-expanded={isAdvancedOpen}
                className="w-full min-h-11 pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-sm font-bold text-stone-900 dark:text-white cursor-pointer"
              >
                <span>Advanced</span>
                <ChevronRight className={`w-4 h-4 text-stone-400 transition-transform ${isAdvancedOpen ? 'rotate-90' : ''}`} />
              </button>

              {isAdvancedOpen && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-stone-900 dark:text-white">Word size</span>
                      <span className="font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {displayZoom.wordPct}%
                      </span>
                    </div>
                    <Stepper label="word size" value={displayZoom.wordPct} onChange={(v) => updateDisplayZoom({ wordPct: v })} />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-stone-900 dark:text-white">Chart size</span>
                      <span className="font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {displayZoom.figurePct}%
                      </span>
                    </div>
                    <Stepper label="chart size" value={displayZoom.figurePct} onChange={(v) => updateDisplayZoom({ figurePct: v })} />
                  </div>
                  <button type="button" onClick={resetDisplayZoom} className={`${subtleBtn} w-full`}>
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset sizes to 100%</span>
                  </button>

                  <div className="space-y-2 pt-3 border-t border-stone-100 dark:border-stone-800">
                    <div>
                      <div className="text-sm font-bold text-stone-900 dark:text-white">Auto-reload page</div>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        {autoRefresh.enabled
                          ? isSongPlaying
                            ? `Every ${autoRefresh.intervalMinutes} min · paused while a song plays`
                            : `Every ${autoRefresh.intervalMinutes} min, pauses while typing or playing music${
                                formattedNextRefreshTime ? ` · next around ${formattedNextRefreshTime}` : ''
                              }`
                          : 'Off'}
                      </p>
                    </div>
                    <Segmented
                      label="Auto-reload"
                      value={autoRefresh.enabled ? 'on' : 'off'}
                      onChange={(v) => updateAutoRefresh({ enabled: v === 'on' })}
                      options={[
                        { id: 'on', label: 'On' },
                        { id: 'off', label: 'Off' },
                      ]}
                    />
                    {autoRefresh.enabled && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {APP_CONFIG.ui.autoRefresh.presetsMinutes.map((mins) => {
                          const on = autoRefresh.intervalMinutes === mins;
                          const label = mins >= 60 && mins % 60 === 0 ? `${mins / 60} h` : `${mins} min`;
                          return (
                            <button
                              key={mins}
                              type="button"
                              aria-pressed={on}
                              onClick={() => updateAutoRefresh({ enabled: true, intervalMinutes: mins })}
                              className={`h-9 px-3 rounded-full border text-xs font-bold tabular-nums cursor-pointer ${
                                on
                                  ? 'bg-stone-900 text-white border-stone-900 dark:bg-stone-100 dark:text-stone-900 dark:border-stone-100'
                                  : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400">
                          <span>Custom</span>
                          <input
                            type="number" inputMode="decimal"
                            min={APP_CONFIG.ui.autoRefresh.minMinutes}
                            max={APP_CONFIG.ui.autoRefresh.maxMinutes}
                            step={1}
                            value={customRefreshDraft}
                            onChange={(e) => setCustomRefreshDraft(e.target.value)}
                            onBlur={commitCustomRefreshMinutes}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitCustomRefreshMinutes();
                              }
                            }}
                            aria-label="Custom auto-reload interval in minutes"
                            className="w-16 h-9 px-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-white tabular-nums"
                          />
                          <span>min</span>
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            <button
              type="button"
              onClick={resetPreferencesToDefaults}
              disabled={isAllPreferencesDefault}
              className={`${subtleBtn} w-full`}
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset display &amp; units to defaults</span>
            </button>
          </div>
        )}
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
