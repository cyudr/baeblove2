import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { careDayOf, careDayStartMs, careToday } from '../../../lib/dayTimes';
import type { RoutineRecord } from '../../../types';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { getFigureZoomScale } from '../../../hooks/useChartContainerWidth';
import { formatDiaperLoadText } from '../../../utils/careInterpreter';
import { formatChartDay, formatClock, formatDateWords } from '../../../utils/formatDate';
import { buildMovingTotal, fitAxis, type TimedAmount } from '../../../utils/movingTotal';
import { type StoolMark, stoolLineWidth, stoolMarks } from '../../../utils/stoolMarks';
import { useTouchInspect } from '../../../hooks/useTouchInspect';
import { useItemCache } from '../../../hooks/useItemCache';
import { ChartTipBody, ChartTipFrame } from '../ChartTip';
import {
  type DailyMilkTarget,
  type SharedChartControls,
  formatLocalYMD,
  isCurrentPeriodKey,
  shiftLocalYMD,
  useRoutineStripSpec,
  useStripScroll,
} from './routineChartShared';

const HOUR_MS = 3_600_000;
const AXIS_W = 34;
const TOP = 10;
const BOTTOM = 20;

/** The daily breakpoint at the start of a day, week (its first day) or month. */
const periodStartMs = (key: string) => careDayStartMs(key.length === 7 ? `${key}-01` : key);

interface LinePoint {
  x: number;
  value: number;
}

/** Runs of points with something in them: a day without anything logged leaves a gap, not a line at zero. */
const splitAtGaps = (points: LinePoint[]): LinePoint[][] => {
  const runs: LinePoint[][] = [[]];
  for (const p of points) {
    if (p.value > 0) runs[runs.length - 1].push(p);
    else if (runs[runs.length - 1].length > 0) runs.push([]);
  }
  return runs.filter((run) => run.length > 0);
};

/** Colours of one chart; milk and solid food keep the colours they have elsewhere. */
export interface MovingTotalColours {
  /** Swatch in the tip. */
  chart: string;
  line: string;
  thinLine: string;
  dot: string;
  legendLine: string;
  legendThinLine: string;
}

type TipRow = { label: string; value?: string; colour?: string };

/** Red edge for stool the doctor should hear about, else a thin grey one so every colour shows on light and dark cards. */
const stoolEdge = (mark: StoolMark) => (mark.warning ? '#dc2626' : '#a8a29e');

/**
 * Moving 24-hour total (owner, Dec 22 2026): Rhythms, Feed, Both. At every moment the line shows
 * what was given in the 24 hours before it, so it does not start again at the daily breakpoint like the daily
 * bars. The thick line is smoothed; the thin one behind it (days wide enough) moves with every
 * feed or meal. Same sideways strip, zoom and days in view as the other Rhythms charts.
 */
