import React, { useEffect, useState } from 'react';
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
import { HistoryLogsView } from './HistoryLogsView';
import { SongListSettingsTab } from './SongListSettingsTab';
import { AlarmsSettingsTab } from './AlarmsSettingsTab';
import { DeleteProfileModal } from '../modals/DeleteProfileModal';
import { GraduateFetalModal } from '../modals/GraduateFetalModal';
import { AttachedPrenatalHistoryModal } from '../modals/AttachedPrenatalHistoryModal';
import { EditAuthModal } from '../modals/EditAuthModal';
import { exportProfileBackupZip } from '../../utils/profileBackupExport';
import {
  AlarmClock,
  Baby,
  BookOpen,
  Check,
  Clock,
  Download,
  FileText,
  HeartPulse,
  History,
  Loader2,
  Lock,
  Minus,
  Moon,
  Music2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  ZoomIn,
} from 'lucide-react';

export type SettingsSubTab =
  | 'profiles'
  | 'history'
  | 'clinical'
  | 'songs'
  | 'alarms'
  | 'security'
  | 'preferences';

interface SettingsAndProfilesViewProps {
  subTab: SettingsSubTab;
  setSubTab: (tab: SettingsSubTab) => void;
  onOpenProfileModal: () => void;
  onOpenEditProfileModal: (profile: ChildProfile) => void;
  onOpenFormulaModal: () => void;
  onOpenExportModal: () => void;
  onNavigateTab: (tab: string) => void;
  isPasswordProtected?: boolean;
  onLockPortal?: () => void;
  // HistoryLogsView callbacks
  onOpenLogModal: () => void;
  onEditBabyMeasurement?: (measurement: BabyMeasurement) => void;
  onEditFetalMeasurement?: (measurement: FetalMeasurement) => void;
  onEditRoutineRecord?: (record: RoutineRecord) => void;
  onEditGrowthRecord?: (record: GrowthRecord) => void;
}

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
    unitSystem,
    setUnitSystem,
    displayZoom,
    updateDisplayZoom,
    resetDisplayZoom,
    autoRefresh,
    isSongPlaying,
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
    breastfeedingSchedule,
    milkFreshnessConfig,
    songPlayerSettings,
    alarmPreferences,
  } = useApp();

  const [profileToDelete, setProfileToDelete] = useState<ChildProfile | null>(null);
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

  useEffect(() => {
    setCustomRefreshDraft(String(autoRefresh.intervalMinutes));
  }, [autoRefresh.intervalMinutes]);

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
        breastfeedingSchedule,
        milkFreshnessConfig,
        formulaSettings,
        songPlayerSettings,
        alarmPreferences,
        unitSystem,
      });
      setExportedProfileId(profile.id);
      setExportFeedback({
        type: 'success',
        message: `Backed up ${result.spreadsheetCount} spreadsheets (${result.totalRows} rows) into ${result.fileName}.`,
      });
      window.setTimeout(() => {
        setExportedProfileId((curr) => (curr === profile.id ? null : curr));
      }, 2800);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate backup ZIP.';
      setExportFeedback({
        type: 'error',
        message: `Backup export failed for ${profile.name}: ${msg}`,
      });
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

  const isAllPreferencesDefault =
    unitSystem === APP_CONFIG.ui.defaultUnitSystem &&
    themePreference === APP_CONFIG.ui.defaultThemePreference &&
    displayZoom.overallPct === APP_CONFIG.ui.zoom.defaultOverallPct &&
    displayZoom.wordPct === APP_CONFIG.ui.zoom.defaultWordPct &&
    displayZoom.figurePct === APP_CONFIG.ui.zoom.defaultFigurePct &&
    autoRefresh.enabled === APP_CONFIG.ui.autoRefresh.defaultEnabled &&
    autoRefresh.intervalMinutes === APP_CONFIG.ui.autoRefresh.defaultIntervalMinutes;

  const formattedNextRefreshTime = nextAutoRefreshAt
    ? new Date(nextAutoRefreshAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  const isRefreshing = isEntriesLoading || isCareTablesLoading;
  const todayStr = getLocalTodayDateStr();
  const isPregnancyProfile = activeProfile?.type === 'fetal';
  const formulasTitle = isPregnancyProfile
    ? 'Fetal Development Formulas & Clinical Sources'
    : 'Infant & Toddler Growth Formulas & Sources';
  const formulasSummary = isPregnancyProfile
    ? `${formulaSettings.fetalEfwFormula.toUpperCase()} EFW · ${formulaSettings.gestationalMethod} dating`
    : 'WHO 2006 LMS percentiles · Daily feeding targets';

  const formatScheduleHour = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

  const getProfileAgeSummary = (p: ChildProfile): string => {
    if (p.type === 'baby') {
      const exact = computeExactAgeFromBirth(p.dateOfEvent, todayStr);
      const ageText = exact
        ? formatAdaptiveAgeFromDays(exact.totalDays, {
            birthDateStr: p.dateOfEvent,
            recordDateStr: todayStr,
          })
        : 'Newborn';
      return `Born ${p.dateOfEvent.slice(0, 10)} · ${ageText}`;
    }
    const ga = calculateGestationalAge(p.dateOfEvent);
    return `Due ${p.dateOfEvent.slice(0, 10)} · Week ${ga.weeks}, Day ${ga.days}`;
  };

  const subTabs: Array<{
    id: SettingsSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'profiles', label: 'Profiles', icon: Baby },
    { id: 'history', label: 'History', icon: History },
    { id: 'clinical', label: 'Formulas & Export', icon: BookOpen },
    { id: 'songs', label: 'Song List', icon: Music2 },
    { id: 'alarms', label: 'Alarms', icon: AlarmClock },
    { id: 'security', label: 'Security & Lock', icon: ShieldCheck },
    { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  ];

  return (
    <>
      <div className="space-y-3">
        {/* Page Header + Segmented Sub-Tabs */}
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-stone-900 dark:text-white tracking-tight">
                Settings &amp; Profiles
              </h1>
              <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5">
                Manage family profiles, history logs, clinical formulas, reports, and access locks.
              </p>
            </div>

            {subTab === 'profiles' && (
              <button
                type="button"
                onClick={onOpenProfileModal}
                className="self-start sm:self-auto px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Profile</span>
              </button>
            )}
          </div>

          {/* Sub-Tab Navigation Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {subTabs.map((item) => {
              const Icon = item.icon;
              const isActive = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`px-3.5 py-2 text-xs rounded-xl border transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-2xs ${
                    isActive
                      ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100 font-bold'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 font-semibold'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive
                        ? 'text-emerald-400 dark:text-emerald-600'
                        : 'text-stone-400 dark:text-stone-500'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ============================================================== */}
        {/* SUB-TAB 1: FAMILY PROFILES                                     */}
        {/* ============================================================== */}
        {subTab === 'profiles' && (
          <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Baby className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                    Family Profiles
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                    {profiles.length} {profiles.length === 1 ? 'profile' : 'profiles'} synced
                  </p>
                </div>
              </div>
            </div>

            {exportFeedback && (
              <div
                className={`px-5 py-2.5 border-b text-xs font-medium flex items-center justify-between gap-2 ${
                  exportFeedback.type === 'success'
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-900/60 text-rose-800 dark:text-rose-200'
                }`}
              >
                <span>{exportFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setExportFeedback(null)}
                  className="text-[0.6875rem] font-bold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {profiles.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                  No baby or pregnancy profiles yet
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                  Create a profile to calibrate WHO growth standards, daily milk targets, stages, and clinical reports.
                </p>
                <button
                  type="button"
                  onClick={onOpenProfileModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add First Profile</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {profiles.map((p) => {
                  const isActive = p.id === activeProfileId;
                  return (
                    <div
                      key={p.id}
                      className={`px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                        isActive ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                            p.type === 'baby'
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {p.type === 'baby' ? (
                            <Baby className="w-5 h-5" />
                          ) : (
                            <HeartPulse className="w-5 h-5" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-stone-900 dark:text-white break-words">
                              {p.name}
                            </span>
                            {isActive && (
                              <span className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-emerald-700 dark:text-emerald-400">
                                <Check className="w-3.5 h-3.5" />
                                <span>Active</span>
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                            <span>{p.type === 'baby' ? 'Baby' : 'Pregnancy'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">
                              {p.gender === 'undisclosed' ? 'Surprise' : p.gender}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{getProfileAgeSummary(p)}</span>
                            {p.attachedFetalProfileId && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 dark:text-amber-400 font-medium">
                                  Attached in-womb journey
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => setActiveProfileId(p.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Set Active
                          </button>
                        )}

                        {p.type === 'fetal' && (
                          <button
                            type="button"
                            onClick={() => setFetalProfileToGraduate(p)}
                            className="px-3 py-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Graduate to Baby</span>
                          </button>
                        )}

                        {p.type === 'baby' && p.attachedFetalProfileId && (
                          <button
                            type="button"
                            onClick={() => setBabyProfileForHistory(p)}
                            className="px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>In-Womb History</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleExportProfileBackup(p)}
                          disabled={exportingProfileId !== null}
                          title={`Export all loaded tables for ${p.name} as spreadsheets (.xlsx) in a ZIP backup`}
                          aria-label={`Export all data for ${p.name}`}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                            exportedProfileId === p.id
                              ? 'text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800'
                              : 'text-sky-900 dark:text-sky-200 bg-sky-50/80 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 border-sky-200 dark:border-sky-800/80'
                          }`}
                        >
                          {exportingProfileId === p.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : exportedProfileId === p.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {exportingProfileId === p.id
                              ? 'Exporting...'
                              : exportedProfileId === p.id
                                ? 'Exported'
                                : 'Export All'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenEditProfileModal(p)}
                          className="px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 bg-stone-50 dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setProfileToDelete(p)}
                          aria-label={`Delete profile ${p.name}`}
                          title={`Delete profile: ${p.name}`}
                          className="p-2 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-xl border border-transparent hover:border-rose-200 dark:hover:border-rose-900 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ============================================================== */}
        {/* SUB-TAB 2: HISTORY LOGS                                        */}
        {/* ============================================================== */}
        {subTab === 'history' && (
          <HistoryLogsView
            onOpenLogModal={onOpenLogModal}
            onEditBabyMeasurement={onEditBabyMeasurement}
            onEditFetalMeasurement={onEditFetalMeasurement}
            onEditRoutineRecord={onEditRoutineRecord}
            onEditGrowthRecord={onEditGrowthRecord}
            onNavigateTab={onNavigateTab}
            onOpenEditProfileModal={
              activeProfile ? () => onOpenEditProfileModal(activeProfile) : undefined
            }
            onOpenExportModal={onOpenExportModal}
          />
        )}

        {/* ============================================================== */}
        {/* SUB-TAB 3: CLINICAL REFERENCES & DATA EXPORT                   */}
        {/* ============================================================== */}
        {subTab === 'clinical' && (
          <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                  Clinical References &amp; Reports
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Growth standards, calculation formulas, and data backup
                </p>
              </div>
            </div>

            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {/* Infant & Toddler Growth Formulas & Sources */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">
                    {formulasTitle}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    {formulasSummary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenFormulaModal}
                  className="self-start sm:self-auto px-3.5 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/70 border border-amber-200 dark:border-amber-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Open Formulas</span>
                </button>
              </div>

              {/* Clinical Growth Summary & Data Export */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">
                    Clinical Growth Summary &amp; Data Export
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Pediatrician visit report, print view, and JSON backup or restore
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenExportModal}
                  disabled={!activeProfile}
                  className="self-start sm:self-auto px-3.5 py-2 text-xs font-bold text-stone-800 dark:text-stone-100 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Export</span>
                </button>
              </div>

              {/* Cloud Data Sync */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-white">
                    Supabase Cloud Sync
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Reload profiles, growth logs, routine entries, and notes from the database
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshAllData()}
                  disabled={isRefreshing}
                  className="self-start sm:self-auto px-3.5 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{isRefreshing ? 'Syncing...' : 'Refresh Data'}</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ============================================================== */}
        {/* SUB-TAB 3B: SONG LIST & PLAYBACK CONTROLS                      */}
        {/* ============================================================== */}
        {subTab === 'songs' && <SongListSettingsTab />}

        {/* ============================================================== */}
        {/* SUB-TAB 3B: CARE ALARMS (`public.alarms`)                      */}
        {/* ============================================================== */}
        {subTab === 'alarms' && <AlarmsSettingsTab />}

        {/* ============================================================== */}
        {/* SUB-TAB 4: SECURITY & ACCESS LOCK                              */}
        {/* ============================================================== */}
        {subTab === 'security' && (
          <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                  Security &amp; Access Lock
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Lock or unlock record editing and site portal access
                </p>
              </div>
            </div>

            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {/* Edit Lock / Unlock Toggle */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-stone-900 dark:text-white">
                      Edit Protection
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        isEditUnlocked
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      · {isEditUnlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    {isEditUnlocked
                      ? 'Editing existing growth, routine, history, and note records is unlocked for this session.'
                      : 'Confirmation is required before editing existing records.'}
                  </p>
                </div>

                {isEditUnlocked ? (
                  <button
                    type="button"
                    onClick={lockEditing}
                    className="self-start sm:self-auto px-3.5 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/70 border border-amber-300 dark:border-amber-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock Editing</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsUnlockEditModalOpen(true)}
                    className="self-start sm:self-auto px-3.5 py-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border border-emerald-300 dark:border-emerald-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock Editing</span>
                  </button>
                )}
              </div>

              {/* Portal Lock */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-stone-900 dark:text-white">
                      Portal Access Gate
                    </span>
                    <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                      · {isPasswordProtected ? 'Password Active' : 'Open Access'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    {isPasswordProtected
                      ? 'Lock the site portal immediately; re-entering requires the portal password.'
                      : 'Site-wide password gate is disabled in the current environment.'}
                  </p>
                </div>

                {isPasswordProtected && onLockPortal ? (
                  <button
                    type="button"
                    onClick={onLockPortal}
                    className="self-start sm:self-auto px-3.5 py-2 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/80 hover:bg-amber-200 dark:hover:bg-amber-900 border border-amber-300 dark:border-amber-800 rounded-xl transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock Portal</span>
                  </button>
                ) : (
                  <span className="text-xs font-medium text-stone-400 dark:text-stone-500 whitespace-nowrap shrink-0">
                    Not enabled
                  </span>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ============================================================== */}
        {/* SUB-TAB 5: DISPLAY & PAGE PREFERENCES                          */}
        {/* ============================================================== */}
        {subTab === 'preferences' && (
          <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-5 py-4 border-b border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                    Preferences
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Units, appearance, page auto-refresh, and zoom — all saved in browser cache
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={resetPreferencesToDefaults}
                disabled={isAllPreferencesDefault}
                title="Reset units, appearance, page auto-refresh (30 min), and zoom back to defaults"
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-45 transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
            </div>

            <div className="divide-y divide-stone-100 dark:divide-stone-800">
              {/* Unit System */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-stone-900 dark:text-white">
                    Measurement Units
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Applies to weight, length, head circumference, and temperature
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setUnitSystem('metric')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      unitSystem === 'metric'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    Metric (kg, cm)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnitSystem('imperial')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      unitSystem === 'imperial'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    Imperial (lb, in)
                  </button>
                </div>
              </div>

              {/* Appearance */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-stone-900 dark:text-white">
                    Appearance
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                    {isThemeOverridden
                      ? `Manual ${themePreference === 'dark' ? 'Dark' : 'Light'} · Auto schedule (${formatScheduleHour(APP_CONFIG.ui.themeSchedule.dayStartHour)}–${formatScheduleHour(APP_CONFIG.ui.themeSchedule.nightStartHour)}) is ${systemOrTimeTheme}`
                      : `Auto by local time (${formatScheduleHour(APP_CONFIG.ui.themeSchedule.dayStartHour)} Light · ${formatScheduleHour(APP_CONFIG.ui.themeSchedule.nightStartHour)} Dark)`}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setThemePreference('auto')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      themePreference === 'auto'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Auto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setThemePreference('light')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      themePreference === 'light'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setThemePreference('dark')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      themePreference === 'dark'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Dark</span>
                  </button>
                </div>
              </div>

              {/* Page Auto-Refresh */}
              <div className="p-5 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-stone-900 dark:text-white">
                      <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Page Auto-Refresh</span>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                      {autoRefresh.enabled
                        ? isSongPlaying
                          ? `Reloads page every ${autoRefresh.intervalMinutes} min · Paused while song is playing (data syncs in background)`
                          : `Reloads page every ${autoRefresh.intervalMinutes} min (pauses while typing or playing music)${
                              formattedNextRefreshTime ? ` · Next around ${formattedNextRefreshTime}` : ''
                            }`
                        : `Auto-refresh is paused · Default interval is ${APP_CONFIG.ui.autoRefresh.defaultIntervalMinutes} min`}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl self-start sm:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => updateAutoRefresh({ enabled: true })}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        autoRefresh.enabled
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      On
                    </button>
                    <button
                      type="button"
                      onClick={() => updateAutoRefresh({ enabled: false })}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        !autoRefresh.enabled
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      Off
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400 mr-1">
                      Interval:
                    </span>
                    {APP_CONFIG.ui.autoRefresh.presetsMinutes.map((mins) => {
                      const isActive = autoRefresh.enabled && autoRefresh.intervalMinutes === mins;
                      const label = mins >= 60 && mins % 60 === 0 ? `${mins / 60}h` : `${mins}m`;
                      return (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => updateAutoRefresh({ enabled: true, intervalMinutes: mins })}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-stone-950 dark:border-emerald-500'
                              : 'bg-stone-50 dark:bg-stone-800/80 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700'
                          }`}
                        >
                          {label}
                          {mins === APP_CONFIG.ui.autoRefresh.defaultIntervalMinutes ? ' (Default)' : ''}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                    <label
                      htmlFor="custom-auto-refresh-min"
                      className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400 whitespace-nowrap"
                    >
                      Custom:
                    </label>
                    <div className="inline-flex items-center rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 overflow-hidden">
                      <input
                        id="custom-auto-refresh-min"
                        type="number"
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
                        aria-label="Custom auto-refresh interval in minutes"
                        className="w-16 px-2.5 py-1 text-xs font-bold text-stone-900 dark:text-white bg-transparent text-right tabular-nums focus:outline-none"
                      />
                      <span className="pr-2.5 text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                        min
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Display Zoom (%) */}
              <div className="p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-stone-900 dark:text-white">
                      <ZoomIn className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Display Zoom (%)</span>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      Adjust overall scale, word sizing, or chart figure scale independently on this browser.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetDisplayZoom}
                    disabled={
                      displayZoom.overallPct === APP_CONFIG.ui.zoom.defaultOverallPct &&
                      displayZoom.wordPct === APP_CONFIG.ui.zoom.defaultWordPct &&
                      displayZoom.figurePct === APP_CONFIG.ui.zoom.defaultFigurePct
                    }
                    className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-45 transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset zoom to 100%</span>
                  </button>
                </div>

                {/* Quick Overall Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400 mr-1">
                    Overall presets:
                  </span>
                  {APP_CONFIG.ui.zoom.presets.map((pct) => {
                    const isActive =
                      displayZoom.overallPct === pct &&
                      displayZoom.wordPct === 100 &&
                      displayZoom.figurePct === 100;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() =>
                          updateDisplayZoom({ overallPct: pct, wordPct: 100, figurePct: 100 })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-stone-950 dark:border-emerald-500'
                            : 'bg-stone-50 dark:bg-stone-800/80 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>

                {/* Individual Zoom Sliders */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        key: 'overallPct' as const,
                        label: 'Overall Zoom',
                        hint: 'Scales both text and chart figures together',
                        value: displayZoom.overallPct,
                      },
                      {
                        key: 'wordPct' as const,
                        label: 'Word Zoom',
                        hint: 'Adjusts typography, labels, and tables',
                        value: displayZoom.wordPct,
                      },
                      {
                        key: 'figurePct' as const,
                        label: 'Figure Zoom',
                        hint: 'Adjusts chart heights while fitting width',
                        value: displayZoom.figurePct,
                      },
                    ] as const
                  ).map((row) => (
                    <div
                      key={row.key}
                      className="rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/50 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-900 dark:text-white">
                            {row.label}
                          </div>
                          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-snug">
                            {row.hint}
                          </div>
                        </div>
                        <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                          {row.value}%
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateDisplayZoom({ [row.key]: row.value - APP_CONFIG.ui.zoom.stepPct })
                          }
                          disabled={row.value <= APP_CONFIG.ui.zoom.minPct}
                          aria-label={`Decrease ${row.label}`}
                          className="w-7 h-7 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="range"
                          min={APP_CONFIG.ui.zoom.minPct}
                          max={APP_CONFIG.ui.zoom.maxPct}
                          step={APP_CONFIG.ui.zoom.stepPct}
                          value={row.value}
                          onChange={(e) => updateDisplayZoom({ [row.key]: Number(e.target.value) })}
                          aria-label={row.label}
                          className="w-full accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDisplayZoom({ [row.key]: row.value + APP_CONFIG.ui.zoom.stepPct })
                          }
                          disabled={row.value >= APP_CONFIG.ui.zoom.maxPct}
                          aria-label={`Increase ${row.label}`}
                          className="w-7 h-7 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Unlock Editing Modal */}
      <EditAuthModal
        isOpen={isUnlockEditModalOpen}
        title="Unlock Editing for Session"
        description="Check the box below to unlock editing across Growth, Routine, History, and Notes until you lock it again."
        onClose={() => setIsUnlockEditModalOpen(false)}
        onAuthenticated={() => {
          unlockEditing();
          setIsUnlockEditModalOpen(false);
        }}
      />

      {/* Delete Profile Modal */}
      {profileToDelete && (
        <DeleteProfileModal
          isOpen={!!profileToDelete}
          onClose={() => setProfileToDelete(null)}
          profileToDelete={profileToDelete}
        />
      )}

      {/* Graduate Fetal Modal */}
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

      {/* Attached Prenatal History Review Modal */}
      {babyProfileForHistory && (
        <AttachedPrenatalHistoryModal
          isOpen={!!babyProfileForHistory}
          onClose={() => setBabyProfileForHistory(null)}
          babyProfile={babyProfileForHistory}
        />
      )}
    </>
  );
};
