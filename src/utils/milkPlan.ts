import { APP_CONFIG } from '../appConfig';
import { FEED_SESSION_MERGE_GAP_MIN, formatDurationHm, type NextFeedRecommendation } from './careInterpreter';

/**
 * Planned feeds on the Milk intake bar with the changes made by hand (tap a projected slice).
 * A changed feed keeps its time and amount. Suggested feeds close to it are replaced by it, and
 * the suggested feeds left share what is still to go, so the day still heads for its total.
 */

/** One change: a planned feed at HH:MM with this many mL (0 = skip a suggested feed there). */
export interface MilkPlanEdit {
  time: string;
  ml: number;
}

export interface PlannedFeedSlot {
  /** When the feed is planned (local ms). */
  atMs: number;
  volumeMl: number;
  /** True when this feed was set by hand. */
  edited: boolean;
}

/** Local ms of HH:MM on a YYYY-MM-DD day, or null when either is not valid. */
export function planTimeMs(dateYmd: string, hhmm: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd);
  const t = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!d || !t) return null;
  const h = Number(t[1]);
  const m = Number(t[2]);
  if (h > 23 || m > 59) return null;
  return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), h, m, 0, 0).getTime();
}

/**
 * Merges the suggested feeds with the hand changes for one day.
 * @param suggested the suggested feeds (times and amounts) before any change
 * @param edits the day's changes; their times are on dateYmd
 * @param totalMl what all planned feeds together should add up to
 * @param opts.replaceWithinMin a suggested feed this close to a change is dropped
 * @param opts.maxPerFeedMl a suggested feed never gets more than this
 * @param opts.roundTo amounts of the suggested feeds are rounded to this (mL)
 */
export function applyMilkPlanEdits(
  suggested: Array<{ atMs: number; volumeMl: number }>,
  edits: MilkPlanEdit[],
  dateYmd: string,
  totalMl: number,
  opts: { replaceWithinMin: number; maxPerFeedMl?: number | null; roundTo?: number }
): PlannedFeedSlot[] {
  const fixed = edits
    .map((e) => ({ atMs: planTimeMs(dateYmd, e.time), ml: Math.max(0, Number(e.ml) || 0) }))
    .filter((e): e is { atMs: number; ml: number } => e.atMs !== null);
  if (fixed.length === 0) {
    return suggested.map((s) => ({ atMs: s.atMs, volumeMl: s.volumeMl, edited: false }));
  }
  const windowMs = Math.max(0, opts.replaceWithinMin) * 60_000;
  const kept = suggested.filter((s) => fixed.every((f) => Math.abs(f.atMs - s.atMs) >= windowMs));
  const fixedMl = fixed.reduce((sum, f) => sum + f.ml, 0);
  const roundTo = opts.roundTo && opts.roundTo > 0 ? opts.roundTo : 1;
  let share = kept.length > 0 ? Math.max(0, totalMl - fixedMl) / kept.length : 0;
  if (opts.maxPerFeedMl && opts.maxPerFeedMl > 0) share = Math.min(share, opts.maxPerFeedMl);
  share = Math.round(share / roundTo) * roundTo;
  const slots: PlannedFeedSlot[] = [
    ...fixed.filter((f) => f.ml > 0).map((f) => ({ atMs: f.atMs, volumeMl: f.ml, edited: true })),
    ...(share > 0 ? kept.map((s) => ({ atMs: s.atMs, volumeMl: share, edited: false })) : []),
  ];
  return slots.sort((a, b) => a.atMs - b.atMs);
}

export interface ProjectedFeedSegment {
  startMl: number;
  endMl: number;
  volumeMl: number;
}

