import { careDayOf, careToday } from '../../lib/dayTimes';
import {
  APP_CONFIG,
  type DailySpanOption,
  type MonthlySpanOption,
  type WeeklySpanOption,
} from '../../appConfig';
import type {
  RoutineRecord,
} from '../../types';
import { startOfWeek } from '../../lib/dayTimes';
import { roundMl } from '../mlAmount';
import {
  type BoxPlotStats,
  type DailyRoutineBucket,
  type RoutinePeriodBoxPlotBucket,
  classifyDiaperValue,
  getRoutineRecordDate,
  normalizeFeedingMethod,
  normalizeRoutineTimeHHMM,
  parseStoolValue,
} from './routineValues';

// Moved out of careInterpreter.ts with the code unchanged.

export function emptyBucket(date: string): DailyRoutineBucket {
  return {
    date,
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
  };
}

export function formatLocalDateYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDateYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date();
  }
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export const FEED_SESSION_MERGE_GAP_MIN = APP_CONFIG.feeding.sessionMergeGapMin;
const FEED_SESSION_MERGE_GAP_MS = FEED_SESSION_MERGE_GAP_MIN * 60_000;

export interface ClusteredFeedSession {
  startMs: number | null;
  lastRawMs: number | null;
  dateKey: string;
  time: string;
  ebmMl: number;
  formulaMl: number;
  totalMl: number;
  durationMin: number;
  recordCount: number;
  sortKey: string;
  /** True when the session holds a breastfeed: a record whose feeding method is latch (picked
   *  in the form, or a Nursing latch session). A duration alone never makes a breastfeed. */
  hasBreastfeed: boolean;
  /** True when the session holds a feed with minutes but no millilitres (amount not known):
   *  a breastfeed, or a feed logged with only how long it took. Amount maths leaves these out. */
  hasUnmeasuredFeed: boolean;
  /** Caregiver name of each record merged into the session (empty names left out). */
  loggedBy?: string[];
  /** Ids of the routine rows merged into the session, oldest first. */
  recordIds: number[];
}

