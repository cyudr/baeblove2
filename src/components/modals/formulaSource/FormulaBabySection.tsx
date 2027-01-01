import type { PerFeedTarget } from '../../../utils/feedSizeLimits';
import React from 'react';
import type { FormulaModalTab } from '../FormulaSourceModal';
import {
  GROWTH_STANDARD_META,
  UnitConverter,
} from '../../../data/growthStandards';
import { APP_CONFIG } from '../../../appConfig';
import { DEFAULT_MILK_FORMULA, MIN_MILK_TARGET_AGE_DAYS } from '../../../utils/careInterpreter';
import {
  GROWTH_SMOOTHING_OPTIONS,
  getGrowthSmoothingFullLabel,
} from '../../../utils/growthSmoothing';
import { trendOptions } from '../../../utils/weightTrend';
import {
  GrowthSmoothingMethod,
} from '../../../types';
import { Check, Calculator, Sliders, Sparkles, RotateCcw } from 'lucide-react';

const TREND = APP_CONFIG.clinical.weightProjection.trend;

export interface FormulaBabySectionProps {
  activeGrowthFormulaConfig: import("../../../types").GrowthFormulaConfig;
  activeMilkFormulaConfig: import("../../../appConfig").MilkFormulaConfig;
  activeTab: FormulaModalTab;
  babyHcPoint: import("../../../data/growthStandards").WHODataPoint | null;
  babyHcResult: {
        percentile: number;
        zScore: number;
        p50: number;
    } | null;
  babyLengthPoint: import("../../../data/growthStandards").WHODataPoint | null;
  babyLengthResult: {
        percentile: number;
        zScore: number;
        p50: number;
    } | null;
  babySandboxAgeMonths: string;
  babySandboxGender: "boy" | "girl";
  babySandboxHcCm: string;
  babySandboxLengthCm: string;
  babySandboxWeightKg: string;
  babyWeightPoint: import("../../../data/growthStandards").WHODataPoint | null;
  babyWeightResult: {
        percentile: number;
        zScore: number;
        p50: number;
    } | null;
  bandRange: (pt: {
        p50: number;
        p10?: number;
        p15: number;
        p85: number;
        p90?: number;
    }) => {
        low: number;
        high: number;
    };
  growthDaysInput: string;
  growthFormulaFeedback: {
        type: 'success' | 'error';
        message: string;
    } | null;
  growthSmoothInput: GrowthSmoothingMethod;
  growthStd: import("../../../data/growthStandards").GrowthStandardMeta;
  handleResetGrowthFormula: () => Promise<void>;
  handleSaveGrowthFormula: (e: React.FormEvent) => Promise<void>;
  isBaby: boolean;
  isSandboxMilkTargetEligible: boolean;
  isSavingGrowthFormula: boolean;
  milkMaxMl: number | null;
  milkMinMl: number | null;
  milkPerFeed: PerFeedTarget | null;
  milkTargetMl: number | null;
  setActiveTab: React.Dispatch<React.SetStateAction<FormulaModalTab>>;
  setBabySandboxAgeMonths: React.Dispatch<React.SetStateAction<string>>;
  setBabySandboxGender: React.Dispatch<React.SetStateAction<"boy" | "girl">>;
  setBabySandboxHcCm: React.Dispatch<React.SetStateAction<string>>;
  setBabySandboxLengthCm: React.Dispatch<React.SetStateAction<string>>;
  setBabySandboxWeightKg: React.Dispatch<React.SetStateAction<string>>;
  setGrowthDaysInput: React.Dispatch<React.SetStateAction<string>>;
  setGrowthSmoothInput: React.Dispatch<React.SetStateAction<GrowthSmoothingMethod>>;
  setVelocityDaysInput: React.Dispatch<React.SetStateAction<string>>;
  unitSystem: import("../../../types").UnitSystem;
  updateFormulaSettings: (updates: Partial<import("../../../types").FormulaSettings>) => void;
  velocityDaysInput: string;
  /** Days of fitted trend the weight projection follows; 0 = off. */
  trendDaysInput: number;
  setTrendDaysInput: (days: number) => void;
  savedTrendDays: number;
}

