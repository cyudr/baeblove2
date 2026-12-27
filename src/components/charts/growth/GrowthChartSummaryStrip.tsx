import React from 'react';
import {
  MetricType,
  UnitConverter,
} from '../../../data/growthStandards';
import { UnitSystem } from '../../../types';
import { TrendingUp } from 'lucide-react';
import { formatDateWords } from '../../../utils/formatDate';
import { formatPercentile } from '../../../utils/formatNumber';
import {
  type WeightProjectionResult,
} from './interactiveGrowthChartShared';

export interface GrowthChartSummaryStripProps {
  displayValue: (metricVal: number) => string;
  hasFittedRow: boolean;
  hoveredMovingAvg: {
        day: number;
        val: number;
        sampleCount: number;
        percentile: number;
        zScore: number;
    } | null;
  hoveredPoint: {
        id: string;
        exactDays: number;
        ageLabel: string;
        value: number;
        percentile: number;
        zScore: number;
        date: string;
        notes?: string;
        loggedBy?: string;
        x: number;
        y: number;
    } | null;
  latest: {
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
    };
  latestFittedMeta: {
        val: number;
        percentile: number;
        zScore: number | undefined;
    } | null;
  metric: MetricType;
  scrubberAgeLabel: string;
  scrubberState: {
        days: number;
        svgX: number;
        p3: number;
        p15: number;
        p50: number;
        p85: number;
        p97: number;
        nearestMeasurement?: {
            id: string;
            exactDays: number;
            ageLabel: string;
            val: number;
            percentile: number;
            zScore: number;
            date: string;
            notes?: string;
            loggedBy?: string;
            x: number;
            y: number;
        };
        projected?: {
            val: number;
            low: number;
            high: number;
            se: number;
            percentile: number;
            date: string | null;
        };
        movingAverage?: {
            val: number;
            percentile: number;
            zScore: number;
            sampleCount: number;
        };
    } | null;
  setHoveredPoint: React.Dispatch<React.SetStateAction<{
        id: string;
        exactDays: number;
        ageLabel: string;
        value: number;
        percentile: number;
        zScore: number;
        date: string;
        notes?: string;
        loggedBy?: string;
        x: number;
        y: number;
    } | null>>;
  setScrubberState: React.Dispatch<React.SetStateAction<{
        days: number;
        svgX: number;
        p3: number;
        p15: number;
        p50: number;
        p85: number;
        p97: number;
        nearestMeasurement?: {
            id: string;
            exactDays: number;
            ageLabel: string;
            val: number;
            percentile: number;
            zScore: number;
            date: string;
            notes?: string;
            loggedBy?: string;
            x: number;
            y: number;
        };
        projected?: {
            val: number;
            low: number;
            high: number;
            se: number;
            percentile: number;
            date: string | null;
        };
        movingAverage?: {
            val: number;
            percentile: number;
            zScore: number;
            sampleCount: number;
        };
    } | null>>;
  standard: import("../../../data/growthStandards").GrowthStandardMeta;
  unitSystem: UnitSystem;
  weightProjection: WeightProjectionResult | null;
}

