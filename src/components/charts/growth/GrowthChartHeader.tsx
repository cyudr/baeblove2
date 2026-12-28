import React from 'react';
import {
  MetricType,
  GROWTH_STANDARD_META,
} from '../../../data/growthStandards';
import { ChildProfile } from '../../../types';
import {
  AgeAxisScaleMode,
  AgeAxisUnit,
} from '../../../utils/ageCalculator';
import { sanitizeTrendDays, trendOptions, trendWindowLabel } from '../../../utils/weightTrend';
import { TrendingUp, Sliders, BookOpen, Calendar, Settings2, Stethoscope } from 'lucide-react';
import {
  type GrowthZoomMode,
  METRIC_TITLES,
  type WeightProjectionResult,
  ZOOM_OPTIONS,
} from './interactiveGrowthChartShared';

export interface GrowthChartHeaderProps {
  allMetricMeasurements: {
        id: string;
        profileId: string;
        date: string;
        ageInDays?: number;
        ageInMonths: number;
        ageInWeeks?: number;
        weightKg?: number;
        lengthCm?: number;
        headCircumferenceCm?: number;
        pediatricianVisit?: boolean;
        notes?: string;
        loggedBy?: string;
        exactDays: number;
        exactMonths: number;
        ageLabel: string;
        val: number;
        percentile: number;
        zScore: number;
        x: number;
        y: number;
    }[];
  controlledMetric: MetricType | undefined;
  effectiveUnit: AgeAxisUnit;
  formulaSettings: import("../../../types").FormulaSettings;
  isCustomZoomed: boolean;
  metric: MetricType;
  onOpenFormulaModal: (() => void) | undefined;
  profile: ChildProfile;
  rangeSummaryLabel: string;
  setCustomXRange: React.Dispatch<React.SetStateAction<[number, number] | null>>;
  setCustomYRange: React.Dispatch<React.SetStateAction<[number, number] | null>>;
  setMetric: React.Dispatch<React.SetStateAction<MetricType>>;
  setShowBands: React.Dispatch<React.SetStateAction<boolean>>;
  setShowProjection: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
  setShowVisits: React.Dispatch<React.SetStateAction<boolean>>;
  setTimeScaleMode: React.Dispatch<React.SetStateAction<AgeAxisScaleMode>>;
  setZoomMode: React.Dispatch<React.SetStateAction<GrowthZoomMode>>;
  showBands: boolean;
  showProjection: boolean;
  showSettings: boolean;
  showVisits: boolean;
  standard: import("../../../data/growthStandards").GrowthStandardMeta;
  timeScaleMode: AgeAxisScaleMode;
  updateFormulaSettings: (updates: Partial<import("../../../types").FormulaSettings>) => void;
  weightProjection: WeightProjectionResult | null;
  zoomMode: GrowthZoomMode;
}