/** Baby and toddler formulas section of the formula pop-up, moved out of FormulaSourceModal.tsx with its code unchanged. */
export const FormulaBabySection: React.FC<FormulaBabySectionProps> = ({
  activeGrowthFormulaConfig,
  activeMilkFormulaConfig,
  activeTab,
  babyHcPoint,
  babyHcResult,
  babyLengthPoint,
  babyLengthResult,
  babySandboxAgeMonths,
  babySandboxGender,
  babySandboxHcCm,
  babySandboxLengthCm,
  babySandboxWeightKg,
  babyWeightPoint,
  babyWeightResult,
  bandRange,
  growthDaysInput,
  growthFormulaFeedback,
  growthSmoothInput,
  growthStd,
  handleResetGrowthFormula,
  handleSaveGrowthFormula,
  isBaby,
  isSandboxMilkTargetEligible,
  isSavingGrowthFormula,
  milkMaxMl,
  milkMinMl,
  milkPerFeed,
  milkTargetMl,
  setActiveTab,
  setBabySandboxAgeMonths,
  setBabySandboxGender,
  setBabySandboxHcCm,
  setBabySandboxLengthCm,
  setBabySandboxWeightKg,
  setGrowthDaysInput,
  setGrowthSmoothInput,
  setVelocityDaysInput,
  unitSystem,
  updateFormulaSettings,
  velocityDaysInput,
  trendDaysInput,
  setTrendDaysInput,
  savedTrendDays,
}) => {
  return (
    <>
        {isBaby && (
          <>
            {/* Baby/Toddler Tab Switcher */}
            <div className="flex items-center gap-1.5 mt-4 pb-2 border-b border-stone-100 dark:border-stone-800 overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => setActiveTab('who')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'who'
                    ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-stone-800'
                }`}
              >
                Growth standards
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pediatric-formulas')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'pediatric-formulas'
                    ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-stone-800'
                }`}
              >
                Feeding, Weight Gain &amp; Vitals
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('baby-sandbox')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'baby-sandbox'
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-stone-800'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Growth &amp; Feeding Sandbox</span>
              </button>
            </div>

            {/* BABY TAB 1: WHO LMS GROWTH STANDARDS */}
            {activeTab === 'who' && (
              <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto pr-1 text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                {/* Growth standard picker: WHO (default) or the Singapore charts from the HPB Child Health Booklet */}
                <div className="p-4 bg-white dark:bg-stone-800/60 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-2.5">
                  <h4 className="text-sm font-bold text-stone-900 dark:text-white">Growth standard for charts and percentiles</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(['who', 'sg'] as const).map((id) => {
                      const meta = GROWTH_STANDARD_META[id];
                      const isActive = growthStd.id === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => updateFormulaSettings({ growthStandard: id })}
                          aria-pressed={isActive}
                          className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700'
                              : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-700 hover:border-stone-300 dark:hover:border-stone-600'
                          }`}
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-stone-900 dark:text-white">{meta.short}</span>
                            {isActive && <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />}
                          </span>
                          <span className="block text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">{meta.name}</span>
                          <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-500 mt-0.5">
                            Bands: 3rd–97th and {meta.innerBandLabel} · {meta.maxMonths > 36 ? `0–${meta.maxMonths / 12} years` : `0–${meta.maxMonths} months`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Applies to every growth chart, percentile, weight trend and projection in the app. Saved with your settings.
                  </p>
                </div>

                <div className="p-4 bg-sky-50/60 dark:bg-sky-950/30 rounded-2xl border border-sky-200/80 dark:border-sky-900/40 space-y-2">
                  <h4 className="text-sm font-bold text-sky-950 dark:text-sky-200">
                    Singapore growth charts (HPB Child Health Booklet, 0–18 years)
                  </h4>
                  <p>
                    The percentile charts printed in Singapore&apos;s Child Health Booklet, from the Anthropometric Study on Pre-School Children in Singapore (2000, National Healthcare Group Polyclinics): weight, height/length, head circumference and BMI for boys and girls, with the 3rd, 10th, 25th, 50th, 75th, 90th and 97th percentiles.
                  </p>
                  <p>
                    The booklet prints charts, not tables. baeblove reads each curve from the booklet PDF at every month (exactly as drawn), then fits L, M and S to the seven curves for each month so percentiles and z-scores between the lines follow the booklet. The fit matches every printed curve to within 0.01 kg or cm.
                  </p>
                  <p>
                    <a
                      href={GROWTH_STANDARD_META.sg.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2 font-semibold text-sky-800 dark:text-sky-300"
                    >
                      HealthHub: Child Health Booklet
                    </a>
                  </p>
                </div>

                <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/40 space-y-2.5">
                  <h4 className="text-sm font-bold text-emerald-950 dark:text-emerald-300">
                    World Health Organization (WHO) Child Growth Standards (2006, 0–60 Months)
                  </h4>
                  <p>
                    The WHO Multicentre Growth Reference Study (MGRS) assessed 8,440 healthy breastfed infants and toddlers across six diverse countries (Brazil, Ghana, India, Norway, Oman, USA) raised in optimal socio-environmental conditions.
                  </p>
                  <div className="font-mono text-[0.6875rem] p-2.5 bg-white dark:bg-stone-800 rounded-xl border border-emerald-200 dark:border-stone-700 text-emerald-950 dark:text-emerald-300 space-y-1">
                    <div>Z-Score (L ≠ 0): Z = [ (X / M)^L − 1 ] / (L · S)</div>
                    <div>Z-Score (L = 0): Z = ln(X / M) / S</div>
                    <div>Percentile: P = Φ(Z) × 100  (Standard Normal CDF)</div>
                  </div>
                  <ul className="space-y-1 list-disc list-inside text-stone-600 dark:text-stone-400 pt-1">
                    <li>
                      <strong>L (Lambda):</strong> Box-Cox power transformation parameter correcting for distribution skewness.
                    </li>
                    <li>
                      <strong>M (Mu):</strong> Sex- and age-specific median (50th percentile) interpolated for exact age in months.
                    </li>
                    <li>
                      <strong>S (Sigma):</strong> Generalized coefficient of variation defining expected spread across percentiles (3rd, 15th, 50th, 85th, 97th).
                    </li>
                    <li>
                      <strong>Age Normalization:</strong> Exact Months = Days since Birth ÷ 30.4375 (WHO clinical average month = 365.25 ÷ 12).
                    </li>
                  </ul>
                </div>

                <div className="p-4 bg-indigo-50/50 dark:bg-indigo-950/25 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/40 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-indigo-950 dark:text-indigo-200">
                      Weight Projection &amp; Likely Range (Cole, 1995)
                    </h4>
                    <span className="text-[0.6875rem] font-medium text-indigo-800 dark:text-indigo-300">
                      Arch Dis Child 1995;73(1):8–16
                    </span>
                  </div>
                  <p>
                    Weight projections on the WHO chart use Cole&apos;s conditional Z-score model anchored on the active smoothed weight ({' '}
                    <strong>
                      {getGrowthSmoothingFullLabel(
                        activeGrowthFormulaConfig.growthSmooth,
                        activeGrowthFormulaConfig.growthDays
                      )}
                    </strong>{' '}
                    in WHO 2006 LMS Z-space), coupled with the inverse WHO 2006 LMS Box-Cox curve to smooth day-to-day scale fluctuations and capture natural infant growth deceleration.
                  </p>
                  <div className="font-mono text-[0.6875rem] p-2.5 bg-white dark:bg-stone-800 rounded-xl border border-indigo-200/70 dark:border-stone-700 text-indigo-950 dark:text-indigo-200 space-y-1">
                    <div>
                      z_smooth(t₁) ={' '}
                      {activeGrowthFormulaConfig.growthSmooth === 'loess'
                        ? `robust LOESS(z, bandwidth = ${activeGrowthFormulaConfig.growthDays}d)`
                        : activeGrowthFormulaConfig.growthSmooth === 'ewma'
                          ? `EWMA(z, span = ${activeGrowthFormulaConfig.growthDays}d)`
                          : activeGrowthFormulaConfig.growthSmooth === 'none'
                            ? 'z(t₁)  (unsmoothed)'
                            : `(1 / n) · Σ zᵢ  within [t₁ − ${activeGrowthFormulaConfig.growthDays}d, t₁]`}
                    </div>
                    <div>r(t₁, t₂) = [ (t₁ + 1) / (t₂ + 1) ]^0.42  (age t in months)</div>
                    <div>
                      ẑ(t₂ | t₁) = μ_channel + r(t₁, t₂) · (z_smooth(t₁) − μ_channel)
                      {savedTrendDays > 0 ? ' + trend(d)' : ''}
                    </div>
                    {savedTrendDays > 0 && (
                      <div>
                        trend(d) = b · {TREND.fadeDays} · (1 − e^(−d / {TREND.fadeDays})), d = days ahead, b = slope of z_smooth per day over
                        [t₁ − {savedTrendDays}d, t₁], newer days counting for more
                      </div>
                    )}
                    <div>range(t₂) = √( scatter² + k² · (1 − r(t₁, t₂)²) )</div>
                    <div>Ŵ(t) = M(t) · [ 1 + L(t) · S(t) · ẑ(t) ]^(1 / L(t))</div>
                  </div>
                  {savedTrendDays > 0 && (
                    <p>
                      The recent trend is included: if the fitted weight has been climbing or slipping through the
                      percentiles, the projection carries on that way and levels off within a few weeks. Few weigh-ins count for less.
                    </p>
                  )}
                  <p className="text-stone-600 dark:text-stone-400">
                    The shaded range is where about 2 in 3 weigh-ins are expected. Scatter is how far single weigh-ins usually fall from the fitted line, and k is how well this method would have predicted your baby&apos;s earlier weigh-ins (1 = as for babies in general). It narrows as you log more. Weigh-ins are placed by clock time, and checkup weights are left out because clinic scales differ.
                  </p>
                </div>

                {/* Live Growth Smoothing & Velocity Configuration (synced with `public."appConfig"`) */}
                <form
                  onSubmit={handleSaveGrowthFormula}
                  className="p-4 bg-white dark:bg-stone-800/60 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Growth Smoothing &amp; Weight Gain</span>
                      </h5>
                      <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">
                        Synced to Supabase <code className="font-mono">appConfig</code> (
                        <code className="font-mono">growthSmooth</code>,{' '}
                        <code className="font-mono">growthDays</code>,{' '}
                        <code className="font-mono">velocityDays</code>). Anchors both Cole projection and daily milk targets. The projection trend is synced too, for all devices.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleResetGrowthFormula()}
                      disabled={isSavingGrowthFormula}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="growth-smooth-method"
                        className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1"
                      >
                        Smoothing Method
                      </label>
                      <select
                        id="growth-smooth-method"
                        value={growthSmoothInput}
                        onChange={(e) =>
                          setGrowthSmoothInput(e.target.value as GrowthSmoothingMethod)
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      >
                        {GROWTH_SMOOTHING_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="growth-smooth-days"
                        className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1"
                      >
                        Smoothing Window (days)
                      </label>
                      <input
                        id="growth-smooth-days"
                        type="number" inputMode="decimal"
                        min={APP_CONFIG.clinical.weightProjection.minWindowDays}
                        max={APP_CONFIG.clinical.weightProjection.maxWindowDays}
                        value={growthDaysInput}
                        onChange={(e) => setGrowthDaysInput(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="velocity-lookback-days"
                        className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1"
                      >
                        Weight Gain Over (days)
                      </label>
                      <input
                        id="velocity-lookback-days"
                        type="number" inputMode="decimal"
                        min={APP_CONFIG.clinical.weightProjection.minWindowDays}
                        max={APP_CONFIG.clinical.weightProjection.maxWindowDays}
                        value={velocityDaysInput}
                        onChange={(e) => setVelocityDaysInput(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="projection-trend-days"
                        className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1"
                      >
                        Weight Projection Follows
                      </label>
                      <select
                        id="projection-trend-days"
                        value={trendDaysInput}
                        onChange={(e) => setTrendDaysInput(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 text-xs bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      >
                        {trendOptions(trendDaysInput).map((o) => (
                          <option key={o.days} value={o.days}>
                            {o.text}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      {
                        GROWTH_SMOOTHING_OPTIONS.find((o) => o.id === growthSmoothInput)
                          ?.description
                      }
                    </span>
                    <button
                      type="submit"
                      disabled={isSavingGrowthFormula}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-stone-950 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isSavingGrowthFormula ? 'Saving...' : 'Save'}</span>
                    </button>
                  </div>

                  {growthFormulaFeedback && (
                    <div
                      className={`px-3 py-1.5 rounded-xl text-[0.6875rem] font-medium ${
                        growthFormulaFeedback.type === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                      }`}
                    >
                      {growthFormulaFeedback.message}
                    </div>
                  )}
                </form>

                <div className="p-4 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-2">
                  <h5 className="font-bold text-stone-900 dark:text-white">
                    Why WHO Standards vs. CDC 2000 Reference?
                  </h5>
                  <p>
                    The AAP (American Academy of Pediatrics) and CDC officially recommend using <strong>WHO Growth Standards</strong> for infants and toddlers aged 0 to 24 months (and extended through 60 months) because they describe how children <em>should grow under optimal conditions</em> (prescriptive), rather than historical descriptive samples.
                  </p>
                </div>
              </div>
            )}

            {/* BABY TAB 2: FEEDING, VELOCITY & VITALS FORMULAS */}
            {activeTab === 'pediatric-formulas' && (
              <div className="mt-4 space-y-3.5 max-h-[60vh] overflow-y-auto pr-1 text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                {/* Daily Milk Intake Target */}
                <div className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-stone-900 dark:text-white">
                      Weight-Based Daily Milk Intake Target
                    </h4>
                    <span className="text-[0.6875rem] font-mono text-emerald-800 dark:text-emerald-300">
                      Default: {DEFAULT_MILK_FORMULA.minMlPerKg}–{DEFAULT_MILK_FORMULA.maxMlPerKg} mL/kg/day
                    </span>
                  </div>
                  <div className="font-mono text-[0.6875rem] p-2.5 bg-white dark:bg-stone-800 rounded-xl border border-stone-200/70 dark:border-stone-700 space-y-1 text-stone-800 dark:text-stone-200">
                    <div>Eligibility = Day {MIN_MILK_TARGET_AGE_DAYS} onwards</div>
                    <div>
                      Weight Basis = Smoothed Weight (
                      {getGrowthSmoothingFullLabel(
                        activeGrowthFormulaConfig.growthSmooth,
                        activeGrowthFormulaConfig.growthDays
                      )}
                      )
                    </div>
                    <div>Daily Min (mL) = Smoothed Weight (kg) × x mL/kg</div>
                    <div>Daily Max (mL) = Smoothed Weight (kg) × y mL/kg</div>
                    <div>Daily Target (mL) = Min + (Max − Min) × (z / 100)</div>
                    <div>Per-Feed Target (mL) = Daily Target ÷ Feeds per Day</div>
                  </div>
                  <p className="text-stone-600 dark:text-stone-400">
                    Applies from Day {MIN_MILK_TARGET_AGE_DAYS} onwards in the Routine tab and Feeding Rhythm chart, anchored on baby&apos;s smoothed weight ({getGrowthSmoothingFullLabel(activeGrowthFormulaConfig.growthSmooth, activeGrowthFormulaConfig.growthDays)}) so single-day weigh-in swings do not cause abrupt feeding target jumps.
                  </p>
                </div>

                {/* Weight Gain Velocity */}
                <div className="p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-800/40 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-stone-900 dark:text-white">
                      Weight Gain (g/day)
                    </h4>
                    <span className="text-[0.6875rem] font-mono text-emerald-700 dark:text-emerald-400">
                      Over {activeGrowthFormulaConfig.velocityDays} days
                    </span>
                  </div>
                  <div className="font-mono text-[0.6875rem] p-2.5 bg-stone-50 dark:bg-stone-800 rounded-xl border border-stone-200/70 dark:border-stone-700 text-stone-800 dark:text-stone-200">
                    g/day = (latest fitted weight − fitted weight {activeGrowthFormulaConfig.velocityDays} days earlier, in g) ÷ days between
                  </div>
                  <p className="text-stone-600 dark:text-stone-400">
                    Uses the fitted weight (the line on the chart), because single weigh-ins swing with feeds, diapers and the time of day. If there is no weigh-in that far back, the nearest one is used and the days shown change with it. Nothing is shown under {APP_CONFIG.clinical.weightProjection.minGainSpanDays} days. Clinic weights are left out, as on the fitted line. The median beside it on the Growth tab is the chart&apos;s, at the same age.
                  </p>
                </div>

                {/* Body Temperature Classification */}
                <div className="p-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-800/40 space-y-2">
                  <h4 className="text-sm font-bold text-stone-900 dark:text-white">
                    Pediatric Body Temperature Bands
                  </h4>
                  <div className="font-mono text-[0.6875rem] p-2.5 bg-stone-50 dark:bg-stone-800 rounded-xl border border-stone-200/70 dark:border-stone-700 space-y-1 text-stone-800 dark:text-stone-200">
                    <div>°F = (°C × 9 / 5) + 32</div>
                    <div>
                      Low: &lt; {APP_CONFIG.clinical.temperatureC.lowMaxExclusive.toFixed(1)}°C · Normal:{' '}
                      {APP_CONFIG.clinical.temperatureC.lowMaxExclusive.toFixed(1)}–
                      {APP_CONFIG.clinical.temperatureC.normalMaxInclusive.toFixed(1)}°C · Elevated:{' '}
                      {(APP_CONFIG.clinical.temperatureC.normalMaxInclusive + 0.1).toFixed(1)}–
                      {(APP_CONFIG.clinical.temperatureC.feverMinInclusive - 0.1).toFixed(1)}°C · Fever: ≥{' '}
                      {APP_CONFIG.clinical.temperatureC.feverMinInclusive.toFixed(1)}°C
                    </div>
                  </div>
                  <p className="text-stone-600 dark:text-stone-400">
                    Standard pediatric clinical thresholds applied to daily temperature logs. For infants under 3 months, a temperature of {APP_CONFIG.clinical.temperatureC.feverMinInclusive.toFixed(1)}°C ({((APP_CONFIG.clinical.temperatureC.feverMinInclusive * 9) / 5 + 32).toFixed(1)}°F) or higher warrants prompt medical evaluation.
                  </p>
                </div>
              </div>
            )}

            {/* BABY TAB 3: WHO & FEEDING SANDBOX */}
            {activeTab === 'baby-sandbox' && (
              <div className="mt-4 space-y-4">
                <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-xl border border-emerald-200/60 dark:border-emerald-900/40 text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Live Growth &amp; Feeding Sandbox:</strong> Test any age (0–60 months) and anthropometric measurements to compute percentiles and Z-scores against the active standard ({growthStd.name}), and daily milk targets.
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Age (months)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      min="0"
                      max="60"
                      step="0.5"
                      value={babySandboxAgeMonths}
                      onChange={(e) => setBabySandboxAgeMonths(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Sex
                    </label>
                    <select
                      value={babySandboxGender}
                      onChange={(e) => setBabySandboxGender(e.target.value as 'boy' | 'girl')}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-semibold"
                    >
                      <option value="boy">Boy</option>
                      <option value="girl">Girl</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Weight (kg)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      step="0.001"
                      min="0"
                      value={babySandboxWeightKg}
                      onChange={(e) => setBabySandboxWeightKg(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Length (cm)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      step="0.1"
                      min="0"
                      value={babySandboxLengthCm}
                      onChange={(e) => setBabySandboxLengthCm(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      Head Circ. (cm)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      step="0.1"
                      min="0"
                      value={babySandboxHcCm}
                      onChange={(e) => setBabySandboxHcCm(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                </div>

                {/* WHO Results Table */}
                <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-stone-700">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-stone-50 dark:bg-stone-800 border-b border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 font-semibold text-[0.6875rem]">
                        <th className="py-2.5 px-3">Metric</th>
                        <th className="py-2.5 px-3">{growthStd.short} Median (50th)</th>
                        <th className="py-2.5 px-3">Expected ({growthStd.innerBandLabel})</th>
                        <th className="py-2.5 px-3">Z-Score</th>
                        <th className="py-2.5 px-3 text-right">{growthStd.short} Percentile</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800 font-mono text-xs">
                      <tr>
                        <td className="py-2 px-3 font-sans font-semibold text-stone-800 dark:text-stone-200">
                          Weight
                        </td>
                        <td className="py-2 px-3 text-stone-700 dark:text-stone-300">
                          {babyWeightPoint ? UnitConverter.formatWeight(babyWeightPoint.p50, unitSystem) : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-500 dark:text-stone-400">
                          {babyWeightPoint
                            ? `${UnitConverter.formatWeight(bandRange(babyWeightPoint).low, unitSystem)} – ${UnitConverter.formatWeight(bandRange(babyWeightPoint).high, unitSystem)}`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-700 dark:text-stone-300">
                          {babyWeightResult
                            ? `${babyWeightResult.zScore >= 0 ? '+' : ''}${babyWeightResult.zScore.toFixed(2)}`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          {babyWeightResult ? `${babyWeightResult.percentile}th` : '—'}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-sans font-semibold text-stone-800 dark:text-stone-200">
                          Length / Height
                        </td>
                        <td className="py-2 px-3 text-stone-700 dark:text-stone-300">
                          {babyLengthPoint ? UnitConverter.formatLength(babyLengthPoint.p50, unitSystem) : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-500 dark:text-stone-400">
                          {babyLengthPoint
                            ? `${UnitConverter.formatLength(bandRange(babyLengthPoint).low, unitSystem)} – ${UnitConverter.formatLength(bandRange(babyLengthPoint).high, unitSystem)}`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-700 dark:text-stone-300">
                          {babyLengthResult
                            ? `${babyLengthResult.zScore >= 0 ? '+' : ''}${babyLengthResult.zScore.toFixed(2)}`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-teal-700 dark:text-teal-400">
                          {babyLengthResult ? `${babyLengthResult.percentile}th` : '—'}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 font-sans font-semibold text-stone-800 dark:text-stone-200">
                          Head Circumference
                        </td>
                        <td className="py-2 px-3 text-stone-700 dark:text-stone-300">
                          {babyHcPoint ? UnitConverter.formatLength(babyHcPoint.p50, unitSystem) : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-500 dark:text-stone-400">
                          {babyHcPoint
                            ? `${UnitConverter.formatLength(bandRange(babyHcPoint).low, unitSystem)} – ${UnitConverter.formatLength(bandRange(babyHcPoint).high, unitSystem)}`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-700 dark:text-stone-300">
                          {babyHcResult
                            ? `${babyHcResult.zScore >= 0 ? '+' : ''}${babyHcResult.zScore.toFixed(2)}`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-amber-700 dark:text-amber-400">
                          {babyHcResult ? `${babyHcResult.percentile}th` : '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Weight-Based Milk Target Preview */}
                {milkTargetMl !== null && milkMinMl !== null && milkMaxMl !== null && milkPerFeed !== null ? (
                  <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-stone-800 dark:text-stone-200">
                        Estimated Milk Intake ({activeMilkFormulaConfig.minMlPerKg}–{activeMilkFormulaConfig.maxMlPerKg} mL/kg @ {activeMilkFormulaConfig.targetRangePct}%):
                      </span>
                      <span className="ml-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {milkTargetMl} mL/day
                      </span>
                      <span className="ml-1.5 text-stone-500 dark:text-stone-400 font-mono">
                        ({milkMinMl}–{milkMaxMl} mL)
                      </span>
                    </div>
                    <div className="font-mono text-stone-700 dark:text-stone-300">
                      ~<strong>{milkPerFeed.ml} mL</strong> / feed ({milkPerFeed.feeds} feeds/day)
                    </div>
                  </div>
                ) : !isSandboxMilkTargetEligible ? (
                  <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-dashed border-stone-200 dark:border-stone-700 text-xs text-stone-500 dark:text-stone-400">
                    Weight-based recommended milk intake targets apply from <strong>Day {MIN_MILK_TARGET_AGE_DAYS}</strong> onwards.
                  </div>
                ) : null}
              </div>
            )}
          </>
        )}
    </>
  );
};
