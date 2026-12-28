import { careDayOf, careDayStartMs, feedMergeGapMin } from '../../lib/dayTimes';
import {
  APP_CONFIG,
} from '../../appConfig';
import type {
  RoutineRecord,
} from '../../types';
import {
  type ClusteredFeedSession,
  clusterFeedSessions,
  formatLocalDateYMD,
  interpolateQuantile,
  parseRoutineRecordLocalTimestamp,
} from './routineBuckets';
import { isNightAt } from '../../lib/dayTimes';
import { DEFAULT_MILK_FORMULA, classifyDiaperValue, formatDiaperLoadText, normalizeFeedingMethod, parseDiaperLoadCount } from './routineValues';

// Moved out of careInterpreter.ts with the code unchanged.

/** The newest feed logged (a full feed or a treat), for display. */
export interface LatestLoggedFeed {
  time: string;
  date: string;
  isToday: boolean;
  ml: number;
  durationMin: number;
  /** e.g. "1h 5m ago"; null when over two days old. */
  elapsedLabel: string | null;
}

/** The usual gap (minutes) after a feed at this time, moving smoothly from one hour's gap to the next. */
export function gapAtTimeMin(gapByHour: number[], atMs: number): number {
  const at = new Date(atMs);
  const h = at.getHours();
  const share = at.getMinutes() / 60;
  return gapByHour[h] * (1 - share) + gapByHour[(h + 1) % 24] * share;
}

export interface NextFeedRecommendation {
  recommendedTime: string;
  recommendedDate: string;
  recommendedTimestampMs: number;
  isToday: boolean;
  isTomorrow: boolean;
  /** At night: the feed is usual any time from recommendedTime to here (nextFeedPrediction.nightRange). */
  nightRange: { toMs: number; toTime: string } | null;
  isDue: boolean;
  intervalMin: number;
  intervalLabel: string;
  subsequentIntervalMin: number;
  /** Usual gap (minutes) after a feed that starts at each hour of the clock (0 to 23). */
  gapByHour: number[];
  rhythmIntervalMin: number;
  rhythmIntervalLabel: string;
  cadenceIntervalMin: number;
  cadenceIntervalLabel: string;
  baselineIntervalMin: number;
  baselineIntervalLabel: string;
  feedsPerDayUsed: number;
  todayFeedCount: number;
  remainingFeedsCount: number;
  gapAdjustmentMin: number;
  dailyGapMl: number | null;
  sampleCount: number;
  rhythmSource: 'time-of-day' | 'recent-median' | 'formula-cadence';
  lastFeedTime: string;
  lastFeedDate: string;
  lastFeedIsToday: boolean;
  lastFeedMl: number;
  lastFeedDurationMin: number;
  elapsedSinceLastMin: number | null;
  elapsedSinceLastLabel: string | null;
  /**
   * The newest feed logged, treats included whatever their size: what a "Last feed" display shows.
   * The lastFeed* fields above are the last full feed, which the next feed is timed from.
   */
  latestLogged: LatestLoggedFeed;
  /** False when the setting leaves breastfeeds out of the next feed (see feedsForTiming). */
  breastfeedsCounted: boolean;
  /** True when a breastfeed since the last feed that counts was left out of the next feed time. */
  breastfeedSkipped: boolean;
  /** Interval from the last feed to the recommended next feed, e.g. "3h 10m gap". */
  gapFromLastLabel: string | null;
  /** Start times (ms) of logged feeds counted as treats: small and well before the usual gap. */
  treatStartMs: number[];
  /** Minutes a treat since the last full feed moved the next feed later (by its timing and size). */
  treatShiftMin: number;
  /**
   * Suggested amount for the next feed (mL): a blend of the usual feed, what is left of today's
   * target over the feeds that still fit today, and the moving 24 hour balance; then part of
   * yesterday's shortfall or surplus, and the last feed's size. Kept in the per-feed range.
   */
  recommendedMl: number | null;
  /** The usual per-feed amount the next feed amount starts from. */
  baseFeedMl: number | null;
  /** Feeds that fit between the next feed and the next daily breakpoint at the current rhythm. */
  feedsLeftToday: number;
  /** Yesterday's bottle total minus the daily target (mL; positive = over). Null when unknown. */
  yesterdayDiffMl: number | null;
  /** Bottle millilitres over the last 24 hours (to the latest feed). Null when not judged. */
  rolling24Ml: number | null;
  /** The moving 24 hour pace per feed used in the amount (mL). Null when not judged. */
  rollingPaceMl: number | null;
  /** Logged so far on the next feed's day plus the feeds that still fit at the suggested amount. */
  projectedDayTotalMl: number | null;
  /** Diaper output signal (wet diapers in 24 hours, time since stool) used for the amount and timing. */
  output: OutputSignal;
  /** The inputs the next feed amount was worked out from (for the How it works example). */
  amountInputs: FeedAmountInputs | null;
  /** This time of day's gap ÷ the baby's usual gap (1 = same, above 1 = longer, as at night). */
  dayShapeRatio: number;
  /** Share of the baby's own rhythm in the blended gap (the rest is the setting's shaped gap). */
  rhythmWeight: number;
}

/** "04:00 to 06:45" at night when the gaps vary, else the suggested time. */
export function nextFeedTimeText(rec: Pick<NextFeedRecommendation, 'recommendedTime' | 'nightRange'>): string {
  return rec.nightRange ? `${rec.recommendedTime} to ${rec.nightRange.toTime}` : rec.recommendedTime;
}

