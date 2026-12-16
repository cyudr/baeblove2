import { APP_CONFIG } from '../appConfig';
import type { DailyRoutineBucket } from './careInterpreter';

/**
 * Next-day milk intake forecast for the Milk intake card.
 * Uses only logged feeds: the average of the most recent days with milk logged before today.
 * Feed times continue the next feed suggestion's rhythm into the forecast day.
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
  };
}

/**
 * Feed plan for the forecast day. The number of feeds is the average number of bottle feeds
 * logged on the averaged days, each with an even share of the forecast total. Times are spread
 * evenly over the day, anchored on the next feed suggestion's rhythm (its first feed that falls
 * on the forecast day). Without a suggestion there are no times.
 */
export function planForecastFeeds(
  forecast: MilkForecast,
  firstFeedMs: number | null,
  intervalMin: number | null
): { feeds: ForecastFeed[]; feedCount: number; perFeedMl: number } {
  const feedCount = Math.max(1, Math.round(forecast.avgBottleFeeds));
  const perFeedMl = Math.round(forecast.totalMl / feedCount);
  const pad = (n: number) => String(n).padStart(2, '0');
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
