import { careToday } from '../../lib/dayTimes';
import {
  APP_CONFIG,
  type MilkFormulaConfig,
} from '../../appConfig';
import { formatRecentDate } from '../formatDate';
import { clampPerFeedRange, perFeedTargetFor, sanitizeFeedSizeLimits } from '../feedSizeLimits';
import { UnitConverter } from '../../data/growthStandards';
import type {
  BabyMeasurement,
  ChildProfile,
  GrowthFormulaConfig,
  GrowthRecord,
  RoutineRecord,
} from '../../types';
import {
  computeSmoothedWeightTimeline,
  DEFAULT_GROWTH_FORMULA_CONFIG,
} from '../growthSmoothing';
import { computeDailyMilkRange } from '../milkTargets';
import { doesRecordMatchProfile } from './growthRecords';
import {
  buildDailyRoutineBucketMap,
  buildDailyRoutineSeries,
  clusterFeedSessions,
  emptyBucket,
  formatLocalDateYMD,
  interpolateQuantile,
  parseLocalDateYMD,
} from './routineBuckets';
import { DEFAULT_MILK_FORMULA, MIN_MILK_TARGET_AGE_DAYS, type RoutineInterpretation, getAgeDaysOnDate } from './routineValues';

// Moved out of careInterpreter.ts with the code unchanged.

export interface ResolvedDailyWeight {
  weightKg: number;
  isExact: boolean;
  /** Latest weigh-in on or before the day (the first one when the day is earlier): kg as measured. */
  measuredKg: number;
  /** Date of that weigh-in (YYYY-MM-DD). */
  measuredDate: string;
}

/**
/**
 * Builds a date-indexed **smoothed weight** resolver for a profile by combining daily `growth`
 * logs, pediatric `babyMeasurements`, and birth weight, then applying the active smoothing
 * formula (`growthSmooth`, `growthDays` from `appConfig`) in WHO 2006 LMS Z-space.
 * - Exact date match -> returns that day's smoothed weight (`isExact: true`)
 * - Between two weigh-ins -> linearly interpolates smoothed weights by calendar days
 * - After latest weigh-in -> carries forward latest smoothed weight
 * - Before earliest weigh-in (on or after birth date) -> uses earliest smoothed weight
 */
export function buildDailyWeightResolver(
  growthRecords: GrowthRecord[] = [],
  babyMeasurements: BabyMeasurement[] = [],
  profile?: ChildProfile,
  growthFormulaConfig: GrowthFormulaConfig = DEFAULT_GROWTH_FORMULA_CONFIG
): (dateStr: string) => ResolvedDailyWeight | null {
  const birthDate =
    profile?.type === 'baby' && profile.dateOfEvent
      ? profile.dateOfEvent.slice(0, 10)
      : null;

  const scopedGrowth = profile
    ? growthRecords.filter((g) => doesRecordMatchProfile(g, profile))
    : growthRecords;

  const smoothedTimeline = computeSmoothedWeightTimeline(
    scopedGrowth,
    babyMeasurements,
    profile,
    growthFormulaConfig
  );

  const timeline = smoothedTimeline.points.map((p) => ({
    date: p.date,
    utc: parseLocalDateYMD(p.date).getTime(),
    weightKg: p.smoothedWeightKg,
    measuredKg: p.rawWeightKg,
  }));

  if (timeline.length === 0) {
    return () => null;
  }

  const exactMap = new Map(timeline.map((p) => [p.date, p.weightKg]));

  const resolveWeight = (clean: string): Pick<ResolvedDailyWeight, 'weightKg' | 'isExact'> | null => {
    const exact = exactMap.get(clean);
    if (exact !== undefined) {
      return { weightKg: exact, isExact: true };
    }

    if (birthDate && clean < birthDate) {
      return null;
    }

    const targetUtc = parseLocalDateYMD(clean).getTime();

    if (targetUtc < timeline[0].utc) {
      return { weightKg: timeline[0].weightKg, isExact: false };
    }

    const last = timeline[timeline.length - 1];
    if (targetUtc > last.utc) {
      return { weightKg: last.weightKg, isExact: false };
    }

    for (let i = 0; i < timeline.length - 1; i++) {
      const prev = timeline[i];
      const next = timeline[i + 1];
      if (targetUtc >= prev.utc && targetUtc <= next.utc) {
        const span = next.utc - prev.utc;
        if (span <= 0) return { weightKg: next.weightKg, isExact: false };
        const t = (targetUtc - prev.utc) / span;
        const interp = prev.weightKg + (next.weightKg - prev.weightKg) * t;
        return { weightKg: Math.round(interp * 1000) / 1000, isExact: false };
      }
    }

    return { weightKg: last.weightKg, isExact: false };
  };

  return (dateStr: string): ResolvedDailyWeight | null => {
    const clean = dateStr.slice(0, 10);
    const resolved = resolveWeight(clean);
    if (!resolved) return null;
    let weighIn = timeline[0];
    for (const p of timeline) if (p.date <= clean) weighIn = p;
    return { ...resolved, measuredKg: weighIn.measuredKg, measuredDate: weighIn.date };
  };
}