export function computeProjectedFeedPlan(
  currentTotalMl: number,
  targetMl: number | null,
  recommendedFeedMl: number | null,
  /** Most feeds that still fit in the day (null: no limit). */
  maxFeeds: number | null = null,
  /** Largest sensible single feed (mL); a slice never goes above it. */
  maxPerFeedMl: number | null = null
): {
  projectedEndMl: number;
  boundariesMl: number[];
  projectedFeedCount: number;
  segments: ProjectedFeedSegment[];
} {
  if (
    targetMl === null ||
    !Number.isFinite(targetMl) ||
    targetMl <= currentTotalMl + 1 ||
    recommendedFeedMl === null ||
    !Number.isFinite(recommendedFeedMl) ||
    recommendedFeedMl <= 0
  ) {
    return { projectedEndMl: currentTotalMl, boundariesMl: [], projectedFeedCount: 0, segments: [] };
  }

  const step = Math.max(10, recommendedFeedMl);
  const { maxProjectedSlices, projectedRemainderAbsorbRatio } = APP_CONFIG.feeding.nextFeedPrediction;
  const startTotal = Math.max(0, currentTotalMl);
  const remainingMl = targetMl - startTotal;
  // Feeds needed at the suggested amount (a small last remainder is folded into the last feed),
  // limited to the feeds that still fit in the day. Every projected feed gets an equal share,
  // but never more than one large feed: then the day is projected to end below target.
  let count = Math.max(1, Math.ceil(remainingMl / step - (projectedRemainderAbsorbRatio - 1)));
  count = Math.min(count, maxProjectedSlices);
  if (maxFeeds !== null) count = Math.min(count, Math.max(0, Math.floor(maxFeeds)));
  if (count <= 0) {
    return { projectedEndMl: currentTotalMl, boundariesMl: [], projectedFeedCount: 0, segments: [] };
  }
  let perFeed = remainingMl / count;
  if (maxPerFeedMl !== null && maxPerFeedMl > 0) perFeed = Math.min(perFeed, maxPerFeedMl);
  const boundariesMl: number[] = [];
  const segments: ProjectedFeedSegment[] = [];
  let cursor = startTotal;
  for (let i = 0; i < count; i++) {
    const startMl = cursor;
    cursor += perFeed;
    if (i < count - 1) boundariesMl.push(cursor);
    segments.push({ startMl, endMl: cursor, volumeMl: Math.round(perFeed) });
  }

  return { projectedEndMl: cursor, boundariesMl, projectedFeedCount: count, segments };
}


/** Suggested feeds that still fit before midnight of todayYmd, from the next feed on (null: no suggestion). */
export function countFeedsLeftToday(rec: NextFeedRecommendation | null, todayYmd: string): number | null {
  if (!rec) return null;
  const stepMs = Math.max(FEED_SESSION_MERGE_GAP_MIN, rec.subsequentIntervalMin) * 60_000;
  const [y, m, d] = todayYmd.split('-').map((n) => parseInt(n, 10));
  const endMs = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
  let n = 0;
  for (let ts = rec.recommendedTimestampMs; ts < endMs && n < 48; ts += stepMs) n += 1;
  return n;
}

export interface TodayFeedPlan {
  /** Today's remaining planned feeds in time order (changes by hand included). */
  slots: PlannedFeedSlot[];
  /** What the suggestion alone would add up to (the total the slots aim for). */
  goalMl: number;
  /** Changes by hand still ahead: later than an hour after the last feed logged. */
  activeEdits: MilkPlanEdit[];
  /** Planned feeds must come after this time (local ms); null = any time. */
  earliestPlanMs: number | null;
}

/**
 * Today's remaining feeds, shared by the Milk intake bar and the Next feed card so they always
 * match (owner, Dec 19 2026). The first suggested feed is the next feed suggestion (its time and
 * amount); the others share what is left of the day. A change made by hand on the bar overrides
 * the suggestion: it keeps its time and amount, and the suggested feeds near it give way.
 */
