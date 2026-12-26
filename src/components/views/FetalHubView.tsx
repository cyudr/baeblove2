import React, { useState, useEffect } from 'react';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import {
  FETAL_WEEK_DATA,
  FetalWeekMilestone,
} from '../../data/fetalStandards';
import { calculateGestationalAgeWithSettings } from '../../data/formulaSources';
import { getFetalWeekRecommendations } from '../../data/stagesExpectationsData';
import { FetalBiometricsChart } from '../charts/FetalBiometricsChart';
import {
  HeartPulse,
  Timer,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Info,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  BookOpen,
  ShieldCheck,
  Baby,
} from 'lucide-react';
import { celebrate } from '../../utils/celebrate';
import {
  CardDetailPopupModal,
  PopupCardType,
} from '../modals/CardDetailPopupModal';
import { GraduateFetalModal } from '../modals/GraduateFetalModal';
import { getLocalTodayDateStr } from '../../utils/ageCalculator';
import { withDeleteConfirm } from '../../lib/deleteConfirm';

interface FetalHubViewProps {
  onOpenLogModal: () => void;
  onOpenFormulaModal?: () => void;
}

export const FetalHubView: React.FC<FetalHubViewProps> = ({
  onOpenLogModal,
  onOpenFormulaModal,
}) => {
  const {
    activeProfile,
    activeFetalMeasurements,
    activeKickSessions,
    addKickSession,
    deleteKickSession,
    unitSystem,
    formulaSettings,
  } = useApp();

  // Calculate current gestational age based on active formula settings
  const ga = activeProfile
    ? calculateGestationalAgeWithSettings(activeProfile.dateOfEvent, formulaSettings)
    : { weeks: 28, days: 0, totalDays: 196, methodUsed: 'Naegele (280d)' };
  const currentWeek = Math.max(
    APP_CONFIG.clinical.fetal.minWeek,
    Math.min(APP_CONFIG.clinical.fetal.maxWeek, ga.weeks || 28)
  );

  const [selectedWeek, setSelectedWeek] = useState<number>(currentWeek);

  // Auto toggle to current week on profile switch
  useEffect(() => {
    setSelectedWeek(currentWeek);
  }, [activeProfile?.id, currentWeek]);

  // Kick Counter State
  /** Cards open folded; the kick counter also shows while a count is running. */
  const [weekCardOpen, setWeekCardOpen] = useState(false);
  const [chartCardOpen, setChartCardOpen] = useState(false);
  const [kickCardOpen, setKickCardOpen] = useState(false);
  const [isCounting, setIsCounting] = useState(false);
  const [kickCount, setKickCount] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [kickNotes, setKickNotes] = useState('');
  const [kickSaveError, setKickSaveError] = useState<string | null>(null);

  // Popup modal state for pointer details
  const [popupType, setPopupType] = useState<PopupCardType | null>(null);
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isGraduateModalOpen, setIsGraduateModalOpen] = useState(false);

  const openPopup = (type: PopupCardType) => {
    setPopupType(type);
    setIsPopupOpen(true);
  };

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isCounting) {
      interval = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isCounting]);

  if (!activeProfile) return null;

  const handleStartKickSession = () => {
    setIsCounting(true);
    setKickCount(0);
    setElapsedSeconds(0);
  };

  const handleKickTap = () => {
    if (!isCounting) {
      setIsCounting(true);
    }
    const nextCount = kickCount + 1;
    setKickCount(nextCount);

    const kickTarget = APP_CONFIG.clinical.fetal.kickCounterTarget;
    if (nextCount === kickTarget) {
      setIsCounting(false);
      celebrate({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.6 },
      });
      // Save session
      setKickSaveError(null);
      void addKickSession({
        date: getLocalTodayDateStr(),
        startTime: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        durationSeconds: elapsedSeconds,
        kicksCount: kickTarget,
        targetReached: true,
        notes: kickNotes || `Target of ${kickTarget} kicks reached successfully.`,
      }).then((result) => setKickSaveError(result.error ?? null));
    }
  };

  const handleResetKickSession = () => {
    setIsCounting(false);
    setKickCount(0);
    setElapsedSeconds(0);
  };

  const formatTimer = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Find week data
  const weekData: FetalWeekMilestone =
    FETAL_WEEK_DATA.find((w) => w.week === selectedWeek) ||
    FETAL_WEEK_DATA[FETAL_WEEK_DATA.length - 1];

  const kickOpen = kickCardOpen || isCounting || kickCount > 0;

  const daysUntilDue = Math.max(0, APP_CONFIG.clinical.fetal.standardGestationDays - ga.totalDays);

  return (
    <div className="space-y-3">
      {/* Hero Gestational Status Banner */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-5 md:p-6 shadow-xs transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-1">
              <span>Gestational Age Progress</span>
              <span aria-hidden="true">·</span>
              <span>Due: {activeProfile.dateOfEvent}</span>
            </div>
            <h2 className="text-2xl font-bold text-stone-900 dark:text-white tracking-tight">
              Week {ga.weeks}, Day {ga.days}
            </h2>
            <div className="flex items-center gap-2 mt-1 text-xs text-stone-600 dark:text-stone-300">
              <span className="font-semibold text-amber-900 dark:text-amber-300">
                {ga.weeks <= 13 ? '1st Trimester' : ga.weeks <= 26 ? '2nd Trimester' : '3rd Trimester'}
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
              <span>{daysUntilDue} days remaining until estimated due date</span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onOpenFormulaModal && (
              <button
                onClick={onOpenFormulaModal}
                className="px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/80 hover:bg-amber-200 dark:hover:bg-amber-900 border border-amber-200/60 dark:border-amber-800/60 rounded-xl transition-colors flex items-center gap-1.5 shadow-2xs"
                title="View mathematical formulas and peer-reviewed sources"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-800 dark:text-amber-400" />
                <span>Formula: {formulaSettings.fetalEfwFormula.toUpperCase()}</span>
              </button>
            )}
            <button
              onClick={() => setIsGraduateModalOpen(true)}
              className="px-3.5 py-2 text-xs font-bold text-white bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-xl shadow-xs transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Baby className="w-3.5 h-3.5" />
              <span>Graduate to Baby</span>
            </button>
            <button
              onClick={onOpenLogModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors shrink-0"
            >
              Log Ultrasound Scan
            </button>
          </div>
        </div>

        {/* 40-Week Progress Bar */}
        <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800">
          <div className="flex items-center justify-between text-[0.6875rem] text-stone-500 dark:text-stone-400 mb-1.5">
            <span>Conception</span>
            <span className="font-semibold text-stone-800 dark:text-stone-200">{Math.round((ga.weeks / 40) * 100)}% of pregnancy</span>
            <span>40 Weeks (Due Date)</span>
          </div>
          <div className="w-full h-2.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-600 dark:bg-amber-500 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(5, (ga.weeks / 40) * 100))}%` }}
            ></div>
          </div>

          {/* Formula calculation badge */}
          <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-medium text-stone-700 dark:text-stone-300">Calculation Method:</span>
              <span className="bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded text-stone-800 dark:text-stone-200 font-mono text-[0.6875rem]">
                {ga.methodUsed}
              </span>
              <span className="text-stone-300 dark:text-stone-600">·</span>
              <span className="bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded text-stone-800 dark:text-stone-200 font-mono text-[0.6875rem]">
                EFW Standard: {formulaSettings.fetalEfwFormula.toUpperCase()}
              </span>
            </div>
            {onOpenFormulaModal && (
              <button
                onClick={onOpenFormulaModal}
                className="text-amber-800 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-300 font-semibold underline text-xs"
              >
                Change or customize formula &rarr;
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Week-by-Week Interactive Navigator */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-5 md:p-6 shadow-xs transition-colors">
        <div className={`flex items-center justify-between gap-2 ${weekCardOpen ? 'pb-4 border-b border-stone-100 dark:border-stone-800' : ''}`}>
          <button
            type="button"
            onClick={() => setWeekCardOpen((v) => !v)}
            aria-expanded={weekCardOpen}
            data-fold-card={weekCardOpen ? 'open' : 'folded'}
            className="min-w-0 flex-1 min-h-11 flex items-center gap-2 text-left cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-stone-900 dark:text-white">
                Week-by-Week Fetal Growth & Size Comparison
              </h3>
              {!weekCardOpen && (
                <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">
                  Week {selectedWeek}
                  {weekData.fruitComparison ? ` · about the size of ${weekData.fruitComparison.toLowerCase()}` : ''}
                </span>
              )}
            </span>
            <ChevronDown className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${weekCardOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Quick prev / next buttons */}
          {weekCardOpen && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                const prev = FETAL_WEEK_DATA.filter((w) => w.week < selectedWeek).pop();
                if (prev) setSelectedWeek(prev.week);
              }}
              disabled={selectedWeek <= FETAL_WEEK_DATA[0].week}
              className="p-1 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 disabled:opacity-30 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold px-2 text-stone-800 dark:text-stone-200">Week {selectedWeek}</span>
            <button
              onClick={() => {
                const next = FETAL_WEEK_DATA.find((w) => w.week > selectedWeek);
                if (next) setSelectedWeek(next.week);
              }}
              disabled={selectedWeek >= FETAL_WEEK_DATA[FETAL_WEEK_DATA.length - 1].week}
              className="p-1 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 disabled:opacity-30 disabled:pointer-events-none"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          )}
        </div>

        {weekCardOpen && (
        <>
        {/* Week Select Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-3 scrollbar-none border-b border-stone-100 dark:border-stone-800">
          {FETAL_WEEK_DATA.map((w) => {
            const isSel = selectedWeek === w.week;
            const isCur = ga.weeks === w.week;
            return (
              <button
                key={w.week}
                onClick={() => setSelectedWeek(w.week)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  isSel
                    ? 'bg-amber-800 dark:bg-amber-600 text-white font-semibold shadow-xs'
                    : isCur
                    ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                    : 'bg-stone-50 dark:bg-stone-800/60 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200/60 dark:border-stone-700/60'
                }`}
              >
                <span>Wk {w.week}</span> {w.fruitEmoji}
              </button>
            );
          })}
        </div>

        {/* Week Details Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-5">
          {/* Fruit / Size Visualizer */}
          <div className="bg-amber-50/50 dark:bg-amber-950/20 rounded-2xl border border-amber-200/60 dark:border-amber-900/40 p-5 flex flex-col items-center justify-center text-center">
            <div className="text-6xl mb-2">{weekData.fruitEmoji}</div>
            <div className="text-xs text-amber-900 dark:text-amber-400 font-semibold uppercase tracking-wider">
              Size of a
            </div>
            <div className="text-lg font-bold text-amber-950 dark:text-amber-200 mt-0.5">
              {weekData.fruitComparison}
            </div>

            <div className="grid grid-cols-2 gap-3 w-full mt-4 pt-4 border-t border-amber-200/60 dark:border-amber-900/40 text-xs">
              <div className="p-2 bg-white/80 dark:bg-stone-800/80 rounded-xl border border-amber-100 dark:border-stone-700">
                <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 block">Length</span>
                <span className="font-semibold text-stone-900 dark:text-white">
                  {unitSystem === 'metric'
                    ? `${weekData.avgLengthCm} cm`
                    : `${weekData.avgLengthInches} in`}
                </span>
              </div>
              <div className="p-2 bg-white/80 dark:bg-stone-800/80 rounded-xl border border-amber-100 dark:border-stone-700">
                <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 block">Weight</span>
                <span className="font-semibold text-stone-900 dark:text-white">
                  {unitSystem === 'metric'
                    ? `${weekData.avgWeightGrams} g`
                    : `${weekData.avgWeightOz} oz`}
                </span>
              </div>
            </div>
          </div>

          {/* Anatomical Milestones */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Anatomical Highlights
            </h4>
            <div className="space-y-2">
              {weekData.anatomicalHighlights.map((highlight, i) => (
                <div key={i} className="flex items-start gap-2.5 text-xs text-stone-800 dark:text-stone-200 bg-stone-50 dark:bg-stone-800/60 p-2.5 rounded-xl border border-stone-200/60 dark:border-stone-700/60">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{highlight}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Maternal Body & Clinical Guidance */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Maternal Health & Body Changes
            </h4>
            <div className="p-3.5 bg-stone-50 dark:bg-stone-800/60 rounded-xl border border-stone-200/60 dark:border-stone-700/60 text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
              {weekData.maternalBodyNotes}
            </div>

            <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 rounded-xl border border-amber-200/50 dark:border-amber-900/40 text-[0.6875rem] text-amber-950 dark:text-amber-200 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Standard fetal weight estimates can vary naturally by ±10-15% without clinical concern.
              </span>
            </div>
          </div>
        </div>

        {/* 4 Pillars of Clinical & Maternal Care for this Week */}
        {(() => {
          const recs = getFetalWeekRecommendations(selectedWeek);
          return (
            <div className="mt-6 pt-5 border-t border-stone-100 dark:border-stone-800">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300">
                    ACOG Recommendations for Week {selectedWeek}
                  </h4>
                </div>
                <span className="text-[0.625rem] font-semibold text-stone-500 dark:text-stone-400">
                  Clinical Care Plan
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-base">{recs.pillar1.emoji}</span>
                    <span className="text-[0.625rem] font-bold text-emerald-800 dark:text-emerald-300 uppercase">
                      {recs.pillar1.tag}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-emerald-950 dark:text-emerald-100 mb-0.5">
                    {recs.pillar1.title}
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    {recs.pillar1.desc}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-base">{recs.pillar2.emoji}</span>
                    <span className="text-[0.625rem] font-bold text-amber-800 dark:text-amber-300 uppercase">
                      {recs.pillar2.tag}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-amber-950 dark:text-amber-100 mb-0.5">
                    {recs.pillar2.title}
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    {recs.pillar2.desc}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-900/40">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-base">{recs.pillar3.emoji}</span>
                    <span className="text-[0.625rem] font-bold text-indigo-800 dark:text-indigo-300 uppercase">
                      {recs.pillar3.tag}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-indigo-950 dark:text-indigo-100 mb-0.5">
                    {recs.pillar3.title}
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    {recs.pillar3.desc}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-base">{recs.pillar4.emoji}</span>
                    <span className="text-[0.625rem] font-bold text-rose-800 dark:text-rose-300 uppercase">
                      {recs.pillar4.tag}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-rose-950 dark:text-rose-100 mb-0.5">
                    {recs.pillar4.title}
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    {recs.pillar4.desc}
                  </p>
                </div>
              </div>
            </div>
          );
        })()}
        </>
        )}
      </div>

      {/* Ultrasound Biometrics Chart */}
      <button
        type="button"
        onClick={() => setChartCardOpen((v) => !v)}
        aria-expanded={chartCardOpen}
        data-fold-card={chartCardOpen ? 'open' : 'folded'}
        className="w-full min-h-14 px-5 md:px-6 py-2 bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <span className="min-w-0">
          <span className="block text-base font-bold text-stone-900 dark:text-white">Ultrasound measurements chart</span>
          <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">
            {activeFetalMeasurements.length === 0
              ? 'No scan logged yet'
              : `${activeFetalMeasurements.length} ${activeFetalMeasurements.length === 1 ? 'scan' : 'scans'} logged`}
          </span>
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${chartCardOpen ? 'rotate-180' : ''}`} />
      </button>
      {chartCardOpen && (
      <FetalBiometricsChart
        profile={activeProfile}
        measurements={activeFetalMeasurements}
        unitSystem={unitSystem}
      />
      )}

      {/* Fetal Kick Counter Section */}
      <div className="bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-5 md:p-6 shadow-xs transition-colors">
        <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${kickOpen ? 'pb-4 border-b border-stone-100 dark:border-stone-800' : ''}`}>
          <button
            type="button"
            onClick={() => setKickCardOpen((v) => !v)}
            aria-expanded={kickOpen}
            data-fold-card={kickOpen ? 'open' : 'folded'}
            className="min-w-0 flex-1 min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <h3 className="text-base font-bold text-stone-900 dark:text-white">Fetal Kick Counter</h3>
              </span>
              <span className={`block text-xs text-stone-500 dark:text-stone-400 mt-0.5 ${kickOpen ? '' : 'truncate'}`}>
                {kickOpen
                  ? 'Standard ACOG protocol: Track how long it takes to feel 10 distinct baby kicks or rolls.'
                  : activeKickSessions.length === 0
                    ? 'No session saved yet'
                    : `${activeKickSessions.length} ${activeKickSessions.length === 1 ? 'session' : 'sessions'} saved`}
              </span>
            </span>
            <ChevronDown className={`w-4 h-4 shrink-0 text-stone-400 transition-transform duration-200 ${kickOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Timer Display */}
          {kickOpen && (
          <div
            className="flex items-center gap-3"
            // A count under way is only kept on screen: no automatic reload until it is saved.
            data-bae-open-form={isCounting || kickCount > 0 ? '' : undefined}
          >
            <div className="flex items-center gap-1.5 font-mono text-sm font-semibold bg-stone-100 dark:bg-stone-800 px-3 py-1.5 rounded-lg text-stone-800 dark:text-stone-200">
              <Timer className="w-4 h-4 text-stone-500 dark:text-stone-400" />
              <span>{formatTimer(elapsedSeconds)}</span>
            </div>

            {isCounting ? (
              <button
                onClick={() => setIsCounting(false)}
                className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300"
                title="Pause timer"
              >
                <Pause className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={() => setIsCounting(true)}
                className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300"
                title="Resume timer"
              >
                <Play className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={handleResetKickSession}
              className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300"
              title="Reset"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
          )}
        </div>

        {kickOpen && (
        <>
        {/* Kick Tap Hero Button */}
        <div className="py-6 flex flex-col items-center justify-center">
          <button
            onClick={handleKickTap}
            className="w-36 h-36 rounded-full bg-rose-50 dark:bg-rose-950/40 border-4 border-rose-300 dark:border-rose-800 hover:border-rose-400 dark:hover:border-rose-600 active:scale-95 transition-all flex flex-col items-center justify-center shadow-sm select-none cursor-pointer group"
          >
            <HeartPulse className="w-8 h-8 text-rose-600 dark:text-rose-400 group-hover:scale-110 transition-transform" />
            <span className="text-2xl font-black text-rose-900 dark:text-rose-100 mt-1">{kickCount}/10</span>
            <span className="text-[0.625rem] font-semibold text-rose-700 dark:text-rose-300 uppercase tracking-wider">
              Tap for Kick
            </span>
          </button>
          <span className="text-xs text-stone-500 dark:text-stone-400 mt-3">
            {kickCount === 0
              ? 'Tap button when baby moves or kicks'
              : `${10 - kickCount} kicks remaining to reach target of 10`}
          </span>
        </div>

        {kickSaveError && (
          <p role="alert" className="mt-3 text-xs font-semibold text-rose-700 dark:text-rose-400">
            This session was not saved to the database: {kickSaveError}
          </p>
        )}

        {/* Kick Session History Table */}
        {activeKickSessions.length > 0 && (
          <div className="mt-4 pt-4 border-t border-stone-100 dark:border-stone-800">
            <h4 className="text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">Recent Kick Sessions</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-100 dark:border-stone-800 text-stone-500 dark:text-stone-400 text-[0.6875rem]">
                    <th className="py-2">Date</th>
                    <th className="py-2">Start Time</th>
                    <th className="py-2">Duration</th>
                    <th className="py-2">Kicks</th>
                    <th className="py-2">Notes</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 font-mono text-[0.6875rem] text-stone-700 dark:text-stone-300">
                  {activeKickSessions.map((k) => (
                    <tr key={k.id}>
                      <td className="py-2">{k.date}</td>
                      <td className="py-2">{k.startTime}</td>
                      <td className="py-2">{formatTimer(k.durationSeconds)}</td>
                      <td className="py-2 font-semibold text-emerald-800 dark:text-emerald-400">{k.kicksCount} kicks</td>
                      <td className="py-2 font-sans text-stone-500 dark:text-stone-400">{k.notes || '—'}</td>
                      <td className="py-2 text-right">
                        <button
                          onClick={() => withDeleteConfirm(`kick count ${k.date} ${k.startTime}`, () => deleteKickSession(k.id))}
                          className="text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 underline font-sans text-[0.6875rem]"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {/* Pop-up detail modal for pointers & protocols */}
      <CardDetailPopupModal
        isOpen={isPopupOpen}
        onClose={() => setIsPopupOpen(false)}
        type={popupType}
        profile={activeProfile}
        unitSystem={unitSystem}
        data={{
          gestationalWeeks: ga.weeks || 28,
          gestationalDays: ga.days || 0,
          fruitEmoji: weekData.fruitEmoji || '🍆',
          fruitName: weekData.fruitComparison || 'Eggplant',
          fruitLength: weekData.avgLengthCm ? `${weekData.avgLengthCm} cm (${weekData.avgLengthInches} in)` : '~37.6 cm',
          kicksCount: kickCount,
        }}
      />

      {/* Graduate Fetal Modal */}
      {activeProfile && (
        <GraduateFetalModal
          isOpen={isGraduateModalOpen}
          onClose={() => setIsGraduateModalOpen(false)}
          fetalProfile={activeProfile}
          onGraduated={() => {
            setIsGraduateModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