function formatLocalHHMMFromDate(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Clusters consecutive feed records logged within APP_CONFIG.feeding.sessionMergeGapMin (<= gap)
 * into a single feeding session anchored at the session's start time and date.
 */
export function clusterFeedSessions(records: RoutineRecord[]): ClusteredFeedSession[] {
  interface RawFeedEvent {
    ts: number;
    ebmMl: number;
    formulaMl: number;
    durationMin: number;
    isLatch: boolean;
    createdAt: string;
    id: number;
    name: string;
  }

  const timedEvents: RawFeedEvent[] = [];
  const untimedSessions: ClusteredFeedSession[] = [];

  for (const r of records) {
    const ebmMl = Math.max(0, r.emb_mL ?? 0);
    const formulaMl = Math.max(0, r.formula_mL ?? 0);
    const durationMin = Math.max(0, r.feed_duration_min ?? 0);
    const totalMl = roundMl(ebmMl + formulaMl);
    if (totalMl <= 0 && durationMin <= 0) continue;

    const isLatch = normalizeFeedingMethod(r.feeding_method) === 'latch';
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts !== null) {
      timedEvents.push({
        ts,
        ebmMl,
        formulaMl,
        durationMin,
        isLatch,
        createdAt: r.created_at || '',
        id: r.id,
        name: (r.name ?? '').trim(),
      });
    } else {
      const dateKey = getRoutineRecordDate(r);
      const fallbackTime =
        normalizeRoutineTimeHHMM(r.time) || (r.created_at ? r.created_at.slice(11, 16) : '');
      untimedSessions.push({
        startMs: null,
        lastRawMs: null,
        dateKey,
        time: fallbackTime,
        ebmMl,
        formulaMl,
        totalMl,
        durationMin,
        recordCount: 1,
        recordIds: [r.id],
        hasBreastfeed: isLatch,
        hasUnmeasuredFeed: totalMl <= 0 && durationMin > 0,
        ...((r.name ?? '').trim() ? { loggedBy: [(r.name ?? '').trim()] } : {}),
        sortKey: `9999999999999999|${dateKey}|${fallbackTime || '99:99'}|${r.created_at || ''}|${String(r.id).padStart(10, '0')}`,
      });
    }
  }

  timedEvents.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts - b.ts;
    if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
    return a.id - b.id;
  });

  const sessions: ClusteredFeedSession[] = [];
  let prevRawTs: number | null = null;

  for (const ev of timedEvents) {
    if (prevRawTs === null || ev.ts - prevRawTs > FEED_SESSION_MERGE_GAP_MS) {
      const startDate = new Date(ev.ts);
      const dateKey = careDayOf(startDate);
      const time = formatLocalHHMMFromDate(startDate);
      sessions.push({
        startMs: ev.ts,
        lastRawMs: ev.ts,
        dateKey,
        time,
        ebmMl: ev.ebmMl,
        formulaMl: ev.formulaMl,
        totalMl: roundMl(ev.ebmMl + ev.formulaMl),
        durationMin: ev.durationMin,
        recordCount: 1,
        recordIds: [ev.id],
        hasBreastfeed: ev.isLatch,
        hasUnmeasuredFeed: ev.ebmMl + ev.formulaMl <= 0 && ev.durationMin > 0,
        ...(ev.name ? { loggedBy: [ev.name] } : {}),
        sortKey: `${String(ev.ts).padStart(16, '0')}|${String(ev.id).padStart(10, '0')}`,
      });
    } else {
      const current = sessions[sessions.length - 1];
      current.ebmMl = roundMl(current.ebmMl + ev.ebmMl);
      current.formulaMl = roundMl(current.formulaMl + ev.formulaMl);
      current.totalMl = roundMl(current.totalMl + ev.ebmMl + ev.formulaMl);
      current.durationMin += ev.durationMin;
      current.recordCount += 1;
      current.recordIds.push(ev.id);
      if (ev.isLatch) current.hasBreastfeed = true;
      if (ev.ebmMl + ev.formulaMl <= 0 && ev.durationMin > 0) current.hasUnmeasuredFeed = true;
      if (ev.name) current.loggedBy = [...(current.loggedBy ?? []), ev.name];
      current.lastRawMs = ev.ts;
    }
    prevRawTs = ev.ts;
  }

  return [...sessions, ...untimedSessions];
}

/**
 * Adds latch sessions from the Nursing tab as breastfeeds (duration, no millilitres) so Routine
 * and Overview count every feed. A latch that already has a Routine "latch" row within the
 * feed merge gap (the Nursing "also log to Routine" copy) is skipped, so nothing counts twice.
 * The extra rows are for calculations only (negative ids); they are never saved or listed.
 */
export function withNursingLatchFeeds(
  records: RoutineRecord[],
  sessions: { sessionType: string; date: string; time: string; durationMin: number; id: string }[]
): RoutineRecord[] {
  const latchRowTimes: number[] = [];
  for (const r of records) {
    const method = (r.feeding_method ?? '').toLowerCase();
    if (!method.includes('latch')) continue;
    const ts = parseRoutineRecordLocalTimestamp(r);
    if (ts !== null) latchRowTimes.push(ts);
  }
  const extra: RoutineRecord[] = [];
  let syntheticId = -1;
  for (const s of sessions) {
    if (s.sessionType !== 'latch' || !s.date || !(s.durationMin > 0)) continue;
    const time = (s.time || '').slice(0, 5);
    const row: RoutineRecord = {
      id: syntheticId--,
      created_at: '',
      profile_id: null,
      date: s.date,
      time: time ? `${time}:00` : null,
      emb_mL: null,
      formula_mL: null,
      diaper: null,
      'diaper load': null,
      stool: null,
      name: null,
      remark: null,
      feed_duration_min: Math.round(s.durationMin),
      feeding_method: 'latch',
    };
    const ts = parseRoutineRecordLocalTimestamp(row);
    if (ts !== null && latchRowTimes.some((t) => Math.abs(t - ts) <= FEED_SESSION_MERGE_GAP_MS)) continue;
    extra.push(row);
  }
  return extra.length > 0 ? [...records, ...extra] : records;
}