export function planTodayFeeds(args: {
  rec: NextFeedRecommendation | null;
  todayYmd: string;
  totalMl: number;
  targetMl: number | null;
  recommendedFeedMl: number | null;
  perFeedMaxMl: number | null;
  /** HH:MM of the feeds logged today (milk and breastfeeds). */
  loggedTimes: string[];
  /** Today's changes by hand. */
  edits: MilkPlanEdit[];
}): TodayFeedPlan {
  let lastLoggedMs: number | null = null;
  for (const t of args.loggedTimes) {
    const ms = t ? planTimeMs(args.todayYmd, t) : null;
    if (ms !== null && (lastLoggedMs === null || ms > lastLoggedMs)) lastLoggedMs = ms;
  }
  const earliestPlanMs = lastLoggedMs !== null ? lastLoggedMs + FEED_SESSION_MERGE_GAP_MIN * 60_000 : null;
  const activeEdits = args.edits.filter((e) => {
    const ms = planTimeMs(args.todayYmd, e.time);
    return ms !== null && (earliestPlanMs === null || ms > earliestPlanMs);
  });
  const rec = args.rec;
  if (!rec) return { slots: [], goalMl: 0, activeEdits, earliestPlanMs };
  const auto = computeProjectedFeedPlan(
    args.totalMl,
    args.targetMl,
    args.recommendedFeedMl,
    countFeedsLeftToday(rec, args.todayYmd),
    args.perFeedMaxMl
  );
  let goalMl = Math.max(0, auto.projectedEndMl - args.totalMl);
  let n = auto.segments.length;
  // The next feed is still today but the day's total is already reached: the bar still shows that
  // one feed, so it matches the Next feed card (owner, Dec 19 2026).
  if (n === 0 && rec.recommendedDate === args.todayYmd) {
    const ml = rec.recommendedMl ?? args.recommendedFeedMl ?? 0;
    if (ml > 0) {
      auto.segments.push({ startMl: args.totalMl, endMl: args.totalMl + ml, volumeMl: ml });
      goalMl = ml;
      n = 1;
    }
  }
  const stepMs = Math.max(FEED_SESSION_MERGE_GAP_MIN, rec.subsequentIntervalMin) * 60_000;
  // The first suggested feed is the next feed suggestion's own amount; the rest share what is left.
  const firstMl =
    n > 0 ? (rec.recommendedMl !== null && rec.recommendedMl > 0 ? rec.recommendedMl : auto.segments[0].volumeMl) : 0;
  let restMl = n > 1 ? Math.max(0, goalMl - firstMl) / (n - 1) : 0;
  if (args.perFeedMaxMl && args.perFeedMaxMl > 0) restMl = Math.min(restMl, args.perFeedMaxMl);
  const suggested = auto.segments.map((_, idx) => ({
    atMs: rec.recommendedTimestampMs + idx * stepMs,
    volumeMl: idx === 0 ? Math.round(firstMl) : Math.round(restMl),
  }));
  const slots = applyMilkPlanEdits(suggested, activeEdits, args.todayYmd, goalMl, {
    replaceWithinMin: APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin,
    maxPerFeedMl: args.perFeedMaxMl,
  });
  return { slots, goalMl, activeEdits, earliestPlanMs };
}

/**
 * The next feed suggestion with today's plan applied: when the first planned feed was set by
 * hand (or the suggested one was skipped), its time and amount replace the suggestion's.
 */
export function applyPlanToNextFeed(
  rec: NextFeedRecommendation | null,
  plan: TodayFeedPlan,
  nowMs: number
): (NextFeedRecommendation & { planned?: boolean }) | null {
  if (!rec) return rec;
  const first = plan.slots[0];
  if (!first) return rec;
  const sameTime = first.atMs === rec.recommendedTimestampMs;
  const sameMl = rec.recommendedMl === null || Math.round(first.volumeMl) === Math.round(rec.recommendedMl);
  if (sameTime && sameMl && !first.edited) return rec;
  const d = new Date(first.atMs);
  const pad = (v: number) => String(v).padStart(2, '0');
  const ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = new Date(nowMs);
  const todayYmd = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  return {
    ...rec,
    recommendedTimestampMs: first.atMs,
    recommendedTime: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    recommendedDate: ymd,
    isToday: ymd === todayYmd,
    isTomorrow: ymd > todayYmd,
    isDue: first.atMs <= nowMs,
    recommendedMl: Math.round(first.volumeMl * 10) / 10,
    // Gap from the last feed to the planned feed, shown like the suggestion's (owner, Dec 19 2026).
    gapFromLastLabel: (() => {
      const lastMs = planTimeMs(rec.lastFeedDate, rec.lastFeedTime);
      if (lastMs === null) return null;
      const gapMin = Math.round((first.atMs - lastMs) / 60_000);
      return gapMin >= 1 && gapMin <= 48 * 60 ? `${formatDurationHm(gapMin)} gap` : null;
    })(),
    planned: first.edited || !sameTime,
  };
}

