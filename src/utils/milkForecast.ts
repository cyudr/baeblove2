import { careDayOf, toClockMinute, toDayMinute } from '../lib/dayTimes';
import { APP_CONFIG } from '../appConfig';
import { blendFeedAmount, findTreatFeedStarts, type DailyRoutineBucket } from './careInterpreter';

/**
 * Next-day milk intake forecast for the Milk intake card.
 * Built from logged feeds (the average of the most recent days with milk logged before today),
 * leaning toward the daily target and planned as your feeds a day.
 * Feed times follow the baby's usual feed times on the averaged days.
 */
export interface MilkForecast {
  date: string;
  totalMl: number;
  ebmMl: number;
  formulaMl: number;
  /** Average bottle (mL) feeds a day over the averaged days (top-ups merged). */
  avgBottleFeeds: number;
  /** Average logged milk a day over the averaged days, before blending with the target. */
  recentAvgMl: number;
  /** Feeds planned for the forecast day: your feeds a day setting, else the recent average. */
  feedCount: number;
  /** Share of the forecast that blends in the daily target (0 when there is no target). */
  targetShare: number;
  /** 'suggestion': same calculation as the next feed amount; 'average': recent days only. */
  method: 'suggestion' | 'average';
  /** Planned amount per feed (mL). */
  perFeedMl: number;
  /** Days that were averaged, newest first. */
  basisDates: string[];
  /** Bottle feed start times (minutes after the daily breakpoint) on the averaged days, top-ups merged. */
  usualFeedMinutes: number[];
}

export interface ForecastFeed {
  time: string;
  volumeMl: number;
  /** Set by hand on the Milk intake bar (see utils/milkPlan.ts). */
  edited?: boolean;
  /** Which feed of the day it is (1 = first), when known. */
  feedNumber?: number;
  /** An extra feed added by hand. */
  added?: boolean;
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, m - 1, d + deltaDays, 12, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

/** Minutes after the daily breakpoint of a clock time. */
function clockToDayMinutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!m) return null;
  const v = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  return v >= 0 && v < 24 * 60 ? toDayMinute(v) : null;
}

/** Start minute of each bottle feed of the day, top-ups within the merge gap counted once. */
function feedStartMinutes(bucket: DailyRoutineBucket, usualFeedMl: number | null, feedsPerDay: number): number[] {
  const gap = APP_CONFIG.feeding.sessionMergeGapMin;
  const feeds = bucket.feedEntries
    .map((e) => ({ min: clockToDayMinutes(e.time), ml: e.totalMl }))
    .filter((v): v is { min: number; ml: number } => v.min !== null)
    .sort((a, b) => a.min - b.min);
  const sessions: Array<{ startMs: number; totalMl: number }> = [];
  let prev: number | null = null;
  for (const f of feeds) {
    if (prev === null || f.min - prev > gap) sessions.push({ startMs: f.min * 60_000, totalMl: f.ml });
    else sessions[sessions.length - 1].totalMl += f.ml;
    prev = f.min;
  }
  // Treats (small feeds well inside the usual gap) are not usual feed times (owner, Dec 21 2026).
  const treats = findTreatFeedStarts(sessions, usualFeedMl, feedsPerDay);
  return sessions.filter((sn) => !treats.has(sn.startMs)).map((sn) => sn.startMs / 60_000);
}

/**
 * Typical feed times: groups the logged start times into `count` clusters (1-D k-means started
 * at even quantiles) and returns each cluster's average, earliest first. Null when too few times.
 */
export function usualFeedTimes(minutes: number[], count: number): number[] | null {
  const pts = [...minutes].sort((a, b) => a - b);
  if (count < 1 || pts.length < count) return null;
  let centres = Array.from({ length: count }, (_, i) => pts[Math.min(pts.length - 1, Math.floor(((i + 0.5) / count) * pts.length))]);
  for (let iter = 0; iter < 20; iter++) {
    const sums = new Array(count).fill(0);
    const ns = new Array(count).fill(0);
    for (const p of pts) {
      let best = 0;
      for (let k = 1; k < count; k++) if (Math.abs(p - centres[k]) < Math.abs(p - centres[best])) best = k;
      sums[best] += p;
      ns[best] += 1;
    }
    const next = centres.map((c, k) => (ns[k] > 0 ? sums[k] / ns[k] : c));
    if (next.every((c, k) => Math.abs(c - centres[k]) < 0.5)) {
      centres = next;
      break;
    }
    centres = next;
  }
  return centres.map((c) => Math.round(c / 5) * 5).sort((a, b) => a - b);
}