/** Inside the night range now: "any time until 06:45". Null outside it. */
export function nightRangeStatus(
  rec: Pick<NextFeedRecommendation, 'recommendedTimestampMs' | 'nightRange'>,
  nowMs: number = Date.now()
): string | null {
  const r = rec.nightRange;
  return r && nowMs >= rec.recommendedTimestampMs && nowMs < r.toMs ? `any time until ${r.toTime}` : null;
}

export function formatDurationHm(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

function circularHourDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 24;
  return Math.min(diff, 24 - diff);
}

export interface FeedAmountInputs {
  /** The baby's usual feed (mL): recent median kept in the per-feed range. */
  usualMl: number;
  /** What is left of the day's target over the feeds that still fit in it (null: not used). */
  dayPaceMl: number | null;
  /** Per-feed target plus the moving 24 hour shortfall spread over a day's feeds (null: not used). */
  rollingPaceMl: number | null;
  /** The previous day's total minus the target (mL; positive = over). Null: not used. */
  previousDayDiffMl: number | null;
  feedsPerDay: number;
  /** Size of the last feed (mL); null leaves out the last feed nudge. */
  lastFeedMl: number | null;
  minMl: number | null;
  maxMl: number | null;
  /** Diaper output nudge (0.05 = 5% more); see computeOutputSignal. */
  outputBoostPct?: number | null;
}

export interface OutputSignal {
  /** Wet and mixed diapers in the last 24 hours, counted by diaper load; null when not enough logged. */
  wetLoad24h: number | null;
  benchmark: number;
  /** Hours since the last dirty or mixed diaper (any stool); null when none logged. */
  hoursSinceStool: number | null;
  /** Share added to the next feed amount (0 to maxBoostPct). */
  boostPct: number;
  /** Minutes the next feed is brought forward (0 or more). */
  earlierMin: number;
  /** Load (x1, x2...) of the latest stool since the last feed, or null. */
  recentStoolLoad: number | null;
  /** Minutes since that stool, or null. */
  recentStoolMinutesAgo: number | null;
  /** Minutes the next feed is brought forward for that stool (before the night factor). */
  stoolPullMin: number;
  /** Short plain note for the status line, or null when output looks fine. */
  note: string | null;
}

/**
 * Diaper output as a sign of intake (APP_CONFIG.feeding.outputSignal): few wet diapers over the
 * last 24 hours, or in the first weeks a long time without stool, nudge the next feed up and a
 * little earlier. Plenty of output never lowers a feed.
 */
export function computeOutputSignal(
  records: RoutineRecord[],
  nowMs: number,
  ageDays?: number | null,
  lastFeedMs?: number | null,
  lastFeedDurationMin?: number | null
): OutputSignal {
  const cfg = APP_CONFIG.feeding.outputSignal;
  const benchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
  const windowStart = nowMs - 24 * 3_600_000;
  let wetLoad = 0;
  let inWindow = 0;
  let covered = false;
  let lastStoolMs: number | null = null;
  let recentStoolMs: number | null = null;
  let recentStoolLoad: number | null = null;
  for (const r of records) {
    const kind = classifyDiaperValue(r.diaper);
    const hasStool = Boolean(r.stool && r.stool.trim());
    if (!kind && !hasStool) continue;
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts === null || ts > nowMs) continue;
    if (kind && kind !== 'other' && ts <= nowMs - cfg.coveredHours * 3_600_000) covered = true;
    const isStool = kind === 'dirty' || kind === 'mixed' || hasStool;
    if (isStool && (lastStoolMs === null || ts > lastStoolMs)) lastStoolMs = ts;
    // A stool during the feed is normal: only a stool logged on its own record after the feed
    // ended (start + duration) counts.
    const isFeedRecord = (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0;
    if (
      isStool &&
      !isFeedRecord &&
      typeof lastFeedMs === 'number' &&
      ts > lastFeedMs + Math.max(0, lastFeedDurationMin ?? 0) * 60_000 &&
      (recentStoolMs === null || ts > recentStoolMs)
    ) {
      recentStoolMs = ts;
      recentStoolLoad = parseDiaperLoadCount(r['diaper load'], 1);
    }
    if (ts > windowStart && kind && kind !== 'other') {
      inWindow += 1;
      if (kind === 'wet' || kind === 'mixed') wetLoad += parseDiaperLoadCount(r['diaper load'], 1);
    }
  }
  const wetLoad24h = covered && inWindow > 0 ? wetLoad : null;
  const hoursSinceStool = lastStoolMs !== null ? Math.round(((nowMs - lastStoolMs) / 3_600_000) * 10) / 10 : null;
  let boostPct = 0;
  const notes: string[] = [];
  if (wetLoad24h !== null && wetLoad24h < benchmark) {
    const deficit = (benchmark - wetLoad24h) / benchmark;
    boostPct += cfg.maxBoostPct * Math.min(1, deficit * 2);
    notes.push(`${wetLoad24h} wet diaper${wetLoad24h === 1 ? '' : 's'} in the last 24 hours`);
  }
  const isNewborn = typeof ageDays === 'number' && ageDays >= 0 && ageDays < cfg.newbornStoolDays;
  if (isNewborn && covered && (hoursSinceStool === null || hoursSinceStool >= cfg.newbornStoolGapHours)) {
    boostPct += cfg.stoolBoostPct;
    notes.push(hoursSinceStool === null ? 'no stool logged' : `no stool for ${Math.floor(hoursSinceStool)} hours`);
  }
  boostPct = Math.min(cfg.maxBoostPct, boostPct);
  const earlierMin = boostPct > 0 ? Math.round((cfg.maxEarlierMin * boostPct) / cfg.maxBoostPct / 5) * 5 : 0;
  // A stool since the last feed: bigger and more recent brings the next feed earlier.
  const pull = cfg.stoolPull;
  const recentStoolMinutesAgo = recentStoolMs !== null ? Math.round((nowMs - recentStoolMs) / 60_000) : null;
  let stoolPullMin = 0;
  if (recentStoolMinutesAgo !== null && recentStoolLoad !== null) {
    const hours = recentStoolMinutesAgo / 60;
    const fade =
      hours <= pull.freshHours ? 1 : hours >= pull.fadeHours ? 0 : (pull.fadeHours - hours) / (pull.fadeHours - pull.freshHours);
    stoolPullMin = Math.round((Math.min(pull.maxPullMin, pull.perLoadMin * recentStoolLoad) * fade) / 5) * 5;
    if (stoolPullMin > 0) {
      const ago = recentStoolMinutesAgo < 60 ? `${recentStoolMinutesAgo} min` : formatDurationHm(recentStoolMinutesAgo);
      notes.push(`stool ${formatDiaperLoadText(recentStoolLoad)} ${ago} ago`);
    }
  }
  return {
    recentStoolLoad,
    recentStoolMinutesAgo,
    stoolPullMin,
    wetLoad24h,
    benchmark,
    hoursSinceStool,
    boostPct: Math.round(boostPct * 1000) / 1000,
    earlierMin,
    note: notes.length > 0 ? notes.join(', ') : null,
  };
}

