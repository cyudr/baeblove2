import React, { useMemo } from 'react';
import { MetricType, getActiveGrowthStandard } from '../../../data/growthStandards';
import { BabyMeasurement, ChildProfile, UnitSystem } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { APP_CONFIG } from '../../../appConfig';
import { AgeAxisUnit, DAYS_PER_MONTH, ageUnitToDays, formatAgeAxisTick } from '../../../utils/ageCalculator';
import { computeNiceAxisScale } from '../../../utils/chartZoom';
import { formatDateWords } from '../../../utils/formatDate';
import { getGrowthSmoothingBadgeLabel } from '../../../utils/growthSmoothing';
import { computeSizeVelocity, computeWeightVelocity, medianVelocityPerDay } from '../../../utils/growthVelocity';
import { doesRecordMatchProfile } from '../../../utils/care/growthRecords';

const TITLES: Record<MetricType, string> = {
  weight: 'Weight velocity',
  length: 'Length velocity',
  headCircumference: 'Head growth velocity',
};

interface GrowthVelocityChartProps {
  /** Age picked on either chart; null shows the latest. */
  activeDay: number | null;
  effectiveUnit: AgeAxisUnit;
  figureScale: number;
  isDark: boolean;
  measurements: (BabyMeasurement & { exactDays: number })[];
  metric: MetricType;
  onMouseMove: (e: React.MouseEvent<SVGSVGElement>) => void;
  onTouch: (e: React.TouchEvent<SVGSVGElement>) => void;
  padding: { left: number; right: number };
  profile: ChildProfile;
  scaleX: (day: number) => number;
  unitSystem: UnitSystem;
  width: number;
  xRange: [number, number];
  xTickSpec: { ticks: number[]; decimals: number };
}

/**
 * How fast the baby grows, under the main growth chart and on its age axis (owner, Dec 29 2026):
 * the change as logged ("x", never joined) and of the fitted line, against the chart's median.
 */