export interface MilkForecastOptions {
  /** Daily target (mL); the forecast leans toward it so a short or long run is not repeated. */
  targetMl?: number | null;
  /** Feeds a day from the milk formula settings; the forecast plans this many feeds. */
  feedsPerDay?: number | null;
  /** Per-feed range (mL); each planned feed stays inside it. */
  perFeedMinMl?: number | null;
  perFeedMaxMl?: number | null;
  /** The usual feed (mL), as the next feed suggestion uses it. */
  usualFeedMl?: number | null;
  /** The next feed suggestion's moving 24 hour pace per feed (mL). */
  rollingPaceMl?: number | null;
  /** Where today is heading (mL): logged plus the feeds that still fit at the suggested amount. */
  projectedTodayMl?: number | null;
  /** Diaper output nudge from the next feed suggestion (0.05 = 5% more). */
  outputBoostPct?: number | null;
}

/**
 * Forecast for the day after `todayYmd`, or null when too few days have milk logged.
 * Total = recent average blended with the daily target (APP_CONFIG.feeding.milkForecast.targetWeight),
 * capped at maxDailyMilkMl; split into your feeds a day, each kept inside the per-feed range.
 */
export function computeMilkForecast(
  bucketMap: Map<string, DailyRoutineBucket>,
  todayYmd: string,
  opts: MilkForecastOptions = {}
): MilkForecast | null {
  const { lookbackDays, daysAveraged, minDaysWithMilk } = APP_CONFIG.feeding.milkForecast;
  const days: DailyRoutineBucket[] = [];
  for (let i = 1; i <= lookbackDays && days.length < daysAveraged; i++) {
    const b = bucketMap.get(shiftYmd(todayYmd, -i));
    if (b && b.totalMl > 0) days.push(b);
  }
  if (days.length < Math.max(1, minDaysWithMilk)) return null;
  const n = days.length;
  const sum = (pick: (b: DailyRoutineBucket) => number) => days.reduce((acc, b) => acc + pick(b), 0);
  const recentAvgMl = sum((b) => b.totalMl) / n;
  const ebmShare = recentAvgMl > 0 ? sum((b) => b.ebmMl) / n / recentAvgMl : 0;
  const usualMlOpt = typeof opts.usualFeedMl === 'number' && opts.usualFeedMl > 0 ? opts.usualFeedMl : null;
  const perDayOpt = typeof opts.feedsPerDay === 'number' && opts.feedsPerDay > 0 ? opts.feedsPerDay : 0;
  const avgBottleFeeds = days.reduce((acc, b) => acc + feedStartMinutes(b, usualMlOpt, perDayOpt).length, 0) / n;
  const hasTarget = typeof opts.targetMl === 'number' && opts.targetMl > 0;
  const targetShare = hasTarget ? APP_CONFIG.feeding.milkForecast.targetWeight : 0;
  let total = (1 - targetShare) * recentAvgMl + targetShare * (hasTarget ? (opts.targetMl as number) : 0);
  total = Math.min(total, APP_CONFIG.feeding.maxDailyMilkMl);
  const feedCount = Math.max(
    1,
    Math.round(typeof opts.feedsPerDay === 'number' && opts.feedsPerDay > 0 ? opts.feedsPerDay : avgBottleFeeds)
  );
  let perFeed: number;
  let method: MilkForecast['method'] = 'average';
  if (hasTarget && typeof opts.usualFeedMl === 'number' && opts.usualFeedMl > 0) {
    // Same calculation as the next feed suggestion, for a fresh day: the usual feed, the target
    // shared over your feeds a day, the moving 24 hour pace, and part of how today is ending.
    perFeed = blendFeedAmount({
      usualMl: opts.usualFeedMl,
      dayPaceMl: (opts.targetMl as number) / feedCount,
      rollingPaceMl: opts.rollingPaceMl ?? null,
      previousDayDiffMl:
        typeof opts.projectedTodayMl === 'number' ? opts.projectedTodayMl - (opts.targetMl as number) : null,
      feedsPerDay: feedCount,
      lastFeedMl: null,
      minMl: opts.perFeedMinMl ?? null,
      maxMl: opts.perFeedMaxMl ?? null,
      outputBoostPct: opts.outputBoostPct ?? null,
    });
    method = 'suggestion';
  } else {
    perFeed = total / feedCount;
    if (typeof opts.perFeedMaxMl === 'number' && opts.perFeedMaxMl > 0) perFeed = Math.min(perFeed, opts.perFeedMaxMl);
    if (typeof opts.perFeedMinMl === 'number' && opts.perFeedMinMl > 0) perFeed = Math.max(perFeed, opts.perFeedMinMl);
    perFeed = Math.round(perFeed / 5) * 5;
  }
  perFeed = Math.min(perFeed, Math.floor(APP_CONFIG.feeding.maxDailyMilkMl / feedCount / 5) * 5);
  const totalMl = perFeed * feedCount;
  const ebmMl = Math.round(totalMl * ebmShare);
  return {
    date: shiftYmd(todayYmd, 1),
    totalMl,
    ebmMl,
    formulaMl: Math.max(0, totalMl - ebmMl),
    avgBottleFeeds,
    recentAvgMl: Math.round(recentAvgMl),
    feedCount,
    targetShare,
    method,
    perFeedMl: perFeed,
    basisDates: days.map((b) => b.date),
    usualFeedMinutes: days.flatMap((b) => feedStartMinutes(b, usualMlOpt, feedCount)),
  };
}

