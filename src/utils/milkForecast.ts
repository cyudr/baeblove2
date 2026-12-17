import { APP_CONFIG } from '../appConfig';
import type { DailyRoutineBucket } from './careInterpreter';

/**
 * Next-day milk intake forecast for the Milk intake card.
 * Uses only logged feeds: the average of the most recent days with milk logged before today.
 * Feed times follow the baby's usual feed times on the averaged days.
 */
export interface MilkForecast {
  date: string;
  totalMl: number;
  ebmMl: number;
  formulaMl: number;
  /** Average bottle (mL) feeds a day over the averaged days. */
  avgBottleFeeds: number;
  /** Days that were averaged, newest first. */
  basisDates: string[];
  /** Bottle feed start times (minutes after midnight) on the averaged days, top-ups merged. */
  usualFeedMinutes: number[];
}

export interface ForecastFeed {
  time: string;
  volumeMl: number;
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, m - 1, d + deltaDays, 12, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function clockToMinutes(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  if (!m) return null;
  const v = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  return v >= 0 && v < 24 * 60 ? v : null;
}

/** Start minute of each bottle feed of the day, top-ups within the merge gap counted once. */
function feedStartMinutes(bucket: DailyRoutineBucket): number[] {
  const gap = APP_CONFIG.feeding.sessionMergeGapMin;
  const times = bucket.feedEntries
    .map((e) => clockToMinutes(e.time))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const starts: number[] = [];
  let prev: number | null = null;
  for (const t of times) {
    if (prev === null || t - prev > gap) starts.push(t);
    prev = t;
  }
  return starts;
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

/** Forecast for the day after `todayYmd`, or null when too few days have milk logged. */
export function computeMilkForecast(
  bucketMap: Map<string, DailyRoutineBucket>,
  todayYmd: string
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
  const totalMl = Math.round(sum((b) => b.totalMl) / n);
  const ebmMl = Math.round(sum((b) => b.ebmMl) / n);
  return {
    date: shiftYmd(todayYmd, 1),
    totalMl,
    ebmMl,
    formulaMl: Math.max(0, totalMl - ebmMl),
    avgBottleFeeds: sum((b) => b.feedEntries.length) / n,
    basisDates: days.map((b) => b.date),
    usualFeedMinutes: days.flatMap((b) => feedStartMinutes(b)),
  };
}

/**
 * Feed plan for the forecast day. The number of feeds is the average number of bottle feeds
 * logged on the averaged days, each with an even share of the forecast total. Times are the
 * baby's usual feed times on those days (see usualFeedTimes). With too few logged times they are
 * spread evenly over the day, anchored on the next feed suggestion's rhythm (its first feed that
 * falls on the forecast day); without a suggestion there are then no times.
 */
export function planForecastFeeds(
  forecast: MilkForecast,
  firstFeedMs: number | null,
  intervalMin: number | null
): { feeds: ForecastFeed[]; feedCount: number; perFeedMl: number } {
  const feedCount = Math.max(1, Math.round(forecast.avgBottleFeeds));
  const perFeedMl = Math.round(forecast.totalMl / feedCount);
  const pad = (n: number) => String(n).padStart(2, '0');
  // Prefer the times the baby usually feeds (night gaps stay long); else spread evenly.
  const usual = usualFeedTimes(forecast.usualFeedMinutes, feedCount);
  if (usual) {
    const feeds = usual
      .filter((m) => m < 24 * 60)
      .map((m) => ({ time: `${pad(Math.floor(m / 60))}:${pad(m % 60)}`, volumeMl: perFeedMl }));
    return { feeds, feedCount, perFeedMl };
  }
  let anchorMin: number | null = null;
  if (firstFeedMs !== null && intervalMin !== null && intervalMin > 0) {
    for (let k = 0, ts = firstFeedMs; k < 500; k++, ts += intervalMin * 60_000) {
      const d = new Date(ts);
      const ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (ymd > forecast.date) break;
      if (ymd === forecast.date) {
        anchorMin = d.getHours() * 60 + d.getMinutes();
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
    feeds.push({ time: `${pad(Math.floor(m / 60))}:${pad(m % 60)}`, volumeMl: perFeedMl });
  }
  return { feeds, feedCount, perFeedMl };
}
