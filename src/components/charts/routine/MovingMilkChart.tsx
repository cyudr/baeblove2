import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { MealRecord, RoutineRecord } from '../../../types';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale } from '../../../hooks/useChartContainerWidth';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { clusterFeedSessions } from '../../../utils/careInterpreter';
import { formatChartDay, formatClock, formatDateWords } from '../../../utils/formatDate';
import { formatMl } from '../../../utils/mlAmount';
import { buildMovingMilk } from '../../../utils/movingMilk';
import { ChartTipBody, ChartTipFrame } from '../ChartTip';
import {
  type DailyMilkTargetInputs,
  type SharedChartControls,
  computeNiceAxisMax,
  formatLocalYMD,
  isCurrentPeriodKey,
  resolveDailyMilkTarget,
  shiftLocalYMD,
  useRoutineStripSpec,
  useStripScroll,
} from './routineChartShared';

const HOUR_MS = 3_600_000;
const AXIS_W = 34;
const TOP = 10;
const BOTTOM = 20;

/** Local midnight at the start of a day, week (its Monday) or month. */
const periodStartMs = (key: string) => new Date(`${key.length === 7 ? `${key}-01` : key}T00:00`).getTime();

const mealMs = (m: MealRecord): number | null => {
  const ms = m.date && m.time ? new Date(`${m.date}T${m.time.slice(0, 5)}`).getTime() : NaN;
  return Number.isFinite(ms) ? ms : null;
};

interface LinePoint {
  x: number;
  ml: number;
}

/** Runs of points with milk in them: a day without any logged milk leaves a gap, not a line at zero. */
const splitAtGaps = (points: LinePoint[]): LinePoint[][] => {
  const runs: LinePoint[][] = [[]];
  for (const p of points) {
    if (p.ml > 0) runs[runs.length - 1].push(p);
    else if (runs[runs.length - 1].length > 0) runs.push([]);
  }
  return runs.filter((run) => run.length > 0);
};

/**
 * Moving 24-hour milk (owner, Dec 22 2026): Rhythms, Feed, Both. At every moment the line shows
 * the milk given in the 24 hours before it, so it does not start again at midnight like the daily
 * bars. The thick line is smoothed; the thin one behind it (days wide enough) moves with every feed.
 * Same sideways strip, zoom and days in view as the milk bars above it.
 */
export const MovingMilkChart: React.FC<
  DailyMilkTargetInputs & {
    records: RoutineRecord[];
    meals?: MealRecord[];
    controls: SharedChartControls;
  }