/**
 * One feed amount calculation shared by the next feed suggestion and tomorrow's forecast
 * (APP_CONFIG.feeding.nextFeedAmount): weighted blend of the usual amount, the day's pace and
 * the moving 24 hour pace; minus part of the previous day's surplus (plus part of its
 * shortfall) per feed; plus the last feed nudge. Kept in [minMl, maxMl], rounded to 5 mL.
 */
export interface FeedAmountSteps {
  /** Weighted mix of the usual feed, today's pace and the 24 hour pace. */
  blendMl: number;
  /** Taken off for yesterday over target (negative adds for under). */
  yesterdayMl: number;
  /** Added for a last feed smaller than usual (negative for bigger). */
  lastFeedMl: number;
  /** After the diaper boost. */
  boostedMl: number;
  /** Lower and upper limits applied (usual ± maxChangePct and the per feed range). */
  lowMl: number;
  highMl: number;
  /** Final amount, rounded to 5 mL. */
  finalMl: number;
}

/** The steps of blendFeedAmount, for the How it works example (same numbers, same order). */
export function explainFeedAmount(i: FeedAmountInputs): FeedAmountSteps {
  const cfg = APP_CONFIG.feeding.nextFeedAmount;
  const parts: Array<{ ml: number; weight: number }> = [{ ml: i.usualMl, weight: cfg.usualWeight }];
  if (i.dayPaceMl !== null) parts.push({ ml: i.dayPaceMl, weight: cfg.todayWeight });
  if (i.rollingPaceMl !== null) parts.push({ ml: i.rollingPaceMl, weight: cfg.rollingWeight });
  const weightSum = parts.reduce((sum, pt) => sum + pt.weight, 0);
  const blendMl = parts.reduce((sum, pt) => sum + pt.ml * pt.weight, 0) / Math.max(0.0001, weightSum);
  const yesterdayMl =
    i.previousDayDiffMl !== null && i.feedsPerDay > 0 ? (cfg.yesterdayCarry * i.previousDayDiffMl) / i.feedsPerDay : 0;
  const lastFeedMl = i.lastFeedMl !== null ? cfg.lastFeedWeight * (i.usualMl - i.lastFeedMl) : 0;
  let amount = blendMl - yesterdayMl + lastFeedMl;
  if (i.outputBoostPct && i.outputBoostPct > 0) amount *= 1 + i.outputBoostPct;
  const boostedMl = amount;
  // The same shortfall shows in today's pace, the last 24 hours and yesterday: keep the feed near
  // the usual amount and let the timing do the catching up.
  const lo = i.minMl ?? i.usualMl * 0.75;
  const hi = i.maxMl ?? i.usualMl * 1.25;
  const lowMl = Math.max(i.usualMl * (1 - cfg.maxChangePct), Math.min(lo, hi));
  const highMl = Math.min(i.usualMl * (1 + cfg.maxChangePct), Math.max(lo, hi));
  amount = Math.min(i.usualMl * (1 + cfg.maxChangePct), Math.max(i.usualMl * (1 - cfg.maxChangePct), amount));
  amount = Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), amount));
  return { blendMl, yesterdayMl, lastFeedMl, boostedMl, lowMl, highMl, finalMl: Math.round(amount / 5) * 5 };
}

/**
 * One feed amount calculation shared by the next feed suggestion and tomorrow's forecast
 * (APP_CONFIG.feeding.nextFeedAmount); the steps are in explainFeedAmount.
 */
export function blendFeedAmount(i: FeedAmountInputs): number {
  return explainFeedAmount(i).finalMl;
}

/**
 * Start times (ms) of the feed sessions that are treats: a small bottle feed (under
 * treatFeed.maxAmountRatio of the usual feed) logged well inside the usual gap (closer than
 * treatFeed.maxGapRatio of 24 hours / feeds a day to the feed before it or after it). A treat's
 * milk still counts towards the day; its gaps are left out of the rhythm and the next feed time.
 * Breastfeeds and feeds without millilitres are never treats.
 */
