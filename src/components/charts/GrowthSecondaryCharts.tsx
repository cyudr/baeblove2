import React, { useMemo, useState } from 'react';
import { Ruler, CircleDot, Thermometer, Activity, Plus } from 'lucide-react';
import {
  calculatePercentile,
  getWHOCurve,
  UnitConverter,
  type MetricType,
  type WHODataPoint,
} from '../../data/growthStandards';
import { useApp } from '../../context/AppContext';
import {
  buildNiceTicksWithStep,
  computeAutoZoomRange,
  computeNiceAxisScale,
  formatCompactNumber,
} from '../../utils/chartZoom';
import {
  ageUnitToDays,
  computeExactAgeFromBirth,
  DAYS_PER_MONTH,
  daysToAgeUnit,
  formatAdaptiveAgeFromDays,
  formatAgeAxisTick,
  selectAutoAgeUnit,
} from '../../utils/ageCalculator';
import { classifyTemperature, getGrowthRecordDate } from '../../utils/careInterpreter';
import type {
  BabyMeasurement,
  ChildProfile,
  FetalMeasurement,
  GrowthRecord,
  UnitSystem,
} from '../../types';

const DOMAIN_MAX_DAYS = 36 * DAYS_PER_MONTH;

function interpolateWHO(rawCurve: WHODataPoint[], month: number): WHODataPoint {
  if (rawCurve.length === 0) {
    return { month, L: 0, M: 0, S: 0, p3: 0, p15: 0, p50: 0, p85: 0, p97: 0 };
  }
  const minM = rawCurve[0].month;
  const maxM = rawCurve[rawCurve.length - 1].month;
  const clamped = Math.max(minM, Math.min(maxM, month));

  let low = rawCurve[0];
  let high = rawCurve[rawCurve.length - 1];
  for (let i = 0; i < rawCurve.length - 1; i++) {
    if (clamped >= rawCurve[i].month && clamped <= rawCurve[i + 1].month) {
      low = rawCurve[i];
      high = rawCurve[i + 1];
      break;
    }
  }
  const span = high.month - low.month;
  const t = span > 0 ? (clamped - low.month) / span : 0;
  const lerp = (a: number, b: number) => a + (b - a) * t;
  return {
    month: clamped,
    L: lerp(low.L, high.L),
    M: lerp(low.M, high.M),
    S: lerp(low.S, high.S),
    p3: lerp(low.p3, high.p3),
    p15: lerp(low.p15, high.p15),
    p50: lerp(low.p50, high.p50),
    p85: lerp(low.p85, high.p85),
    p97: lerp(low.p97, high.p97),
  };
}

interface MiniWhoMetricCardProps {
  title: string;
  subtitle: string;
  metric: Extract<MetricType, 'length' | 'headCircumference'>;
  accent: 'teal' | 'violet';
  profile: ChildProfile | undefined;
  measurements: BabyMeasurement[];
  fetalMeasurements?: FetalMeasurement[];
  unitSystem: UnitSystem;
  isDark: boolean;
  onOpenLogModal?: () => void;
}

interface MiniPoint {
  id: string;
  xVal: number;
  rawVal: number;
  displayVal: number;
  date: string;
  ageLabel: string;
  percentile: number | null;
}

