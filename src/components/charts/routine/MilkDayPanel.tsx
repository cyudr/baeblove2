import React, { useMemo } from 'react';
import { careDayOf, careDayStartMs, feedMergeGapMin } from '../../../lib/dayTimes';
import { APP_CONFIG } from '../../../appConfig';
import {
  DEFAULT_MILK_FORMULA,
  formatDurationHm,
  isMilkTargetEligibleOnDate,
  type DailyRoutineBucket,
  type NextFeedRecommendation,
  type ResolvedDailyWeight,
  type RoutineInterpretation,
} from '../../../utils/careInterpreter';
import { formatDateWords } from '../../../utils/formatDate';
import { computeMilkForecast, planForecastFeeds } from '../../../utils/milkForecast';
import { MilkForecastPanel } from '../MilkForecastPanel';
import { PlanFeedButton, onEmptySpace } from './PlanFeedButton';
import {
  computeProjectedFeedPlan,
  countLoggedFeeds,
  defaultAddedFeedMs,
  planNextDayFeeds,
  planTimeMs,
  planTodayFeeds,
  withoutTreatTimes,
  type MilkPlanEdit,
  type NumberedSlot,
  type ProjectedFeedSegment,
} from '../../../utils/milkPlan';
import { clampPerFeedRange } from '../../../utils/feedSizeLimits';
import { loggedByText } from '../../../utils/caregiver';
import { MILK_BAR_LABEL_ROW, breastfeedSlots, milkBarScale } from '../../../utils/milkBarLayout';
import { BreastfeedBarMarks, BreastfeedLegend, BreastfeedMinutes, BreastfeedTapTargets, latchText } from './BreastfeedMarks';
import { DATA_KINDS } from '../../../lib/dataKinds';
import { ageDaysOnDate, computeDailyMilkRange } from '../../../utils/milkTargets';
import { roundMl } from '../../../utils/mlAmount';
import {
  computeLoggedFeedBoundariesMl,
  formatLocalHHMM,
  formatLocalYMD,
  formatMilkCardDateLabel,
  layoutRowLabelPositions,
  milkTargetPct,
} from './routineChartShared';

// Moved out of RoutineTrendCharts.tsx with the code unchanged.

export interface MilkDayPanelProps {
  activeMilkDate: string;
  focusDate: string;
  todayStr: string;
  forecastDate: string;
  birthDate: string | null;
  routineInsights: RoutineInterpretation;
  routineBucketMap: Map<string, DailyRoutineBucket>;
  resolveWeightForDate: (date: string) => ResolvedDailyWeight | null;
  feedsPerDay: number;
  resolvedNextFeed: NextFeedRecommendation | null;
  feedsLeftToday: number | null;
  /** top = totals and targets (stays still), bar = the intake bar (scrolls sideways with the days). */
  part: 'top' | 'bar';
  /** Bars join into one strip across the days; only the oldest day's bar rounds its left end. */
  roundLeft?: boolean;
  /** Hand changes to this day's planned feeds (today and the forecast day only). */
  planEdits?: MilkPlanEdit[];
  /** Today's changes by hand: tomorrow's first feed keeps a gap from today's last planned feed. */
  todayPlanEdits?: MilkPlanEdit[];
  /** Tomorrow's: a feed added soon after midnight moves today's last feeds. */
  tomorrowPlanEdits?: MilkPlanEdit[];
  /** Tap a logged slice of the bar: edit that feed. */
  onPickLoggedFeed?: (entry: { recordIds?: number[] }) => void;
  /** Tap a planned slice of the bar: change that planned feed. Also opens the pop-up for a new one. */
  onPickPlannedFeed?: (pick: PlannedFeedPick) => void;
}

/** A planned feed tapped on the Milk intake bar. */
export interface PlannedFeedPick {
  date: string;
  time: string;
  volumeMl: number;
  edited: boolean;
  /** Planned feeds must come after this time (HH:MM) on the day; null = any time. */
  afterTime: string | null;
  /** True on the next-day forecast. */
  forecast: boolean;
  /** Which feed of the day it is (1 = the day's first feed). */
  feedNumber?: number;
  /** True for an extra feed added by hand. */
  added?: boolean;
  /** True when the pop-up adds a new planned feed (time and amount are where it starts). */
  adding?: boolean;
  /** The day's planned feeds, and the number of its next feed: needed to add or move an added feed. */
  slots?: NumberedSlot[];
  nextNumber?: number;
}

export type ProjectedBarPlan = {
  projectedEndMl: number;
  boundariesMl: number[];
  projectedFeedCount: number;
  segments: Array<ProjectedFeedSegment & { atMs: number | null; edited: boolean; feedNumber?: number; added?: boolean }>;
};

