import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, History, Timer } from 'lucide-react';
import { UnitConverter } from '../../data/growthStandards';
import type { DailyRoutineBucket, NextFeedRecommendation } from '../../utils/careInterpreter';
import type { SmoothedWeightPoint } from '../../utils/growthSmoothing';
import { FITTED_VALUE_CARD_LABEL } from '../../utils/growthSmoothing';

/**
 * Baby Overview ("Today at a glance").
 * Purely presentational: every value comes from the profile's logged data.
 * Sections without data show an empty state, never placeholder numbers.
 */

const MINUTES_PER_DAY = 1440;
const SPARKLINE_DAYS = 14;
const MS_PER_DAY = 86_400_000;

export interface BabyOverviewProps {
  name: string;
  ageLabel: string;
  ageDays: number | null;
  unitSystem: 'metric' | 'imperial';
  heroSlot?: React.ReactNode;
  /** The profile's chosen icon, shown in the hero emblem (falls back to the line drawing). */
  icon?: React.ReactNode;
  onOpenStage: () => void;
  onOpenHistory?: () => void;

  // Routine
  isTodayBucket: boolean;
  activeDateLabel: string;
  bucket: DailyRoutineBucket;
  targetEligible: boolean;
  targetMl: number | null;
  targetMinMl: number | null;
  targetMaxMl: number | null;
  targetProgressPct: number | null;
  targetStartsDay: number;
  nextFeed: NextFeedRecommendation | null;
  nextFeedDeltaMin: number | null;
  onOpenMilk: () => void;
  onOpenNextFeed: () => void;
  onOpenRoutineTab: () => void;

  // Growth
  weightKg: number | null;
  weightDate: string | null;
  weightIsFromBirth: boolean;
  fittedWeightKg: number | null;
  weightPercentile: number | null;
  weightVelocityGPerDay: number | null;
  weightPoints: SmoothedWeightPoint[];
  showFittedLine: boolean;
  lengthCm: number | null;
  lengthDate: string | null;
  lengthIsFromBirth: boolean;
  lengthPercentile: number | null;
  onOpenWeight: () => void;
  onOpenLength: () => void;
  onOpenGrowthTab: () => void;
}