/** Scrubber and latest measurement strip of the main growth chart, moved out of InteractiveGrowthChart.tsx with the code unchanged. */
export const GrowthChartSummaryStrip: React.FC<GrowthChartSummaryStripProps> = ({
  displayValue,
  hasFittedRow,
  hoveredMovingAvg,
  hoveredPoint,
  latest,
  latestFittedMeta,
  metric,
  scrubberAgeLabel,
  scrubberState,
  setHoveredPoint,
  setScrubberState,
  standard,
  unitSystem,
  weightProjection,
}) => {
  return (
    <>
      <div
        className={`mt-3 ${hasFittedRow ? 'h-[6.125rem]' : 'h-[4.75rem]'} px-3.5 py-2 rounded-xl flex flex-col justify-between border text-xs overflow-hidden transition-colors ${
          hoveredPoint || scrubberState
            ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-stone-800 dark:text-stone-200'
            : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200/60 dark:border-stone-700/60 text-stone-700 dark:text-stone-300'
        }`}
      >
        {hoveredPoint ? (
          <>
            {/* Row 1: Selected Point Age + Latest reset */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-emerald-950 dark:text-emerald-200 truncate">
                Measured Age: {hoveredPoint.ageLabel}
              </span>
              {latest && (
                <button
                  type="button"
                  onClick={() => {
                    setScrubberState(null);
                    setHoveredPoint(null);
                  }}
                  className="text-[0.625rem] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            {/* Row 2: Logged value & Date */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap shrink-0">
                Logged: {displayValue(hoveredPoint.value)} ({hoveredPoint.percentile}%)
              </span>
              <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 min-w-0 truncate whitespace-nowrap">
                {hoveredPoint.loggedBy ? <span className="font-sans">By {hoveredPoint.loggedBy} · </span> : null}
                {hoveredPoint.date}
              </span>
            </div>

            {/* Row 3: Fitted (smoothing/LOESS) value on its own row */}
            {hasFittedRow && weightProjection && (
              <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
                {hoveredMovingAvg ? (
                  <>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                      {weightProjection.smoothingBadgeLabel}: {metric === 'weight' ? UnitConverter.formatFittedWeight(hoveredMovingAvg.val, unitSystem) : displayValue(hoveredMovingAvg.val)} ({hoveredMovingAvg.percentile}%)
                    </span>
                  </>
                ) : (
                  <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 truncate">
                    {weightProjection.smoothingBadgeLabel}: —
                  </span>
                )}
              </div>
            )}

            {/* Row 4: Percentile */}
            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-600 dark:text-stone-400">
              <span className="shrink-0">
                {formatPercentile(hoveredPoint.percentile)}
              </span>
            </div>
          </>
        ) : scrubberState ? (
          <>
            {/* Row 1: Inspecting Age + Latest reset */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="font-bold text-emerald-950 dark:text-emerald-200 truncate">
                Inspecting Age: {scrubberAgeLabel}
              </span>
              {scrubberState.projected?.date && !scrubberState.nearestMeasurement && (
                <span className="ml-auto text-[0.625rem] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                  {scrubberState.projected.date}
                </span>
              )}
              {latest && (
                <button
                  type="button"
                  onClick={() => {
                    setScrubberState(null);
                    setHoveredPoint(null);
                  }}
                  className="text-[0.625rem] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Latest
                </button>
              )}
            </div>

            {/* Row 2: Logged measurement (or Projection when no fitted row) */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              {scrubberState.nearestMeasurement ? (
                <>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap shrink-0">
                    Logged: {displayValue(scrubberState.nearestMeasurement.val)} ({scrubberState.nearestMeasurement.percentile}%)
                  </span>
                  <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400 min-w-0 truncate whitespace-nowrap">
                    {scrubberState.nearestMeasurement.loggedBy ? <span className="font-sans">By {scrubberState.nearestMeasurement.loggedBy} · </span> : null}
                    {scrubberState.nearestMeasurement.date}
                  </span>
                </>
              ) : !hasFittedRow && scrubberState.projected ? (
                <>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                    Projected: {displayValue(scrubberState.projected.val)} ({scrubberState.projected.percentile}%)
                  </span>
                  <span className="text-[0.625rem] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                    Likely: {displayValue(scrubberState.projected.low)}–{displayValue(scrubberState.projected.high)}
                  </span>
                </>
              ) : (
                <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">
                  Logged: —
                </span>
              )}
            </div>

            {/* Row 3: Fitted (smoothing/LOESS) or Projected on its own row */}
            {hasFittedRow && weightProjection && (
              <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
                {scrubberState.movingAverage ? (
                  <>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                      {weightProjection.smoothingBadgeLabel}: {metric === 'weight' ? UnitConverter.formatFittedWeight(scrubberState.movingAverage.val, unitSystem) : displayValue(scrubberState.movingAverage.val)} ({scrubberState.movingAverage.percentile}%)
                    </span>
                  </>
                ) : scrubberState.projected ? (
                  <>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-600 text-white font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                      Projected: {displayValue(scrubberState.projected.val)} ({scrubberState.projected.percentile}%)
                    </span>
                    <span className="text-[0.625rem] font-mono tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                      Likely: {displayValue(scrubberState.projected.low)}–{displayValue(scrubberState.projected.high)}
                    </span>
                  </>
                ) : (
                  <span className="text-[0.625rem] text-stone-500 dark:text-stone-400 truncate">
                    {weightProjection.smoothingBadgeLabel}: —
                  </span>
                )}
              </div>
            )}

            {/* Row 4: Median & Band */}
            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums">
              <span className="shrink-0">
                <span className="font-sans text-stone-600 dark:text-stone-400">Median: </span>
                <strong className="text-stone-900 dark:text-white">{displayValue(scrubberState.p50)}</strong>
              </span>
              <span aria-hidden="true" className="text-stone-300 dark:text-stone-600 shrink-0">|</span>
              <span className="text-stone-600 dark:text-stone-400 truncate">
                <span className="font-sans">Band: </span>
                {displayValue(scrubberState.p3)}–{displayValue(scrubberState.p97)}
              </span>
            </div>
          </>
        ) : latest ? (
          <>
            {/* Row 1: Age & interaction hint */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="truncate text-[0.6875rem]">
                Age: <strong className="text-stone-900 dark:text-white">{latest.ageLabel}</strong>
              </span>
              <span className="hidden sm:inline text-[0.625rem] text-stone-500 dark:text-stone-400 shrink-0 whitespace-nowrap">
                Pinch to zoom · Hover or touch to inspect
              </span>
            </div>

            {/* Row 2: Latest logged value & Percentile */}
            <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
              <span className="inline-flex items-center gap-1 font-bold text-stone-900 dark:text-white whitespace-nowrap shrink-0">
                <span>Latest:</span>
                <span className="font-mono tabular-nums">{displayValue(latest.val)}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[0.6875rem] font-bold text-emerald-800 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{formatPercentile(latest.percentile)}</span>
              </span>
            </div>

            {/* Row 3: Fitted (smoothing/LOESS) value on its own row */}
            {hasFittedRow && weightProjection && latestFittedMeta && (
              <div className="h-[1.125rem] flex items-center justify-between gap-2 min-w-0 leading-none">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 font-bold text-[0.625rem] font-mono tabular-nums whitespace-nowrap truncate">
                  {weightProjection.smoothingBadgeLabel}: {metric === 'weight' ? UnitConverter.formatFittedWeight(latestFittedMeta.val, unitSystem) : displayValue(latestFittedMeta.val)}
                </span>
                <span className="text-[0.625rem] font-mono tabular-nums text-amber-800/80 dark:text-amber-300/80 shrink-0 whitespace-nowrap">
                  {formatPercentile(latestFittedMeta.percentile)}
                </span>
              </div>
            )}

            {/* Row 4: Date */}
            <div className="h-[1.125rem] flex items-center gap-2 min-w-0 text-[0.6875rem] leading-none font-mono tabular-nums text-stone-500 dark:text-stone-400">
              <span className="truncate">Date: {formatDateWords(latest.date)}</span>
            </div>
          </>
        ) : (
          <>
            <div className="min-h-[1.125rem] flex items-center font-bold text-stone-800 dark:text-stone-200 leading-tight break-words">
              {standard.short} Growth Reference Curve
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              No measurements logged yet
            </div>
            <div className="min-h-[1.125rem] flex items-center text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-tight break-words">
              Pinch to zoom · Hover or touch along the chart to inspect median and band values
            </div>
          </>
        )}
      </div>
    </>
  );
};