export const MovingTotalChart: React.FC<{
  title: string;
  /** What a point means, under the title. */
  hint: string;
  /** Shown until there are 24 hours of records. */
  emptyText: string;
  amounts: TimedAmount[];
  /** Routine rows and birth date set the strip's first day, the same for every chart in the tab. */
  records: RoutineRecord[];
  birthDate?: string | null;
  controls: SharedChartControls;
  colours: MovingTotalColours;
  /** An amount with its unit, for example "640 mL". */
  format: (value: number) => string;
  /** An average, when it reads differently (whole mL). */
  formatAverage: (value: number) => string;
  /** Smallest distance between two axis labels. */
  axisMinStep: number;
  legend: { smoothed: string; every: string };
  /** More lines in the tip for the 24 hours ending at `t`. */
  tipRows: (t: number, parts: number[], inWindow: (ms: number) => boolean) => TipRow[];
  targetFor?: (date: string) => DailyMilkTarget | null;
  /** False when the chart above already names the stool colours. */
  showStoolLegend?: boolean;
}> = ({
  title,
  hint,
  emptyText,
  amounts,
  records,
  birthDate = null,
  controls,
  colours,
  format,
  formatAverage,
  axisMinStep,
  legend,
  tipRows,
  targetFor,
  showStoolLegend = true,
}) => {
  const cfg = APP_CONFIG.charts.movingTotal;
  const windowMs = cfg.windowHours * HOUR_MS;
  const { granularity, dailySpan, weeklySpan, monthlySpan } = controls;
  const { displayZoom, dayTimes } = useApp();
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
  const moving = useMemo(() => buildMovingTotal(amounts, windowMs, Math.max(nowMs, Date.now())), [amounts, windowMs, nowMs]);

  const stools = useMemo(() => stoolMarks(records, Math.max(nowMs, Date.now())), [records, nowMs]);

  /** Start of every period, and the end of the last one. */
  const bounds = useMemo(() => {
    if (keys.length === 0) return [];
    const last = keys[keys.length - 1];
    const [y, m] = last.split('-').map(Number);
    const end =
      granularity === 'monthly'
        ? careDayStartMs(formatLocalYMD(new Date(y, m, 1, 12)))
        : periodStartMs(shiftLocalYMD(last, granularity === 'weekly' ? 7 : 1));
    return [...keys.map(periodStartMs), end];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstKey, keys.length, granularity, dayTimes.dayBreak]);

  const targets = useMemo(() => {
    if (!firstKey || !targetFor) return [];
    const out: { ms: number; target: DailyMilkTarget }[] = [];
    const today = careDayOf(nowMs);
    for (let d = firstKey.length === 7 ? `${firstKey}-01` : firstKey; d <= today; d = shiftLocalYMD(d, 1)) {
      const target = targetFor(d);
      if (target) out.push({ ms: careDayStartMs(d) + 12 * HOUR_MS, target });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstKey, targetFor, careDayOf(nowMs)]);

  const daysPerCol = granularity === 'daily' ? 1 : granularity === 'weekly' ? 7 : 30.4;
  const dayPx = colW / daysPerCol;
  const showEveryFeed = dayPx >= cfg.everyFeedMinDayPx;
  // Hours averaged into one point of the smoothed line.
  const stretchHours =
    cfg.stretchHours.find((h) => (h / 24) * dayPx >= cfg.minStretchPx) ?? cfg.stretchHours[cfg.stretchHours.length - 1];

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

  const startMs = moving.startMs !== null && bounds.length > 0 ? Math.max(moving.startMs, bounds[0]) : null;
  const hasLine = startMs !== null && startMs < nowMs;

  const { smooth, every } = useMemo(() => {
    if (!hasLine || startMs === null) return { smooth: [], every: [] };
    const smooth: LinePoint[] = [];
    for (let t = startMs; t < nowMs; ) {
      const s = stretchAt(t, stretchHours);
      const from = Math.max(s.from, startMs);
      const to = Math.min(s.to, nowMs);
      smooth.push({ x: x((from + to) / 2), value: moving.mean(from, to) });
      t = Math.max(s.to, t + 1);
    }
    const every: LinePoint[] = [];
    if (showEveryFeed) {
      every.push({ x: x(startMs), value: moving.at(startMs).total });
      for (const s of moving.steps) {
        if (s.at <= startMs) continue;
        every.push({ x: x(s.at), value: s.before }, { x: x(s.at), value: s.total });
      }
      every.push({ x: x(nowMs), value: moving.at(nowMs).total });
    }
    return { smooth, every };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, bounds, colW, stretchHours, showEveryFeed, nowMs, startMs, hasLine]);

  // The axis fits the line and the daily target of the days in view (owner, Dec 22 2026), so it
  // follows the strip as it scrolls and does not start at zero.
  const viewTo = ((spec?.windowTo ?? 0) + 1) * colW;
  const viewFrom = viewTo - (spec?.inViewExact ?? 1) * colW;
  const ticks = useMemo(() => {
    const inView = (px: number) => px >= viewFrom && px <= viewTo;
    const line = (every.length > 0 ? every : smooth).filter((p) => p.value > 0 && inView(p.x)).map((p) => p.value);
    const target = targets.filter((t) => inView(x(t.ms))).map((t) => t.target.targetMl);
    return fitAxis([...line, ...target], axisMinStep);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smooth, every, targets, viewFrom, viewTo, axisMinStep]);
  const axisMin = ticks[0];
  const axisMax = ticks[ticks.length - 1];
  const y = (value: number) => TOP + plotH - ((value - axisMin) / (axisMax - axisMin)) * plotH;

  const { smoothPath, everyFeedPath } = useMemo(() => {
    const path = (points: LinePoint[]) =>
      splitAtGaps(points)
        .map((run) => `M ${run.map((p) => `${p.x.toFixed(1)} ${y(p.value).toFixed(1)}`).join(' L ')}`)
        .join(' ');
    return { smoothPath: path(smooth), everyFeedPath: path(every) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smooth, every, axisMin, axisMax, plotH]);

  // Stool as vertical lines (owner, Dec 22 2026): thickness is the load, colour the stool colour.
  const stoolCfg = cfg.stoolLine;
  const stoolScale = Math.min(1, dayPx / stoolCfg.fullDayPx);
  const stoolLines =
    bounds.length > 0 && dayPx >= stoolCfg.minDayPx
      ? stools
          .filter((mark) => mark.ts >= bounds[0])
          .map((mark) => ({ mark, x: x(mark.ts), w: stoolLineWidth(mark.load, stoolCfg.minPx, stoolCfg.maxPx) * stoolScale }))
      : [];
  const stoolLegend = Array.from(
    new Map(stoolLines.filter((l) => showStoolLegend && l.x >= viewFrom && l.x <= viewTo).map((l) => [l.mark.label, l.mark])).values()
  );
  /** The stool line under a finger or the mouse at `px`. */
  const stoolNear = (px: number, reach: number) =>
    stoolLines
      .filter((l) => Math.abs(l.x - px) <= l.w / 2 + reach)
      .sort((a, b) => Math.abs(a.x - px) - Math.abs(b.x - px))[0]?.mark ?? null;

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
  }, [targets, bounds, colW, axisMin, axisMax, plotH]);
  // The min and max lines are drawn where they fall inside the fitted axis.
  const boundsInView = targets.some(({ ms, target }) => {
    const px = x(ms);
    return px >= viewFrom && px <= viewTo && [target.minMl, target.maxMl].some((v) => v !== null && v >= axisMin && v <= axisMax);
  });
  const clipId = useId();

  // Everything but the picked moment, so following a finger redraws only that.
  const drawOnce = useItemCache([
    keys,
    spec?.today,
    granularity,
    colW,
    plotH,
    ticks,
    stools,
    bounds,
    targetPaths,
    everyFeedPath,
    smoothPath,
    colours,
    careToday(),
  ]);
  const momentAtX = (clientX: number) => {
    const svg = scrollRef.current?.querySelector('svg');
    if (!svg || bounds.length < 2) return null;
    const px = Math.min(W - 0.01, Math.max(0, clientX - svg.getBoundingClientRect().left));
    const i = Math.min(bounds.length - 2, Math.floor(px / colW));
    return bounds[i] + (px / colW - i) * (bounds[i + 1] - bounds[i]);
  };
  /** A press on or right beside a stool line picks that stool. */
  const pressAtX = (clientX: number) => {
    const t = momentAtX(clientX);
    return t === null ? null : stoolNear(x(t), 8)?.ts ?? t;
  };
  useTouchInspect<number>(scrollRef, {
    // With the details open, a tap anywhere on the chart closes them; a hold still moves them.
    at: (cx, _cy, phase) => (phase === 'follow' ? momentAtX(cx) : pickMs ?? pressAtX(cx)),
    current: pickMs,
    select: setPickMs,
  });

  if (!spec) return null;

  const current = moving.at(nowMs);

  const picked = hoverMs ?? pickMs;
  const active = (() => {
    if (picked === null || startMs === null || !hasLine) return null;
    const t = Math.min(nowMs, Math.max(startMs, picked));
    const date = formatLocalYMD(new Date(t));
    const target = targetFor?.(careDayOf(t));
    const targetRow = target
      ? [
          {
            label: 'Recommended',
            value: `${target.targetMl} mL${target.minMl !== null && target.maxMl !== null ? ` (${target.minMl}–${target.maxMl})` : ''}`,
          },
        ]
      : [];
    const day = formatDateWords(date, { weekday: true });
    const stool = stoolNear(x(picked), 3);
    const stoolRows: TipRow[] = stool
      ? [
          {
            label: `${stool.label}${stool.load > 1 ? ` ${formatDiaperLoadText(stool.load)}` : ''}`,
            value: formatClock(new Date(stool.ts)),
            colour: stool.colour,
          },
          ...(stool.warning ? [{ label: APP_CONFIG.diaper.stoolWarningText }] : []),
        ]
      : [];
    if (!showEveryFeed) {
      const s = stretchAt(t, stretchHours);
      const from = Math.max(s.from, startMs);
      const to = Math.min(s.to, nowMs);
      const value = moving.mean(from, to);
      return {
        t: (from + to) / 2,
        value,
        title: stretchHours === 24 ? day : `${day}, ${formatClock(new Date(from))} to ${formatClock(new Date(to))}`,
        rows: [{ label: '24-hour total, average', value: value > 0 ? formatAverage(value) : 'none logged', colour: colours.chart }, ...targetRow, ...stoolRows],
      };
    }
    const sum = moving.at(t);
    const inWindow = (ms: number) => ms > t - windowMs && ms <= t;
    return {
      t,
      value: sum.total,
      title: `${day}, ${formatClock(new Date(t))}`,
      rows: [
        { label: '24 hours before', value: format(sum.total), colour: colours.chart },
        ...tipRows(t, sum.parts, inWindow),
        ...targetRow,
        ...stoolRows,
      ],
    };
  })();

  const labelStride = Math.max(1, Math.ceil(APP_CONFIG.charts.responsive.routine.dailyBarMinLabelPx / colW));

  return (
    <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="text-[0.6875rem] font-bold text-stone-700 dark:text-stone-200">{title}</span>
        {hasLine && (
          <span className="text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
            · {format(current.total)} in the last 24 hours
          </span>
        )}
      </div>
      {!hasLine ? (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          {emptyText}
        </p>
      ) : (
        <>
          <div className="text-[0.625rem] text-stone-500 dark:text-stone-400">
            {hint}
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
                aria-label={`${title}. Scroll sideways for other days.`}
                className="relative flex-1 min-w-0 overflow-x-auto overscroll-x-contain scrollbar-none select-none"
              >
                <svg
                  width={W}
                  height={H}
                  viewBox={`0 0 ${W} ${H}`}
                  className="block select-none cursor-pointer"
                  role="img"
                  aria-label={`${title}, now ${format(current.total)}`}
                  onPointerMove={(e) => {
                    if (e.pointerType === 'mouse' && e.buttons === 0) setHoverMs(momentAtX(e.clientX));
                  }}
                  onPointerLeave={() => setHoverMs(null)}
                  onClick={(e) => {
                    if (strip?.dragged.current) return;
                    const t = pressAtX(e.clientX);
                    setPickMs((prev) => (prev === null ? t : null));
                  }}
                >
                  {drawOnce('chart', null, () => (
                    <>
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
                  {stoolLines.map(({ mark, x: cx, w }) => (
                    <rect
                      key={mark.id}
                      x={cx - w / 2}
                      y={TOP}
                      width={w}
                      height={plotH}
                      fill={mark.colour}
                      stroke={stoolEdge(mark)}
                      strokeWidth={(mark.warning ? 0.6 : 0.25) * stoolScale}
                    />
                  ))}
                  <clipPath id={clipId}>
                    <rect x={0} y={TOP - 2} width={W} height={plotH + 4} />
                  </clipPath>
                  <g clipPath={`url(#${clipId})`}>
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
                      <path d={everyFeedPath} fill="none" strokeWidth={1} strokeLinejoin="round" className={colours.thinLine} />
                    )}
                    {/* A card-coloured edge keeps the line readable where it crosses a stool line. */}
                    {stoolLines.length > 0 && (
                      <path d={smoothPath} fill="none" strokeWidth={5} strokeLinejoin="round" className="stroke-white dark:stroke-stone-900" />
                    )}
                    <path d={smoothPath} fill="none" strokeWidth={2} strokeLinejoin="round" className={colours.line} />
                  </g>
                    </>
                  ))}
                  {showEveryFeed && current.total >= axisMin && current.total <= axisMax && current.total > 0 && (
                    <circle cx={x(nowMs)} cy={y(current.total)} r={3.5} strokeWidth={1.5} className={`${colours.dot} stroke-white dark:stroke-stone-900`} />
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
                      <circle cx={x(active.t)} cy={y(Math.min(axisMax, Math.max(axisMin, active.value)))} r={4} strokeWidth={2} className={`${colours.dot} stroke-white dark:stroke-stone-900`} />
                    </g>
                  )}
                </svg>
              </div>
            </div>
          </ChartTipFrame>
          <div className="flex flex-wrap items-center gap-3 text-[0.625rem] text-stone-500 dark:text-stone-400">
            <span className="inline-flex items-center gap-1">
              <span className={`w-3.5 border-t-2 ${colours.legendLine}`} />
              {legend.smoothed}
            </span>
            {showEveryFeed && (
              <span className="inline-flex items-center gap-1">
                <span className={`w-3.5 border-t ${colours.legendThinLine}`} />
                {legend.every}
              </span>
            )}
            {targetPaths.target && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t-[1.5px] border-dashed border-stone-500 dark:border-stone-400" />
                Daily target (by weight)
              </span>
            )}
            {boundsInView && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3.5 border-t border-dotted border-pink-500 dark:border-pink-400" />
                Min–Max
              </span>
            )}
            {stoolLegend.map((mark) => (
              <span key={mark.label} className="inline-flex items-center gap-1">
                <span className="w-1 h-3 border" style={{ background: mark.colour, borderColor: stoolEdge(mark) }} />
                {mark.label}
              </span>
            ))}
            {stoolLegend.length > 0 && <span>Thicker line = bigger load</span>}
          </div>
        </>
      )}
    </div>
  );
};
