import { WorthCheckingCard } from './WorthCheckingCard';
import React, { useState } from 'react';
import type { PlannedFeedSlot } from '../../utils/milkPlan';
import { toDayMinute } from '../../lib/dayTimes';
import { History, Plus } from 'lucide-react';
import { UnitConverter } from '../../data/growthStandards';
import type { DailyRoutineBucket, NextFeedRecommendation } from '../../utils/careInterpreter';
import { nextFeedDueMs, useReportNextFeed } from '../../lib/appBadge';
import { nextFeedTimeText, nightRangeStatus } from '../../utils/careInterpreter';
import type { SmoothedWeightPoint } from '../../utils/growthSmoothing';
import { FITTED_VALUE_CARD_LABEL, type WeightGain, weightGainText } from '../../utils/growthSmoothing';
import { QuickLogRow, startQuickLog } from '../common/QuickLogButton';
import { comparedWithUsual } from '../../utils/milkByNow';
import { GrowthNowStrip } from '../views/growth/GrowthNowStrip';
import { OverviewHubCards } from './OverviewHubCards';
import { FeedingTodayCard } from './FeedingTodayCard';
import { OverviewToday } from './OverviewToday';
import { ReportsCard } from '../reports/ReportsCard';
import { OverviewCaptionModal } from './OverviewCaptionModal';
import { OneRowName } from './OneRowName';
import { HeroSleepState } from './HeroSleepState';
import { formatOverviewCaption } from '../../lib/overviewCaption';
import { useElementWidth } from '../../hooks/useElementWidth';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { roundMl } from '../../utils/mlAmount';
import { formatDateWords, formatRecentDate } from '../../utils/formatDate';
import { isNextDueStale, nothingSinceLabel } from '../../utils/nextDue';

/**
 * Baby Overview ("Today at a glance").
 * Purely presentational: every value comes from the profile's logged data.
 * Sections without data show an empty state, never placeholder numbers.
 */

const MINUTES_PER_DAY = 1440;
const SPARKLINE_DAYS = 14;
const MS_PER_DAY = 86_400_000;

interface BabyOverviewProps {
  /** Feeds still ahead today, for Day at a glance and Feeding today. */
  plannedFeeds?: PlannedFeedSlot[];
  name: string;
  ageLabel: string;
  ageDays: number | null;
  /** The child's own words under the Day number (`{age}` = age in words); unset = default. */
  caption?: string;
  /** Saves new words (undefined = back to the default). Without it the words can't be edited. */
  onSaveCaption?: (value: string | undefined) => void;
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
  /** Milk usually logged by this time of day (null: too few days logged). */
  usualMlByNow: number | null;
  targetEligible: boolean;
  targetMl: number | null;
  targetMinMl: number | null;
  targetMaxMl: number | null;
  targetProgressPct: number | null;
  targetStartsDay: number;
  nextFeed: NextFeedRecommendation | null;
  /** The records nextFeed was worked out from (for the number on the app icon). */
  nextFeedRecords: unknown;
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
  weightGain: WeightGain | null;
  weightPoints: SmoothedWeightPoint[];
  showFittedLine: boolean;
  lengthCm: number | null;
  lengthDate: string | null;
  lengthIsFromBirth: boolean;
  lengthPercentile: number | null;
  onOpenWeight: () => void;
  onOpenLength: () => void;
  onOpenGrowthTab: () => void;

  /** Switches tab (App's navigateToTab ids). Used by the quick log row and the hub cards. */
  onNavigateTab: (tab: string) => void;
}