export function interpretRoutineTable(
  records: RoutineRecord[],
  latestWeightKg: number | null,
  formulaConfig: MilkFormulaConfig = DEFAULT_MILK_FORMULA,
  birthDate?: string | null
): RoutineInterpretation {
  const todayStr = careToday();
  const bucketMap = buildDailyRoutineBucketMap(records);

  const allDatesDesc = Array.from(bucketMap.keys()).sort((a, b) => b.localeCompare(a));
  const hasToday = bucketMap.has(todayStr);
  // Just after the daily breakpoint nothing is logged yet today: still show today (a new, empty day), not
  // yesterday as if it were still running. Older gaps in logging keep showing the last day logged.
  const todayNoon = parseLocalDateYMD(todayStr);
  const yesterdayStr = formatLocalDateYMD(
    new Date(todayNoon.getFullYear(), todayNoon.getMonth(), todayNoon.getDate() - 1, 12)
  );
  const focusDate =
    hasToday || allDatesDesc[0] === yesterdayStr ? todayStr : allDatesDesc[0] ?? todayStr;
  const todayBucket = bucketMap.get(focusDate) ?? emptyBucket(focusDate);

  const focusAgeDays = getAgeDaysOnDate(focusDate, birthDate);
  const milkTargetEligible =
    focusAgeDays === null || focusAgeDays >= MIN_MILK_TARGET_AGE_DAYS;

  // Build 7-day series ending on focusDate
  const dailySeries = buildDailyRoutineSeries(records, 7, focusDate);

  // Exclude live current date (partial day) from multi-day average milk calculation
  const daysWithFeeds = dailySeries.filter((d) => d.date !== todayStr && d.totalMl > 0);
  const sevenDayAvgMl =
    daysWithFeeds.length > 0
      ? Math.round(daysWithFeeds.reduce((sum, d) => sum + d.totalMl, 0) / daysWithFeeds.length)
      : null;

  const ebmSharePct =
    todayBucket.totalMl > 0 ? Math.round((todayBucket.ebmMl / todayBucket.totalMl) * 100) : 0;
  const formulaSharePct =
    todayBucket.totalMl > 0 ? 100 - ebmSharePct : 0;
  // Average over feeds with millilitres only: breastfeeds and duration-only feeds have none.
  const bottleFeedCount = todayBucket.feedEntries.length;
  const avgMlPerFeed =
    bottleFeedCount > 0 && todayBucket.totalMl > 0
      ? Math.round(todayBucket.totalMl / bottleFeedCount)
      : null;

  // Weight-based milk intake formula: x to y mL/kg/day (defaults 150–200), target at z% in [x, y] (default 50%)
  // Applies from Day 6 onwards only.
  const rawMin = Number.isFinite(formulaConfig.minMlPerKg) && formulaConfig.minMlPerKg > 0
    ? formulaConfig.minMlPerKg
    : DEFAULT_MILK_FORMULA.minMlPerKg;
  const rawMax = Number.isFinite(formulaConfig.maxMlPerKg) && formulaConfig.maxMlPerKg > 0
    ? formulaConfig.maxMlPerKg
    : DEFAULT_MILK_FORMULA.maxMlPerKg;
  const lowRate = Math.min(rawMin, rawMax);
  const highRate = Math.max(rawMin, rawMax);
  // Feeds a day is the number in the milk formula settings, as set (6 included). The dynamic part
  // is the next feed's amount and time (computeNextFeedRecommendation), not this count.
  const feedsPerDay =
    Number.isFinite(formulaConfig.feedsPerDay) && formulaConfig.feedsPerDay > 0
      ? formulaConfig.feedsPerDay
      : DEFAULT_MILK_FORMULA.feedsPerDay;
  const allSessions = clusterFeedSessions(records);
  const clampedZ = Number.isFinite(formulaConfig.targetRangePct)
    ? Math.min(100, Math.max(0, formulaConfig.targetRangePct))
    : DEFAULT_MILK_FORMULA.targetRangePct;

  const hasValidWeight = latestWeightKg !== null && Number.isFinite(latestWeightKg) && latestWeightKg > 0;
  const effectiveTargetMlPerKg =
    Math.round((lowRate + (clampedZ / 100) * (highRate - lowRate)) * 10) / 10;

  const canComputeMilkTargets = hasValidWeight && milkTargetEligible;
  // Shared rules (daily cap, toddler range): src/utils/milkTargets.ts.
  const dailyRange = canComputeMilkTargets
    ? computeDailyMilkRange({
        weightKg: latestWeightKg as number,
        ageDays: focusAgeDays,
        minRateMlPerKg: lowRate,
        maxRateMlPerKg: highRate,
        targetPct: clampedZ,
      })
    : null;
  const targetMinMl = dailyRange ? dailyRange.minMl : null;
  const targetMaxMl = dailyRange ? dailyRange.maxMl : null;
  const estimatedTargetMl = dailyRange ? dailyRange.targetMl : null;

  // The user's minimum and maximum feed size are an additional clamp on the range (owner, Dec 21 2026).
  const feedSizeLimits = sanitizeFeedSizeLimits(formulaConfig);
  const perFeedRange = clampPerFeedRange(
    targetMinMl !== null ? Math.round(targetMinMl / feedsPerDay) : null,
    targetMaxMl !== null ? Math.round(targetMaxMl / feedsPerDay) : null,
    feedSizeLimits
  );
  const perFeedMinMl = perFeedRange.minMl;
  const perFeedMaxMl = perFeedRange.maxMl;
  const perFeedTarget = perFeedTargetFor(
    { targetMl: estimatedTargetMl, minMl: targetMinMl, maxMl: targetMaxMl },
    feedsPerDay,
    feedSizeLimits
  );
  const targetFeedMl = perFeedTarget?.ml ?? null;
  // What the baby actually drinks: median of recent bottle-only feeds (today left out),
  // kept inside the per-feed range so a few big or small feeds can't push it out of bounds.
  const ownCfg = APP_CONFIG.feeding.ownFeedAmount;
  const ownFromDate = formatLocalDateYMD(
    new Date(todayNoon.getFullYear(), todayNoon.getMonth(), todayNoon.getDate() - ownCfg.lookbackDays, 12)
  );
  const ownAmounts = allSessions
    .filter((sn) => !sn.hasUnmeasuredFeed && sn.totalMl > 0 && sn.dateKey >= ownFromDate && sn.dateKey < todayStr)
    .map((sn) => sn.totalMl)
    .sort((a, b) => a - b);
  const ownMedianMl =
    ownAmounts.length >= ownCfg.minFeeds ? Math.round(interpolateQuantile(ownAmounts, 0.5)) : null;
  const recommendedFeedMl =
    targetFeedMl !== null && ownMedianMl !== null && perFeedMinMl !== null && perFeedMaxMl !== null
      ? Math.min(perFeedMaxMl, Math.max(perFeedMinMl, Math.round(ownMedianMl / 5) * 5))
      : targetFeedMl;
  const recommendedFeedSource: 'own' | 'target' | null =
    recommendedFeedMl === null ? null : targetFeedMl !== null && ownMedianMl !== null ? 'own' : 'target';

  const targetProgressPct =
    estimatedTargetMl && estimatedTargetMl > 0
      ? Math.min(200, Math.round((todayBucket.totalMl / estimatedTargetMl) * 100))
      : null;

  // Latest feeding session label (merged within 60-minute gap)
  const clusteredSessions = clusterFeedSessions(records);
  let lastFeedLabel: string | null = null;
  if (clusteredSessions.length > 0) {
    const timedSessions = clusteredSessions.filter((s) => s.startMs !== null);
    const latestSession =
      timedSessions.length > 0
        ? timedSessions[timedSessions.length - 1]
        : [...clusteredSessions].sort((a, b) =>
            `${b.dateKey}T${b.time}`.localeCompare(`${a.dateKey}T${a.time}`)
          )[0];
    const detailText =
      latestSession.totalMl > 0
        ? ` (${latestSession.totalMl} mL)`
        : latestSession.durationMin > 0
          ? ` (${latestSession.durationMin} min)`
          : '';
    lastFeedLabel = `${latestSession.startMs !== null ? formatLocalDateYMD(new Date(latestSession.startMs)) : latestSession.dateKey} · ${latestSession.time || '—'}${detailText}`;
  }

  const insights: string[] = [];
  const effectiveWetCount = todayBucket.wetDiapers + todayBucket.mixedDiapers;

  if (todayBucket.totalMl > 0) {
    const dayPrefix = hasToday ? 'Today' : `On ${focusDate}`;
    const splitText =
      todayBucket.ebmMl > 0 && todayBucket.formulaMl > 0
        ? ` (${ebmSharePct}% EBM, ${formulaSharePct}% Formula)`
        : todayBucket.ebmMl > 0
          ? ' (100% EBM)'
          : ' (100% Formula)';
    insights.push(
      `${dayPrefix}'s total milk intake is ${todayBucket.totalMl} mL across ${todayBucket.feedCount} feed${todayBucket.feedCount === 1 ? '' : 's'}${splitText}${avgMlPerFeed ? `, averaging ${avgMlPerFeed} mL/feed` : ''}.`
    );

    if (estimatedTargetMl && targetMinMl && targetMaxMl && recommendedFeedMl && perFeedMinMl && perFeedMaxMl) {
      if (todayBucket.totalMl >= targetMinMl && todayBucket.totalMl <= targetMaxMl) {
        insights.push(
          `Intake is within your ${lowRate}–${highRate} mL/kg daily range (${targetMinMl}–${targetMaxMl} mL/day; ${clampedZ}% target is ${estimatedTargetMl} mL/day or ~${recommendedFeedMl} mL/feed across ${feedsPerDay} feeds for ${latestWeightKg !== null ? UnitConverter.formatKgValue(latestWeightKg) : '—'} kg).`
        );
      } else if (todayBucket.totalMl < targetMinMl) {
        insights.push(
          `Currently at ${targetProgressPct}% of your ${estimatedTargetMl} mL daily target (${clampedZ}% of ${targetMinMl}–${targetMaxMl} mL/day; recommended ~${recommendedFeedMl} mL/feed, range ${perFeedMinMl}–${perFeedMaxMl} mL/feed).`
        );
      } else {
        insights.push(
          `Intake exceeds your ${targetMaxMl} mL daily upper range (${highRate} mL/kg) — common during growth spurts.`
        );
      }
    }
  } else if (estimatedTargetMl && targetMinMl && targetMaxMl && recommendedFeedMl && perFeedMinMl && perFeedMaxMl) {
    insights.push(
      `Based on ${latestWeightKg !== null ? UnitConverter.formatKgValue(latestWeightKg) : '—'} kg at ${lowRate}–${highRate} mL/kg/day (${clampedZ}% target = ${effectiveTargetMlPerKg} mL/kg), daily target is ${estimatedTargetMl} mL (${targetMinMl}–${targetMaxMl} mL) and recommended feed target is ${recommendedFeedMl} mL/feed (${perFeedMinMl}–${perFeedMaxMl} mL across ${feedsPerDay} feeds/day).`
    );
  }

  if (!milkTargetEligible && focusAgeDays !== null && focusAgeDays >= 0) {
    insights.push(
      `Weight-based recommended milk intake targets start from Day ${MIN_MILK_TARGET_AGE_DAYS} onwards (currently Day ${focusAgeDays}).`
    );
  }

  if (todayBucket.totalDiapers > 0) {
    const wetBenchmark = APP_CONFIG.diaper.dailyWetHydrationBenchmark;
    const hydrationNote =
      effectiveWetCount >= wetBenchmark
        ? `Healthy hydration output (${effectiveWetCount}/${wetBenchmark} wet + mixed diapers).`
        : `Hydration output is ${effectiveWetCount}/${wetBenchmark} wet + mixed diapers — continue monitoring toward the ≥${wetBenchmark} wet + mixed/day benchmark.`;
    insights.push(
      `${hasToday ? 'Today' : focusDate}: ${todayBucket.totalDiapers} diaper change${todayBucket.totalDiapers === 1 ? '' : 's'} logged (${todayBucket.wetDiapers} wet, ${todayBucket.dirtyDiapers} dirty, ${todayBucket.mixedDiapers} mixed). ${hydrationNote}`
    );
  }

  if (todayBucket.avgDurationMin !== null) {
    insights.push(
      `Average feeding session duration is ${todayBucket.avgDurationMin} min (total ${todayBucket.totalDurationMin} min).`
    );
  }

  if (insights.length === 0) {
    insights.push('Log EBM, Formula, feeding duration, or diaper changes to see daily intake totals, EBM/Formula ratio, and hydration insights.');
  }

  return {
    // Words, never a raw 2026-12-13: "Yesterday" or "13 December".
    activeDateLabel: focusDate === todayStr ? 'Today' : formatRecentDate(focusDate),
    isToday: focusDate === todayStr,
    todayBucket,
    sevenDayAvgMl,
    ebmSharePct,
    formulaSharePct,
    avgMlPerFeed,
    milkTargetEligible,
    focusAgeDays,
    minRateMlPerKg: lowRate,
    maxRateMlPerKg: highRate,
    effectiveTargetMlPerKg,
    estimatedTargetMl,
    targetMinMl,
    targetMaxMl,
    perFeedMinMl,
    perFeedMaxMl,
    minFeedSettingMl: feedSizeLimits.minFeedMl,
    maxFeedSettingMl: feedSizeLimits.maxFeedMl,
    breastfeedsCountForNextFeed: formulaConfig.breastfeedsCountForNextFeed !== false,
    recommendedFeedMl,
    recommendedFeedSource,
    targetFeedMl,
    perFeedTarget,
    dailyTargetSource: dailyRange?.source === 'toddler' ? 'toddler' : 'weight',
    dailyTargetCapped: dailyRange?.capped ?? false,
    ownMedianFeedMl: ownMedianMl,
    feedsPerDay,
    targetProgressPct,
    lastFeedLabel,
    dailySeries,
    insights,
  };
}