export function buildDailyRoutineBucketMap(records: RoutineRecord[]): Map<string, DailyRoutineBucket> {
  const bucketMap = new Map<string, DailyRoutineBucket>();

  // 1. Aggregate diaper outputs per care day (independent of feed session merging)
  for (const r of records) {
    const dateKey = getRoutineCareDay(r);
    const bucket = bucketMap.get(dateKey) ?? emptyBucket(dateKey);

    const diaperKind = classifyDiaperValue(r.diaper);
    const hasStool = Boolean(r.stool && r.stool.trim().length > 0);
    let hasDiaper = false;
    if (diaperKind === 'wet') {
      if (hasStool) {
        bucket.mixedDiapers += 1;
      } else {
        bucket.wetDiapers += 1;
      }
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (diaperKind === 'dirty') {
      bucket.dirtyDiapers += 1;
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (diaperKind === 'mixed') {
      bucket.mixedDiapers += 1;
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (r.diaper && r.diaper.trim().length > 0 && r.diaper.trim().toLowerCase() !== 'dry') {
      bucket.totalDiapers += 1;
      hasDiaper = true;
    } else if (hasStool) {
      bucket.dirtyDiapers += 1;
      bucket.totalDiapers += 1;
      hasDiaper = true;
    }

    // Stool colour for the trend stacks: a logged colour always counts; a dirty or mixed
    // diaper without one counts as "colour not logged".
    if (hasDiaper) {
      const stoolCode = parseStoolValue(r.stool).type;
      if (stoolCode || hasStool || diaperKind === 'dirty' || diaperKind === 'mixed') {
        bucket.stoolByColour[stoolCode] = (bucket.stoolByColour[stoolCode] ?? 0) + 1;
      }
    }

    if (hasDiaper || bucketMap.has(dateKey)) {
      bucketMap.set(dateKey, bucket);
    }
  }

  // 2. Aggregate merged 60-minute feed sessions into their session start date
  const feedSessions = clusterFeedSessions(records);
  for (const session of feedSessions) {
    const bucket = bucketMap.get(session.dateKey) ?? emptyBucket(session.dateKey);

    bucket.ebmMl = roundMl(bucket.ebmMl + session.ebmMl);
    bucket.formulaMl = roundMl(bucket.formulaMl + session.formulaMl);
    bucket.totalMl = roundMl(bucket.totalMl + session.totalMl);
    bucket.feedCount += 1;

    // Only a latch feed is a breastfeed; a duration alone is just how long a feed took.
    if (!session.hasBreastfeed && session.totalMl <= 0 && session.durationMin > 0) {
      (bucket.unmeasuredFeedEntries ??= []).push({
        sortKey: session.sortKey,
        time: session.time,
        durationMin: session.durationMin,
      });
    }
    if (session.hasBreastfeed && session.totalMl <= 0 && session.durationMin > 0) {
      bucket.breastfeedCount += 1;
      bucket.breastfeedMin += session.durationMin;
      bucket.breastfeedEntries.push({
        sortKey: session.sortKey,
        time: session.time,
        durationMin: session.durationMin,
      });
    }
    if (session.totalMl > 0) {
      bucket.feedEntries.push({
        sortKey: session.sortKey,
        time: session.time,
        ebmMl: session.ebmMl,
        formulaMl: session.formulaMl,
        totalMl: session.totalMl,
        durationMin: session.durationMin,
        ...(session.loggedBy ? { loggedBy: session.loggedBy } : {}),
        recordIds: session.recordIds,
      });
    }
    if (session.durationMin > 0) {
      bucket.totalDurationMin += session.durationMin;
    }

    bucketMap.set(session.dateKey, bucket);
  }

  for (const bucket of bucketMap.values()) {
    bucket.feedEntries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    bucket.breastfeedEntries.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    bucket.avgDurationMin =
      bucket.feedCount > 0 && bucket.totalDurationMin > 0
        ? Math.round(bucket.totalDurationMin / bucket.feedCount)
        : null;
  }

  return bucketMap;
}

export function interpolateQuantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

export function computeBoxPlotStats(values: number[]): BoxPlotStats | null {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  const total = sorted.reduce((sum, v) => sum + v, 0);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    count: sorted.length,
    min: round1(sorted[0]),
    q1: round1(interpolateQuantile(sorted, 0.25)),
    median: round1(interpolateQuantile(sorted, 0.5)),
    q3: round1(interpolateQuantile(sorted, 0.75)),
    max: round1(sorted[sorted.length - 1]),
    mean: round1(total / sorted.length),
    total: round1(total),
  };
}

export function resolveRoutineFocusDate(bucketMap: Map<string, DailyRoutineBucket>, explicitFocus?: string): string {
  if (explicitFocus) return explicitFocus;
  const todayStr = careToday();
  if (bucketMap.has(todayStr)) return todayStr;
  const allDatesDesc = Array.from(bucketMap.keys()).sort((a, b) => b.localeCompare(a));
  return allDatesDesc[0] ?? todayStr;
}

export function buildDailyRoutineSeries(
  records: RoutineRecord[],
  span: DailySpanOption = 7,
  focusDate?: string
): DailyRoutineBucket[] {
  const bucketMap = buildDailyRoutineBucketMap(records);
  const endDateStr = resolveRoutineFocusDate(bucketMap, focusDate);
  const endDate = parseLocalDateYMD(endDateStr);

  let totalDays: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      totalDays = 7;
    } else {
      const startDate = parseLocalDateYMD(allDatesAsc[0]);
      const diff = Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
      totalDays = Math.max(7, Math.min(365, diff));
    }
  } else {
    totalDays = Math.max(1, span);
  }

  const series: DailyRoutineBucket[] = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(endDate);
    d.setDate(d.getDate() - i);
    const key = formatLocalDateYMD(d);
    series.push(bucketMap.get(key) ?? emptyBucket(key));
  }
  return series;
}