export const GrowthVelocityChart: React.FC<GrowthVelocityChartProps> = ({
  activeDay,
  effectiveUnit,
  figureScale,
  isDark,
  measurements,
  metric,
  onMouseMove,
  onTouch,
  padding,
  profile,
  scaleX,
  unitSystem,
  width,
  xRange,
  xTickSpec,
}) => {
  const { activeBabyMeasurements, activeGrowthFormulaConfig, growthRecords } = useApp();
  const standard = getActiveGrowthStandard();
  const isWeight = metric === 'weight';
  const [xMin, xMax] = xRange;

  const { points, lookbackDays } = useMemo(
    () =>
      metric === 'weight'
        ? computeWeightVelocity(
            growthRecords.filter((g) => doesRecordMatchProfile(g, profile)),
            activeBabyMeasurements,
            profile,
            activeGrowthFormulaConfig
          )
        : computeSizeVelocity(measurements, metric, profile, activeGrowthFormulaConfig),
    [metric, growthRecords, activeBabyMeasurements, measurements, profile, activeGrowthFormulaConfig]
  );

  // Weight in g/day, as everywhere in the app; length and head size a month.
  const unit = isWeight ? 'g/day' : unitSystem === 'imperial' ? 'in/month' : 'cm/month';
  const factor = isWeight ? 1000 : unitSystem === 'imperial' ? DAYS_PER_MONTH / 2.54 : DAYS_PER_MONTH;
  const text = (perDay: number) => {
    const shown = (perDay * factor).toFixed(isWeight ? 0 : 1);
    const value = Number(shown) === 0 ? shown.replace('-', '') : shown;
    return `${Number(shown) > 0 ? '+' : ''}${value}`;
  };

  // The median over the same stretch of days as the points: at the age in the middle of it.
  const medianAt = (day: number) => medianVelocityPerDay(metric, profile.gender, day - lookbackDays / 2);
  const steps = 40;
  const median = Array.from({ length: steps + 1 }, (_, i) => {
    const day = xMin + ((xMax - xMin) * i) / steps;
    return { day, value: medianAt(day) * factor };
  });

  const visible = points.filter((p) => p.day >= xMin - 1e-6 && p.day <= xMax + 1e-6);
  const fitted = points.filter((p) => p.fitted !== null);
  const hasFitted = fitted.length >= 2;

  const cfg = APP_CONFIG.charts.responsive.growthVelocity;
  const height = Math.round(
    Math.max(cfg.minHeightPx, Math.min(cfg.maxHeightPx, width * cfg.heightAspectRatio)) * figureScale
  );
  const top = 10;
  const bottom = 26;
  // Zero is always in view: below it the baby lost weight.
  const values = [
    0,
    ...median.map((m) => m.value),
    ...visible.flatMap((p) => [p.raw * factor, ...(p.fitted !== null ? [p.fitted * factor] : [])]),
  ];
  const yScale = computeNiceAxisScale(Math.min(...values), Math.max(...values), {
    targetTicks: 6,
    clampMinZero: Math.min(...values) >= 0,
  });
  const scaleY = (v: number) =>
    height - bottom - ((v - yScale.min) / Math.max(0.0001, yScale.max - yScale.min)) * (height - top - bottom);
  const path = (pts: { day: number; value: number }[]) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.day).toFixed(2)} ${scaleY(p.value).toFixed(2)}`).join(' ');

  // The point read out: nearest to the picked age, otherwise the latest.
  const reach = Math.max(0.6, (xMax - xMin) * 0.04);
  const near =
    activeDay === null
      ? points[points.length - 1]
      : visible
          .filter((p) => Math.abs(p.day - activeDay) <= reach)
          .sort((a, b) => Math.abs(a.day - activeDay) - Math.abs(b.day - activeDay))[0];

  const ink = {
    raw: isDark ? '#2dd4bf' : '#0f766e',
    fitted: isDark ? '#fbbf24' : '#d97706',
    median: isDark ? '#34d399' : '#15803d',
    grid: isDark ? '#292524' : '#e7e5e4',
    axis: isDark ? '#44403c' : '#d6d3d1',
  };
  const plotRight = width - padding.right;
  const h = isWeight ? 1.8 : 2.4;

  return (
    <div className="mt-4 pt-4 border-t border-stone-100 dark:border-stone-800">
      <h4 className="text-sm font-bold text-stone-900 dark:text-white">{TITLES[metric]}</h4>
      <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
        {isWeight
          ? `Gain over the ${lookbackDays} days before each weigh-in (visits excluded)`
          : `Growth over about ${lookbackDays} days before each measurement`}
      </p>

      {points.length === 0 ? (
        <p className="mt-3 px-3.5 py-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 text-xs text-stone-500 dark:text-stone-400">
          {isWeight
            ? `Log two weights at least ${APP_CONFIG.clinical.weightProjection.minGainSpanDays} days apart to see the velocity.`
            : `Log two measurements at least ${APP_CONFIG.clinical.weightProjection.sizeVelocity.minSpanDays} days apart to see the velocity.`}
        </p>
      ) : (
        <>
          <div
            role="status"
            className="mt-2 min-h-[2.25rem] flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.6875rem] text-stone-500 dark:text-stone-400"
          >
            {near ? (
              <>
                <span className="w-full">
                  {formatDateWords(near.date)}, over {near.days} days
                </span>
                <span>
                  Raw{' '}
                  <strong className="font-mono tabular-nums text-stone-900 dark:text-white">{text(near.raw)}</strong>
                </span>
                {hasFitted && near.fitted !== null && (
                  <span>
                    Fitted{' '}
                    <strong className="font-mono tabular-nums text-stone-900 dark:text-white">
                      {text(near.fitted)}
                    </strong>
                  </span>
                )}
                <span>
                  Median{' '}
                  <strong className="font-mono tabular-nums text-stone-900 dark:text-white">
                    {text(medianVelocityPerDay(metric, profile.gender, near.day - near.days / 2))}
                  </strong>
                </span>
                <span>{unit}</span>
              </>
            ) : (
              <span>No {isWeight ? 'weigh-in' : 'measurement'} near this age</span>
            )}
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="mt-1 w-full h-auto block cursor-crosshair touch-pan-y select-none"
            role="img"
            aria-label={`${TITLES[metric]} by age in ${unit}`}
            data-testid="growth-velocity"
            onMouseMove={onMouseMove}
            onTouchStart={onTouch}
            onTouchMove={onTouch}
          >
            <defs>
              <clipPath id="growthVelocityClip">
                <rect x={padding.left} y={top} width={plotRight - padding.left} height={height - top - bottom} />
              </clipPath>
            </defs>
            {yScale.ticks.map((tick) => (
              <g key={`y-${tick}`}>
                <line
                  x1={padding.left}
                  x2={plotRight}
                  y1={scaleY(tick)}
                  y2={scaleY(tick)}
                  stroke={tick === 0 ? ink.axis : ink.grid}
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padding.left - 8}
                  y={scaleY(tick) + 3.5}
                  textAnchor="end"
                  className="text-[0.625rem] fill-stone-500 dark:fill-stone-400 font-mono"
                >
                  {tick.toFixed(yScale.decimals)}
                </text>
              </g>
            ))}
            {xTickSpec.ticks.map((tick) => {
              const x = scaleX(ageUnitToDays(tick, effectiveUnit));
              return (
                <g key={`x-${tick}`}>
                  <line x1={x} x2={x} y1={height - bottom} y2={height - bottom + 4} stroke={ink.axis} />
                  <text
                    x={x}
                    y={height - bottom + 17}
                    textAnchor="middle"
                    className="text-[0.625rem] fill-stone-500 dark:fill-stone-400 font-mono"
                  >
                    {formatAgeAxisTick(tick, effectiveUnit, xTickSpec.decimals)}
                  </text>
                </g>
              );
            })}
            <line x1={padding.left} x2={padding.left} y1={top} y2={height - bottom} stroke={ink.axis} />

            <g clipPath="url(#growthVelocityClip)" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={path(median)} stroke={ink.median} strokeWidth="1.5" strokeDasharray="5 4" />
              {visible.map((p) => {
                const x = scaleX(p.day);
                const y = scaleY(p.raw * factor);
                return (
                  <path
                    key={p.day}
                    d={`M ${x - h} ${y - h} L ${x + h} ${y + h} M ${x - h} ${y + h} L ${x + h} ${y - h}`}
                    stroke={ink.raw}
                    strokeWidth="1.2"
                    strokeOpacity={isWeight ? 0.75 : 1}
                  />
                );
              })}
              {hasFitted && (
                <path
                  d={path(fitted.map((p) => ({ day: p.day, value: p.fitted! * factor })))}
                  stroke={ink.fitted}
                  strokeWidth="1.9"
                />
              )}
            </g>

            {activeDay !== null && activeDay >= xMin && activeDay <= xMax && (
              <line
                x1={scaleX(activeDay)}
                x2={scaleX(activeDay)}
                y1={top}
                y2={height - bottom}
                stroke="#10b981"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
            )}
          </svg>

          <div className="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[0.6875rem] text-stone-500 dark:text-stone-400">
            <span className="flex items-center gap-1">
              <span className="text-teal-700 dark:text-teal-400 font-bold leading-none" aria-hidden="true">×</span>
              Raw
            </span>
            {hasFitted && (
              <span className="flex items-center gap-1">
                <span className="w-3 h-0.5 bg-amber-600 dark:bg-amber-400 rounded-full"></span>
                Fitted (
                {getGrowthSmoothingBadgeLabel(
                  activeGrowthFormulaConfig.growthSmooth,
                  activeGrowthFormulaConfig.growthDays
                )}
                )
              </span>
            )}
            <span className="flex items-center gap-1">
              <span className="w-3.5 border-t-2 border-dashed border-emerald-700 dark:border-emerald-400"></span>
              {standard.short} median
            </span>
            {!isWeight && !hasFitted && activeGrowthFormulaConfig.growthSmooth !== 'none' && (
              <span>
                Fitted line starts at {APP_CONFIG.clinical.weightProjection.sizeVelocity.minFittedReadings} measurements
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};