/**
 * Feed plan for the forecast day: forecast.feedCount feeds (your feeds a day setting), each with
 * an even share of the forecast total. Times are the
 * baby's usual feed times on those days (see usualFeedTimes). With too few logged times they are
 * spread evenly over the day, anchored on the next feed suggestion's rhythm (its first feed that
 * falls on the forecast day); without a suggestion there are then no times.
 */
export function planForecastFeeds(
  forecast: MilkForecast,
  firstFeedMs: number | null,
  intervalMin: number | null
): { feeds: ForecastFeed[]; feedCount: number; perFeedMl: number } {
  const feedCount = forecast.feedCount;
  const perFeedMl = forecast.perFeedMl;
  const pad = (n: number) => String(n).padStart(2, '0');
  /** Clock time of a minute after the daily breakpoint. */
  const hhmm = (dayMin: number) => {
    const m = toClockMinute(dayMin);
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  };
  // Prefer the times the baby usually feeds (night gaps stay long); else spread evenly.
  const usual = usualFeedTimes(forecast.usualFeedMinutes, feedCount);
  if (usual) {
    // Lean the usual times toward an even feeds-a-day spacing from the first one (owner, Dec 21 2026).
    const w = Math.min(1, Math.max(0, APP_CONFIG.feeding.milkForecast.newDayCadenceWeight));
    const stepMin = (24 * 60) / feedCount;
    const blended = usual.map((m, i) => Math.round((w * (usual[0] + i * stepMin) + (1 - w) * m) / 5) * 5);
    const feeds = blended
      .filter((m) => m < 24 * 60)
      .map((m) => ({ time: hhmm(m), volumeMl: perFeedMl }));
    return { feeds, feedCount, perFeedMl };
  }
  let anchorMin: number | null = null;
  if (firstFeedMs !== null && intervalMin !== null && intervalMin > 0) {
    for (let k = 0, ts = firstFeedMs; k < 500; k++, ts += intervalMin * 60_000) {
      const d = new Date(ts);
      const ymd = careDayOf(d);
      if (ymd > forecast.date) break;
      if (ymd === forecast.date) {
        anchorMin = toDayMinute(d.getHours() * 60 + d.getMinutes());
        break;
      }
    }
  }
  if (anchorMin === null) return { feeds: [], feedCount, perFeedMl };
  const stepMin = (24 * 60) / feedCount;
  const startMin = anchorMin % stepMin;
  const feeds: ForecastFeed[] = [];
  for (let i = 0; i < feedCount; i++) {
    const m = Math.round(startMin + i * stepMin);
    if (m >= 24 * 60) break;
    feeds.push({ time: hhmm(m), volumeMl: perFeedMl });
  }
  return { feeds, feedCount, perFeedMl };
}