export const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function buildWeeklyRoutineBoxPlots(
  records: RoutineRecord[],
  span: WeeklySpanOption = 4,
  focusDate?: string
): RoutinePeriodBoxPlotBucket[] {
  const bucketMap = buildDailyRoutineBucketMap(records);
  const endDateStr = resolveRoutineFocusDate(bucketMap, focusDate);
  const endWeek = startOfWeek(parseLocalDateYMD(endDateStr));

  let weekCount: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      weekCount = 4;
    } else {
      const startWeek = startOfWeek(parseLocalDateYMD(allDatesAsc[0]));
      const diffWeeks = Math.round((endWeek.getTime() - startWeek.getTime()) / (7 * 86_400_000)) + 1;
      weekCount = Math.max(4, Math.min(52, diffWeeks));
    }
  } else {
    weekCount = Math.max(1, span);
  }

  const periods: RoutinePeriodBoxPlotBucket[] = [];

  for (let w = weekCount - 1; w >= 0; w--) {
    const start = new Date(endWeek);
    start.setDate(start.getDate() - w * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);

    const milkDailyValues: number[] = [];
    const diaperDailyValues: number[] = [];
    const feedCounts: number[] = [];
    const wetDailyValues: number[] = [];
    let ebmTotalMl = 0;
    let formulaTotalMl = 0;
    let wetTotal = 0;
    let mixedTotal = 0;
    let dirtyTotal = 0;

    const liveTodayStr = careToday();

    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const d = new Date(start);
      d.setDate(d.getDate() + dayIdx);
      const dayKey = formatLocalDateYMD(d);
      // Exclude live current date (partial day) from weekly daily-total averages & distributions
      if (dayKey === liveTodayStr) continue;
      const bucket = bucketMap.get(dayKey);
      if (!bucket) continue;

      if (bucket.totalMl > 0) {
        milkDailyValues.push(bucket.totalMl);
        ebmTotalMl += bucket.ebmMl;
        formulaTotalMl += bucket.formulaMl;
      }
      if (bucket.feedCount > 0) {
        feedCounts.push(bucket.feedCount);
      }
      if (bucket.totalDiapers > 0) {
        diaperDailyValues.push(bucket.totalDiapers);
        wetTotal += bucket.wetDiapers;
        mixedTotal += bucket.mixedDiapers;
        dirtyTotal += bucket.dirtyDiapers;
        wetDailyValues.push(bucket.wetDiapers + bucket.mixedDiapers);
      }
    }

    const startLabel = `${SHORT_MONTHS[start.getMonth()]} ${start.getDate()}`;
    const endLabel = `${SHORT_MONTHS[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`;
    const key = formatLocalDateYMD(start);

    periods.push({
      key,
      label: startLabel,
      rangeLabel: `${startLabel} – ${endLabel}`,
      daysWithFeeds: milkDailyValues.length,
      daysWithDiapers: diaperDailyValues.length,
      milkStats: computeBoxPlotStats(milkDailyValues),
      diaperStats: computeBoxPlotStats(diaperDailyValues),
      ebmTotalMl,
      formulaTotalMl,
      avgFeedsPerDay:
        feedCounts.length > 0
          ? Math.round((feedCounts.reduce((s, n) => s + n, 0) / feedCounts.length) * 10) / 10
          : null,
      wetTotal,
      mixedTotal,
      dirtyTotal,
      avgWetPerDay:
        wetDailyValues.length > 0
          ? Math.round((wetDailyValues.reduce((s, n) => s + n, 0) / wetDailyValues.length) * 10) / 10
          : null,
    });
  }

  return periods;
}