/** Today's date (YYYY-MM-DD, local time). */
export function getLocalTodayYmd(now: Date = new Date()): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The next day's planned feeds when the next feed suggestion falls on that day (after midnight):
 * the first one is the suggestion itself (its time and amount), usual feeds before it or near it
 * give way, and the rest share what is left of the forecast total. Changes made by hand still
 * override. Used by the forecast bar and the Next feed card, so they match (owner, Dec 19 2026).
 */
export function planNextDayFeeds(
  usual: Array<{ time: string; volumeMl: number }>,
  rec: NextFeedRecommendation | null,
  edits: MilkPlanEdit[],
  dateYmd: string,
  totalMl: number,
  opts: { maxPerFeedMl?: number | null; roundTo?: number }
): PlannedFeedSlot[] {
  const replaceWithinMin = APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin;
  let suggested = usual
    .map((f) => ({ atMs: planTimeMs(dateYmd, f.time), volumeMl: f.volumeMl }))
    .filter((f): f is { atMs: number; volumeMl: number } => f.atMs !== null);
  const recOnDay = rec && rec.recommendedDate === dateYmd && rec.recommendedMl !== null && rec.recommendedMl > 0;
  const recTime = recOnDay ? rec.recommendedTime.slice(0, 5) : null;
  const recMs = recTime ? planTimeMs(dateYmd, recTime) : null;
  const all: MilkPlanEdit[] = [...edits];
  if (rec && recMs !== null && recTime) {
    suggested = suggested.filter((f) => f.atMs >= recMs + replaceWithinMin * 60_000);
    // A change made by hand near the suggested next feed wins over it.
    const userNear = edits.some((e) => {
      const ms = planTimeMs(dateYmd, e.time);
      return ms !== null && Math.abs(ms - recMs) < replaceWithinMin * 60_000;
    });
    if (!userNear) all.push({ time: recTime, ml: rec.recommendedMl as number });
  }
  if (all.length === 0) return suggested.map((f) => ({ ...f, edited: false }));
  const slots = applyMilkPlanEdits(suggested, all, dateYmd, totalMl, {
    replaceWithinMin,
    maxPerFeedMl: opts.maxPerFeedMl,
    roundTo: opts.roundTo,
  });
  // The suggested next feed is not a change made by hand.
  return slots.map((s) =>
    recMs !== null && s.atMs === recMs && !edits.some((e) => planTimeMs(dateYmd, e.time) === recMs)
      ? { ...s, edited: false }
      : s
  );
}

/** Adds one day to YYYY-MM-DD. */
export function nextDayYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  return getLocalTodayYmd(new Date(y, m - 1, d + 1));
}

/**
 * The plan to apply to the Next feed card: today's when the next feed is today, else the next
 * day's (only the next feed and the changes by hand on that day matter for the card).
 */
export function planForNextFeed(args: Parameters<typeof planTodayFeeds>[0] & { nextDayEdits: MilkPlanEdit[] }): TodayFeedPlan {
  const today = planTodayFeeds(args);
  const rec = args.rec;
  if (today.slots.length > 0 || !rec) return today;
  const tomorrow = nextDayYmd(args.todayYmd);
  if (rec.recommendedDate !== tomorrow) return today;
  const slots = planNextDayFeeds([], rec, args.nextDayEdits, tomorrow, rec.recommendedMl ?? 0, {
    maxPerFeedMl: args.perFeedMaxMl,
  });
  return { ...today, slots };
}