const MiniWhoMetricCard: React.FC<MiniWhoMetricCardProps> = ({
  title,
  subtitle,
  metric,
  accent,
  profile,
  measurements,
  fetalMeasurements = [],
  unitSystem,
  isDark,
  onOpenLogModal,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = hoveredId ?? selectedId;

  const isFetal = profile?.type === 'fetal';
  const unitSuffix = isFetal ? 'mm' : unitSystem === 'imperial' ? 'in' : 'cm';

  const toDisplayVal = (val: number) => {
    if (isFetal) return val;
    return unitSystem === 'imperial' ? val / 2.54 : val;
  };

  const formatMetricVal = (rawVal: number) => {
    if (isFetal) return `${rawVal.toFixed(1)} mm`;
    return UnitConverter.formatLength(rawVal, unitSystem);
  };

  const rawCurve = useMemo(() => {
    if (!profile || profile.type !== 'baby') return [];
    return getWHOCurve(metric, profile.gender);
  }, [profile, metric]);

  const points = useMemo<MiniPoint[]>(() => {
    if (isFetal) {
      return fetalMeasurements
        .map((m): MiniPoint | null => {
          const val = metric === 'headCircumference' ? m.hcMm : (m.crlMm ?? m.flMm);
          if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
          const exactWeeks = m.gestationalWeeks + m.gestationalDays / 7;
          return {
            id: m.id,
            xVal: exactWeeks,
            rawVal: val,
            displayVal: val,
            date: m.date.slice(0, 10),
            ageLabel: `${m.gestationalWeeks}w ${m.gestationalDays}d`,
            percentile: null,
          };
        })
        .filter((p): p is MiniPoint => p !== null)
        .sort((a, b) => a.xVal - b.xVal);
    }

    return measurements
      .map((m) => {
        const rawVal = metric === 'length' ? m.lengthCm : m.headCircumferenceCm;
        if (typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal <= 0) return null;
        const exact = profile ? computeExactAgeFromBirth(profile.dateOfEvent, m.date) : null;
        const exactDays = exact
          ? exact.totalDays
          : m.ageInDays !== undefined && Number.isFinite(m.ageInDays)
            ? Math.max(0, m.ageInDays)
            : Math.max(0, m.ageInMonths * DAYS_PER_MONTH);
        const exactMonths = exactDays / DAYS_PER_MONTH;
        const ageLabel = formatAdaptiveAgeFromDays(exactDays, {
          birthDateStr: profile?.dateOfEvent,
          recordDateStr: m.date,
          compact: true,
        });
        const percentile =
          profile && profile.type === 'baby'
            ? calculatePercentile(rawVal, exactMonths, metric, profile.gender).percentile
            : null;
        return {
          id: m.id,
          xVal: exactDays,
          rawVal,
          displayVal: toDisplayVal(rawVal),
          date: m.date.slice(0, 10),
          ageLabel,
          percentile,
        };
      })
      .filter((p): p is MiniPoint => p !== null)
      .sort((a, b) => a.xVal - b.xVal);
  }, [isFetal, fetalMeasurements, measurements, metric, profile, unitSystem]);

  const [xMin, xMax] = useMemo<[number, number]>(() => {
    const xs = points.map((p) => p.xVal);
    if (isFetal) {
      return computeAutoZoomRange(xs, {
        domainMin: 8,
        domainMax: 42,
        minSpan: 6,
        emptyRange: [12, 40],
        singlePointAnchorAtOrigin: false,
        singlePointFallbackSpan: 10,
      });
    }
    return computeAutoZoomRange(xs, {
      domainMin: 0,
      domainMax: DOMAIN_MAX_DAYS,
      minSpan: 4,
      emptyRange: [0, 12 * DAYS_PER_MONTH],
      singlePointAnchorAtOrigin: true,
      singlePointFallbackSpan: 14,
    });
  }, [points, isFetal]);

  const xSpan = Math.max(0.0001, xMax - xMin);

  const effectiveUnit = useMemo(() => {
    if (isFetal) return 'weeks' as const;
    return selectAutoAgeUnit(xMax, xSpan);
  }, [isFetal, xMax, xSpan]);

  const whoSamples = useMemo(() => {
    if (isFetal || rawCurve.length === 0) return [];
    const steps = 20;
    const arr: Array<WHODataPoint & { day: number }> = [];
    for (let i = 0; i <= steps; i++) {
      const day = xMin + (xSpan * i) / steps;
      arr.push({ ...interpolateWHO(rawCurve, day / DAYS_PER_MONTH), day });
    }
    return arr;
  }, [isFetal, rawCurve, xMin, xSpan]);

  const yScale = useMemo(() => {
    const vals: number[] = [];
    points.forEach((p) => vals.push(p.displayVal));
    if (whoSamples.length > 0) {
      whoSamples.forEach((s) => {
        vals.push(toDisplayVal(s.p15), toDisplayVal(s.p85));
      });
    }
    if (vals.length === 0) {
      return computeNiceAxisScale(0, 60, { targetTicks: 4, clampMinZero: true, minSpan: 5 });
    }
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 4,
      paddingRatio: 0.1,
      clampMinZero: true,
      minSpan: isFetal ? 5 : unitSystem === 'imperial' ? 1 : 2,
    });
  }, [points, whoSamples, isFetal, unitSystem]);

  const xTickSpec = useMemo(() => {
    if (isFetal) {
      return buildNiceTicksWithStep(xMin, xMax, [1, 2, 4, 6, 8], 5);
    }
    const minU = daysToAgeUnit(xMin, effectiveUnit);
    const maxU = daysToAgeUnit(xMax, effectiveUnit);
    const stepsMap = {
      days: [2, 5, 7, 10, 14, 30, 60, 90],
      weeks: [1, 2, 4, 6, 8, 12, 24],
      months: [0.5, 1, 2, 3, 6, 12],
      years: [0.25, 0.5, 1],
    };
    return buildNiceTicksWithStep(minU, maxU, stepsMap[effectiveUnit], 5);
  }, [isFetal, xMin, xMax, effectiveUnit]);

  const svgW = 420;
  const svgH = 168;
  const pad = { top: 12, right: 14, bottom: 26, left: 44 };
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;

  const scaleX = (x: number) => pad.left + ((x - xMin) / xSpan) * plotW;
  const scaleY = (displayVal: number) => {
    const span = Math.max(0.0001, yScale.max - yScale.min);
    const clamped = Math.max(yScale.min, Math.min(yScale.max, displayVal));
    return pad.top + plotH - ((clamped - yScale.min) / span) * plotH;
  };

  const bandPath = useMemo(() => {
    if (whoSamples.length < 2) return '';
    const top = whoSamples.map((s) => `${scaleX(s.day).toFixed(1)},${scaleY(toDisplayVal(s.p85)).toFixed(1)}`);
    const bottom = [...whoSamples]
      .reverse()
      .map((s) => `${scaleX(s.day).toFixed(1)},${scaleY(toDisplayVal(s.p15)).toFixed(1)}`);
    return `M ${top.join(' L ')} L ${bottom.join(' L ')} Z`;
  }, [whoSamples, xMin, xSpan, yScale.min, yScale.max, unitSystem]);

  const medianPath = useMemo(() => {
    if (whoSamples.length < 2) return '';
    return whoSamples
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(s.day).toFixed(1)} ${scaleY(toDisplayVal(s.p50)).toFixed(1)}`)
      .join(' ');
  }, [whoSamples, xMin, xSpan, yScale.min, yScale.max, unitSystem]);

  const linePath = useMemo(() => {
    if (points.length < 2) return '';
    return points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.xVal).toFixed(1)} ${scaleY(p.displayVal).toFixed(1)}`)
      .join(' ');
  }, [points, xMin, xSpan, yScale.min, yScale.max]);

  const latest = points[points.length - 1] ?? null;
  const first = points.length >= 2 ? points[0] : null;
  const deltaDisplay =
    latest && first ? Number((latest.displayVal - first.displayVal).toFixed(1)) : null;

  const activePoint = activeId ? points.find((p) => p.id === activeId) ?? null : null;

  const strokeHex =
    accent === 'teal'
      ? isDark
        ? '#2dd4bf'
        : '#0d9488'
      : isDark
        ? '#a78bfa'
        : '#7c3aed';
  const bandFill =
    accent === 'teal'
      ? isDark
        ? 'rgba(20, 184, 166, 0.14)'
        : 'rgba(20, 184, 166, 0.12)'
      : isDark
        ? 'rgba(139, 92, 246, 0.14)'
        : 'rgba(139, 92, 246, 0.11)';
  const medianStroke =
    accent === 'teal'
      ? isDark
        ? 'rgba(45, 212, 191, 0.45)'
        : 'rgba(13, 148, 136, 0.4)'
      : isDark
        ? 'rgba(167, 139, 250, 0.45)'
        : 'rgba(124, 58, 237, 0.38)';
  const iconClass =
    accent === 'teal'
      ? 'text-teal-600 dark:text-teal-400'
      : 'text-violet-600 dark:text-violet-400';
  const accentTextClass =
    accent === 'teal'
      ? 'text-teal-700 dark:text-teal-300'
      : 'text-violet-700 dark:text-violet-300';

  const handleToggleSelect = (id: string) => {
    setSelectedId((prev) => {
      const next = prev === id ? null : id;
      if (next === null) setHoveredId((h) => (h === id ? null : h));
      return next;
    });
  };

  return (
    <div className="bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs flex flex-col justify-between gap-2.5 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {metric === 'length' ? (
              <Ruler className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
            ) : (
              <CircleDot className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
            )}
            <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">{title}</h3>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate">
            {subtitle}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white">
            {latest ? formatMetricVal(latest.rawVal) : '—'}
          </div>
          <div className="text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400 flex items-center justify-end gap-1">
            {latest?.percentile !== null && latest?.percentile !== undefined && (
              <span className={`font-semibold ${accentTextClass}`}>{latest.percentile}th %</span>
            )}
            {latest?.percentile !== null && latest?.percentile !== undefined && deltaDisplay !== null && (
              <span aria-hidden="true">·</span>
            )}
            {deltaDisplay !== null ? (
              <span>
                {deltaDisplay >= 0 ? '+' : ''}
                {deltaDisplay} {unitSuffix}
              </span>
            ) : latest ? (
              <span>{latest.date.slice(5)}</span>
            ) : (
              <span>No data</span>
            )}
          </div>
        </div>
      </div>

      {/* Fixed-height hover/tap readout line */}
      <div className="h-[18px] flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400 overflow-hidden">
        {activePoint ? (
          <>
            <span className="truncate">
              <strong className="text-stone-900 dark:text-white">
                {formatMetricVal(activePoint.rawVal)}
              </strong>
              {' · '}
              <span>{activePoint.ageLabel}</span>
              {activePoint.percentile !== null && (
                <>
                  {' · '}
                  <span className={`font-semibold ${accentTextClass}`}>
                    {activePoint.percentile}th %ile
                  </span>
                </>
              )}
            </span>
            <span className="shrink-0">{activePoint.date}</span>
          </>
        ) : points.length > 0 ? (
          <>
            <span className="truncate">
              {points.length} {points.length === 1 ? 'reading' : 'readings'} · Tap or hover point
            </span>
            {whoSamples.length > 0 && <span className="shrink-0">WHO 15–85th</span>}
          </>
        ) : (
          <span className="truncate">Log a measurement to plot this curve</span>
        )}
      </div>

      {/* Chart Canvas or Empty State */}
      {points.length === 0 ? (
        <div className="h-[164px] rounded-xl bg-stone-50/70 dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-800 flex flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            No {title.toLowerCase()} measurements logged yet.
          </p>
          {onOpenLogModal && (
            <button
              type="button"
              onClick={onOpenLogModal}
              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-[11px] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Log Measurement</span>
            </button>
          )}
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-[164px] block select-none"
            role="img"
            aria-label={`${title} trend chart`}
          >
            {/* Y gridlines & ticks */}
            {yScale.ticks.map((tick) => {
              const y = scaleY(tick);
              return (
                <g key={`y-${tick}`}>
                  <line
                    x1={pad.left}
                    x2={svgW - pad.right}
                    y1={y}
                    y2={y}
                    className="stroke-stone-200/80 dark:stroke-stone-800"
                    strokeDasharray="2 3"
                    strokeWidth={1}
                  />
                  <text
                    x={pad.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-stone-400 dark:fill-stone-500 text-[9px] font-mono tabular-nums"
                  >
                    {formatCompactNumber(tick, yScale.decimals)}
                  </text>
                </g>
              );
            })}

            {/* X ticks */}
            {xTickSpec.ticks.map((t) => {
              const rawX = isFetal ? t : ageUnitToDays(t, effectiveUnit);
              const x = scaleX(rawX);
              if (x < pad.left - 2 || x > svgW - pad.right + 2) return null;
              return (
                <g key={`x-${t}`}>
                  <line
                    x1={x}
                    x2={x}
                    y1={pad.top + plotH}
                    y2={pad.top + plotH + 3}
                    className="stroke-stone-300 dark:stroke-stone-700"
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={svgH - 7}
                    textAnchor="middle"
                    className="fill-stone-400 dark:fill-stone-500 text-[9px] font-mono tabular-nums"
                  >
                    {isFetal
                      ? `${formatCompactNumber(t, xTickSpec.decimals)}w`
                      : formatAgeAxisTick(t, effectiveUnit, xTickSpec.decimals)}
                  </text>
                </g>
              );
            })}

            {/* Axes */}
            <line
              x1={pad.left}
              x2={pad.left}
              y1={pad.top}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />
            <line
              x1={pad.left}
              x2={svgW - pad.right}
              y1={pad.top + plotH}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />

            {/* WHO 15–85th band + 50th median */}
            {bandPath && <path d={bandPath} fill={bandFill} />}
            {medianPath && (
              <path
                d={medianPath}
                fill="none"
                stroke={medianStroke}
                strokeWidth={1.25}
                strokeDasharray="3 3"
              />
            )}

            {/* Data polyline */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={strokeHex}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive data points */}
            {points.map((p) => {
              const cx = scaleX(p.xVal);
              const cy = scaleY(p.displayVal);
              const isActive = activePoint?.id === p.id;
              return (
                <g
                  key={p.id}
                  className="cursor-pointer"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredId(p.id);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredId(null);
                  }}
                  onClick={() => handleToggleSelect(p.id)}
                >
                  <circle cx={cx} cy={cy} r={10} fill="transparent" />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isActive ? 4.8 : 3.2}
                    fill={strokeHex}
                    stroke={isDark ? '#1c1917' : '#ffffff'}
                    strokeWidth={1.6}
                  />
                </g>
              );
            })}

            {/* Unit indicator at top-left of Y-axis */}
            <text
              x={pad.left - 6}
              y={pad.top - 3}
              textAnchor="end"
              className="fill-stone-400 dark:fill-stone-500 text-[8.5px] font-mono"
            >
              {unitSuffix}
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};