export function buildMonthlyRoutineBoxPlots(
  records: RoutineRecord[],
  span: MonthlySpanOption = 6,
  focusDate?: string
): RoutinePeriodBoxPlotBucket[] {
  const bucketMap = buildDailyRoutineBucketMap(records);
  const endDateStr = resolveRoutineFocusDate(bucketMap, focusDate);
  const endDate = parseLocalDateYMD(endDateStr);
  const endYear = endDate.getFullYear();
  const endMonth = endDate.getMonth();

  let monthCount: number;
  if (span === 'all') {
    const allDatesAsc = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
    if (allDatesAsc.length === 0) {
      monthCount = 3;
    } else {
      const startDate = parseLocalDateYMD(allDatesAsc[0]);
      const diffMonths =
        (endYear - startDate.getFullYear()) * 12 + (endMonth - startDate.getMonth()) + 1;
      monthCount = Math.max(3, Math.min(24, diffMonths));
    }
  } else {
    monthCount = Math.max(1, span);
  }

  const bucketsByMonth = new Map<string, DailyRoutineBucket[]>();
  for (const [dateKey, bucket] of bucketMap.entries()) {
    const ym = dateKey.slice(0, 7);
    const list = bucketsByMonth.get(ym) ?? [];
    list.push(bucket);
    bucketsByMonth.set(ym, list);
  }

  const startAnchor = new Date(endYear, endMonth - (monthCount - 1), 1, 12, 0, 0, 0);
  const spansMultipleYears = startAnchor.getFullYear() !== endYear;

  const periods: RoutinePeriodBoxPlotBucket[] = [];

  for (let m = monthCount - 1; m >= 0; m--) {
    const monthDate = new Date(endYear, endMonth - m, 1, 12, 0, 0, 0);
    const y = monthDate.getFullYear();
    const mo = monthDate.getMonth();
    const key = `${y}-${String(mo + 1).padStart(2, '0')}`;
    const monthBuckets = bucketsByMonth.get(key) ?? [];

    const milkDailyValues: number[] = [];
    const diaperDailyValues: number[] = [];
    const feedCounts: number[] = [];
    const wetDailyValues: number[] = [];
    let ebmTotalMl = 0;
    let formulaTotalMl = 0;
    let wetTotal = 0;
    let mixedTotal = 0;
    let dirtyTotal = 0;

    const liveTodayStr = careToday();

    for (const bucket of monthBuckets) {
      // Exclude live current date (partial day) from monthly daily-total averages & distributions
      if (bucket.date === liveTodayStr) continue;
      if (bucket.totalMl > 0) {
        milkDailyValues.push(bucket.totalMl);
        ebmTotalMl += bucket.ebmMl;
        formulaTotalMl += bucket.formulaMl;
      }
      if (bucket.feedCount > 0) {
        feedCounts.push(bucket.feedCount);
      }
      if (bucket.totalDiapers > 0) {
        diaperDailyValues.push(bucket.totalDiapers);
        wetTotal += bucket.wetDiapers;
        mixedTotal += bucket.mixedDiapers;
        dirtyTotal += bucket.dirtyDiapers;
        wetDailyValues.push(bucket.wetDiapers + bucket.mixedDiapers);
      }
    }

    const label = spansMultipleYears
      ? `${SHORT_MONTHS[mo]} '${String(y).slice(-2)}`
      : SHORT_MONTHS[mo];

    periods.push({
      key,
      label,
      rangeLabel: `${FULL_MONTHS[mo]} ${y}`,
      daysWithFeeds: milkDailyValues.length,
      daysWithDiapers: diaperDailyValues.length,
      milkStats: computeBoxPlotStats(milkDailyValues),
      diaperStats: computeBoxPlotStats(diaperDailyValues),
      ebmTotalMl,
      formulaTotalMl,
      avgFeedsPerDay:
        feedCounts.length > 0
          ? Math.round((feedCounts.reduce((s, n) => s + n, 0) / feedCounts.length) * 10) / 10
          : null,
      wetTotal,
      mixedTotal,
      dirtyTotal,
      avgWetPerDay:
        wetDailyValues.length > 0
          ? Math.round((wetDailyValues.reduce((s, n) => s + n, 0) / wetDailyValues.length) * 10) / 10
          : null,
    });
  }

  return periods;
}

/** The care day a record counts on (breakpoint to breakpoint, see lib/dayTimes); its saved date is getRoutineRecordDate. */
export function getRoutineCareDay(record: RoutineRecord): string {
  const ms = parseRoutineRecordLocalTimestamp(record);
  return ms === null ? getRoutineRecordDate(record) : careDayOf(ms);
}

export function parseRoutineRecordLocalTimestamp(record: RoutineRecord): number | null {
  const dateStr = getRoutineRecordDate(record);
  const dateParts = dateStr.split('-').map((n) => parseInt(n, 10));
  if (dateParts.length !== 3 || dateParts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [y, m, d] = dateParts;

  let hhmm = normalizeRoutineTimeHHMM(record.time);
  if (!hhmm && record.created_at) {
    const createdDate = new Date(record.created_at);
    if (!Number.isNaN(createdDate.getTime())) {
      hhmm = `${String(createdDate.getHours()).padStart(2, '0')}:${String(
        createdDate.getMinutes()
      ).padStart(2, '0')}`;
    } else {
      hhmm = normalizeRoutineTimeHHMM(record.created_at.slice(11, 16));
    }
  }
  if (!hhmm) return null;

  const [hh, mm] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;

  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}
