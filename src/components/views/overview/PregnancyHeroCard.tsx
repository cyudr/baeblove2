import React from 'react';
import { InstallAppButton } from '../../common/InstallAppButton';
import {
  Sparkles,
  Plus,
  HeartPulse,
  Baby,
  History,
} from 'lucide-react';
import { ProfileIcon } from '../../common/ProfileIcon';
import type { PopupCardType } from '../../modals/CardDetailPopupModal';

import {
  type OverviewPopupChartKind,
} from './overviewShared';

export interface PregnancyHeroCardProps {
  activeBabyWeekStage: import("../../../data/stagesExpectationsData").BabyWeekStage | null;
  activeFetalStage: import("../../../data/stagesExpectationsData").FetalWeekStage | null;
  activeProfile: import("../../../types").ChildProfile;
  currentBabyAgeLabel: string;
  currentBabyWeeks: number;
  currentTrimester: number;
  daysToDueDate: number;
  formulaSettings: import("../../../types").FormulaSettings;
  gestationalAgeInfo: {
        weeks: number;
        days: number;
        totalDays: number;
    } | null;
  installMode: import("../../../hooks/useInstallPrompt").InstallMode;
  isBaby: boolean;
  onOpenLogModal: () => void;
  openPointerModal: (title: string, desc: string, evidence?: string, actionSteps?: string[], whenToConsult?: string, badge?: string, category?: string, metrics?: Array<{
        label: string;
        value: string;
        sub?: string;
    }>, chartKind?: OverviewPopupChartKind) => void;
  openPopup: (type: PopupCardType, chartKind?: OverviewPopupChartKind) => void;
  pregnancyPercent: number;
  setIsGraduateModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsHistoryModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

/** Header card of the Overview screen (pregnancy profiles), moved out of GrowthDashboardView.tsx with its code unchanged. */
export const PregnancyHeroCard: React.FC<PregnancyHeroCardProps> = ({
  activeBabyWeekStage,
  activeFetalStage,
  activeProfile,
  currentBabyAgeLabel,
  currentBabyWeeks,
  currentTrimester,
  daysToDueDate,
  formulaSettings,
  gestationalAgeInfo,
  installMode,
  isBaby,
  onOpenLogModal,
  openPointerModal,
  openPopup,
  pregnancyPercent,
  setIsGraduateModalOpen,
  setIsHistoryModalOpen,
}) => {
  return (
    <>
        {!isBaby && (
        <section
          id="card-cockpit"
          className={`relative overflow-hidden rounded-3xl border p-5 sm:p-6 md:p-7 shadow-xs transition-colors ${
            isBaby
              ? 'bg-white dark:bg-stone-900 bg-linear-to-br from-emerald-50/90 via-teal-50/50 to-amber-50/50 dark:from-emerald-950/40 dark:via-stone-900 dark:to-teal-950/35 border-emerald-200/70 dark:border-emerald-900/50'
              : 'bg-white dark:bg-stone-900 bg-linear-to-br from-rose-50/90 via-amber-50/60 to-orange-50/50 dark:from-rose-950/40 dark:via-stone-900 dark:to-amber-950/35 border-rose-200/70 dark:border-rose-900/50'
          }`}
        >
          {/* Decorative ambient glow orb */}
          <div
            className={`absolute -top-14 -right-14 w-52 h-52 rounded-full blur-2xl pointer-events-none ${
              isBaby
                ? 'bg-emerald-200/40 dark:bg-emerald-500/10'
                : 'bg-rose-200/40 dark:bg-rose-500/10'
            }`}
          />

          {/* Top-right: install web app (hidden once installed) */}
          <InstallAppButton className="absolute top-3 right-3 z-20" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Left: Interactive Stage Emblem & Profile Identity */}
            <div className={`flex items-start sm:items-center gap-4 min-w-0 ${installMode ? 'pr-24 md:pr-0' : ''}`}>
              <button
                type="button"
                onClick={() => openPopup(isBaby ? 'baby-stage' : 'fetal-heartbeat')}
                title={isBaby ? 'View active stage overview' : 'View fetal cardiac rhythm & physiology'}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl shrink-0 shadow-sm transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <ProfileIcon profile={activeProfile} className="w-full h-full" />
              </button>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openPopup(isBaby ? 'baby-stage' : 'fetal-gestational-age', !isBaby ? 'fetal-biometrics' : null)}
                    className={`text-[0.6875rem] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer ${
                      isBaby
                        ? 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70 hover:bg-emerald-200/70'
                        : 'bg-rose-100/80 dark:bg-rose-950/70 text-rose-900 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70 hover:bg-rose-200/70'
                    }`}
                  >
                    {isBaby
                      ? `${currentBabyAgeLabel} · Week ${currentBabyWeeks}`
                      : `Trimester ${currentTrimester} · Week ${gestationalAgeInfo?.weeks}, Day ${gestationalAgeInfo?.days}`}
                  </button>
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400 capitalize">
                    {activeProfile.gender === 'undisclosed' ? 'Surprise' : activeProfile.gender}
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-white tracking-tight break-words">
                  {activeProfile.name}
                </h1>

                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 font-medium leading-snug max-w-2xl">
                  {isBaby
                    ? `${activeBabyWeekStage?.stageTitle || `Week ${currentBabyWeeks} Growth`} · Born ${activeProfile.dateOfEvent.slice(0, 10)}`
                    : `${activeFetalStage?.fruitEmoji || '🌱'} Size of a ${activeFetalStage?.fruitComparison || 'growing baby'} · Due ${activeProfile.dateOfEvent.slice(0, 10)} (${daysToDueDate}d remaining)`}
                </p>
              </div>
            </div>

            {/* Right: Primary Profile & Logging Actions */}
            <div className="flex items-center gap-2 self-start md:self-center shrink-0 flex-wrap">
              {!isBaby && (
                <button
                  type="button"
                  onClick={() => setIsGraduateModalOpen(true)}
                  className="px-3.5 py-2 text-xs font-bold rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Baby className="w-3.5 h-3.5" />
                  <span>Graduate to Baby</span>
                </button>
              )}

              {isBaby && activeProfile.attachedFetalProfileId && (
                <button
                  type="button"
                  onClick={() => setIsHistoryModalOpen(true)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-950/60 dark:hover:bg-amber-900 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>In-Womb Journey</span>
                </button>
              )}

              {!isBaby && (
                <button
                  type="button"
                  onClick={onOpenLogModal}
                  className="px-3.5 py-2 text-xs font-bold rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 shadow-xs transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log Ultrasound</span>
                </button>
              )}
            </div>
          </div>

          {/* Bottom Interactive Cockpit Strip (pregnancy only) */}
          {!isBaby && (
          <div
            className={`relative z-10 mt-4 pt-3.5 border-t flex flex-wrap items-center justify-between gap-2.5 text-xs ${
              isBaby
                ? 'border-emerald-200/60 dark:border-emerald-900/40'
                : 'border-rose-200/60 dark:border-rose-900/40'
            }`}
          >
              <div className="w-full space-y-2.5">
                <div className="flex items-center justify-between text-[0.6875rem] font-medium text-stone-600 dark:text-stone-300 tabular-nums">
                  <span>Gestation Progress</span>
                  <span className="font-bold text-rose-800 dark:text-rose-300">
                    {pregnancyPercent}% · {daysToDueDate} days to due date
                  </span>
                </div>
                <div className="w-full h-2 bg-white/80 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-rose-500 to-amber-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(4, pregnancyPercent)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => openPopup('fetal-heartbeat')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/75 dark:bg-stone-800/70 hover:bg-white dark:hover:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70 text-rose-800 dark:text-rose-300 font-semibold transition-colors cursor-pointer"
                  >
                    <HeartPulse className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    <span>Fetal Heartbeat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openPointerModal(
                        'Prenatal Profile & Calibration',
                        `Current active pregnancy profile: ${activeProfile.name}. Fetal weight and biometric curves calibrate against ${formulaSettings.fetalEfwFormula.toUpperCase()} ultrasound regression standards and ${formulaSettings.gestationalMethod} gestational dating.`,
                        'Fetal biometric reference curves (BPD, HC, AC, FL, and EFW) are calibrated by gestational week from ultrasound regression standards.',
                        [
                          'Verify estimated due date accuracy for gestational week alignment',
                          'Log serial ultrasound measurements as scans are completed',
                          'Configure your preferred EFW formula in Settings → Formulas',
                        ],
                        'Share serial ultrasound biometrics with your OB-GYN provider.',
                        'Profile Metadata',
                        'Obstetric Calibration'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/75 dark:bg-stone-800/70 hover:bg-white dark:hover:bg-stone-800 border border-stone-200/70 dark:border-stone-700/70 text-amber-900 dark:text-amber-300 font-semibold transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{formulaSettings.fetalEfwFormula.toUpperCase()} Calibration</span>
                  </button>
                </div>
              </div>
          </div>
          )}
        </section>
        )}
    </>
  );
};