/** One day of the Milk intake card. The card lays these side by side in a sideways scroller. */
export const MilkDayPanel = React.memo(function MilkDayPanel({
  activeMilkDate,
  focusDate,
  todayStr,
  forecastDate,
  birthDate,
  routineInsights,
  routineBucketMap,
  resolveWeightForDate,
  feedsPerDay,
  resolvedNextFeed,
  feedsLeftToday,
  part,
  roundLeft = false,
  planEdits,
  todayPlanEdits,
  tomorrowPlanEdits,
  onPickLoggedFeed,
  onPickPlannedFeed,
}: MilkDayPanelProps) {
  // Per-day Milk Intake bucket & weight-resolved target calculations for activeMilkDate
  const milkBucket = useMemo<DailyRoutineBucket>(() => {
    if (activeMilkDate === focusDate) return routineInsights.todayBucket;
    return (
      routineBucketMap.get(activeMilkDate) ?? {
        date: activeMilkDate,
        ebmMl: 0,
        formulaMl: 0,
        totalMl: 0,
        feedCount: 0,
        feedEntries: [],
        breastfeedCount: 0,
        breastfeedMin: 0,
        breastfeedEntries: [],
        totalDurationMin: 0,
        avgDurationMin: null,
        wetDiapers: 0,
        dirtyDiapers: 0,
        mixedDiapers: 0,
        totalDiapers: 0,
        stoolByColour: {},
      }
    );
  }, [activeMilkDate, focusDate, routineInsights.todayBucket, routineBucketMap]);

  const milkTargets = useMemo(() => {
    if (activeMilkDate === focusDate) {
      return {
        eligible: routineInsights.milkTargetEligible,
        estimatedTargetMl: routineInsights.estimatedTargetMl,
        targetMinMl: routineInsights.targetMinMl,
        targetMaxMl: routineInsights.targetMaxMl,
        recommendedFeedMl: routineInsights.recommendedFeedMl,
        targetFeedMl: routineInsights.targetFeedMl,
        perFeedMinMl: routineInsights.perFeedMinMl,
        perFeedMaxMl: routineInsights.perFeedMaxMl,
      };
    }

    const eligible = isMilkTargetEligibleOnDate(activeMilkDate, birthDate);
    if (!eligible) {
      return {
        eligible: false,
        estimatedTargetMl: null,
        targetMinMl: null,
        targetMaxMl: null,
        recommendedFeedMl: null,
        targetFeedMl: null,
        perFeedMinMl: null,
        perFeedMaxMl: null,
      };
    }

    const resolvedWeight = resolveWeightForDate(activeMilkDate);
    if (!resolvedWeight || !Number.isFinite(resolvedWeight.weightKg) || resolvedWeight.weightKg <= 0) {
      return {
        eligible: true,
        estimatedTargetMl: null,
        targetMinMl: null,
        targetMaxMl: null,
        recommendedFeedMl: null,
        targetFeedMl: null,
        perFeedMinMl: null,
        perFeedMaxMl: null,
      };
    }

    const safeFeeds =
      Number.isFinite(feedsPerDay) && feedsPerDay > 0
        ? feedsPerDay
        : DEFAULT_MILK_FORMULA.feedsPerDay;
    // Same rules as today's target (daily cap, toddler range): src/utils/milkTargets.ts.
    const range = computeDailyMilkRange({
      weightKg: resolvedWeight.weightKg,
      ageDays: ageDaysOnDate(activeMilkDate, birthDate),
      minRateMlPerKg: routineInsights.minRateMlPerKg,
      maxRateMlPerKg: routineInsights.maxRateMlPerKg,
      targetPct: milkTargetPct(
        routineInsights.minRateMlPerKg,
        routineInsights.maxRateMlPerKg,
        routineInsights.effectiveTargetMlPerKg
      ),
    });
    if (!range) {
      return {
        eligible: true,
        estimatedTargetMl: null,
        targetMinMl: null,
        targetMaxMl: null,
        recommendedFeedMl: null,
        targetFeedMl: null,
        perFeedMinMl: null,
        perFeedMaxMl: null,
      };
    }
    const targetMinMl = range.minMl;
    const targetMaxMl = range.maxMl;
    const estimatedTargetMl = range.targetMl;
    return {
      eligible: true,
      estimatedTargetMl,
      targetMinMl,
      targetMaxMl,
      recommendedFeedMl: Math.round(estimatedTargetMl / safeFeeds),
      targetFeedMl: Math.round(estimatedTargetMl / safeFeeds),
      // The user's minimum and maximum feed size clamp the range on other days too.
      perFeedMinMl: clampPerFeedRange(Math.round(targetMinMl / safeFeeds), Math.round(targetMaxMl / safeFeeds), {
        minFeedMl: routineInsights.minFeedSettingMl,
        maxFeedMl: routineInsights.maxFeedSettingMl,
      }).minMl,
      perFeedMaxMl: clampPerFeedRange(Math.round(targetMinMl / safeFeeds), Math.round(targetMaxMl / safeFeeds), {
        minFeedMl: routineInsights.minFeedSettingMl,
        maxFeedMl: routineInsights.maxFeedSettingMl,
      }).maxMl,
    };
  }, [
    routineInsights.minFeedSettingMl,
    routineInsights.maxFeedSettingMl,
    activeMilkDate,
    focusDate,
    birthDate,
    resolveWeightForDate,
    feedsPerDay,
    routineInsights.milkTargetEligible,
    routineInsights.estimatedTargetMl,
    routineInsights.targetMinMl,
    routineInsights.targetMaxMl,
    routineInsights.recommendedFeedMl,
    routineInsights.perFeedMinMl,
    routineInsights.perFeedMaxMl,
    routineInsights.minRateMlPerKg,
    routineInsights.maxRateMlPerKg,
    routineInsights.effectiveTargetMlPerKg,
    routineInsights.dailyTargetSource,
  ]);

  const totalMl = milkBucket.totalMl;
  const ebmMl = milkBucket.ebmMl;
  const formulaMl = milkBucket.formulaMl;
  const milkEbmSharePct = totalMl > 0 ? Math.round((ebmMl / totalMl) * 100) : 0;
  const milkFormulaSharePct = totalMl > 0 ? 100 - milkEbmSharePct : 0;
  const targetMl = milkTargets.estimatedTargetMl;
  const milkTargetProgressPct =
    targetMl !== null && targetMl > 0
      ? Math.min(200, Math.round((totalMl / targetMl) * 100))
      : null;
  const gapMl = targetMl !== null && targetMl > 0 ? roundMl(targetMl - totalMl) : null;
  /** The day the next feed counts on. */
  const nextFeedDay = resolvedNextFeed ? careDayOf(resolvedNextFeed.recommendedTimestampMs) : null;
  const showProjectedForMilkDay = activeMilkDate === todayStr;
  // Today's remaining feeds, worked out like the Next feed card's (src/utils/milkPlan.ts), so the two match.
  const todayPlan = useMemo(
    () =>
      showProjectedForMilkDay
        ? planTodayFeeds({
            rec: resolvedNextFeed,
            todayYmd: activeMilkDate,
            totalMl,
            targetMl,
            recommendedFeedMl: milkTargets.recommendedFeedMl,
            perFeedMaxMl: milkTargets.perFeedMaxMl,
            minFeedMl: routineInsights.minFeedSettingMl,
            loggedTimes: [
              ...(milkBucket.feedEntries ?? []).map((e) => e.time),
              ...(milkBucket.breastfeedEntries ?? []).map((e) => e.time),
            ],
            edits: planEdits ?? [],
            nextDayEdits: tomorrowPlanEdits,
            feedsPerDay,
          })
        : null,
    [showProjectedForMilkDay, resolvedNextFeed, activeMilkDate, totalMl, targetMl, milkTargets.recommendedFeedMl, milkTargets.perFeedMaxMl, routineInsights.minFeedSettingMl, milkBucket.feedEntries, milkBucket.breastfeedEntries, planEdits, tomorrowPlanEdits, feedsPerDay]
  );
  const earliestPlanMs = todayPlan?.earliestPlanMs ?? null;
  // Today's per-feed target follows the day's feeds (logged, treats left out, plus planned), so
  // more feeds in the day mean a smaller target each, still adding up to the daily target
  // (owner, Dec 21 2026). Other days use feeds a day from the milk formula settings.
  const perFeedTarget = useMemo(() => {
    const setting = { ml: milkTargets.targetFeedMl, feeds: feedsPerDay };
    if (!todayPlan || todayPlan.slots.length === 0 || targetMl === null || targetMl <= 0) return setting;
    const times = [
      ...(milkBucket.feedEntries ?? []).map((e) => e.time),
      ...(milkBucket.breastfeedEntries ?? []).map((e) => e.time),
    ];
    const logged = countLoggedFeeds(activeMilkDate, withoutTreatTimes(activeMilkDate, times, resolvedNextFeed?.treatStartMs));
    const feeds = logged + todayPlan.slots.length;
    return feeds > 0 ? { ml: Math.round(targetMl / feeds), feeds } : setting;
  }, [todayPlan, targetMl, milkTargets.targetFeedMl, feedsPerDay, milkBucket.feedEntries, milkBucket.breastfeedEntries, activeMilkDate, resolvedNextFeed]);

  const projectedBarPlan = useMemo((): ProjectedBarPlan => {
    if (!todayPlan) return { projectedEndMl: totalMl, boundariesMl: [], projectedFeedCount: 0, segments: [] };
    if (!resolvedNextFeed) {
      // No next feed suggestion: amounts only, without times (cannot be changed by hand).
      const auto = computeProjectedFeedPlan(
        totalMl,
        targetMl,
        milkTargets.recommendedFeedMl,
        feedsLeftToday,
        milkTargets.perFeedMaxMl
      );
      return { ...auto, segments: auto.segments.map((seg) => ({ ...seg, atMs: null, edited: false })) };
    }
    const segments: ProjectedBarPlan['segments'] = [];
    const boundariesMl: number[] = [];
    let cursor = Math.max(0, totalMl);
    todayPlan.slots.forEach((slot, idx) => {
      const startMl = cursor;
      cursor += slot.volumeMl;
      if (idx < todayPlan.slots.length - 1) boundariesMl.push(cursor);
      segments.push({ startMl, endMl: cursor, volumeMl: slot.volumeMl, atMs: slot.atMs, edited: slot.edited, feedNumber: slot.feedNumber, added: slot.added });
    });
    return { projectedEndMl: cursor, boundariesMl, projectedFeedCount: segments.length, segments };
  }, [todayPlan, resolvedNextFeed, totalMl, targetMl, milkTargets.recommendedFeedMl, milkTargets.perFeedMaxMl, feedsLeftToday]);

  // Planned feeds changed by hand can go past the target: the bar then makes room for them.
  const progressScaleMax =
    targetMl !== null && targetMl > 0
      ? Math.max(targetMl, totalMl, projectedBarPlan.projectedEndMl)
      : Math.max(1, totalMl);
  // Breastfeeds have no millilitres, so each gets a violet slot of its own at its place among the
  // feeds; without it the next feed time looked too late for no reason (owner, Dec 28 2026).
  const latchSlots = useMemo(() => breastfeedSlots(milkBucket), [milkBucket]);
  const latchMin = latchSlots.reduce((sum, s) => sum + s.durationMin, 0);
  const barScale = useMemo(() => milkBarScale(latchSlots, progressScaleMax), [latchSlots, progressScaleMax]);
  const ebmBarPct = ebmMl > 0 ? barScale.endPct(ebmMl) : 0;
  const formulaBarPct = formulaMl > 0 ? Math.max(0, barScale.endPct(totalMl) - ebmBarPct) : 0;
  const targetMarkerPct =
    targetMl !== null && targetMl > 0 && progressScaleMax > targetMl
      ? Math.round(barScale.endPct(targetMl))
      : null;

  const loggedBarBoundariesMl = useMemo(
    () => computeLoggedFeedBoundariesMl(milkBucket.feedEntries, totalMl),
    [milkBucket.feedEntries, totalMl]
  );


  const barFeedTimeMarkers = useMemo(() => {
    interface BarTimeMarker {
      id: string;
      kind: 'actual' | 'projected' | 'breast';
      timeLabel: string;
      tooltip: string;
      anchorPct: number;
      row: 'top' | 'bottom';
      isDue: boolean;
      edited?: boolean;
      /** Minutes at the breast in this feed, printed next to its time. */
      breastMin?: number;
    }

    const raw: Array<Omit<BarTimeMarker, 'row'>> = [];
    const latchMarker = (idx: number): Omit<BarTimeMarker, 'row'> => ({
      id: `breast-${idx}`,
      kind: 'breast',
      timeLabel: latchSlots[idx].time.slice(0, 5),
      tooltip: latchText(latchSlots[idx]),
      anchorPct: Math.max(1, Math.min(99, barScale.slotLeftPct(idx) + barScale.slotPct(idx) / 2)),
      isDue: false,
      breastMin: latchSlots[idx].durationMin,
    });
    // A breastfeed with a bottle in the same feed shares that feed's time label.
    const ownLabel = latchSlots.map((s, idx) => ({ s, idx })).filter(({ s }) => s.withMl <= 0 && s.time);
    let nextLatch = 0;

    // 1. Actual logged feeds positioned at each feed slice midpoint
    let cumMl = 0;
    const entries = milkBucket.feedEntries ?? [];
    entries.forEach((entry, idx) => {
      const vol = Math.max(0, entry.totalMl);
      if (vol <= 0) return;
      const startMl = cumMl;
      const endMl = cumMl + vol;
      cumMl = endMl;
      while (nextLatch < ownLabel.length && ownLabel[nextLatch].s.atMl <= startMl + 0.01) raw.push(latchMarker(ownLabel[nextLatch++].idx));
      const anchorPct = Math.max(1, Math.min(99, (barScale.startPct(startMl) + barScale.endPct(endMl)) / 2));
      const cleanTime = entry.time ? entry.time.slice(0, 5) : '';
      if (!cleanTime) return;
      raw.push({
        id: `actual-${idx}-${cleanTime}`,
        kind: 'actual',
        timeLabel: cleanTime,
        tooltip: (() => {
          const by = loggedByText(entry.loggedBy ?? []);
          return `Logged feed #${idx + 1} · ${cleanTime} (${vol} mL)${by ? ` · ${by}` : ''}`;
        })(),
        anchorPct,
        isDue: false,
        breastMin: entry.breastfeedMin,
      });
    });

    while (nextLatch < ownLabel.length) raw.push(latchMarker(ownLabel[nextLatch++].idx));

    // 2. Projected remaining feeds aligned with Next Feed suggestion & formula cadence
    const canShowProjectedTimes =
      showProjectedForMilkDay &&
      projectedBarPlan.segments.length > 0 &&
      resolvedNextFeed !== null;

    if (canShowProjectedTimes && resolvedNextFeed) {
      projectedBarPlan.segments.forEach((seg, idx) => {
        if (seg.atMs === null) return;
        const d = new Date(seg.atMs);
        const dateYmd = formatLocalYMD(d);
        const hhmm =
          !seg.edited && seg.atMs === resolvedNextFeed.recommendedTimestampMs
            ? resolvedNextFeed.recommendedTime
            : formatLocalHHMM(d);
        const crossesNextDay = dateYmd > activeMilkDate;
        const anchorPct = Math.max(
          1,
          Math.min(99, (barScale.startPct(seg.startMl) + barScale.endPct(seg.endMl)) / 2)
        );
        raw.push({
          id: `proj-${idx}-${hhmm}`,
          kind: 'projected',
          timeLabel: hhmm,
          tooltip: `${seg.edited ? 'Planned' : 'Projected'} feed #${idx + 1} · ${crossesNextDay ? `${formatDateWords(dateYmd)} ` : ''}${hhmm} (~${seg.volumeMl} mL)`,
          anchorPct,
          isDue: !seg.edited && seg.atMs === resolvedNextFeed.recommendedTimestampMs && resolvedNextFeed.isDue,
          edited: seg.edited,
        });
      });
    }

    // Alternate labels up (top) and down (bottom) across actual -> projected feeds
    const markers: BarTimeMarker[] = raw.map((item, idx) => ({
      ...item,
      row: idx % 2 === 0 ? 'top' : 'bottom',
    }));

    const topLayout = layoutRowLabelPositions(
      markers.filter((m) => m.row === 'top').map((m) => ({ id: m.id, anchorPct: m.anchorPct })),
      APP_CONFIG.charts.milkIntakeBar.timeLabelMinGapPct
    );
    const bottomLayout = layoutRowLabelPositions(
      markers.filter((m) => m.row === 'bottom').map((m) => ({ id: m.id, anchorPct: m.anchorPct })),
      APP_CONFIG.charts.milkIntakeBar.timeLabelMinGapPct
    );

    return markers.map((m) => ({
      ...m,
      labelPct: (m.row === 'top' ? topLayout.get(m.id) : bottomLayout.get(m.id)) ?? m.anchorPct,
    }));
  }, [
    milkBucket.feedEntries,
    showProjectedForMilkDay,
    activeMilkDate,
    barScale,
    latchSlots,
    projectedBarPlan.segments,
    resolvedNextFeed,
  ]);

  const topBarMarkers = useMemo(
    () => barFeedTimeMarkers.filter((m) => m.row === 'top'),
    [barFeedTimeMarkers]
  );
  const bottomBarMarkers = useMemo(
    () => barFeedTimeMarkers.filter((m) => m.row === 'bottom'),
    [barFeedTimeMarkers]
  );

  const barVolumeSegments = useMemo(() => {
    const segs: Array<{
      id: string;
      kind: 'actual' | 'projected';
      /** Index in feedEntries (actual) or projectedBarPlan.segments (projected). */
      index: number;
      volumeMl: number;
      leftPct: number;
      widthPct: number;
    }> = [];

    let cumMl = 0;
    const entries = milkBucket.feedEntries ?? [];
    entries.forEach((entry, idx) => {
      const vol = Math.max(0, entry.totalMl);
      if (vol <= 0) return;
      const startMl = cumMl;
      const endMl = cumMl + vol;
      cumMl = endMl;
      const leftPct = barScale.startPct(startMl);
      const widthPct = barScale.endPct(endMl) - leftPct;
      segs.push({
        id: `vol-actual-${idx}`,
        kind: 'actual',
        index: idx,
        volumeMl: Math.round(vol),
        leftPct,
        widthPct,
      });
    });

    projectedBarPlan.segments.forEach((seg, idx) => {
      if (seg.volumeMl <= 0) return;
      const leftPct = barScale.startPct(seg.startMl);
      const widthPct = barScale.endPct(seg.endMl) - leftPct;
      segs.push({
        id: `vol-proj-${idx}`,
        kind: 'projected',
        index: idx,
        volumeMl: Math.round(seg.volumeMl),
        leftPct,
        widthPct,
      });
    });

    return segs;
  }, [milkBucket.feedEntries, barScale, projectedBarPlan.segments]);

  const loggedFillTotalPct = Math.min(100, ebmBarPct + formulaBarPct);
  const projectedBarWidthPct =
    projectedBarPlan.projectedFeedCount > 0 && targetMl !== null && targetMl > 0
      ? Math.max(0, barScale.endPct(projectedBarPlan.projectedEndMl) - loggedFillTotalPct)
      : 0;

  const isForecastDay = activeMilkDate === forecastDate;
  const milkForecast = useMemo(
    () =>
      isForecastDay
        ? computeMilkForecast(routineBucketMap, todayStr, {
            targetMl: routineInsights.estimatedTargetMl,
            feedsPerDay,
            perFeedMinMl: routineInsights.perFeedMinMl,
            perFeedMaxMl: routineInsights.perFeedMaxMl,
            usualFeedMl: routineInsights.recommendedFeedMl,
            rollingPaceMl: resolvedNextFeed?.rollingPaceMl ?? null,
            outputBoostPct: resolvedNextFeed?.output?.boostPct ?? null,
            projectedTodayMl:
              resolvedNextFeed && nextFeedDay === todayStr
                ? resolvedNextFeed.projectedDayTotalMl
                : null,
          })
        : null,
    [
      isForecastDay,
      routineBucketMap,
      todayStr,
      routineInsights.estimatedTargetMl,
      routineInsights.perFeedMinMl,
      routineInsights.perFeedMaxMl,
      routineInsights.recommendedFeedMl,
      resolvedNextFeed,
      feedsPerDay,
    ]
  );
  const forecastPlan = useMemo(
    () =>
      milkForecast
        ? planForecastFeeds(
            milkForecast,
            resolvedNextFeed?.recommendedTimestampMs ?? null,
            resolvedNextFeed
              ? Math.max(feedMergeGapMin(), resolvedNextFeed.subsequentIntervalMin)
              : null
          )
        : { feeds: [], feedCount: 0, perFeedMl: 0 },
    [milkForecast, resolvedNextFeed]
  );

  // Today's last planned feed, so tomorrow's first one keeps a proper gap from it. When the next feed
  // is already tomorrow, only a feed set by hand is still planned today.
  const lastPlannedTodayMs = useMemo(() => {
    if (!isForecastDay || nextFeedDay === null || nextFeedDay < todayStr) return null;
    const bucket = routineBucketMap.get(todayStr);
    const { slots } = planTodayFeeds({
      rec: resolvedNextFeed,
      todayYmd: todayStr,
      totalMl: bucket?.totalMl ?? 0,
      targetMl: routineInsights.estimatedTargetMl,
      recommendedFeedMl: routineInsights.recommendedFeedMl,
      perFeedMaxMl: routineInsights.perFeedMaxMl,
      minFeedMl: routineInsights.minFeedSettingMl,
      loggedTimes: [...(bucket?.feedEntries ?? []), ...(bucket?.breastfeedEntries ?? [])].map((e) => e.time),
      edits: todayPlanEdits ?? [],
      nextDayEdits: tomorrowPlanEdits,
      feedsPerDay,
    });
    return slots.length > 0 ? slots[slots.length - 1].atMs : null;
  }, [
    isForecastDay,
    resolvedNextFeed,
    todayStr,
    routineBucketMap,
    routineInsights.estimatedTargetMl,
    routineInsights.recommendedFeedMl,
    routineInsights.perFeedMaxMl,
    routineInsights.minFeedSettingMl,
    todayPlanEdits,
    tomorrowPlanEdits,
    feedsPerDay,
  ]);

  // The forecast day's feeds with the hand changes (tap a forecast slice); totals follow them.
  // The forecast day's feeds: the next feed suggestion first when it falls on this day, then the
  // usual feeds; changes by hand override. Totals follow them (src/utils/milkPlan.ts).
  const plannedForecast = useMemo(() => {
    if (!milkForecast || !isForecastDay) return { forecast: milkForecast, feeds: forecastPlan.feeds };
    const recOnDay = nextFeedDay === activeMilkDate;
    if (!recOnDay && forecastPlan.feeds.length === 0 && (!planEdits || planEdits.length === 0)) return { forecast: milkForecast, feeds: forecastPlan.feeds };
    const planned = planNextDayFeeds(forecastPlan.feeds, resolvedNextFeed, planEdits ?? [], activeMilkDate, milkForecast.totalMl, {
      maxPerFeedMl: routineInsights.perFeedMaxMl,
      roundTo: 5,
      feedsPerDay: milkForecast.feedCount,
      previousFeedMs: lastPlannedTodayMs,
      // More feeds than feeds a day when hours are left or the day is short of the target (owner, Dec 22 2026).
      extra: {
        targetMl: routineInsights.estimatedTargetMl,
        usualFeedMl: routineInsights.recommendedFeedMl,
        minFeedMl: routineInsights.minFeedSettingMl,
      },
    });
    const feeds = planned.map((p) => ({ time: formatLocalHHMM(new Date(p.atMs)), volumeMl: p.volumeMl, edited: p.edited, feedNumber: p.feedNumber, added: p.added }));
    const totalMl = Math.round(feeds.reduce((sum, f) => sum + f.volumeMl, 0));
    const ebmShare = milkForecast.totalMl > 0 ? milkForecast.ebmMl / milkForecast.totalMl : 0;
    const ebmMl = Math.round(totalMl * ebmShare);
    return {
      forecast: { ...milkForecast, totalMl, ebmMl, formulaMl: Math.max(0, totalMl - ebmMl), feedCount: feeds.length },
      feeds,
    };
  }, [milkForecast, planEdits, isForecastDay, forecastPlan.feeds, activeMilkDate, routineInsights.perFeedMaxMl, routineInsights.estimatedTargetMl, routineInsights.recommendedFeedMl, routineInsights.minFeedSettingMl, resolvedNextFeed, lastPlannedTodayMs]);
  // Tomorrow's per-feed target follows its planned feeds, like today's.
  const forecastFeedCount = plannedForecast.feeds.length;
  const forecastPerFeedTargetMl =
    forecastFeedCount > 0 && targetMl !== null && targetMl > 0 ? Math.round(targetMl / forecastFeedCount) : milkTargets.targetFeedMl;

  // Adding a planned feed by hand (today and tomorrow): the button under the bar, or a tap on an
  // empty part of the day's piece of the strip (owner, Dec 23 2026).
  const nextFeedNumber = isForecastDay
    ? 1
    : countLoggedFeeds(
        activeMilkDate,
        withoutTreatTimes(
          activeMilkDate,
          [...(milkBucket.feedEntries ?? []), ...(milkBucket.breastfeedEntries ?? [])].map((e) => e.time),
          resolvedNextFeed?.treatStartMs
        )
      ) + 1;
  const forecastSlots = plannedForecast.feeds.map((f, i) => ({
    atMs: planTimeMs(activeMilkDate, f.time) ?? 0,
    feedNumber: f.feedNumber ?? i + 1,
    edited: 'edited' in f && f.edited === true,
  }));
  const canAddFeed =
    part === 'bar' &&
    Boolean(onPickPlannedFeed) &&
    resolvedNextFeed !== null &&
    targetMl !== null &&
    targetMl > 0 &&
    (isForecastDay ? plannedForecast.forecast !== null : showProjectedForMilkDay);
  const addPlannedFeed = () => {
    if (!onPickPlannedFeed || !resolvedNextFeed) return;
    const slots = isForecastDay ? forecastSlots : (todayPlan?.slots ?? []);
    const startMs = isForecastDay
      ? careDayStartMs(activeMilkDate)
      : Math.max(Date.now(), earliestPlanMs ?? 0);
    const gapMin = Math.max(feedMergeGapMin(), resolvedNextFeed.subsequentIntervalMin);
    onPickPlannedFeed({
      date: activeMilkDate,
      time: formatLocalHHMM(new Date(defaultAddedFeedMs(activeMilkDate, startMs, slots, gapMin))),
      volumeMl: milkTargets.recommendedFeedMl ?? milkTargets.targetFeedMl ?? 0,
      edited: false,
      afterTime: !isForecastDay && earliestPlanMs !== null ? formatLocalHHMM(new Date(earliestPlanMs)) : null,
      forecast: isForecastDay,
      adding: true,
      slots,
      nextNumber: nextFeedNumber,
    });
  };

  if (part === 'bar' && isForecastDay) {
    return (
      <MilkForecastPanel
        part="bar"
        forecast={plannedForecast.forecast}
        feeds={plannedForecast.feeds}
        feedCount={plannedForecast.feeds.length || forecastPlan.feedCount}
        onPickFeed={
          onPickPlannedFeed && plannedForecast.forecast
            ? (f) =>
                onPickPlannedFeed({
                  date: activeMilkDate,
                  time: f.time,
                  volumeMl: f.volumeMl,
                  edited: Boolean(f.edited),
                  afterTime: null,
                  forecast: true,
                  feedNumber: f.feedNumber ?? (plannedForecast.feeds.indexOf(f) + 1 || undefined),
                  added: f.added,
                  slots: forecastSlots,
                  nextNumber: nextFeedNumber,
                })
            : undefined
        }
        onAddFeed={canAddFeed ? addPlannedFeed : undefined}
        perFeedMl={forecastPlan.perFeedMl}
        targetMl={milkTargets.estimatedTargetMl}
        targetMinMl={milkTargets.targetMinMl}
        targetMaxMl={milkTargets.targetMaxMl}
      />
    );
  }

  return (
    <>
      {part === 'top' && (
      <div>
        {isForecastDay ? (
          <MilkForecastPanel
            part="top"
            forecast={plannedForecast.forecast}
            feeds={plannedForecast.feeds}
            feedCount={plannedForecast.feeds.length || forecastPlan.feedCount}
            perFeedMl={forecastPlan.perFeedMl}
            targetMl={milkTargets.estimatedTargetMl}
            targetMinMl={milkTargets.targetMinMl}
            targetMaxMl={milkTargets.targetMaxMl}
            perFeedTargetMl={forecastPerFeedTargetMl}
            perFeedMinMl={milkTargets.perFeedMinMl}
            perFeedMaxMl={milkTargets.perFeedMaxMl}
            feedsPerDay={forecastFeedCount || feedsPerDay}
          />
        ) : (<>
        {/* The total on its own row, then Recommended, then the EBM / formula row (owner, Dec 21 2026). */}
        <div className="mt-2">
          <div className="text-3xl font-black font-mono tabular-nums text-stone-900 dark:text-white">
            {totalMl}{' '}
            <span className="text-base font-bold font-sans text-stone-400">mL</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mt-1 text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
            {targetMl !== null && targetMl > 0 && (
              <span>
                Recommended{' '}
                <strong className="text-stone-800 dark:text-stone-200">{targetMl} mL</strong>
              </span>
            )}
            {milkTargetProgressPct !== null && (
              <span className="text-[0.6875rem] font-bold text-emerald-700 dark:text-emerald-400">
                {milkTargetProgressPct}%
              </span>
            )}
            {milkTargets.targetMinMl && milkTargets.targetMaxMl && (
              <span className="text-[0.6875rem]">
                Range {milkTargets.targetMinMl}–{milkTargets.targetMaxMl} mL
              </span>
            )}
          </div>
        </div>

        <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
          EBM:{' '}
          <strong className="font-mono text-emerald-700 dark:text-emerald-400">
            {ebmMl} mL
          </strong>
          {' · '}
          Formula:{' '}
          <strong className="font-mono text-amber-700 dark:text-amber-400">
            {formulaMl} mL
          </strong>
          {' · '}
          <strong className="font-mono text-stone-700 dark:text-stone-200">
            {milkBucket.feedCount}
          </strong>{' '}
          feed{milkBucket.feedCount === 1 ? '' : 's'}
          {latchSlots.length > 0 && (
            <>
              {' (including '}
              <strong className={`font-mono ${DATA_KINDS.latch.text}`}>
                {latchSlots.length}
              </strong>
              {` breastfeed${latchSlots.length === 1 ? '' : 's'}, ${formatDurationHm(latchMin)}, not measured in mL)`}
            </>
          )}
        </div>

        {/* Per-feed target = daily target ÷ feeds a day, so the feeds add up to the target (owner,
            Dec 20 2026). The usual feed (baby's own median) is a separate number, in How it works. */}
        {perFeedTarget.ml !== null &&
          milkTargets.perFeedMinMl !== null &&
          milkTargets.perFeedMaxMl !== null && (
            <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-2 tabular-nums">
              Per-feed target:{' '}
              <strong className="font-mono text-stone-800 dark:text-stone-200">
                {perFeedTarget.ml} mL
              </strong>{' '}
              <span className="text-stone-400">
                ({milkTargets.perFeedMinMl}–{milkTargets.perFeedMaxMl} mL)
              </span>
              <span className="text-stone-400">
                {' '}· for {perFeedTarget.feeds} feed{perFeedTarget.feeds === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </>)}
      </div>
      )}

      {/* Intake vs Recommended Gap Progress Bar, one per day in the sideways strip (not on the forecast day) */}
      {part === 'bar' && (
      <div className={`pt-3 space-y-2 ${canAddFeed ? 'cursor-pointer' : ''}`} onClick={onEmptySpace(canAddFeed ? addPlannedFeed : undefined)}>
        <div className="flex items-center justify-between gap-2 pl-2.5 pr-3 text-[0.6875rem] font-mono tabular-nums">
          <span className="font-sans font-semibold text-stone-600 dark:text-stone-300">
            {/* The day's name stands in for the old "Intake vs Recommended" title, so each bar says which day it is */}
            <span className="text-stone-900 dark:text-white">{formatMilkCardDateLabel(activeMilkDate, todayStr)}</span>
          </span>
          {gapMl !== null ? (
            <span
              className={`font-bold ${
                gapMl > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {gapMl > 0
                ? `${gapMl} mL ${showProjectedForMilkDay ? 'remaining' : 'below target'}`
                : gapMl === 0
                  ? 'Target reached'
                  : `+${Math.abs(gapMl)} mL above target`}
            </span>
          ) : (
            <span className="text-[0.625rem] font-sans text-stone-500 dark:text-stone-400">
              {!milkTargets.eligible ? 'Targets start Day 6' : 'Log weight for target gap'}
            </span>
          )}
        </div>

        {/* Horizontal Intake Bar with Alternating Up/Down Actual & Projected Feed Time Labels */}
        <div className="relative">
        {/* Tap a slice (or its time) to edit that logged feed or change that planned feed */}
        {part === 'bar' &&
          barVolumeSegments.map((seg) => {
            if (seg.widthPct <= 0) return null;
            if (seg.kind === 'actual') {
              const entry = (milkBucket.feedEntries ?? [])[seg.index];
              if (!entry || !onPickLoggedFeed || !(entry.recordIds ?? []).some((id) => id > 0)) return null;
              return (
                <button
                  key={`tap-${seg.id}`}
                  type="button"
                  onClick={() => onPickLoggedFeed(entry)}
                  aria-label={`Edit the feed logged at ${entry.time.slice(0, 5)}, ${entry.totalMl} mL`}
                  title={`Feed ${entry.time.slice(0, 5)} (${entry.totalMl} mL). Tap to edit.`}
                  style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                  className="absolute inset-y-0 z-30 cursor-pointer touch-manipulation rounded-md hover:bg-stone-900/5 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-emerald-500"
                />
              );
            }
            const planned = projectedBarPlan.segments[seg.index];
            if (!planned || planned.atMs === null || !onPickPlannedFeed) return null;
            const hhmm = formatLocalHHMM(new Date(planned.atMs));
            return (
              <button
                key={`tap-${seg.id}`}
                type="button"
                onClick={() =>
                  onPickPlannedFeed({
                    date: activeMilkDate,
                    time: hhmm,
                    volumeMl: planned.volumeMl,
                    edited: planned.edited,
                    afterTime: earliestPlanMs !== null ? formatLocalHHMM(new Date(earliestPlanMs)) : null,
                    forecast: false,
                    feedNumber: planned.feedNumber,
                    added: planned.added,
                    slots: todayPlan?.slots,
                    nextNumber: nextFeedNumber,
                  })
                }
                aria-label={`Change the planned feed at ${hhmm}, ${planned.volumeMl} mL`}
                title={`${planned.edited ? 'Planned' : 'Projected'} feed ${hhmm} (${planned.volumeMl} mL). Tap to change.`}
                style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                className="absolute inset-y-0 z-30 cursor-pointer touch-manipulation rounded-md hover:bg-sky-500/10 focus-visible:outline-2 focus-visible:outline-sky-500"
              />
            );
          })}
        {onPickLoggedFeed && <BreastfeedTapTargets slots={latchSlots} scale={barScale} onPick={onPickLoggedFeed} />}
        <div className="space-y-0.5">
          {/* Always kept in the strip so every day's bar sits at the same height and they join */}
          {(topBarMarkers.length > 0 || part === 'bar') && (
            <div className={`relative w-full ${MILK_BAR_LABEL_ROW} select-none`} aria-hidden="true">
              {topBarMarkers.map((m) => (
                <React.Fragment key={m.id}>
                  <span
                    title={m.tooltip}
                    style={{ left: `${m.labelPct}%` }}
                    className={`absolute bottom-1.5 -translate-x-1/2 text-[0.5625rem] leading-none font-mono tabular-nums whitespace-nowrap ${m.edited ? 'underline decoration-dotted underline-offset-2 ' : ''}${
                      m.kind === 'actual'
                        ? 'font-semibold text-black dark:text-stone-100'
                        : m.kind === 'breast'
                        ? `font-bold ${DATA_KINDS.latch.text}`
                        : m.isDue
                          ? 'font-bold text-amber-700 dark:text-amber-300 [text-shadow:0_0_8px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_10px_rgba(251,191,36,0.9)]'
                          : 'font-bold text-sky-700 dark:text-sky-300 [text-shadow:0_0_8px_rgba(14,165,233,0.65)] dark:[text-shadow:0_0_10px_rgba(56,189,248,0.9)]'
                    }`}
                  >
                    {m.timeLabel}
                    <BreastfeedMinutes minutes={m.breastMin} side="above" />
                  </span>
                  <span
                    style={{ left: `${m.anchorPct}%` }}
                    className={`pointer-events-none absolute bottom-0 -translate-x-1/2 w-px h-1 ${
                      m.kind === 'actual'
                        ? 'bg-black/45 dark:bg-stone-300/50'
                        : m.kind === 'breast'
                        ? 'bg-violet-600/70 dark:bg-violet-300/80'
                        : m.isDue
                          ? 'bg-amber-500/70 dark:bg-amber-300/80'
                          : 'bg-sky-500/70 dark:bg-sky-300/80'
                    }`}
                  />
                </React.Fragment>
              ))}
            </div>
          )}

          <div
            className={`relative w-full h-5 bg-stone-100 dark:bg-stone-800 overflow-hidden flex ${roundLeft ? 'rounded-l-full' : ''}`}
            role="progressbar"
            aria-label={`Milk intake on ${activeMilkDate} against recommended daily target`}
            aria-valuenow={totalMl}
            aria-valuemin={0}
            aria-valuemax={targetMl ?? Math.max(1, totalMl)}
          >
            {totalMl > 0 && (
              <>
                {ebmBarPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 dark:bg-emerald-400 transition-all"
                    style={{ width: `${ebmBarPct}%` }}
                    title={`EBM: ${ebmMl} mL (${milkEbmSharePct}%)`}
                  />
                )}
                {formulaBarPct > 0 && (
                  <div
                    className="h-full bg-amber-400 dark:bg-amber-500 transition-all"
                    style={{ width: `${formulaBarPct}%` }}
                    title={`Formula: ${formulaMl} mL (${milkFormulaSharePct}%)`}
                  />
                )}
              </>
            )}

            {/* Subtle projected remaining feeds region */}
            {projectedBarWidthPct > 0 && (
              <div
                className="h-full bg-emerald-500/10 dark:bg-emerald-400/12 transition-all"
                style={{ width: `${projectedBarWidthPct}%` }}
                title={`Projected: ~${projectedBarPlan.projectedFeedCount} remaining feed${
                  projectedBarPlan.projectedFeedCount === 1 ? '' : 's'
                } (${gapMl} mL to target)`}
              />
            )}

            {/* Subtle vertical dividers separating individual logged feeds */}
            {loggedBarBoundariesMl.map((cumMl, idx) => {
              const leftPct = Math.min(99.5, barScale.endPct(cumMl));
              return (
                <div
                  key={`bar-logged-div-${idx}`}
                  className="pointer-events-none absolute inset-y-0 w-[0.0625rem] bg-white/60 dark:bg-stone-950/50 z-10"
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

            {/* Subtle vertical dashed dividers separating projected remaining feeds */}
            {projectedBarPlan.boundariesMl.map((cumMl, idx) => {
              const leftPct = Math.min(99.5, barScale.endPct(cumMl));
              return (
                <div
                  key={`bar-proj-div-${idx}`}
                  className="pointer-events-none absolute inset-y-0 border-l border-dashed border-emerald-600/35 dark:border-emerald-300/35 z-10"
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

            {/* Unit-free per-feed volume labels inside each actual & projected slice */}
            {barVolumeSegments.map((seg) =>
              seg.widthPct >= APP_CONFIG.charts.milkIntakeBar.insideVolumeMinWidthPct ? (
                <span
                  key={seg.id}
                  style={{ left: `${seg.leftPct}%`, width: `${seg.widthPct}%` }}
                  className={`pointer-events-none select-none absolute inset-y-0 px-0.5 flex items-center justify-center overflow-hidden text-[0.625rem] leading-none font-mono tabular-nums z-10 ${
                    seg.kind === 'actual'
                      ? 'font-bold text-stone-950/90'
                      : 'font-semibold text-emerald-800/80 dark:text-emerald-200/80'
                  }`}
                >
                  {seg.volumeMl}
                </span>
              ) : null
            )}

            <BreastfeedBarMarks slots={latchSlots} scale={barScale} />

            {/* Recommended target reference line when current intake exceeds target */}
            {targetMarkerPct !== null && (
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-stone-900/75 dark:bg-white/85 z-20"
                style={{ left: `${targetMarkerPct}%` }}
                title={`Recommended target: ${targetMl} mL`}
              />
            )}
          </div>

          {(bottomBarMarkers.length > 0 || part === 'bar') && (
            <div className={`relative w-full ${MILK_BAR_LABEL_ROW} select-none`} aria-hidden="true">
              {bottomBarMarkers.map((m) => (
                <React.Fragment key={m.id}>
                  <span
                    style={{ left: `${m.anchorPct}%` }}
                    className={`pointer-events-none absolute top-0 -translate-x-1/2 w-px h-1 ${
                      m.kind === 'actual'
                        ? 'bg-black/45 dark:bg-stone-300/50'
                        : m.kind === 'breast'
                        ? 'bg-violet-600/70 dark:bg-violet-300/80'
                        : m.isDue
                          ? 'bg-amber-500/70 dark:bg-amber-300/80'
                          : 'bg-sky-500/70 dark:bg-sky-300/80'
                    }`}
                  />
                  <span
                    title={m.tooltip}
                    style={{ left: `${m.labelPct}%` }}
                    className={`absolute top-1.5 -translate-x-1/2 text-[0.5625rem] leading-none font-mono tabular-nums whitespace-nowrap ${m.edited ? 'underline decoration-dotted underline-offset-2 ' : ''}${
                      m.kind === 'actual'
                        ? 'font-semibold text-black dark:text-stone-100'
                        : m.kind === 'breast'
                        ? `font-bold ${DATA_KINDS.latch.text}`
                        : m.isDue
                          ? 'font-bold text-amber-700 dark:text-amber-300 [text-shadow:0_0_8px_rgba(245,158,11,0.65)] dark:[text-shadow:0_0_10px_rgba(251,191,36,0.9)]'
                          : 'font-bold text-sky-700 dark:text-sky-300 [text-shadow:0_0_8px_rgba(14,165,233,0.65)] dark:[text-shadow:0_0_10px_rgba(56,189,248,0.9)]'
                    }`}
                  >
                    {m.timeLabel}
                    <BreastfeedMinutes minutes={m.breastMin} side="below" />
                  </span>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
        </div>

        {/* One line, so every day in the strip has the same height (owner, Dec 18 2026) */}
        <div className="flex items-center justify-between gap-1 min-h-7 whitespace-nowrap pl-2.5 pr-3 text-[0.625rem] font-mono tabular-nums text-stone-500 dark:text-stone-400">
          {/* Closer together with a breastfeed total, so "Breastfeed 1 h 25 min" fits beside the +
              (a phone under 380 px wide also leaves out the percentages; the mL are at the top) */}
          <div
            className={`flex flex-nowrap items-center min-w-0 overflow-hidden ${
              latchSlots.length > 0 ? 'gap-1.5 tracking-tight [&>span]:gap-0.5' : 'gap-2'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-emerald-500 dark:bg-emerald-400" />
              EBM <span className={latchSlots.length > 0 ? 'max-[379px]:hidden' : ''}>{milkEbmSharePct}%</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-amber-400 dark:bg-amber-500" />
              Formula <span className={latchSlots.length > 0 ? 'max-[379px]:hidden' : ''}>{milkFormulaSharePct}%</span>
            </span>
            <BreastfeedLegend slots={latchSlots} />
            {/* The gap is also in the day's header, so it makes room for the breastfeeds on one line. */}
            {latchSlots.length === 0 && gapMl !== null && gapMl > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-emerald-500/15 border border-dashed border-emerald-500/60 dark:border-emerald-400/60" />
                Gap {gapMl} mL
              </span>
            )}
          </div>
          {canAddFeed && <PlanFeedButton onClick={addPlannedFeed} dayWord="today" />}
        </div>
      </div>
      )}
    </>
  );
});