/** Title, settings and range bar of the main growth chart, moved out of InteractiveGrowthChart.tsx with the code unchanged. */
export const GrowthChartHeader: React.FC<GrowthChartHeaderProps> = ({
  allMetricMeasurements,
  controlledMetric,
  effectiveUnit,
  formulaSettings,
  isCustomZoomed,
  metric,
  onOpenFormulaModal,
  profile,
  rangeSummaryLabel,
  setCustomXRange,
  setCustomYRange,
  setMetric,
  setShowBands,
  setShowProjection,
  setShowSettings,
  setShowVisits,
  setTimeScaleMode,
  setZoomMode,
  showBands,
  showProjection,
  showSettings,
  showVisits,
  standard,
  timeScaleMode,
  updateFormulaSettings,
  weightProjection,
  zoomMode,
}) => {
  const trendDays = sanitizeTrendDays(formulaSettings.projectionTrendDays);
  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-stone-900 dark:text-white">
              {METRIC_TITLES[metric]}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {standard.short} {profile.gender === 'boy' ? 'boys' : 'girls'} · {rangeSummaryLabel}
              {isCustomZoomed ? ' · Zoomed' : ''}
              {metric === 'weight' && weightProjection
                ? ` · fitted from daily logs (visits excluded)${weightProjection.trendDays > 0 ? ` · projection follows the ${trendWindowLabel(weightProjection.trendDays).toLowerCase()}` : ''}`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isCustomZoomed && (
              <button
                type="button"
                onClick={() => {
                  setCustomXRange(null);
                  setCustomYRange(null);
                }}
                title="Reset pinch zoom back to selected range"
                className="h-9 px-2.5 text-xs font-semibold rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer"
              >
                Reset zoom
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              aria-expanded={showSettings}
              aria-label="Chart settings"
              title="Chart settings: age unit, growth standard, lines shown"
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                showSettings
                  ? 'bg-stone-100 dark:bg-stone-800 border-stone-300 dark:border-stone-600 text-stone-900 dark:text-white'
                  : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              <Settings2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showSettings && (
          <div className="flex flex-col gap-2.5 p-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Age axis</span>
              <div className="inline-flex p-0.5 bg-stone-100 dark:bg-stone-800 rounded-xl border border-stone-200/60 dark:border-stone-700/60">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'days', label: 'Days' },
                    { id: 'weeks', label: 'Weeks' },
                    { id: 'months', label: 'Months' },
                    { id: 'years', label: 'Years' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTimeScaleMode(opt.id)}
                    title={
                      opt.id === 'auto'
                        ? `Automatically picks Days/Weeks/Months/Years (currently ${effectiveUnit})`
                        : `Show X-axis in ${opt.label}`
                    }
                    className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 cursor-pointer ${
                      timeScaleMode === opt.id
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.id === 'auto' && <Calendar className="w-3 h-3" />}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Standard</span>
              <div className="inline-flex p-0.5 bg-stone-100 dark:bg-stone-800 rounded-xl border border-stone-200/60 dark:border-stone-700/60">
                {(['who', 'sg'] as const).map((id) => {
                  const isActive = (formulaSettings.growthStandard === 'sg' ? 'sg' : 'who') === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateFormulaSettings({ growthStandard: id })}
                      aria-pressed={isActive}
                      title={GROWTH_STANDARD_META[id].name}
                      className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                      }`}
                    >
                      {GROWTH_STANDARD_META[id].short}
                    </button>
                  );
                })}
              </div>
              {onOpenFormulaModal && (
                <button
                  type="button"
                  onClick={onOpenFormulaModal}
                  title="View the growth standard formulas and sources"
                  className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Formulas and sources</span>
                </button>
              )}
            </div>
            {metric === 'weight' && (
              <label className="flex flex-wrap items-center gap-2">
                <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                  Projection follows
                </span>
                <select
                  value={trendDays}
                  onChange={(e) => updateFormulaSettings({ projectionTrendDays: Number(e.target.value) })}
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                >
                  {trendOptions(trendDays).map((o) => (
                    <option key={o.days} value={o.days}>
                      {o.text}
                    </option>
                  ))}
                </select>
              </label>
            )}
<div role="group" aria-label="Chart layers" className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Show</span>
              <button
                type="button"
                onClick={() => setShowBands((prev) => !prev)}
                aria-pressed={showBands}
                title={`Show or hide the ${standard.short} ${standard.innerBandLabel} and 3rd–97th percentile bands`}
                className={`h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${showBands ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300' : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-300'}`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{standard.short} bands</span>
              </button>
              {metric === 'weight' && weightProjection && (
                <button
                  type="button"
                  onClick={() => setShowProjection((prev) => !prev)}
                  aria-pressed={showProjection}
                  title={`Fitted line (${weightProjection.smoothingFullLabel}) and the projection with its likely range (about 2 in 3 weigh-ins), ~${weightProjection.slopeGramsPerDay >= 0 ? '+' : ''}${weightProjection.slopeGramsPerDay} g/day on average over the ${Math.round(weightProjection.endDay - weightProjection.startDay)} days shown`}
                  className={`h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${showProjection ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300' : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-300'}`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Fitted &amp; projection</span>
                </button>
              )}
              {allMetricMeasurements.some((m) => m.pediatricianVisit) && (
                <button
                  type="button"
                  onClick={() => setShowVisits((prev) => !prev)}
                  aria-pressed={showVisits}
                  title="Show or hide pediatrician-visit measurements (never used for the fitted line or projection)"
                  className={`h-9 px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${showVisits ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-300' : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-300'}`}
                >
                  <Stethoscope className="w-3.5 h-3.5" />
                  <span>Visits</span>
                </button>
              )}
            </div>
            <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Age calculated from birthday ({profile.dateOfEvent}) against the {standard.name}.
            </p>
          </div>
        )}

        {controlledMetric === undefined && (
          <div
            role="group"
            aria-label="Metric"
            className="grid grid-cols-3 gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl"
          >
            {(
              [
                { id: 'weight', label: 'Weight' },
                { id: 'length', label: 'Length' },
                { id: 'headCircumference', label: 'Head' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                aria-pressed={metric === opt.id}
                className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  metric === opt.id
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        <div
          role="group"
          aria-label="Time range"
          className="grid grid-cols-6 gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl"
        >
          {ZOOM_OPTIONS.map((opt) => {
            const active = !isCustomZoomed && zoomMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={active}
                onClick={() => {
                  setZoomMode(opt.id);
                  setCustomXRange(null);
                  setCustomYRange(null);
                }}
                className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