function formatCountdown(minutes: number): string {
  const abs = Math.max(0, Math.round(Math.abs(minutes)));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

function ordinal(n: number): string {
  const r = Math.round(n);
  const mod100 = r % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${r}th`;
  const suffix = ['th', 'st', 'nd', 'rd'][r % 10] ?? 'th';
  return `${r}${r % 10 > 3 ? 'th' : suffix}`;
}

/** Minutes after the daily breakpoint, where the strip and the day's totals start. */
function parseClockMinutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!m) return null;
  const mins = Number(m[1]) * 60 + Number(m[2]);
  return mins >= 0 && mins < MINUTES_PER_DAY ? toDayMinute(mins) : null;
}

function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const cardClass =
  'bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs p-4 sm:p-5 transition-colors';

const SectionHeader: React.FC<{ title: string; right?: React.ReactNode }> = ({ title, right }) => (
  <div className="flex items-center justify-between gap-2">
    <h2 className="text-sm font-bold text-stone-900 dark:text-white">{title}</h2>
    {right}
  </div>
);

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
  useReportNextFeed(nextFeedDueMs(p.nextFeed), p.nextFeedRecords);
  const [captionEditOpen, setCaptionEditOpen] = useState(false);
  // The Install app pill sits in the hero's top right corner; while it shows, the row starts below it.
  const { mode: installMode } = useInstallPrompt();
  const reserveInstallRoom = Boolean(p.heroSlot) && installMode !== null;
  const captionText = formatOverviewCaption(p.caption, p.ageLabel);
  const { bucket } = p;
  const usualMl = p.isTodayBucket && p.usualMlByNow !== null && p.usualMlByNow > 0 ? p.usualMlByNow : null;

  const hasTarget = p.targetEligible && p.targetMl !== null && p.targetMl > 0;
  const gapMl = hasTarget ? Math.max(0, roundMl((p.targetMl as number) - bucket.totalMl)) : null;

  const feedMins = bucket.feedEntries
    .map((f) => parseClockMinutes(f.time))
    .filter((m): m is number => m !== null)
    .sort((a, b) => a - b);
  const avgGapMin =
    feedMins.length >= 2 ? (feedMins[feedMins.length - 1] - feedMins[0]) / (feedMins.length - 1) : null;

  // A time before the daily breakpoint is late in the day, not early.
  const byDayTime = (a: string, b: string) => (parseClockMinutes(a) ?? 0) - (parseClockMinutes(b) ?? 0);
  const lastFeedTime =
    [...bucket.feedEntries.map((f) => f.time), ...bucket.breastfeedEntries.map((f) => f.time)]
      .filter(Boolean)
      .sort(byDayTime)
      .pop() ?? null;
  // What the last feed was, shown under its time (round 3 review, U7).
  const lastFeedDetail = (() => {
    const bottle = [...bucket.feedEntries].filter((f) => f.time).sort((x, y) => byDayTime(x.time, y.time)).pop();
    const latch = [...bucket.breastfeedEntries].filter((f) => f.time).sort((x, y) => byDayTime(x.time, y.time)).pop();
    if (latch && (!bottle || byDayTime(latch.time, bottle.time) > 0)) return `Breastfeed, ${latch.durationMin} min`;
    if (!bottle) return '';
    if (bottle.hasBreastfeed) return `Breastfeed, ${bottle.breastfeedMin ?? 0} min + ${bottle.totalMl} mL`;
    const kind = bottle.ebmMl > 0 && bottle.formulaMl > 0 ? 'Bottle' : bottle.formulaMl > 0 ? 'Formula' : 'EBM';
    return `${kind}, ${bottle.totalMl} mL`;
  })();

  const sparkPoints = (() => {
    if (p.weightPoints.length === 0) return [];
    const cutoff = Date.now() - SPARKLINE_DAYS * MS_PER_DAY;
    return p.weightPoints.filter((pt) => pt.utcMs >= cutoff);
  })();

  const nextFeedStale = isNextDueStale(p.nextFeed?.recommendedTimestampMs);
  const nextFeedStatus = !p.nextFeed || nextFeedStale
    ? null
    : p.nextFeed.isDue
      ? 'due now'
      : nightRangeStatus(p.nextFeed)
        ? nightRangeStatus(p.nextFeed)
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
        <div className={`flex items-center gap-3 ${reserveInstallRoom ? 'pt-6 sm:pt-0 sm:pr-28' : ''}`}>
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
          {/* The greeting and the name each stay on one row; the name takes the width it needs. */}
          <div className="min-w-0">
            <div className="text-xs whitespace-nowrap font-semibold text-emerald-200">{greetingFor(now.getHours())}</div>
            <OneRowName name={p.name} className="text-2xl sm:text-3xl font-black tracking-tight" />
          </div>
          {/* Uses the room the name leaves on the right; its words wrap, the name does not. */}
          <div className="flex-1 text-right min-w-[5.5rem]">
            {p.ageDays !== null && (
              <div className="text-xl font-bold font-mono tabular-nums whitespace-nowrap">Day {p.ageDays}</div>
            )}
            {p.onSaveCaption ? (
              <button
                type="button"
                onClick={() => setCaptionEditOpen(true)}
                className="block w-full text-xs leading-snug text-emerald-200 text-right text-balance break-words hover:text-white cursor-pointer"
                aria-label={`${captionText}. Tap to change these words`}
                title="Tap to change these words"
              >
                {captionText}
              </button>
            ) : (
              <div className="text-xs leading-snug text-emerald-200 text-balance break-words">{captionText}</div>
            )}
          </div>
        </div>

        {/* Asleep or awake beside the next feed (owner, Jan 1 2027). */}
        <div className="flex gap-2">
        <HeroSleepState onNavigateTab={p.onNavigateTab} />

        {/* One tap logs the feed (round 3 review, U6); the Feed tile below does the same. */}
        <button
          type="button"
          onClick={() => startQuickLog('feed', p.onNavigateTab)}
          className="min-w-0 flex-1 rounded-2xl bg-white/10 hover:bg-white/15 transition-colors px-2.5 py-2.5 flex items-end gap-1 text-left cursor-pointer"
          aria-label={
            p.nextFeed && nextFeedStatus
              ? `Next feed ${nextFeedStatus}. Start a feed`
              : p.nextFeed && nextFeedStale
                ? `${nothingSinceLabel('feed', p.nextFeed.latestLogged.date, p.nextFeed.latestLogged.time)}. Start a feed`
                : 'Start a feed'
          }
        >
          {p.nextFeed && nextFeedStatus ? (
            <div className="min-w-0 self-stretch flex flex-col justify-between gap-1">
              <div className="text-sm font-bold leading-snug">Feed {nextFeedStatus}</div>
              <div className="text-xs font-medium font-mono tabular-nums tracking-tight text-emerald-200 py-0.5">
                {nextFeedTimeText(p.nextFeed)}
                {p.nextFeed.recommendedMl ? ` · ${p.nextFeed.recommendedMl} mL` : ''}
              </div>
            </div>
          ) : p.nextFeed && nextFeedStale ? (
            <div className="min-w-0">
              <div className="text-sm font-bold">
                {nothingSinceLabel('feed', p.nextFeed.latestLogged.date, p.nextFeed.latestLogged.time)}
              </div>
              <div className="text-xs text-emerald-200">Tap to log a feed</div>
            </div>
          ) : (
            <div className="text-sm text-emerald-100">Log a feed to see when the next one is due</div>
          )}
          <Plus className="w-4 h-4 mb-1 ml-auto text-emerald-300 shrink-0" aria-hidden="true" />
        </button>
        </div>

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

      {/* QUICK LOG: the same forms as the + button */}
      <QuickLogRow kinds={['feed', 'diaper', 'sleep', 'latch']} onNavigate={p.onNavigateTab} />
      {/* The day's timeline, right after the log buttons (owner, Jan 1 2027) */}
      <OverviewToday onNavigateTab={p.onNavigateTab} plannedFeeds={p.plannedFeeds} />
      <WorthCheckingCard ageDays={p.ageDays} />
      {/* Coming up: next dose allowed (round 3 review, P6). Next vaccines stays on the Growth tab only (owner, Dec 18 2026). */}
      <GrowthNowStrip kinds={['medicine']} onNavigate={p.onNavigateTab} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <FeedingTodayCard
          className={cardClass}
          title={p.isTodayBucket ? 'Feeding today' : `Feeding · ${p.activeDateLabel}`}
          bucket={bucket}
          plannedFeeds={p.isTodayBucket ? p.plannedFeeds ?? [] : []}
          targetMl={hasTarget ? p.targetMl : null}
          targetStartsDay={p.targetStartsDay}
          gapMl={gapMl}
          usualMl={usualMl}
          usualText={usualMl !== null ? comparedWithUsual(bucket.totalMl, usualMl) : ''}
          averageGap={avgGapMin !== null ? formatCountdown(avgGapMin) : null}
          lastFeedTime={lastFeedTime}
          lastFeedDetail={lastFeedDetail}
          onOpenMilk={p.onOpenMilk}
          onOpenRoutineTab={p.onOpenRoutineTab}
        />

        {/* GROWTH: weight, and length once one is logged */}
        <section className={`${cardClass} flex flex-col gap-2.5`}>
          <button type="button" onClick={p.onOpenWeight} className="text-left cursor-pointer flex flex-col gap-2.5 rounded-2xl -m-1 p-1 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors">
            <SectionHeader
              title="Growth"
              right={
                p.weightPercentile !== null && !p.weightIsFromBirth ? (
                  <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full">
                    {ordinal(p.weightPercentile)} percentile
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
                  {p.weightGain && (
                    <span
                      className={`text-xs font-bold font-mono tabular-nums ${p.weightGain.gPerDay < 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}
                    >
                      {weightGainText(p.weightGain.gPerDay)}
                    </span>
                  )}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">
                  {p.weightIsFromBirth ? 'Birth weight' : 'Weighed'}
                  {p.weightDate ? ` ${formatRecentDate(p.weightDate).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase())}` : ''}
                  {p.fittedWeightKg !== null && !p.weightIsFromBirth && (
                    <>
                      {' · '}
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        {FITTED_VALUE_CARD_LABEL} {UnitConverter.formatFittedWeight(p.fittedWeightKg, p.unitSystem)}
                      </span>
                    </>
                  )}
                </div>
                {sparkPoints.length >= 2 && (
                  <>
                    <WeightSparkline points={sparkPoints} showFitted={p.showFittedLine} />
                    <div className="flex justify-between text-[0.6875rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      <span>{formatDateWords(sparkPoints[0].date)}</span>
                      <span>{formatDateWords(sparkPoints[sparkPoints.length - 1].date)}</span>
                    </div>
                  </>
                )}
              </>
            ) : (
              <p className="text-sm text-stone-500 dark:text-stone-400">No weight logged yet.</p>
            )}
          </button>
          {p.lengthCm !== null && (
            <button
              type="button"
              onClick={p.onOpenLength}
              className="text-left cursor-pointer flex items-baseline gap-2 border-t border-stone-100 dark:border-stone-800 pt-2.5 text-xs text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            >
              Length
              <span className="text-base font-black font-mono tabular-nums text-stone-900 dark:text-white">
                {UnitConverter.formatLength(p.lengthCm, p.unitSystem)}
              </span>
              {p.lengthPercentile !== null && <span>{ordinal(p.lengthPercentile)} percentile</span>}
              <span className="ml-auto font-mono tabular-nums">{p.lengthIsFromBirth ? 'Birth' : formatRecentDate(p.lengthDate)}</span>
            </button>
          )}
        </section>
      </div>

      {/* HUB: one small card per area, each opens its tab */}
      <OverviewHubCards bucket={bucket} isTodayBucket={p.isTodayBucket} onNavigateTab={p.onNavigateTab} />

      <ReportsCard className="shadow-xs" />

      {p.onSaveCaption && (
        <OverviewCaptionModal
          isOpen={captionEditOpen}
          saved={p.caption}
          ageLabel={p.ageLabel}
          onClose={() => setCaptionEditOpen(false)}
          onSave={p.onSaveCaption}
        />
      )}
    </div>
  );
};