export function findTreatFeedStarts(
  sessions: Array<{ startMs: number; totalMl: number; hasUnmeasuredFeed?: boolean; hasBreastfeed?: boolean }>,
  usualFeedMl: number | null,
  feedsPerDay: number | null | undefined
): Set<number> {
  const cfg = APP_CONFIG.feeding.nextFeedPrediction.treatFeed;
  const treats = new Set<number>();
  if (!cfg.enabled || sessions.length < 2) return treats;
  const measured = sessions.filter((s) => !s.hasUnmeasuredFeed && !s.hasBreastfeed && s.totalMl > 0);
  let usual = usualFeedMl !== null && usualFeedMl > 0 ? usualFeedMl : 0;
  if (!usual && measured.length >= 3) {
    const sorted = measured.map((s) => s.totalMl).sort((a, b) => a - b);
    usual = sorted[Math.floor(sorted.length / 2)];
  }
  if (!usual) return treats;
  const perDay = feedsPerDay && feedsPerDay > 0 ? feedsPerDay : DEFAULT_MILK_FORMULA.feedsPerDay;
  const shortGapMs = cfg.maxGapRatio * (24 / perDay) * 3_600_000;
  const smallMl = cfg.maxAmountRatio * usual;
  const isSmall = (s: { totalMl: number; hasUnmeasuredFeed?: boolean; hasBreastfeed?: boolean }) => !s.hasUnmeasuredFeed && !s.hasBreastfeed && s.totalMl > 0 && s.totalMl < smallMl;
  let prevMainMs: number | null = null;
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    const next = sessions[i + 1];
    const closeBefore = prevMainMs !== null && s.startMs - prevMainMs < shortGapMs;
    // Close to the next feed only counts when that one is a full feed (two snacks are not a pair of treats).
    const closeAfter = !!next && next.startMs - s.startMs < shortGapMs && !isSmall(next);
    if (isSmall(s) && (closeBefore || closeAfter)) {
      treats.add(s.startMs);
    } else {
      prevMainMs = s.startMs;
    }
  }
  return treats;
}

export interface NextFeedTargetGapContext {
  dailyTargetMl?: number | null;
  /** No longer used: pacing compares the last 24 hours, worked out from the records. */
  todayTotalMl?: number | null;
  /** Baby's age in days; the first weeks get a maximum gap between feeds. */
  ageDays?: number | null;
  /** Per-feed range (mL); the next feed amount stays inside it. */
  perFeedMinMl?: number | null;
  perFeedMaxMl?: number | null;
  /** False leaves breastfeeds without millilitres out (milk formula settings). Missing = they count. */
  breastfeedsCount?: boolean;
}

/**
 * The feeds the next one is worked out from. With the setting off, breastfeeds without millilitres
 * are left out as if not logged, so a bottle given with one is timed from the bottle. When no other
 * feed was logged in the 24 hours up to the newest one, the breastfeeds count all the same: the baby
 * is breastfed, and a bottle from days ago says nothing about the next feed.
 */
function feedsForTiming(
  records: RoutineRecord[],
  everyFeed: Array<ClusteredFeedSession & { startMs: number }>,
  breastfeedsCount: boolean
): { sessions: Array<ClusteredFeedSession & { startMs: number }>; breastfeedsCounted: boolean } {
  if (breastfeedsCount || !everyFeed.some((s) => s.hasBreastfeed)) return { sessions: everyFeed, breastfeedsCounted: breastfeedsCount };
  const others = timedFeedSessions(
    records.filter((r) => normalizeFeedingMethod(r.feeding_method) !== 'latch' || (r.emb_mL ?? 0) + (r.formula_mL ?? 0) > 0)
  );
  const newestMs = everyFeed[everyFeed.length - 1].startMs;
  if (others.length === 0 || newestMs - others[others.length - 1].startMs > 24 * 3_600_000) {
    return { sessions: everyFeed, breastfeedsCounted: true };
  }
  return { sessions: others, breastfeedsCounted: false };
}

const timedFeedSessions = (records: RoutineRecord[]) =>
  clusterFeedSessions(records).filter((s): s is ClusteredFeedSession & { startMs: number } => s.startMs !== null);

/**
 * Predicts the next feeding time from the baby's past feeding rhythm, configured target feed count
 * (feedsPerDay that the per-feed volume target is derived from), latest feed, and current feed target gap,
 * paired with the existing calculated per-feed recommended milk volume (mL).
 * - Clusters split/top-up logs within the same-feed window into a single feed session (start-to-start).
 * - Uses valid inter-feed gaps (the same-feed window to 10 hours) from recent history (14-day window, up to 30 gaps).
 * - Blends observed rhythm (time-of-day matched or recent median) with the configured feedsPerDay cadence
 *   (24h / feedsPerDay) so timing and per-feed mL target stay aligned with the chosen daily feed count.
 * - Adjusts timing gently using today's remaining feed count (feedsPerDay - todayFeedCount),
 *   milk over the last 24 hours vs dailyTargetMl (bottle share only on mixed feeding), and last feed volume vs recommendedFeedMl.
 * - In the first weeks (APP_CONFIG.feeding.nextFeedPrediction.newbornDays) no gap is longer than newbornMaxGapMin.
 */
