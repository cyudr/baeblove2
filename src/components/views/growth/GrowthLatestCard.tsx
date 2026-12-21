import React from 'react';
import { UnitConverter, getActiveGrowthStandard } from '../../../data/growthStandards';
import {
  FITTED_VALUE_CARD_LABEL,
} from '../../../utils/growthSmoothing';
import {
  Scale,
  Ruler,
  Thermometer,
} from 'lucide-react';
import { formatPercentile } from '../../../utils/formatNumber';
import {
  tempBadgeClasses,
} from './growthTabShared';

export interface GrowthLatestCardProps {
  growthInsights: import("../../../utils/careInterpreter").GrowthInterpretation;
  isBaby: boolean;
  latestSmoothedWeightKg: number | null;
  unitSystem: import("../../../types").UnitSystem;
}

/** Latest weight, length and temperature card (pregnancy profiles), moved out of GrowthTabView.tsx with its code unchanged. */
export const GrowthLatestCard: React.FC<GrowthLatestCardProps> = ({ growthInsights, isBaby, latestSmoothedWeightKg, unitSystem }) => {
  return (
    <>
      {!isBaby && (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
          <h3 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
            Latest
          </h3>
        </div>
        <div className="grid grid-cols-3 divide-x divide-stone-100 dark:divide-stone-800">
          {/* Weight */}
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 text-[0.6875rem] sm:text-xs font-bold text-stone-700 dark:text-stone-200">
                <span className="flex items-center gap-1.5 break-words">
                  <Scale className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="break-words">Weight</span>
                </span>
                {growthInsights.weightPercentile !== null && (
                  <span className="hidden sm:inline-flex text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 shrink-0">
                    {formatPercentile(growthInsights.weightPercentile)}
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1 break-words">
                {growthInsights.latestWeightKg !== null
                  ? UnitConverter.formatWeight(growthInsights.latestWeightKg, unitSystem)
                  : '—'}
              </div>
              {latestSmoothedWeightKg !== null && (
                <div className="text-[0.5625rem] sm:text-[0.625rem] font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 mt-0.5 break-words">
                  {FITTED_VALUE_CARD_LABEL}: {UnitConverter.formatWeight(latestSmoothedWeightKg, unitSystem)}
                </div>
              )}
              {growthInsights.latestWeightDate && (
                <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
                  {growthInsights.latestWeightDate}
                </div>
              )}
              {growthInsights.weightPercentile !== null && (
                <div className="sm:hidden text-[0.625rem] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {getActiveGrowthStandard().short} {formatPercentile(growthInsights.weightPercentile)}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-[0.625rem] sm:text-[0.6875rem] text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="break-words">
                Δ{' '}
                <strong className="text-stone-800 dark:text-stone-200">
                  {growthInsights.weightDeltaGrams !== null
                    ? `${growthInsights.weightDeltaGrams >= 0 ? '+' : ''}${growthInsights.weightDeltaGrams} g`
                    : '—'}
                </strong>
              </span>
              {growthInsights.weightVelocityGramsPerDay !== null && (
                <span
                  title={`Weight velocity (${growthInsights.weightVelocityLookbackDays}d lookback${growthInsights.weightVelocityActualDays ? ` · ${growthInsights.weightVelocityActualDays}d span` : ''})`}
                  className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 break-words"
                >
                  {growthInsights.weightVelocityGramsPerDay >= 0 ? '+' : ''}
                  {growthInsights.weightVelocityGramsPerDay} g/d
                </span>
              )}
            </div>
          </div>

          {/* Length */}
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 text-[0.6875rem] sm:text-xs font-bold text-stone-700 dark:text-stone-200">
                <span className="flex items-center gap-1.5 break-words">
                  <Ruler className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="break-words">Length</span>
                </span>
                {growthInsights.lengthPercentile !== null && (
                  <span className="hidden sm:inline-flex text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full bg-teal-100/80 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 shrink-0">
                    {formatPercentile(growthInsights.lengthPercentile)}
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1 break-words">
                {growthInsights.latestLengthCm !== null
                  ? UnitConverter.formatLength(growthInsights.latestLengthCm, unitSystem)
                  : '—'}
              </div>
              {(growthInsights.latestLengthDate || growthInsights.lengthIsFromBirth) && (
                <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
                  {growthInsights.lengthIsFromBirth
                    ? growthInsights.latestLengthDate
                      ? `Birth · ${growthInsights.latestLengthDate}`
                      : 'Birth length'
                    : growthInsights.latestLengthDate}
                </div>
              )}
              {growthInsights.lengthPercentile !== null && (
                <div className="sm:hidden text-[0.625rem] font-bold text-teal-700 dark:text-teal-400 mt-0.5">
                  {getActiveGrowthStandard().short} {formatPercentile(growthInsights.lengthPercentile)}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-[0.625rem] sm:text-[0.6875rem] text-stone-500 dark:text-stone-400 break-words">
              {growthInsights.lengthIsFromBirth ? (
                <span className="text-stone-500 dark:text-stone-400">From birth data</span>
              ) : (
                <>
                  Δ{' '}
                  <strong className="text-stone-800 dark:text-stone-200">
                    {growthInsights.lengthDeltaCm !== null
                      ? `${growthInsights.lengthDeltaCm >= 0 ? '+' : ''}${growthInsights.lengthDeltaCm} cm`
                      : '—'}
                  </strong>
                </>
              )}
            </div>
          </div>

          {/* Temperature */}
          <div className="p-3 sm:p-4 min-w-0 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 text-[0.6875rem] sm:text-xs font-bold text-stone-700 dark:text-stone-200">
                <span className="flex items-center gap-1.5 break-words">
                  <Thermometer className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="break-words">Temp</span>
                </span>
                {growthInsights.tempClass && (
                  <span
                    className={`hidden sm:inline-flex text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${tempBadgeClasses(
                      growthInsights.tempClass.severity
                    )}`}
                  >
                    {growthInsights.tempClass.label}
                  </span>
                )}
              </div>
              <div className="text-lg sm:text-2xl font-black text-stone-900 dark:text-white mt-1 break-words">
                {growthInsights.latestTempC !== null
                  ? `${growthInsights.latestTempC.toFixed(1)}°C`
                  : '—'}
                {growthInsights.tempClass && (
                  <span className="hidden sm:inline text-xs font-semibold text-stone-400 ml-1.5">
                    ({growthInsights.tempClass.fahrenheit}°F)
                  </span>
                )}
              </div>
              {growthInsights.latestTempDate && (
                <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5 break-words">
                  {growthInsights.latestTempDate}
                </div>
              )}
              {growthInsights.tempClass && (
                <div className="sm:hidden text-[0.625rem] font-bold text-amber-700 dark:text-amber-400 mt-0.5 break-words">
                  {growthInsights.tempClass.label}
                </div>
              )}
            </div>
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-[0.625rem] sm:text-[0.6875rem] text-stone-500 dark:text-stone-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="break-words">
                <strong className="text-stone-800 dark:text-stone-200">
                  {growthInsights.minTempC !== null && growthInsights.maxTempC !== null
                    ? `${growthInsights.minTempC.toFixed(1)}–${growthInsights.maxTempC.toFixed(1)}°C`
                    : '—'}
                </strong>
              </span>
              {growthInsights.feverEpisodes > 0 && (
                <span className="font-semibold text-rose-600 dark:text-rose-400 break-words">
                  {growthInsights.feverEpisodes} fever
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      )}
    </>
  );
};