> = ({
  records,
  meals = [],
  controls,
  birthDate = null,
  resolveWeightForDate,
  effectiveTargetMlPerKg,
  minRateMlPerKg,
  maxRateMlPerKg,
  estimatedTargetMl,
  targetMinMl,
  targetMaxMl,
}) => {
  const cfg = APP_CONFIG.charts.movingMilk;
  const windowMs = cfg.windowHours * HOUR_MS;
  const { granularity, dailySpan, weeklySpan, monthlySpan } = controls;
  const { displayZoom } = useApp();
  const H = Math.round(cfg.baseHeightPx * getFigureZoomScale(displayZoom));
  const plotH = H - TOP - BOTTOM;

  // The window moves with the clock.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const spec = useRoutineStripSpec(
    records,
    birthDate,
    granularity,
    granularity === 'daily' ? dailySpan : granularity === 'weekly' ? weeklySpan : monthlySpan
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const strip = useStripScroll(spec, 0, scrollRef);
  const keys = spec?.keys ?? [];
  const firstKey = keys[0] ?? '';
  const colW = strip?.colW ?? 1;
  const W = Math.max(1, keys.length * colW);

  // Hover (mouse) or tap (touch) a moment for its details.
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const [pickMs, setPickMs] = useState<number | null>(null);
  useEffect(() => {
    setHoverMs(null);
    setPickMs(null);
  }, [granularity, dailySpan, weeklySpan, monthlySpan]);

  // A new record may be later than the last clock tick.
  const milk = useMemo(() => buildMovingMilk(records, windowMs, Math.max(nowMs, Date.now())), [records, windowMs, nowMs]);
  const feedStarts = useMemo(
    () => clusterFeedSessions(records).flatMap((s) => (s.startMs === null ? [] : [s.startMs])),
    [records]
  );
  const mealTimes = useMemo(() => meals.map(mealMs).filter((t): t is number => t !== null), [meals]);

  /** Start of every period, and the end of the last one. */
  const bounds = useMemo(() => {
    if (keys.length === 0) return [];
    const last = keys[keys.length - 1];
    const [y, m] = last.split('-').map(Number);
    const end =
      granularity === 'monthly'
        ? new Date(y, m, 1).getTime()
        : periodStartMs(shiftLocalYMD(last, granularity === 'weekly' ? 7 : 1));
    return [...keys.map(periodStartMs), end];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstKey, keys.length, granularity]);

  const targetFor = useMemo(
    () => (date: string) =>
      resolveDailyMilkTarget(date, {
        birthDate,
        resolveWeightForDate,
        effectiveTargetMlPerKg,
        minRateMlPerKg,
        maxRateMlPerKg,
        estimatedTargetMl,
        targetMinMl,
        targetMaxMl,
      }),
    [birthDate, resolveWeightForDate, effectiveTargetMlPerKg, minRateMlPerKg, maxRateMlPerKg, estimatedTargetMl, targetMinMl, targetMaxMl]
  );
  const targets = useMemo(() => {
    if (!firstKey) return [];
    const out: { ms: number; target: NonNullable<ReturnType<typeof targetFor>> }[] = [];
    const today = formatLocalYMD(new Date(nowMs));
    for (let d = firstKey.length === 7 ? `${firstKey}-01` : firstKey; d <= today; d = shiftLocalYMD(d, 1)) {
      const target = targetFor(d);
      if (target) out.push({ ms: new Date(`${d}T12:00`).getTime(), target });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstKey, targetFor, formatLocalYMD(new Date(nowMs))]);

  const axisMax = useMemo(() => {
    let max = 0;
    for (const s of milk.steps) max = Math.max(max, s.ml);
    for (const t of targets) max = Math.max(max, t.target.targetMl, t.target.maxMl ?? 0);
    return computeNiceAxisMax(max, 200);
  }, [milk, targets]);

  const daysPerCol = granularity === 'daily' ? 1 : granularity === 'weekly' ? 7 : 30.4;
  const dayPx = colW / daysPerCol;
  const showEveryFeed = dayPx >= cfg.everyFeedMinDayPx;
  // Hours averaged into one point of the smoothed line.
  const stretchHours =
    cfg.stretchHours.find((h) => (h / 24) * dayPx >= cfg.minStretchPx) ?? cfg.stretchHours[cfg.stretchHours.length - 1];

  const y = (ml: number) => TOP + plotH - (Math.min(axisMax, Math.max(0, ml)) / axisMax) * plotH;
  const periodIndex = (t: number) => {
    let i = 0;
    let hi = bounds.length - 2;
    while (i < hi) {
      const mid = (i + hi + 1) >> 1;
      if (bounds[mid] <= t) i = mid;
      else hi = mid - 1;
    }
    return i;
  };
  const x = (t: number) => {
    const i = periodIndex(t);
    return (i + (t - bounds[i]) / (bounds[i + 1] - bounds[i])) * colW;
  };
  /** The stretch of hours holding `t`, counted from its local midnight. */
  const stretchAt = (t: number, hours: number) => {
    const d = new Date(t);
    const h = Math.floor(d.getHours() / hours) * hours;
    const day = [d.getFullYear(), d.getMonth(), d.getDate()] as const;
    return { from: new Date(...day, h).getTime(), to: new Date(...day, h + hours).getTime() };
  };

  const startMs = milk.startMs !== null && bounds.length > 0 ? Math.max(milk.startMs, bounds[0]) : null;
  const hasLine = startMs !== null && startMs < nowMs;

  const { smoothPath, areaPath, everyFeedPath } = useMemo(() => {
    if (!hasLine || startMs === null) return { smoothPath: '', areaPath: '', everyFeedPath: '' };
    const smooth: LinePoint[] = [];
    for (let t = startMs; t < nowMs; ) {
      const s = stretchAt(t, stretchHours);
      const from = Math.max(s.from, startMs);
      const to = Math.min(s.to, nowMs);
      smooth.push({ x: x((from + to) / 2), ml: milk.mean(from, to) });
      t = Math.max(s.to, t + 1);
    }
    const every: LinePoint[] = [];
    if (showEveryFeed) {
      let ml = milk.at(startMs).totalMl;
      every.push({ x: x(startMs), ml });
      for (const s of milk.steps) {
        if (s.at <= startMs) continue;
        every.push({ x: x(s.at), ml }, { x: x(s.at), ml: s.ml });
        ml = s.ml;
      }
      every.push({ x: x(nowMs), ml });
    }
    const runs = splitAtGaps(smooth);
    const line = (run: LinePoint[]) => run.map((p) => `${p.x.toFixed(1)} ${y(p.ml).toFixed(1)}`).join(' L ');
    return {
      smoothPath: runs.map((run) => `M ${line(run)}`).join(' '),
      areaPath: runs
        .map((run) => `M ${run[0].x.toFixed(1)} ${y(0)} L ${line(run)} L ${run[run.length - 1].x.toFixed(1)} ${y(0)} Z`)
        .join(' '),
      everyFeedPath: splitAtGaps(every)
        .map((run) => `M ${line(run)}`)
        .join(' '),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milk, bounds, colW, axisMax, plotH, stretchHours, showEveryFeed, nowMs, startMs, hasLine]);

  const targetPaths = useMemo(() => {
    const path = (value: (t: (typeof targets)[number]['target']) => number | null) =>
      targets
        .flatMap(({ ms, target }) => {
          const v = value(target);
          return v && v > 0 ? [`${x(ms).toFixed(1)} ${y(v).toFixed(1)}`] : [];
        })
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p}`)
        .join(' ');
    return { target: path((t) => t.targetMl), min: path((t) => t.minMl), max: path((t) => t.maxMl) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targets, bounds, colW, axisMax, plotH]);

  if (!spec) return null;

  const current = milk.at(nowMs);

  const picked = hoverMs ?? pickMs;
  const active = (() => {
    if (picked === null || startMs === null || !hasLine) return null;
    const t = Math.min(nowMs, Math.max(startMs, picked));
    const date = formatLocalYMD(new Date(t));
    const target = targetFor(date);
    const targetRow = target
      ? [
          {
            label: 'Recommended',
            value: `${target.targetMl} mL${target.minMl !== null && target.maxMl !== null ? ` (${target.minMl}–${target.maxMl})` : ''}`,
          },
        ]
      : [];
    const day = formatDateWords(date, { weekday: true });
    if (!showEveryFeed) {
      const s = stretchAt(t, stretchHours);
      const from = Math.max(s.from, startMs);
      const to = Math.min(s.to, nowMs);
      const ml = milk.mean(from, to);
      return {
        t: (from + to) / 2,
        ml,
        title: stretchHours === 24 ? day : `${day}, ${formatClock(new Date(from))} to ${formatClock(new Date(to))}`,
        rows: [{ label: '24-hour total, average', value: ml > 0 ? `${Math.round(ml)} mL` : 'none logged', colour: DATA_KINDS.milk.chart }, ...targetRow],
      };
    }
    const sum = milk.at(t);
    const inWindow = (ms: number) => ms > t - windowMs && ms <= t;
    const feeds = feedStarts.filter(inWindow).length;
    const mealCount = mealTimes.filter(inWindow).length;
    return {
      t,
      ml: sum.totalMl,
      title: `${day}, ${formatClock(new Date(t))}`,
      rows: [
        { label: '24 hours before', value: `${formatMl(sum.totalMl)} mL`, colour: DATA_KINDS.milk.chart },
        { label: 'EBM', value: `${formatMl(sum.ebmMl)} mL` },
        { label: 'Formula', value: `${formatMl(sum.formulaMl)} mL` },
        { label: 'Milk feeds', value: String(feeds) },
        ...(mealCount > 0 ? [{ label: 'Meals', value: String(mealCount) }] : []),
        ...targetRow,
      ],
    };
  })();

  const momentAt = (e: React.MouseEvent<SVGSVGElement>) => {
    const px = Math.min(W - 0.01, Math.max(0, e.clientX - e.currentTarget.getBoundingClientRect().left));
    const i = Math.min(bounds.length - 2, Math.floor(px / colW));
    return bounds[i] + (px / colW - i) * (bounds[i + 1] - bounds[i]);
  };

  const labelStride = Math.max(1, Math.ceil(APP_CONFIG.charts.responsive.routine.dailyBarMinLabelPx / colW));
  const ticks = [0, axisMax / 2, axisMax];

  return (
    <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="text-[0.6875rem] font-bold text-stone-700 dark:text-stone-200">Moving 24-hour milk</span>
        {hasLine && (
          <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
            · {formatMl(current.totalMl)} mL in the last 24 hours
          </span>
        )}
      </div>
      {!hasLine ? (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          The line starts 24 hours after the first feed with an amount.
        </p>
      ) : (
        <>
          <div className="text-[0.625rem] text-stone-500 dark:text-stone-400">
            Each point adds up the 24 hours before it, across midnight. Tap it for details.
          </div>
          <ChartTipFrame
            activeKey={active ? String(active.t) : null}
            onDismiss={() => {
              setHoverMs(null);
              setPickMs(null);
            }}
            tip={active ? <ChartTipBody title={active.title} rows={active.rows} /> : null}
          >
            <div className="flex">
              <svg width={AXIS_W} height={H} className="block shrink-0 select-none" aria-hidden="true">
                {ticks.map((v) => (
                  <text
                    key={v}
                    x={AXIS_W - 4}
                    y={y(v) + 3}
                    textAnchor="end"
                    className="fill-stone-500 dark:fill-stone-400 text-[0.5625rem] font-mono tabular-nums"
                  >
                    {v}
                  </text>
                ))}
              </svg>
              <div
                ref={scrollRef}
                {...(strip?.handlers ?? {})}
                role="group"
                aria-label="Milk in the 24 hours before each moment. Scroll sideways for other days."
                className="relative flex-1 min-w-0 overflow-x-auto overscroll-x-contain scrollbar-none select-none"
              >
                <svg
                  width={W}
                  height={H}
                  viewBox={`0 0 ${W} ${H}`}
                  className="block select-none cursor-pointer"
                  role="img"
                  aria-label={`Moving 24-hour milk, now ${formatMl(current.totalMl)} mL`}
                  onPointerMove={(e) => {
                    if (e.pointerType === 'mouse' && e.buttons === 0) setHoverMs(momentAt(e));
                  }}
                  onPointerLeave={() => setHoverMs(null)}
                  onClick={(e) => {
                    if (!strip?.dragged.current) setPickMs(momentAt(e));
                  }}
                >
                  {keys.map((key, i) => {
                    const isCurrent = key === spec.today || (granularity !== 'daily' && isCurrentPeriodKey(key));
                    const label =
                      key === spec.today && granularity === 'daily'
                        ? 'Today'
                        : key.length === 7
                          ? `${Number(key.slice(5))}/${key.slice(0, 4)}`
                          : formatChartDay(key);
                    return (
                      <g key={key}>
                        {isCurrent && (
                          <rect x={i * colW} y={TOP} width={colW} height={plotH} className="fill-emerald-500/10 dark:fill-emerald-400/10" />
                        )}
                        <line x1={i * colW} x2={i * colW} y1={TOP} y2={TOP + plotH} strokeWidth={1} className="stroke-stone-100 dark:stroke-stone-800" />
                        {((keys.length - 1 - i) % labelStride === 0 || isCurrent) && (
                          <text
                            x={(i + 0.5) * colW}
                            y={H - 6}
                            textAnchor="middle"
                            className={`text-[0.5625rem] font-mono tabular-nums ${
                              isCurrent ? 'fill-emerald-700 dark:fill-emerald-400 font-bold' : 'fill-stone-500 dark:fill-stone-400'
                            }`}
                          >
                            {label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {ticks.map((v) => (
                    <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} strokeWidth={1} className="stroke-stone-200 dark:stroke-stone-800" />
                  ))}
                  <path d={areaPath} fill={DATA_KINDS.milk.chart} opacity={0.12} />
                  {[targetPaths.min, targetPaths.max].map(
                    (d, i) =>
                      d && (
                        <path
                          key={i}
                          d={d}
                          fill="none"
                          strokeWidth={0.95}
                          strokeDasharray="1.5 3"
                          strokeLinecap="round"
                          className="stroke-pink-500/80 dark:stroke-pink-400/80"
                        />
                      )
                  )}
                  {targetPaths.target && (
                    <path d={targetPaths.target} fill="none" strokeWidth={1.25} strokeDasharray="4 3" className="stroke-stone-500 dark:stroke-stone-400" />
                  )}
                  {everyFeedPath && (
                    <path d={everyFeedPath} fill="none" strokeWidth={1} strokeLinejoin="round" className="stroke-emerald-600/45 dark:stroke-emerald-400/45" />
                  )}
                  <path d={smoothPath} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-emerald-600 dark:stroke-emerald-400" />
                  {showEveryFeed && current.totalMl > 0 && (
                    <circle cx={x(nowMs)} cy={y(current.totalMl)} r={3.5} strokeWidth={1.5} className="fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-stone-900" />
                  )}
                  {active && (
                    <g>
                      <line
                        data-tip-key={String(active.t)}
                        x1={x(active.t)}
                        x2={x(active.t)}
                        y1={TOP}
                        y2={TOP + plotH}
                        strokeWidth={1}
                        className="stroke-stone-400 dark:stroke-stone-500"
                      />
                      <circle cx={x(active.t)} cy={y(active.ml)} r={4} strokeWidth={2} className="fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-stone-900" />
                    </g>
                  )}
                </svg>
              </div>
            </div>
          </ChartTipFrame>
          <div className="flex flex-wrap items-center gap-3 text-[0.625rem] text-stone-500 dark:text-stone-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-3.5 border-t-2 border-emerald-600 dark:border-emerald-400" />
              Milk in 24 hours, smoothed
            </span>
            {showEveryFeed && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t border-emerald-600/45 dark:border-emerald-400/45" />
                Every feed
              </span>
            )}
            {targetPaths.target && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t-[1.5px] border-dashed border-stone-500 dark:border-stone-400" />
                Daily target (by weight)
              </span>
            )}
            {(targetPaths.min || targetPaths.max) && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t border-dotted border-pink-500 dark:border-pink-400" />
                Min–Max
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};