export function computeNextFeedRecommendation(
  records: RoutineRecord[],
  recommendedFeedMl: number | null,
  feedsPerDay: number = DEFAULT_MILK_FORMULA.feedsPerDay,
  now: Date = new Date(),
  targetGapContext?: NextFeedTargetGapContext
): NextFeedRecommendation | null {
  const everyFeed = timedFeedSessions(records);
  if (everyFeed.length === 0) return null;
  const { sessions: allSessions, breastfeedsCounted } = feedsForTiming(records, everyFeed, targetGapContext?.breastfeedsCount !== false);

  // Small feeds squeezed in well before the usual gap are treats: their milk still counts, but
  // they are not feeds for the rhythm, the next feed time or the day's feed count (owner, Dec 21 2026).
  const treatStartMs = findTreatFeedStarts(allSessions, recommendedFeedMl, feedsPerDay);
  const mainSessions = allSessions.filter((s) => !treatStartMs.has(s.startMs));
  const sessions = mainSessions.length > 0 ? mainSessions : allSessions;

  const latestSession = sessions[sessions.length - 1];
  const latestSessionMs = latestSession.startMs;
  const latestSessionDate = new Date(latestSessionMs);

  // Extract valid inter-feed intervals (from APP_CONFIG.feeding.nextFeedPrediction)
  const predCfg = APP_CONFIG.feeding.nextFeedPrediction;
  const MIN_INTERVAL_MIN = feedMergeGapMin();
  const MAX_INTERVAL_MIN = predCfg.maxIntervalMin;
  const allIntervals: Array<{ startHour: number; diffMin: number; endMs: number }> = [];

  for (let i = 1; i < sessions.length; i++) {
    const diffMin = (sessions[i].startMs - sessions[i - 1].startMs) / 60_000;
    if (diffMin >= MIN_INTERVAL_MIN && diffMin <= MAX_INTERVAL_MIN) {
      const startDate = new Date(sessions[i - 1].startMs);
      const startHour = startDate.getHours() + startDate.getMinutes() / 60;
      allIntervals.push({ startHour, diffMin, endMs: sessions[i].startMs });
    }
  }

  const recentWindowMs = predCfg.recentWindowDays * APP_CONFIG.calendar.msPerDay;
  const recentWindow = allIntervals.filter((iv) => latestSessionMs - iv.endMs <= recentWindowMs);
  const activePool = (
    recentWindow.length >= predCfg.minTimeOfDaySamples ? recentWindow : allIntervals
  ).slice(-predCfg.maxRecentIntervals);

  const safeFeedsPerDay =
    Number.isFinite(feedsPerDay) && feedsPerDay > 0
      ? feedsPerDay
      : DEFAULT_MILK_FORMULA.feedsPerDay;

  const rawCadenceMin = Math.max(
    MIN_INTERVAL_MIN,
    Math.min(MAX_INTERVAL_MIN, (24 / safeFeedsPerDay) * 60)
  );
  const cadenceIntervalMin = Math.max(MIN_INTERVAL_MIN, Math.round(rawCadenceMin / 5) * 5);

  let rawRhythmMin: number;
  let sampleCount: number;
  let rhythmSource: NextFeedRecommendation['rhythmSource'];

  // Weighted median: recent gaps count more (half weight every recencyHalfLifeDays).
  const recencyWeight = (endMs: number) =>
    Math.pow(0.5, Math.max(0, latestSessionMs - endMs) / (predCfg.recencyHalfLifeDays * APP_CONFIG.calendar.msPerDay));
  const weightedMedian = (pool: Array<{ diffMin: number; endMs: number }>) => {
    const sorted = pool.map((iv) => ({ v: iv.diffMin, w: recencyWeight(iv.endMs) })).sort((a, b) => a.v - b.v);
    const total = sorted.reduce((sum, x) => sum + x.w, 0);
    let acc = 0;
    for (const x of sorted) {
      acc += x.w;
      if (acc >= total / 2) return x.v;
    }
    return sorted[sorted.length - 1].v;
  };
  // How this time of day compares with the baby's usual gap (1 = same; above 1 = longer, as at night).
  let dayShapeRatio = 1;
  // The baby's gap over the whole day (no time-of-day shape); the feeds after the next one use it.
  let overallRhythmMin: number | null = null;

  if (activePool.length > 0) {
    const overallMedian = weightedMedian(activePool);
    overallRhythmMin = overallMedian;

    const lastHour = latestSessionDate.getHours() + latestSessionDate.getMinutes() / 60;
    const sameWindow = activePool.filter(
      (iv) => circularHourDistance(iv.startHour, lastHour) <= predCfg.timeOfDayWindowHours
    );

    if (sameWindow.length >= predCfg.minTimeOfDaySamples) {
      const todMedian = weightedMedian(sameWindow);
      if (predCfg.keepDayShape && overallMedian > 0) {
        // Softened (dayShapeStrength) so 24 hours ÷ feeds a day keeps most of its weight.
        const shape = 1 + (todMedian / overallMedian - 1) * predCfg.dayShapeStrength;
        dayShapeRatio = Math.min(2.5, Math.max(0.4, shape));
      }
      rawRhythmMin =
        todMedian * predCfg.timeOfDayMedianWeight +
        overallMedian * (1 - predCfg.timeOfDayMedianWeight);
      sampleCount = sameWindow.length;
      rhythmSource = 'time-of-day';
    } else {
      rawRhythmMin = overallMedian;
      sampleCount = activePool.length;
      rhythmSource = 'recent-median';
    }
  } else {
    rawRhythmMin = rawCadenceMin;
    sampleCount = 0;
    rhythmSource = 'formula-cadence';
  }

  const rhythmIntervalMin = Math.max(MIN_INTERVAL_MIN, Math.round(rawRhythmMin / 5) * 5);

  // Blend observed past rhythm with the configured feed-count cadence (24h / feedsPerDay)
  // so that next-feed timing always reflects the feed count used for per-feed target volume.
  const rhythmWeight =
    activePool.length >= predCfg.minTimeOfDaySamples
      ? predCfg.rhythmWeightHighSamples
      : activePool.length > 0
        ? predCfg.rhythmWeightLowSamples
        : 0;
  // The setting's even gap, stretched to this time of day's shape (long night gaps stay long).
  const shapedCadenceMin = Math.max(MIN_INTERVAL_MIN, Math.min(MAX_INTERVAL_MIN, rawCadenceMin * dayShapeRatio));
  const rawBaselineMin = rhythmWeight * rawRhythmMin + (1 - rhythmWeight) * shapedCadenceMin;
  const baselineIntervalMin = Math.max(MIN_INTERVAL_MIN, Math.round(rawBaselineMin / 5) * 5);

  const todayStr = formatLocalDateYMD(now);
  const lastFeedDate = formatLocalDateYMD(latestSessionDate);
  const lastFeedIsToday = lastFeedDate === todayStr;

  const todayFeedCount = sessions.filter((s) => s.dateKey === careDayOf(now)).length;
  const remainingFeedsCount = Math.max(0, Number((safeFeedsPerDay - todayFeedCount).toFixed(1)));

  const dailyTargetMl =
    targetGapContext?.dailyTargetMl && targetGapContext.dailyTargetMl > 0
      ? targetGapContext.dailyTargetMl
      : null;

  // Rolling 24 hours (ending at the latest feed) instead of since the daily breakpoint, so late evening
  // feeds are not squeezed to "finish the day". A breastfeed has no millilitres: on mixed
  // feeding only the bottle share of the target is compared with the bottle millilitres.
  const windowStartMs = latestSessionMs - 24 * 3_600_000;
  const windowSessions = allSessions.filter((s) => s.startMs > windowStartMs);
  const windowBottleSessions = windowSessions.filter((s) => !s.hasUnmeasuredFeed && s.totalMl > 0);
  const windowBottleMl = windowBottleSessions.reduce((sum, s) => sum + s.totalMl, 0);
  const bottleShare = windowSessions.length > 0 ? windowBottleSessions.length / windowSessions.length : 0;
  // Only judge a full window: the oldest logged feed must reach back at least 20 hours.
  const windowCovered = allSessions.some((s) => s.startMs <= latestSessionMs - 20 * 3_600_000);
  const dailyGapMl =
    dailyTargetMl !== null && windowCovered && bottleShare > 0
      ? Math.round(dailyTargetMl * bottleShare - windowBottleMl)
      : null;

  // Pace against the rolling 24 hours: behind brings the next feed a little earlier, ahead lets
  // it wait a little longer. Without millilitres the feed count over 24 hours is used.
  let rawDailyGapAdjMin = 0;
  if (windowCovered) {
    if (dailyGapMl !== null && dailyTargetMl !== null) {
      const ratio = dailyGapMl / Math.max(1, dailyTargetMl * bottleShare);
      rawDailyGapAdjMin =
        ratio > 0.05
          ? Math.max(-45, -ratio * baselineIntervalMin * 0.5)
          : ratio < -0.05
            ? Math.min(25, -ratio * baselineIntervalMin * 0.5)
            : 0;
    } else {
      const countRatio = (safeFeedsPerDay - windowSessions.length) / safeFeedsPerDay;
      if (countRatio > 0.15) rawDailyGapAdjMin = Math.max(-35, -countRatio * baselineIntervalMin * 0.35);
    }
  }

  // Night guard: never bring a feed forward to catch up on the day's total overnight.
  const nightNow = isNightAt(latestSessionDate) || isNightAt(new Date(latestSessionMs + baselineIntervalMin * 60_000));
  if (rawDailyGapAdjMin < 0 && nightNow) {
    rawDailyGapAdjMin = 0;
  }

  let rawLastFeedAdjMin = 0;
  if (
    !latestSession.hasUnmeasuredFeed &&
    latestSession.totalMl > 0 &&
    recommendedFeedMl !== null &&
    recommendedFeedMl > 0
  ) {
    const perFeedRatio = (latestSession.totalMl - recommendedFeedMl) / recommendedFeedMl;
    rawLastFeedAdjMin = Math.max(
      -30,
      Math.min(25, perFeedRatio * baselineIntervalMin * 0.25)
    );
  }

  // Diaper output: few wet diapers (or, in the first weeks, no stool for a day) brings the
  // next feed a little earlier, except at night.
  const output = computeOutputSignal(records, now.getTime(), targetGapContext?.ageDays ?? null, latestSessionMs, latestSession.durationMin);
  const outputAdjMin =
    (output.earlierMin > 0 && !nightNow ? -output.earlierMin : 0) -
    Math.round((output.stoolPullMin * (nightNow ? APP_CONFIG.feeding.outputSignal.stoolPull.nightFactor : 1)) / 5) * 5;

  const combinedRawAdj = Math.max(
    predCfg.minAdjustmentMin,
    Math.min(predCfg.maxAdjustmentMin, rawDailyGapAdjMin + rawLastFeedAdjMin + outputAdjMin)
  );
  const minSafeInterval = Math.min(
    baselineIntervalMin,
    Math.max(MIN_INTERVAL_MIN, predCfg.minSafeIntervalMin)
  );
  // Newborns should not go long between feeds: cap the gap in the first weeks.
  const ageDays = targetGapContext?.ageDays;
  const maxGapMin =
    typeof ageDays === 'number' && ageDays >= 0 && ageDays < predCfg.newbornDays
      ? predCfg.newbornMaxGapMin
      : MAX_INTERVAL_MIN;
  const adjustedIntervalMin = Math.max(
    minSafeInterval,
    Math.min(maxGapMin, Math.round((baselineIntervalMin + combinedRawAdj) / 5) * 5)
  );
  // The feeds after the next one happen at other times of day, so they use the whole-day gap:
  // the baby's overall rhythm blended with plain 24 hours ÷ feeds a day. The time-of-day shape of
  // the last feed (for example a long early-morning stretch) only belongs to the next feed; using
  // it for every later feed planned the whole day too far apart (owner, Dec 21 2026).
  const dayBaselineMin = Math.max(
    MIN_INTERVAL_MIN,
    Math.round(
      (overallRhythmMin !== null ? rhythmWeight * overallRhythmMin + (1 - rhythmWeight) * rawCadenceMin : rawCadenceMin) / 5
    ) * 5
  );
  const subsequentIntervalMin = Math.max(
    Math.min(dayBaselineMin, minSafeInterval),
    Math.min(
      maxGapMin,
      Math.round((dayBaselineMin + Math.max(-45, Math.min(25, rawDailyGapAdjMin))) / 5) * 5
    )
  );
  const gapAdjustmentMin = adjustedIntervalMin - baselineIntervalMin;

  // The usual gap after a feed at each hour, worked out like the next feed's: the feeds after the
  // next one are projected with the gap of their own time of day (owner, Dec 27 2026).
  const gapByHour = Array.from({ length: 24 }, (_, hour) => {
    let min = overallRhythmMin !== null ? rhythmWeight * overallRhythmMin + (1 - rhythmWeight) * rawCadenceMin : rawCadenceMin;
    const near = activePool.filter((iv) => circularHourDistance(iv.startHour, hour) <= predCfg.timeOfDayWindowHours);
    if (overallRhythmMin !== null && overallRhythmMin > 0 && near.length >= predCfg.minTimeOfDaySamples) {
      const own = weightedMedian(near);
      const shape = Math.min(2.5, Math.max(0.4, 1 + (own / overallRhythmMin - 1) * predCfg.dayShapeStrength));
      min = rhythmWeight * own + (1 - rhythmWeight) * rawCadenceMin * shape;
    }
    return Math.max(minSafeInterval, Math.min(maxGapMin, Math.round(min)));
  });

  // A treat since the last full feed moves the next feed a little later, by its timing and size:
  // a full-size feed would restart the gap from its own time; a treat does so only in part
  // (treatFeed.nextFeedWeight × its share of the usual feed), owner Dec 21 2026.
  let treatShiftMin = 0;
  const treatsSince = allSessions.filter((s) => s.startMs > latestSessionMs && treatStartMs.has(s.startMs));
  if (treatsSince.length > 0) {
    const tCfg = APP_CONFIG.feeding.nextFeedPrediction.treatFeed;
    const lastTreat = treatsSince[treatsSince.length - 1];
    const treatMl = treatsSince.reduce((sum, s) => sum + s.totalMl, 0);
    const usualMl = recommendedFeedMl !== null && recommendedFeedMl > 0 ? recommendedFeedMl : latestSession.totalMl;
    const sizeShare = usualMl > 0 ? Math.min(1, treatMl / usualMl) : 0;
    const sinceFeedMin = (lastTreat.startMs - latestSessionMs) / 60_000;
    treatShiftMin = Math.round((tCfg.nextFeedWeight * sizeShare * sinceFeedMin) / 5) * 5;
    treatShiftMin = Math.max(0, Math.min(treatShiftMin, maxGapMin - adjustedIntervalMin));
  }

  const nextFeedMs = latestSessionMs + (adjustedIntervalMin + treatShiftMin) * 60_000;

  // At night one exact time is often hours out, so a range from the last nights goes with it. It
  // starts no later than the suggestion, so the card, the bar and the alarm keep the same time.
  let nightRange: { toMs: number; toTime: string } | null = null;
  const rangeCfg = predCfg.nightRange;
  if (isNightAt(latestSessionDate) && isNightAt(new Date(nextFeedMs))) {
    const lastHour = latestSessionDate.getHours() + latestSessionDate.getMinutes() / 60;
    const gaps = allIntervals
      .filter(
        (iv) =>
          latestSessionMs - iv.endMs <= rangeCfg.lookbackDays * APP_CONFIG.calendar.msPerDay &&
          circularHourDistance(iv.startHour, lastHour) <= rangeCfg.windowHours
      )
      .map((iv) => iv.diffMin)
      .sort((a, b) => a - b);
    if (gaps.length >= rangeCfg.minSamples) {
      const step = rangeCfg.roundMin * 60_000;
      const toMs = Math.round((latestSessionMs + Math.min(maxGapMin, interpolateQuantile(gaps, rangeCfg.toQuantile)) * 60_000) / step) * step;
      if (toMs - nextFeedMs >= rangeCfg.minWidthMin * 60_000) {
        const to = new Date(toMs);
        nightRange = { toMs, toTime: `${String(to.getHours()).padStart(2, '0')}:${String(to.getMinutes()).padStart(2, '0')}` };
      }
    }
  }

  // Next feed amount: dynamic, from the usual amount (recommendedFeedMl), what is left of today's
  // target over the feeds that still fit before the next daily breakpoint at the current rhythm, and the last feed.
  const nextDayKey = careDayOf(nextFeedMs);
  const endOfNextDayMs = careDayStartMs(nextDayKey, 1);
  let feedsLeftToday = 0;
  for (let ts = nextFeedMs; ts < endOfNextDayMs && feedsLeftToday < 48; ts += gapAtTimeMin(gapByHour, ts) * 60_000) {
    feedsLeftToday += 1;
  }
  let nextAmountMl: number | null = recommendedFeedMl;
  let yesterdayDiffMl: number | null = null;
  let rolling24Ml: number | null = null;
  let rollingPaceMl: number | null = null;
  let projectedDayTotalMl: number | null = null;
  let amountInputs: FeedAmountInputs | null = null;
  if (recommendedFeedMl !== null && recommendedFeedMl > 0) {
    const daySessions = allSessions.filter((s) => s.dateKey === nextDayKey);
    const breastfedThatDay = daySessions.some((s) => s.hasUnmeasuredFeed);
    const dayLoggedMl = daySessions.reduce((sum, s) => sum + s.totalMl, 0);
    let dayPaceMl: number | null = null;
    if (dailyTargetMl !== null) {
      if (!breastfedThatDay && feedsLeftToday > 0) dayPaceMl = Math.max(0, (dailyTargetMl - dayLoggedMl) / feedsLeftToday);
      if (dailyGapMl !== null && bottleShare > 0) {
        rolling24Ml = Math.round(windowBottleMl);
        rollingPaceMl = Math.max(
          0,
          dailyTargetMl / safeFeedsPerDay + dailyGapMl / Math.max(1, safeFeedsPerDay * bottleShare)
        );
      }
      const yKey = careDayOf(careDayStartMs(nextDayKey, -1));
      const ySessions = allSessions.filter((s) => s.dateKey === yKey);
      if (ySessions.length > 0 && !ySessions.some((s) => s.hasUnmeasuredFeed)) {
        yesterdayDiffMl = Math.round(ySessions.reduce((sum, s) => sum + s.totalMl, 0) - dailyTargetMl);
      }
    }
    amountInputs = {
      usualMl: recommendedFeedMl,
      dayPaceMl,
      rollingPaceMl,
      previousDayDiffMl: yesterdayDiffMl,
      feedsPerDay: safeFeedsPerDay,
      lastFeedMl: !latestSession.hasUnmeasuredFeed && latestSession.totalMl > 0 ? latestSession.totalMl : null,
      minMl: targetGapContext?.perFeedMinMl ?? null,
      maxMl: targetGapContext?.perFeedMaxMl ?? null,
      outputBoostPct: output.boostPct,
    };
    nextAmountMl = blendFeedAmount(amountInputs);
    // Where the day is heading: logged so far plus the feeds that still fit at this amount.
    if (!breastfedThatDay) projectedDayTotalMl = Math.round(dayLoggedMl + nextAmountMl * feedsLeftToday);
  }
  const nextFeedDateObj = new Date(nextFeedMs);

  const formatHHMM = (d: Date) =>
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  const recommendedDate = formatLocalDateYMD(nextFeedDateObj);
  const recommendedTime = formatHHMM(nextFeedDateObj);
  const lastFeedTime = formatHHMM(latestSessionDate);

  const tomorrowDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0, 0);
  const tomorrowStr = formatLocalDateYMD(tomorrowDate);

  const isToday = recommendedDate === todayStr;
  const isTomorrow = recommendedDate === tomorrowStr;
  const isDue = now.getTime() >= (nightRange?.toMs ?? nextFeedMs) && now.getTime() - latestSessionMs <= 24 * 3_600_000;

  const elapsedMinSince = (startMs: number): number | null => {
    const min = Math.floor((now.getTime() - startMs) / 60_000);
    return min >= 0 && min <= 48 * 60 ? min : null;
  };
  const elapsedLabel = (min: number | null): string | null =>
    min === null ? null : min < 1 ? 'just now' : `${formatDurationHm(min)} ago`;
  const elapsedSinceLastMin = elapsedMinSince(latestSessionMs);
  const elapsedSinceLastLabel = elapsedLabel(elapsedSinceLastMin);

  const newestSession = everyFeed[everyFeed.length - 1];
  const newestDate = new Date(newestSession.startMs);
  const newestYmd = formatLocalDateYMD(newestDate);
  const latestLogged: LatestLoggedFeed = {
    time: formatHHMM(newestDate),
    date: newestYmd,
    isToday: newestYmd === todayStr,
    ml: newestSession.totalMl,
    durationMin: newestSession.durationMin,
    elapsedLabel: elapsedLabel(elapsedMinSince(newestSession.startMs)),
  };

  const gapFromLastMin = Math.round((nextFeedMs - latestSessionMs) / 60_000);
  const gapFromLastLabel =
    gapFromLastMin >= 1 && gapFromLastMin <= 48 * 60 ? `${formatDurationHm(gapFromLastMin)} gap` : null;

  return {
    recommendedTime,
    recommendedDate,
    recommendedTimestampMs: nextFeedMs,
    isToday,
    isTomorrow,
    nightRange,
    isDue,
    intervalMin: adjustedIntervalMin,
    intervalLabel: formatDurationHm(adjustedIntervalMin),
    subsequentIntervalMin,
    gapByHour,
    rhythmIntervalMin,
    rhythmIntervalLabel: formatDurationHm(rhythmIntervalMin),
    cadenceIntervalMin,
    cadenceIntervalLabel: formatDurationHm(cadenceIntervalMin),
    baselineIntervalMin,
    baselineIntervalLabel: formatDurationHm(baselineIntervalMin),
    feedsPerDayUsed: safeFeedsPerDay,
    todayFeedCount,
    remainingFeedsCount,
    gapAdjustmentMin,
    dailyGapMl,
    sampleCount,
    rhythmSource,
    lastFeedTime,
    lastFeedDate,
    lastFeedIsToday,
    lastFeedMl: latestSession.totalMl,
    lastFeedDurationMin: latestSession.durationMin,
    treatStartMs: [...treatStartMs].sort((x, y) => x - y),
    treatShiftMin,
    elapsedSinceLastMin,
    elapsedSinceLastLabel,
    latestLogged,
    breastfeedsCounted,
    breastfeedSkipped: !breastfeedsCounted && newestSession.hasBreastfeed && newestSession.startMs > latestSessionMs,
    gapFromLastLabel,
    recommendedMl: nextAmountMl,
    baseFeedMl: recommendedFeedMl,
    feedsLeftToday,
    yesterdayDiffMl,
    rolling24Ml,
    rollingPaceMl,
    projectedDayTotalMl,
    output,
    amountInputs,
    dayShapeRatio,
    rhythmWeight,
  };
}