interface MiniTemperatureCardProps {
  growthRecords: GrowthRecord[];
  isDark: boolean;
}

interface TempPoint {
  id: number;
  ts: number;
  date: string;
  time: string | null;
  tempC: number;
  fahrenheit: number;
  severity: 'low' | 'normal' | 'elevated' | 'fever';
  label: string;
  remark: string | null;
}

const MiniTemperatureCard: React.FC<MiniTemperatureCardProps> = ({ growthRecords, isDark }) => {
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const activeId = hoveredId ?? selectedId;

  const points = useMemo<TempPoint[]>(() => {
    const list: TempPoint[] = [];
    for (const g of growthRecords) {
      if (typeof g.temperature !== 'number' || !Number.isFinite(g.temperature) || g.temperature <= 0) {
        continue;
      }
      const dateStr = getGrowthRecordDate(g);
      const timePart = g.time ? g.time.slice(0, 5) : null;
      const isoGuess = timePart ? `${dateStr}T${timePart}:00` : `${dateStr}T12:00:00`;
      const parsed = new Date(isoGuess).getTime();
      const ts = Number.isFinite(parsed) ? parsed : new Date(g.created_at).getTime();
      const cls = classifyTemperature(g.temperature);
      list.push({
        id: g.id,
        ts,
        date: dateStr,
        time: timePart,
        tempC: g.temperature,
        fahrenheit: cls.fahrenheit,
        severity: cls.severity,
        label: cls.label,
        remark: g.remark,
      });
    }
    return list.sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.id - b.id));
  }, [growthRecords]);

  const yScale = useMemo(() => {
    const vals = points.map((p) => p.tempC);
    // Always keep normal baseline band (36.0–37.4°C) in comfortable view
    const rawMin = vals.length > 0 ? Math.min(35.8, ...vals) : 35.5;
    const rawMax = vals.length > 0 ? Math.max(38.1, ...vals) : 38.5;
    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 4,
      paddingRatio: 0.08,
      clampMinZero: false,
      minSpan: 1.5,
    });
  }, [points]);

  const svgW = 420;
  const svgH = 168;
  const pad = { top: 12, right: 14, bottom: 26, left: 44 };
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;

  const xOfIndex = (idx: number) => {
    if (points.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (points.length - 1)) * plotW;
  };

  const scaleY = (tempC: number) => {
    const span = Math.max(0.0001, yScale.max - yScale.min);
    const clamped = Math.max(yScale.min, Math.min(yScale.max, tempC));
    return pad.top + plotH - ((clamped - yScale.min) / span) * plotH;
  };

  const linePath = useMemo(() => {
    if (points.length < 2) return '';
    return points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOfIndex(i).toFixed(1)} ${scaleY(p.tempC).toFixed(1)}`)
      .join(' ');
  }, [points, yScale.min, yScale.max]);

  const xLabelIndices = useMemo(() => {
    if (points.length === 0) return [];
    if (points.length <= 4) return points.map((_, i) => i);
    const idxs = new Set<number>([
      0,
      Math.round((points.length - 1) / 3),
      Math.round(((points.length - 1) * 2) / 3),
      points.length - 1,
    ]);
    return Array.from(idxs).sort((a, b) => a - b);
  }, [points]);

  const latest = points[points.length - 1] ?? null;
  const activePoint = activeId !== null ? points.find((p) => p.id === activeId) ?? null : null;

  const pointFill = (severity: TempPoint['severity']) => {
    switch (severity) {
      case 'fever':
        return isDark ? '#fb7185' : '#e11d48';
      case 'elevated':
        return isDark ? '#fbbf24' : '#d97706';
      case 'low':
        return isDark ? '#38bdf8' : '#0284c7';
      default:
        return isDark ? '#34d399' : '#059669';
    }
  };

  const severityTextClass = (severity: TempPoint['severity']) => {
    switch (severity) {
      case 'fever':
        return 'text-rose-600 dark:text-rose-400';
      case 'elevated':
        return 'text-amber-600 dark:text-amber-400';
      case 'low':
        return 'text-sky-600 dark:text-sky-400';
      default:
        return 'text-emerald-700 dark:text-emerald-400';
    }
  };

  const handleToggleSelect = (id: number) => {
    setSelectedId((prev) => {
      const next = prev === id ? null : id;
      if (next === null) setHoveredId((h) => (h === id ? null : h));
      return next;
    });
  };

  const yNormalTop = scaleY(37.4);
  const yNormalBottom = scaleY(36.0);
  const yFever = scaleY(38.0);

  return (
    <div className="bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs flex flex-col justify-between gap-2.5 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Thermometer className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">
              Temperature
            </h3>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate">
            Normal 36.0–37.4°C · Fever ≥ 38.0°C
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white">
            {latest ? `${latest.tempC.toFixed(1)}°C` : '—'}
          </div>
          <div className="text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400 flex items-center justify-end gap-1">
            {latest ? (
              <>
                <span className={`font-sans font-semibold ${severityTextClass(latest.severity)}`}>
                  {latest.label}
                </span>
                <span aria-hidden="true">·</span>
                <span>{latest.fahrenheit.toFixed(1)}°F</span>
              </>
            ) : (
              <span>No data</span>
            )}
          </div>
        </div>
      </div>

      {/* Fixed-height hover/tap readout line */}
      <div className="h-[18px] flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400 overflow-hidden">
        {activePoint ? (
          <>
            <span className="truncate">
              <strong className="text-stone-900 dark:text-white">
                {activePoint.tempC.toFixed(1)}°C
              </strong>{' '}
              ({activePoint.fahrenheit.toFixed(1)}°F)
              {' · '}
              <span className={`font-sans font-semibold ${severityTextClass(activePoint.severity)}`}>
                {activePoint.label}
              </span>
            </span>
            <span className="shrink-0">
              {activePoint.date.slice(5)}
              {activePoint.time ? ` ${activePoint.time}` : ''}
            </span>
          </>
        ) : points.length > 0 ? (
          <>
            <span className="truncate">
              {points.length} {points.length === 1 ? 'reading' : 'readings'} · Tap or hover point
            </span>
            <span className="shrink-0">
              {Math.min(...points.map((p) => p.tempC)).toFixed(1)}–
              {Math.max(...points.map((p) => p.tempC)).toFixed(1)}°C
            </span>
          </>
        ) : (
          <span className="truncate">Log daily vitals above to track temperature</span>
        )}
      </div>

      {/* Chart Canvas or Empty State */}
      {points.length === 0 ? (
        <div className="h-[164px] rounded-xl bg-stone-50/70 dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-800 flex items-center justify-center px-4 text-center">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            No temperature readings recorded yet.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-[164px] block select-none"
            role="img"
            aria-label="Body temperature trend chart in degrees Celsius"
          >
            {/* Normal range shaded zone (36.0 – 37.4°C) */}
            <rect
              x={pad.left}
              y={Math.min(yNormalTop, yNormalBottom)}
              width={plotW}
              height={Math.max(1, Math.abs(yNormalBottom - yNormalTop))}
              fill={isDark ? 'rgba(16, 185, 129, 0.13)' : 'rgba(16, 185, 129, 0.11)'}
            />

            {/* Y gridlines & ticks */}
            {yScale.ticks.map((tick) => {
              const y = scaleY(tick);
              return (
                <g key={`ty-${tick}`}>
                  <line
                    x1={pad.left}
                    x2={svgW - pad.right}
                    y1={y}
                    y2={y}
                    className="stroke-stone-200/80 dark:stroke-stone-800"
                    strokeDasharray="2 3"
                    strokeWidth={1}
                  />
                  <text
                    x={pad.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-stone-400 dark:fill-stone-500 text-[9px] font-mono tabular-nums"
                  >
                    {tick.toFixed(Math.max(1, yScale.decimals))}
                  </text>
                </g>
              );
            })}

            {/* Fever threshold dashed line (38.0°C) */}
            {38.0 >= yScale.min && 38.0 <= yScale.max && (
              <g>
                <line
                  x1={pad.left}
                  x2={svgW - pad.right}
                  y1={yFever}
                  y2={yFever}
                  className="stroke-rose-500/75 dark:stroke-rose-400/75"
                  strokeWidth={1.15}
                  strokeDasharray="4 3"
                />
                <text
                  x={svgW - pad.right - 2}
                  y={yFever - 3}
                  textAnchor="end"
                  className="fill-rose-500 dark:fill-rose-400 text-[8px] font-mono font-semibold"
                >
                  38.0°C
                </text>
              </g>
            )}

            {/* Axes */}
            <line
              x1={pad.left}
              x2={pad.left}
              y1={pad.top}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />
            <line
              x1={pad.left}
              x2={svgW - pad.right}
              y1={pad.top + plotH}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />

            {/* X date labels */}
            {xLabelIndices.map((idx) => {
              const p = points[idx];
              const x = xOfIndex(idx);
              return (
                <g key={`tx-${p.id}`}>
                  <line
                    x1={x}
                    x2={x}
                    y1={pad.top + plotH}
                    y2={pad.top + plotH + 3}
                    className="stroke-stone-300 dark:stroke-stone-700"
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={svgH - 7}
                    textAnchor="middle"
                    className="fill-stone-400 dark:fill-stone-500 text-[9px] font-mono tabular-nums"
                  >
                    {p.date.slice(5)}
                  </text>
                </g>
              );
            })}

            {/* Temperature line */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={isDark ? '#fbbf24' : '#d97706'}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive temperature points */}
            {points.map((p, idx) => {
              const cx = xOfIndex(idx);
              const cy = scaleY(p.tempC);
              const isActive = activePoint?.id === p.id;
              return (
                <g
                  key={p.id}
                  className="cursor-pointer"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredId(p.id);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredId(null);
                  }}
                  onClick={() => handleToggleSelect(p.id)}
                >
                  <circle cx={cx} cy={cy} r={10} fill="transparent" />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isActive ? 4.8 : 3.2}
                    fill={pointFill(p.severity)}
                    stroke={isDark ? '#1c1917' : '#ffffff'}
                    strokeWidth={1.6}
                  />
                </g>
              );
            })}

            {/* Unit indicator */}
            <text
              x={pad.left - 6}
              y={pad.top - 3}
              textAnchor="end"
              className="fill-stone-400 dark:fill-stone-500 text-[8.5px] font-mono"
            >
              °C
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};

interface MiniBmiCardProps {
  profile: ChildProfile | undefined;
  measurements: BabyMeasurement[];
  isDark: boolean;
  onOpenLogModal?: () => void;
}

interface BmiPoint {
  id: string;
  xVal: number;
  bmi: number;
  weightKg: number;
  lengthCm: number;
  date: string;
  ageLabel: string;
  percentile: number | null;
  pairedLengthDate: string | null;
}

const MiniBmiCard: React.FC<MiniBmiCardProps> = ({
  profile,
  measurements,
  isDark,
  onOpenLogModal,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = hoveredId ?? selectedId;

  const isFetal = profile?.type === 'fetal';

  const rawCurve = useMemo(() => {
    if (!profile || profile.type !== 'baby') return [];
    return getWHOCurve('bmi', profile.gender);
  }, [profile]);

  const points = useMemo<BmiPoint[]>(() => {
    if (!profile || profile.type !== 'baby') return [];

    // Aggregate measurements by calendar date so same-day weight & length always pair cleanly
    const byDate = new Map<
      string,
      {
        id: string;
        date: string;
        exactDays: number;
        weightKg?: number;
        lengthCm?: number;
      }
    >();

    for (const m of measurements) {
      const dateStr = m.date.slice(0, 10);
      if (!dateStr) continue;
      const exact = computeExactAgeFromBirth(profile.dateOfEvent, m.date);
      const exactDays = exact
        ? exact.totalDays
        : m.ageInDays !== undefined && Number.isFinite(m.ageInDays)
          ? Math.max(0, m.ageInDays)
          : Math.max(0, m.ageInMonths * DAYS_PER_MONTH);

      const existing = byDate.get(dateStr) ?? {
        id: m.id,
        date: dateStr,
        exactDays,
      };
      if (typeof m.weightKg === 'number' && Number.isFinite(m.weightKg) && m.weightKg > 0) {
        existing.weightKg = m.weightKg;
      }
      if (typeof m.lengthCm === 'number' && Number.isFinite(m.lengthCm) && m.lengthCm > 0) {
        existing.lengthCm = m.lengthCm;
      }
      byDate.set(dateStr, existing);
    }

    // Enrich birth date with profile birth weight & length if missing on day 0
    const birthDateStr = profile.dateOfEvent?.slice(0, 10);
    if (
      birthDateStr &&
      typeof profile.birthWeightKg === 'number' &&
      profile.birthWeightKg > 0 &&
      typeof profile.birthLengthCm === 'number' &&
      profile.birthLengthCm > 0
    ) {
      const birthEntry = byDate.get(birthDateStr) ?? {
        id: `bmi-birth-${profile.id}`,
        date: birthDateStr,
        exactDays: 0,
      };
      if (!birthEntry.weightKg) birthEntry.weightKg = profile.birthWeightKg;
      if (!birthEntry.lengthCm) birthEntry.lengthCm = profile.birthLengthCm;
      byDate.set(birthDateStr, birthEntry);
    }

    const snapshots = Array.from(byDate.values()).sort((a, b) => a.exactDays - b.exactDays);
    const withLength = snapshots.filter(
      (s): s is typeof s & { lengthCm: number } => typeof s.lengthCm === 'number' && s.lengthCm > 0
    );

    const out: BmiPoint[] = [];
    for (const snap of snapshots) {
      if (typeof snap.weightKg !== 'number' || snap.weightKg <= 0) continue;

      let resolvedLengthCm = snap.lengthCm;
      let pairedLengthDate: string | null = null;

      if (!resolvedLengthCm || resolvedLengthCm <= 0) {
        // Pair with nearest recorded length within ±14 days when weight was logged alone
        let bestDist = Infinity;
        let bestLen: { lengthCm: number; date: string } | null = null;
        for (const l of withLength) {
          const dist = Math.abs(l.exactDays - snap.exactDays);
          if (dist <= 14 && dist < bestDist) {
            bestDist = dist;
            bestLen = { lengthCm: l.lengthCm, date: l.date };
          }
        }
        if (!bestLen) continue;
        resolvedLengthCm = bestLen.lengthCm;
        pairedLengthDate = bestLen.date;
      }

      const lengthM = resolvedLengthCm / 100;
      if (lengthM <= 0) continue;
      const bmi = snap.weightKg / (lengthM * lengthM);
      if (!Number.isFinite(bmi) || bmi <= 0 || bmi > 60) continue;

      const exactMonths = snap.exactDays / DAYS_PER_MONTH;
      const ageLabel = formatAdaptiveAgeFromDays(snap.exactDays, {
        birthDateStr: profile.dateOfEvent,
        recordDateStr: snap.date,
        compact: true,
      });
      const percentile = calculatePercentile(bmi, exactMonths, 'bmi', profile.gender).percentile;

      out.push({
        id: `bmi-${snap.date}-${snap.id}`,
        xVal: snap.exactDays,
        bmi,
        weightKg: snap.weightKg,
        lengthCm: resolvedLengthCm,
        date: snap.date,
        ageLabel,
        percentile,
        pairedLengthDate,
      });
    }

    return out.sort((a, b) => a.xVal - b.xVal);
  }, [profile, measurements]);

  const [xMin, xMax] = useMemo<[number, number]>(() => {
    const xs = points.map((p) => p.xVal);
    return computeAutoZoomRange(xs, {
      domainMin: 0,
      domainMax: DOMAIN_MAX_DAYS,
      minSpan: 4,
      emptyRange: [0, 12 * DAYS_PER_MONTH],
      singlePointAnchorAtOrigin: true,
      singlePointFallbackSpan: 14,
    });
  }, [points]);

  const xSpan = Math.max(0.0001, xMax - xMin);
  const effectiveUnit = useMemo(() => selectAutoAgeUnit(xMax, xSpan), [xMax, xSpan]);

  const whoSamples = useMemo(() => {
    if (rawCurve.length === 0) return [];
    const steps = 20;
    const arr: Array<WHODataPoint & { day: number }> = [];
    for (let i = 0; i <= steps; i++) {
      const day = xMin + (xSpan * i) / steps;
      arr.push({ ...interpolateWHO(rawCurve, day / DAYS_PER_MONTH), day });
    }
    return arr;
  }, [rawCurve, xMin, xSpan]);

  const yScale = useMemo(() => {
    const vals: number[] = [];
    points.forEach((p) => vals.push(p.bmi));
    if (whoSamples.length > 0) {
      whoSamples.forEach((s) => {
        vals.push(s.p15, s.p85);
      });
    }
    if (vals.length === 0) {
      return computeNiceAxisScale(11, 20, { targetTicks: 4, clampMinZero: false, minSpan: 3 });
    }
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    return computeNiceAxisScale(rawMin, rawMax, {
      targetTicks: 4,
      paddingRatio: 0.1,
      clampMinZero: false,
      minSpan: 2,
    });
  }, [points, whoSamples]);

  const xTickSpec = useMemo(() => {
    const minU = daysToAgeUnit(xMin, effectiveUnit);
    const maxU = daysToAgeUnit(xMax, effectiveUnit);
    const stepsMap = {
      days: [2, 5, 7, 10, 14, 30, 60, 90],
      weeks: [1, 2, 4, 6, 8, 12, 24],
      months: [0.5, 1, 2, 3, 6, 12],
      years: [0.25, 0.5, 1],
    };
    return buildNiceTicksWithStep(minU, maxU, stepsMap[effectiveUnit], 5);
  }, [xMin, xMax, effectiveUnit]);

  const svgW = 420;
  const svgH = 168;
  const pad = { top: 12, right: 14, bottom: 26, left: 44 };
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;

  const scaleX = (x: number) => pad.left + ((x - xMin) / xSpan) * plotW;
  const scaleY = (val: number) => {
    const span = Math.max(0.0001, yScale.max - yScale.min);
    const clamped = Math.max(yScale.min, Math.min(yScale.max, val));
    return pad.top + plotH - ((clamped - yScale.min) / span) * plotH;
  };

  const bandPath = useMemo(() => {
    if (whoSamples.length < 2) return '';
    const top = whoSamples.map((s) => `${scaleX(s.day).toFixed(1)},${scaleY(s.p85).toFixed(1)}`);
    const bottom = [...whoSamples]
      .reverse()
      .map((s) => `${scaleX(s.day).toFixed(1)},${scaleY(s.p15).toFixed(1)}`);
    return `M ${top.join(' L ')} L ${bottom.join(' L ')} Z`;
  }, [whoSamples, xMin, xSpan, yScale.min, yScale.max]);

  const medianPath = useMemo(() => {
    if (whoSamples.length < 2) return '';
    return whoSamples
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(s.day).toFixed(1)} ${scaleY(s.p50).toFixed(1)}`)
      .join(' ');
  }, [whoSamples, xMin, xSpan, yScale.min, yScale.max]);

  const linePath = useMemo(() => {
    if (points.length < 2) return '';
    return points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(p.xVal).toFixed(1)} ${scaleY(p.bmi).toFixed(1)}`)
      .join(' ');
  }, [points, xMin, xSpan, yScale.min, yScale.max]);

  const latest = points[points.length - 1] ?? null;
  const first = points.length >= 2 ? points[0] : null;
  const deltaBmi = latest && first ? Number((latest.bmi - first.bmi).toFixed(1)) : null;
  const activePoint = activeId ? points.find((p) => p.id === activeId) ?? null : null;

  const strokeHex = isDark ? '#38bdf8' : '#0284c7';
  const bandFill = isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.11)';
  const medianStroke = isDark ? 'rgba(56, 189, 248, 0.48)' : 'rgba(2, 132, 199, 0.4)';

  const handleToggleSelect = (id: string) => {
    setSelectedId((prev) => {
      const next = prev === id ? null : id;
      if (next === null) setHoveredId((h) => (h === id ? null : h));
      return next;
    });
  };

  return (
    <div className="bg-white dark:bg-stone-900 rounded-2xl md:rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs flex flex-col justify-between gap-2.5 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <h3 className="text-sm font-bold text-stone-900 dark:text-white truncate">BMI</h3>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate">
            {isFetal ? 'Postnatal weight-to-length index' : 'Body Mass Index vs WHO 15–85th'}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-bold font-mono tabular-nums text-stone-900 dark:text-white">
            {latest ? `${latest.bmi.toFixed(1)} kg/m²` : '—'}
          </div>
          <div className="text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400 flex items-center justify-end gap-1">
            {latest?.percentile !== null && latest?.percentile !== undefined && (
              <span className="font-semibold text-sky-700 dark:text-sky-300">
                {latest.percentile}th %
              </span>
            )}
            {latest?.percentile !== null && latest?.percentile !== undefined && deltaBmi !== null && (
              <span aria-hidden="true">·</span>
            )}
            {deltaBmi !== null ? (
              <span>
                {deltaBmi >= 0 ? '+' : ''}
                {deltaBmi}
              </span>
            ) : latest ? (
              <span>{latest.date.slice(5)}</span>
            ) : (
              <span>No data</span>
            )}
          </div>
        </div>
      </div>

      {/* Fixed-height hover/tap readout line */}
      <div className="h-[18px] flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-stone-500 dark:text-stone-400 overflow-hidden">
        {activePoint ? (
          <>
            <span className="truncate">
              <strong className="text-stone-900 dark:text-white">
                {activePoint.bmi.toFixed(1)} kg/m²
              </strong>
              {' · '}
              <span>{activePoint.ageLabel}</span>
              {activePoint.percentile !== null && (
                <>
                  {' · '}
                  <span className="font-semibold text-sky-700 dark:text-sky-300">
                    {activePoint.percentile}th %ile
                  </span>
                </>
              )}
            </span>
            <span className="shrink-0">
              {activePoint.date}
              {activePoint.pairedLengthDate ? ` (len ${activePoint.pairedLengthDate.slice(5)})` : ''}
            </span>
          </>
        ) : points.length > 0 ? (
          <>
            <span className="truncate">
              {points.length} {points.length === 1 ? 'point' : 'points'} · Tap or hover point
            </span>
            {whoSamples.length > 0 && <span className="shrink-0">WHO 15–85th</span>}
          </>
        ) : (
          <span className="truncate">
            {isFetal
              ? 'WHO BMI-for-age tracking starts after birth'
              : 'Log weight and length to calculate BMI'}
          </span>
        )}
      </div>

      {/* Chart Canvas or Empty State */}
      {points.length === 0 ? (
        <div className="h-[164px] rounded-xl bg-stone-50/70 dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-800 flex flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {isFetal
              ? 'BMI-for-age is tracked once a postnatal baby profile is active.'
              : 'Requires paired weight and length entries.'}
          </p>
          {!isFetal && onOpenLogModal && (
            <button
              type="button"
              onClick={onOpenLogModal}
              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-[11px] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Log Measurement</span>
            </button>
          )}
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-[164px] block select-none"
            role="img"
            aria-label="BMI-for-age trend chart in kilograms per square meter"
          >
            {/* Y gridlines & ticks */}
            {yScale.ticks.map((tick) => {
              const y = scaleY(tick);
              return (
                <g key={`by-${tick}`}>
                  <line
                    x1={pad.left}
                    x2={svgW - pad.right}
                    y1={y}
                    y2={y}
                    className="stroke-stone-200/80 dark:stroke-stone-800"
                    strokeDasharray="2 3"
                    strokeWidth={1}
                  />
                  <text
                    x={pad.left - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-stone-400 dark:fill-stone-500 text-[9px] font-mono tabular-nums"
                  >
                    {formatCompactNumber(tick, yScale.decimals)}
                  </text>
                </g>
              );
            })}

            {/* X ticks */}
            {xTickSpec.ticks.map((t) => {
              const rawX = ageUnitToDays(t, effectiveUnit);
              const x = scaleX(rawX);
              if (x < pad.left - 2 || x > svgW - pad.right + 2) return null;
              return (
                <g key={`bx-${t}`}>
                  <line
                    x1={x}
                    x2={x}
                    y1={pad.top + plotH}
                    y2={pad.top + plotH + 3}
                    className="stroke-stone-300 dark:stroke-stone-700"
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={svgH - 7}
                    textAnchor="middle"
                    className="fill-stone-400 dark:fill-stone-500 text-[9px] font-mono tabular-nums"
                  >
                    {formatAgeAxisTick(t, effectiveUnit, xTickSpec.decimals)}
                  </text>
                </g>
              );
            })}

            {/* Axes */}
            <line
              x1={pad.left}
              x2={pad.left}
              y1={pad.top}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />
            <line
              x1={pad.left}
              x2={svgW - pad.right}
              y1={pad.top + plotH}
              y2={pad.top + plotH}
              className="stroke-stone-200 dark:stroke-stone-800"
              strokeWidth={1}
            />

            {/* WHO 15–85th band + 50th median */}
            {bandPath && <path d={bandPath} fill={bandFill} />}
            {medianPath && (
              <path
                d={medianPath}
                fill="none"
                stroke={medianStroke}
                strokeWidth={1.25}
                strokeDasharray="3 3"
              />
            )}

            {/* Data polyline */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={strokeHex}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive data points */}
            {points.map((p) => {
              const cx = scaleX(p.xVal);
              const cy = scaleY(p.bmi);
              const isActive = activePoint?.id === p.id;
              return (
                <g
                  key={p.id}
                  className="cursor-pointer"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredId(p.id);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredId(null);
                  }}
                  onClick={() => handleToggleSelect(p.id)}
                >
                  <circle cx={cx} cy={cy} r={10} fill="transparent" />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isActive ? 4.8 : 3.2}
                    fill={strokeHex}
                    stroke={isDark ? '#1c1917' : '#ffffff'}
                    strokeWidth={1.6}
                  />
                </g>
              );
            })}

            {/* Unit indicator at top-left of Y-axis */}
            <text
              x={pad.left - 6}
              y={pad.top - 3}
              textAnchor="end"
              className="fill-stone-400 dark:fill-stone-500 text-[8.5px] font-mono"
            >
              kg/m²
            </text>
          </svg>
        </div>
      )}
    </div>
  );
};

interface GrowthSecondaryChartsProps {
  profile: ChildProfile | undefined;
  babyMeasurements: BabyMeasurement[];
  fetalMeasurements: FetalMeasurement[];
  growthRecords: GrowthRecord[];
  unitSystem: UnitSystem;
  onOpenLogModal?: () => void;
}

export const GrowthSecondaryCharts: React.FC<GrowthSecondaryChartsProps> = ({
  profile,
  babyMeasurements,
  fetalMeasurements,
  growthRecords,
  unitSystem,
  onOpenLogModal,
}) => {
  const { theme } = useApp();
  const isDark = theme === 'dark';
  const isFetal = profile?.type === 'fetal';

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <MiniWhoMetricCard
        title="Length"
        subtitle={isFetal ? 'Ultrasound CRL / Femur Length' : 'Height / Length vs WHO 15–85th'}
        metric="length"
        accent="teal"
        profile={profile}
        measurements={babyMeasurements}
        fetalMeasurements={fetalMeasurements}
        unitSystem={unitSystem}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />

      <MiniWhoMetricCard
        title="Cranial"
        subtitle={isFetal ? 'Ultrasound Head Circumference (HC)' : 'Head Circumference vs WHO 15–85th'}
        metric="headCircumference"
        accent="violet"
        profile={profile}
        measurements={babyMeasurements}
        fetalMeasurements={fetalMeasurements}
        unitSystem={unitSystem}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />

      <MiniBmiCard
        profile={profile}
        measurements={babyMeasurements}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />

      <MiniTemperatureCard growthRecords={growthRecords} isDark={isDark} />
    </div>
  );
};