function formatCountdown(minutes: number): string {
  const abs = Math.max(0, Math.round(Math.abs(minutes)));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function ordinal(n: number): string {
  const r = Math.round(n);
  const mod100 = r % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${r}th`;
  const suffix = ['th', 'st', 'nd', 'rd'][r % 10] ?? 'th';
  return `${r}${r % 10 > 3 ? 'th' : suffix}`;
}

function parseClockMinutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!m) return null;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  return mins >= 0 && mins < MINUTES_PER_DAY ? mins : null;
}

function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** Tracks an element's rendered width so SVG charts keep fixed text and marker sizes. */
function useElementWidth<T extends HTMLElement>(fallback: number): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const cardClass =
  'bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 sm:p-5 transition-colors';
const cardButtonClass = `${cardClass} w-full text-left cursor-pointer hover:border-stone-300 dark:hover:border-stone-700 flex flex-col justify-start`;

const SectionHeader: React.FC<{ title: string; right?: React.ReactNode }> = ({ title, right }) => (
  <div className="flex items-center justify-between gap-2">
    <h2 className="text-sm font-bold text-stone-900 dark:text-white">{title}</h2>
    {right}
  </div>
);

// ---------------------------------------------------------------------------
// Milk ring
// ---------------------------------------------------------------------------
const MilkRing: React.FC<{ ebmMl: number; formulaMl: number; scaleMl: number }> = ({
  ebmMl,
  formulaMl,
  scaleMl,
}) => {
  const r = 66;
  const c = 2 * Math.PI * r;
  const ebmLen = scaleMl > 0 ? Math.min(1, ebmMl / scaleMl) * c : 0;
  const formulaLen = scaleMl > 0 ? Math.min(1, formulaMl / scaleMl) * c : 0;
  const formulaVisible = Math.max(0, Math.min(formulaLen, c - ebmLen));
  return (
    <svg viewBox="0 0 156 156" className="w-full h-full" aria-hidden="true">
      <circle cx="78" cy="78" r={r} fill="none" strokeWidth="14" className="stroke-stone-100 dark:stroke-stone-800" />
      {ebmLen > 0 && (
        <circle
          cx="78" cy="78" r={r} fill="none" strokeWidth="14"
          className="stroke-emerald-500"
          strokeDasharray={`${ebmLen} ${c}`}
          transform="rotate(-90 78 78)"
        />
      )}
      {formulaVisible > 0 && (
        <circle
          cx="78" cy="78" r={r} fill="none" strokeWidth="14"
          className="stroke-amber-500"
          strokeDasharray={`${formulaVisible} ${c}`}
          strokeDashoffset={-ebmLen}
          transform="rotate(-90 78 78)"
        />
      )}
    </svg>
  );
};

// ---------------------------------------------------------------------------
// 24h feed strip
// ---------------------------------------------------------------------------
const FeedStrip: React.FC<{
  bucket: DailyRoutineBucket;
  nowMin: number | null;
  nextMin: number | null;
}> = ({ bucket, nowMin, nextMin }) => {
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  const feeds = bucket.feedEntries
    .map((f) => ({ ...f, min: parseClockMinutes(f.time) }))
    .filter((f): f is typeof f & { min: number } => f.min !== null);
  const breastfeeds = bucket.breastfeedEntries
    .map((b) => ({ ...b, min: parseClockMinutes(b.time) }))
    .filter((b): b is typeof b & { min: number } => b.min !== null);
  const maxMl = Math.max(1, ...feeds.map((f) => f.totalMl));
  const x = (min: number) => 8 + (min / MINUTES_PER_DAY) * (W - 16);
  const labelTimes = [0, 360, 720, 1080, 1440];
  // Exact-time label under each feed. Labels go into stacked rows so they never overlap.
  const LABEL_FONT = 9;
  const LABEL_ROW_H = 11;
  const labelW = (t: string) => t.length * LABEL_FONT * 0.6;
  const rowEnds: number[] = [];
  const feedLabels = [...feeds, ...breastfeeds]
    .sort((a, b) => a.min - b.min)
    .map((f) => {
      const w = labelW(f.time);
      const cx = Math.min(Math.max(x(f.min), 8 + w / 2), W - 8 - w / 2);
      const start = cx - w / 2;
      let row = rowEnds.findIndex((end) => start >= end + 3);
      if (row === -1) {
        row = rowEnds.length;
        rowEnds.push(0);
      }
      rowEnds[row] = cx + w / 2;
      return { key: f.sortKey, time: f.time, cx, row };
    });
  const labelRows = rowEnds.length;
  const axisY = 70 + labelRows * LABEL_ROW_H;
  const H = axisY + 4;
  return (
    <div ref={ref} className="w-full">
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label={`Feeds: ${[...feeds.map((f) => `${f.time} ${f.totalMl} mL`), ...breastfeeds.map((b) => `${b.time} breastfeed ${b.durationMin} min`)].join(', ') || 'none'}`}>
      <line x1="8" y1="34" x2={W - 8} y2="34" strokeWidth="6" strokeLinecap="round" className="stroke-stone-200 dark:stroke-stone-700" />
      {nowMin !== null && (
        <line x1="8" y1="34" x2={x(nowMin)} y2="34" strokeWidth="6" strokeLinecap="round" className="stroke-emerald-100 dark:stroke-emerald-900" />
      )}
      {feeds.map((f) => {
        const rad = 5 + 6 * (f.totalMl / maxMl);
        return (
          <circle
            key={f.sortKey}
            cx={x(f.min)} cy="34" r={rad}
            className={f.ebmMl >= f.formulaMl ? 'fill-emerald-500' : 'fill-amber-500'}
          >
            <title>{`${f.time} · ${f.totalMl} mL`}</title>
          </circle>
        );
      })}
      {breastfeeds.map((b) => (
        <circle
          key={`bf-${b.sortKey}`}
          cx={x(b.min)} cy="34" r="7"
          strokeWidth="3"
          className="fill-white dark:fill-stone-900 stroke-rose-500"
        >
          <title>{`${b.time} · breastfeed ${b.durationMin} min`}</title>
        </circle>
      ))}
      {nextMin !== null && (
        <circle cx={x(nextMin)} cy="34" r="9" fill="none" strokeWidth="2" strokeDasharray="3 3" className="stroke-emerald-500" />
      )}
      {nowMin !== null && (
        <>
          <line x1={x(nowMin)} y1="16" x2={x(nowMin)} y2="46" strokeWidth="2" className="stroke-stone-900 dark:stroke-white" />
          <text x={x(nowMin)} y="11" textAnchor="middle" fontSize="10" fontWeight="700" className="fill-stone-900 dark:fill-white">now</text>
        </>
      )}
      {feedLabels.map((l) => (
        <text
          key={`lbl-${l.key}`}
          x={l.cx}
          y={58 + l.row * LABEL_ROW_H}
          fontSize={LABEL_FONT}
          fontWeight="600"
          textAnchor="middle"
          className="fill-black dark:fill-white font-mono"
        >
          {l.time}
        </text>
      ))}
      {labelTimes.map((t, i) => (
        <text
          key={t}
          x={i === 0 ? 8 : i === labelTimes.length - 1 ? W - 8 : x(t)}
          y={axisY}
          fontSize="10"
          textAnchor={i === 0 ? 'start' : i === labelTimes.length - 1 ? 'end' : 'middle'}
          className="fill-stone-500 dark:fill-stone-400 font-mono"
        >
          {`${t / 60}:00`}
        </text>
      ))}
    </svg>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Weight sparkline (x = measured, line = fitted)
// ---------------------------------------------------------------------------
const WeightSparkline: React.FC<{ points: SmoothedWeightPoint[]; showFitted: boolean }> = ({
  points,
  showFitted,
}) => {
  const [ref, W] = useElementWidth<HTMLDivElement>(320);
  const H = 96;
  const pad = 8;
  const t0 = points[0].utcMs;
  const t1 = points[points.length - 1].utcMs;
  const values = points.flatMap((p) => (showFitted ? [p.rawWeightKg, p.smoothedWeightKg] : [p.rawWeightKg]));
  const vMin = Math.min(...values);
  const vMax = Math.max(...values);
  const span = vMax - vMin || 0.1;
  const x = (t: number) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad * 2);
  const y = (v: number) => H - pad - ((v - vMin) / span) * (H - pad * 2);
  const fittedPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.utcMs).toFixed(1)} ${y(p.smoothedWeightKg).toFixed(1)}`)
    .join(' ');
  return (
    <div ref={ref} className="w-full">
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label="Weight over the last 14 days: x marks are measured weights, the line is the fitted weight">
      {showFitted && (
        <path d={fittedPath} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="stroke-amber-600 dark:stroke-amber-400" />
      )}
      <g strokeWidth="1.6" strokeLinecap="round" className="stroke-stone-700 dark:stroke-stone-300">
        {points.map((p) => {
          const cx = x(p.utcMs);
          const cy = y(p.rawWeightKg);
          return (
            <path key={`${p.date}-${p.utcMs}`} d={`M${cx - 2.5} ${cy - 2.5}l5 5M${cx + 2.5} ${cy - 2.5}l-5 5`} />
          );
        })}
      </g>
    </svg>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export const BabyOverview: React.FC<BabyOverviewProps> = (p) => {
  const now = new Date();
  const nowMin = p.isTodayBucket ? now.getHours() * 60 + now.getMinutes() : null;
  const nextMin =
    p.isTodayBucket && p.nextFeed && p.nextFeed.isToday ? parseClockMinutes(p.nextFeed.recommendedTime) : null;

  const { bucket } = p;
  const hasTarget = p.targetEligible && p.targetMl !== null && p.targetMl > 0;
  const ringScale = hasTarget ? Math.max(p.targetMl as number, bucket.totalMl) : bucket.totalMl;
  const gapMl = hasTarget ? Math.max(0, (p.targetMl as number) - bucket.totalMl) : null;

  const feedMins = bucket.feedEntries
    .map((f) => parseClockMinutes(f.time))
    .filter((m): m is number => m !== null)
    .sort((a, b) => a - b);
  const avgGapMin =
    feedMins.length >= 2 ? (feedMins[feedMins.length - 1] - feedMins[0]) / (feedMins.length - 1) : null;

  const sparkPoints = (() => {
    if (p.weightPoints.length === 0) return [];
    const cutoff = Date.now() - SPARKLINE_DAYS * MS_PER_DAY;
    return p.weightPoints.filter((pt) => pt.utcMs >= cutoff);
  })();

  const nextFeedStatus = !p.nextFeed
    ? null
    : p.nextFeed.isDue
      ? 'due now'
      : p.nextFeedDeltaMin !== null && p.nextFeedDeltaMin > 0
        ? `in ${formatCountdown(p.nextFeedDeltaMin)}`
        : `at ${p.nextFeed.recommendedTime}`;

  return (
    <div className="space-y-3">
      {/* HERO */}
      <section
        id="card-cockpit"
        className="relative rounded-3xl bg-emerald-900 dark:bg-emerald-950 text-emerald-50 p-5 sm:p-6 shadow-xs space-y-4"
      >
        {p.heroSlot}
        <div className="flex items-center gap-3 pr-20 sm:pr-0">
          <button
            type="button"
            onClick={p.onOpenStage}
            className={`w-13 h-13 rounded-2xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              p.icon ? 'hover:scale-105' : 'bg-emerald-500 hover:bg-emerald-400'
            }`}
            aria-label="View current stage"
          >
            {p.icon ?? (
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="9" r="5" />
              <path d="M10 9h.01M14 9h.01M10.5 11.5a2 2 0 0 0 3 0" />
              <path d="M6 21a6 6 0 0 1 12 0" />
            </svg>
            )}
          </button>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-emerald-200">{greetingFor(now.getHours())}</div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight break-words">{p.name}</h1>
          </div>
          <div className="ml-auto text-right shrink-0">
            {p.ageDays !== null && (
              <div className="text-xl font-bold font-mono tabular-nums">Day {p.ageDays}</div>
            )}
            <div className="text-xs text-emerald-200">{p.ageLabel}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={p.onOpenNextFeed}
          className="w-full rounded-2xl bg-white/10 hover:bg-white/15 transition-colors p-3.5 flex items-center gap-3 text-left cursor-pointer"
        >
          <Timer className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
          {p.nextFeed && nextFeedStatus ? (
            <div className="min-w-0">
              <div className="text-xs text-emerald-200">Next feed</div>
              <div className="text-base font-bold">
                {nextFeedStatus}{' '}
                <span className="text-xs font-medium font-mono tabular-nums text-emerald-200">
                  ~{p.nextFeed.recommendedTime}
                  {p.nextFeed.recommendedMl ? ` · ${p.nextFeed.recommendedMl} mL` : ''}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-sm text-emerald-100">Log a feed to see when the next one is due</div>
          )}
          <ChevronRight className="w-4 h-4 ml-auto text-emerald-300 shrink-0" aria-hidden="true" />
        </button>

        {p.onOpenHistory && (
          <button
            type="button"
            onClick={p.onOpenHistory}
            className="text-xs font-semibold text-emerald-200 hover:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            In-Womb Journey
          </button>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* TODAY'S RHYTHM (milk intake + 24h feed strip) */}
        <section className={`${cardClass} lg:col-span-2 flex flex-col gap-3.5`}>
          <SectionHeader
            title={p.isTodayBucket ? "Today's rhythm" : `Rhythm · ${p.activeDateLabel}`}
            right={
              <span className="text-xs text-stone-500 dark:text-stone-400">
                {bucket.feedCount} {bucket.feedCount === 1 ? 'feed' : 'feeds'}
                {avgGapMin !== null && (
                  <>
                    {' · avg gap '}
                    <span className="font-mono tabular-nums font-bold text-stone-900 dark:text-white">
                      {formatCountdown(avgGapMin)}
                    </span>
                  </>
                )}
              </span>
            }
          />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:items-center">
            <button
              type="button"
              onClick={p.onOpenMilk}
              aria-label="Milk intake details"
              className="text-left cursor-pointer rounded-2xl -m-1 p-1 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors"
            >
              {bucket.totalMl > 0 || hasTarget || bucket.breastfeedCount > 0 ? (
                <div className="flex items-center gap-4">
                  <div className="relative w-36 h-36 shrink-0">
                    <MilkRing ebmMl={bucket.ebmMl} formulaMl={bucket.formulaMl} scaleMl={ringScale} />
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-3xl font-black font-mono tabular-nums leading-none text-stone-900 dark:text-white">
                        {bucket.totalMl}
                      </span>
                      <span className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                        {hasTarget ? `of ${p.targetMl} mL` : 'mL'}
                      </span>
                      {hasTarget && p.targetProgressPct !== null && (
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                          {p.targetProgressPct}%
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0 space-y-2 text-xs text-stone-600 dark:text-stone-300">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 shrink-0" />
                      EBM
                      <strong className="ml-auto font-mono tabular-nums text-stone-900 dark:text-white">{bucket.ebmMl} mL</strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 shrink-0" />
                      Formula
                      <strong className="ml-auto font-mono tabular-nums text-stone-900 dark:text-white">{bucket.formulaMl} mL</strong>
                    </div>
                    {bucket.breastfeedCount > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full border-2 border-rose-500 shrink-0" />
                        Breastfeeds
                        <strong className="ml-auto font-mono tabular-nums text-stone-900 dark:text-white">
                          {bucket.breastfeedCount} · {bucket.breastfeedMin} min
                        </strong>
                      </div>
                    )}
                    <div className="h-px bg-stone-200 dark:bg-stone-700" />
                    {hasTarget && p.targetMinMl !== null && p.targetMaxMl !== null ? (
                      <div>
                        Rec. range{' '}
                        <span className="block font-mono tabular-nums font-bold text-stone-900 dark:text-white">
                          {p.targetMinMl}–{p.targetMaxMl} mL
                        </span>
                      </div>
                    ) : (
                      <div>Daily target starts Day {p.targetStartsDay}</div>
                    )}
                    {gapMl !== null && gapMl > 0 && (
                      <div>
                        To go <span className="font-mono tabular-nums font-bold text-stone-900 dark:text-white">{gapMl} mL</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-stone-500 dark:text-stone-400">No feeds logged yet.</p>
              )}
            </button>
            <button
              type="button"
              onClick={p.onOpenRoutineTab}
              aria-label="Open Routine tab"
              className="text-left cursor-pointer rounded-2xl -m-1 p-1 flex flex-col gap-2.5 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors"
            >
              {bucket.feedEntries.length > 0 || bucket.breastfeedEntries.length > 0 || nowMin !== null ? (
                <>
                  <FeedStrip bucket={bucket} nowMin={nowMin} nextMin={nextMin} />
                  <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" />Mostly EBM</span>
                    <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-500" />Mostly formula</span>
                    {bucket.breastfeedEntries.length > 0 && (
                      <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full border-2 border-rose-500" />Breastfeed</span>
                    )}
                    {nextMin !== null && (
                      <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full border border-dashed border-emerald-500" />Next (expected)</span>
                    )}
                    <span>Dot size = volume</span>
                  </div>
                </>
              ) : (
                null
              )}
            </button>
          </div>
        </section>

        {/* WEIGHT */}
        <button type="button" onClick={p.onOpenWeight} className={`${cardButtonClass} gap-2.5`}>
          <SectionHeader
            title="Weight"
            right={
              p.weightPercentile !== null && !p.weightIsFromBirth ? (
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full">
                  {ordinal(p.weightPercentile)} pct
                </span>
              ) : undefined
            }
          />
          {p.weightKg !== null ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2.5">
                <span className="text-3xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {UnitConverter.formatWeight(p.weightKg, p.unitSystem)}
                </span>
                {p.weightVelocityGPerDay !== null && (
                  <span className="text-xs font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {p.weightVelocityGPerDay >= 0 ? '+' : ''}
                    {p.weightVelocityGPerDay} g/day
                  </span>
                )}
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400">
                {p.weightIsFromBirth ? 'Birth weight' : 'Weighed'}
                {p.weightDate ? ` ${p.weightDate}` : ''}
                {p.fittedWeightKg !== null && !p.weightIsFromBirth && (
                  <>
                    {' · '}
                    <span className="font-semibold text-amber-700 dark:text-amber-400">
                      {FITTED_VALUE_CARD_LABEL} {UnitConverter.formatWeight(p.fittedWeightKg, p.unitSystem)}
                    </span>
                  </>
                )}
              </div>
              {sparkPoints.length >= 2 && (
                <>
                  <WeightSparkline points={sparkPoints} showFitted={p.showFittedLine} />
                  <div className="flex justify-between text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                    <span>{sparkPoints[0].date}</span>
                    <span>{sparkPoints[sparkPoints.length - 1].date}</span>
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="text-sm text-stone-500 dark:text-stone-400">No weight logged yet.</p>
          )}
        </button>

        {/* LENGTH */}
        <button type="button" onClick={p.onOpenLength} className={`${cardButtonClass} gap-2.5`}>
          <SectionHeader
            title="Length"
            right={
              p.lengthDate ? (
                <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                  {p.lengthIsFromBirth ? 'Birth' : p.lengthDate}
                </span>
              ) : undefined
            }
          />
          {p.lengthCm !== null ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2.5">
                <span className="text-2xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
                  {UnitConverter.formatLength(p.lengthCm, p.unitSystem)}
                </span>
                {p.lengthPercentile !== null && (
                  <span className="text-xs text-stone-500 dark:text-stone-400">
                    {ordinal(p.lengthPercentile)} percentile
                  </span>
                )}
              </div>
              {p.lengthPercentile !== null && (
                <>
                  <div className="relative h-2.5 rounded-full bg-stone-200 dark:bg-stone-700" aria-hidden="true">
                    <div className="absolute inset-y-0 left-[3%] right-[3%] rounded-full bg-teal-100 dark:bg-teal-950" />
                    <div className="absolute inset-y-0 left-[15%] right-[15%] rounded-full bg-teal-200 dark:bg-teal-900" />
                    <div
                      className="absolute -top-1 w-1 h-4.5 -ml-0.5 rounded-sm bg-teal-700 dark:bg-teal-400"
                      style={{ left: `${Math.min(99, Math.max(1, p.lengthPercentile))}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                    <span>3rd</span><span>15th</span><span>50th</span><span>85th</span><span>97th</span>
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="text-sm text-stone-500 dark:text-stone-400">No length logged yet.</p>
          )}
        </button>
      </div>

      <div className="flex flex-wrap justify-end gap-4 px-1 text-xs">
        <button type="button" onClick={p.onOpenGrowthTab} className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer">
          Growth curves →
        </button>
        <button type="button" onClick={p.onOpenRoutineTab} className="font-semibold text-sky-800 dark:text-sky-300 hover:underline cursor-pointer">
          Routine →
        </button>
      </div>
    </div>
  );
};
