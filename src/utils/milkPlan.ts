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
  /** When the change was saved (ms). A feed logged before its time, after it was saved, uses it up. */
  savedAt?: number;
  /**
   * Which feed of the day this is (1 = the day's first feed). Once that many feeds are logged
   * that day, the change is used up and the logged feeds count instead (owner, Dec 20 2026).
   * Older changes without it are matched by time.
   */
  seq?: number;
}

export interface PlannedFeedSlot {
  /** When the feed is planned (local ms). */
  atMs: number;
  volumeMl: number;
  /** True when this feed was set by hand. */
  edited: boolean;
  /** Which feed of the day it is (1 = the day's first feed), when known. */
  feedNumber?: number;
}

/** Feeds logged on a day, top-ups within the session merge gap counted once. */
export function countLoggedFeeds(dateYmd: string, loggedTimes: string[]): number {
  const ms = loggedTimes
    .map((t) => (t ? planTimeMs(dateYmd, t) : null))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  let n = 0;
  let prev: number | null = null;
  for (const v of ms) {
    if (prev === null || v - prev > FEED_SESSION_MERGE_GAP_MIN * 60_000) n += 1;
    prev = v;
  }
  return n;
}

/** Numbers a day's planned feeds in order, after the feeds already logged. */
export function numberPlannedFeeds(slots: PlannedFeedSlot[], loggedCount: number): PlannedFeedSlot[] {
  return slots.map((s, i) => ({ ...s, feedNumber: loggedCount + i + 1 }));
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

/**
 * Like applyMilkPlanEdits, but the first suggested feed (the next feed suggestion) keeps its own
 * amount when no change by hand replaces it; the other suggested feeds share what is left.
 */
function applyEditsKeepingFirst(
  suggested: Array<{ atMs: number; volumeMl: number }>,
  edits: MilkPlanEdit[],
  dateYmd: string,
  totalMl: number,
  opts: { replaceWithinMin: number; maxPerFeedMl?: number | null; roundTo?: number }
): PlannedFeedSlot[] {
  const fixed = edits
    .map((e) => ({ atMs: planTimeMs(dateYmd, e.time), ml: Math.max(0, Number(e.ml) || 0) }))
    .filter((e): e is { atMs: number; ml: number } => e.atMs !== null);
  if (fixed.length === 0) return suggested.map((s) => ({ ...s, edited: false }));
  const windowMs = Math.max(0, opts.replaceWithinMin) * 60_000;
  const isKept = (s: { atMs: number }) => fixed.every((f) => Math.abs(f.atMs - s.atMs) >= windowMs);
  const first = suggested[0] && isKept(suggested[0]) ? suggested[0] : null;
  const rest = suggested.slice(1).filter(isKept);
  const fixedMl = fixed.reduce((sum, f) => sum + f.ml, 0);
  const roundTo = opts.roundTo && opts.roundTo > 0 ? opts.roundTo : 1;
  let share = rest.length > 0 ? Math.max(0, totalMl - fixedMl - (first?.volumeMl ?? 0)) / rest.length : 0;
  if (opts.maxPerFeedMl && opts.maxPerFeedMl > 0) share = Math.min(share, opts.maxPerFeedMl);
  share = Math.round(share / roundTo) * roundTo;
  const slots: PlannedFeedSlot[] = [
    ...fixed.filter((f) => f.ml > 0).map((f) => ({ atMs: f.atMs, volumeMl: f.ml, edited: true })),
    ...(first ? [{ ...first, edited: false }] : []),
    ...(share > 0 ? rest.map((s) => ({ atMs: s.atMs, volumeMl: share, edited: false })) : []),
  ];
  return slots.sort((a, b) => a.atMs - b.atMs);
}

/**
 * A day's feeds from the next feed suggestion on, before the day's first feed is logged: the
 * suggestion first (its time and amount), then the rest of "feeds per day" from the milk formula
 * settings, spaced at the suggestion's interval (closer when they would not fit before midnight),
 * sharing what is left of totalMl (owner, Dec 19 2026).
 */
export function spreadDayFeedsFromNextFeed(args: {
  recMs: number;
  recMl: number;
  dateYmd: string;
  feedCount: number;
  totalMl: number;
  intervalMin: number;
  maxPerFeedMl?: number | null;
  roundTo?: number;
}): Array<{ atMs: number; volumeMl: number }> {
  const n = Math.max(1, Math.round(args.feedCount));
  const [y, m, d] = args.dateYmd.split('-').map((v) => parseInt(v, 10));
  const endMs = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
  const fitMs = Math.floor((endMs - args.recMs) / n / 60_000) * 60_000;
  const stepMs = Math.max(
    FEED_SESSION_MERGE_GAP_MIN * 60_000,
    Math.min(Math.max(FEED_SESSION_MERGE_GAP_MIN, args.intervalMin) * 60_000, fitMs)
  );
  const roundTo = args.roundTo && args.roundTo > 0 ? args.roundTo : 1;
  let rest = n > 1 ? Math.max(0, args.totalMl - args.recMl) / (n - 1) : 0;
  if (args.maxPerFeedMl && args.maxPerFeedMl > 0) rest = Math.min(rest, args.maxPerFeedMl);
  rest = Math.round(rest / roundTo) * roundTo;
  const feeds: Array<{ atMs: number; volumeMl: number }> = [];
  for (let i = 0; i < n; i++) {
    const atMs = args.recMs + i * stepMs;
    if (atMs >= endMs) break;
    if (i > 0 && rest <= 0) break;
    feeds.push({ atMs, volumeMl: i === 0 ? args.recMl : rest });
  }
  return feeds;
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
export function planTodayFeeds(args: Parameters<typeof planTodayFeedsUnnumbered>[0]): TodayFeedPlan {
  const plan = planTodayFeedsUnnumbered(args);
  return { ...plan, slots: numberPlannedFeeds(plan.slots, countLoggedFeeds(args.todayYmd, args.loggedTimes)) };
}

function planTodayFeedsUnnumbered(args: {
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
  /** "Feeds per day" from the milk formula settings: the day's plan until its first feed is logged. */
  feedsPerDay?: number | null;
}): TodayFeedPlan {
  let lastLoggedMs: number | null = null;
  for (const t of args.loggedTimes) {
    const ms = t ? planTimeMs(args.todayYmd, t) : null;
    if (ms !== null && (lastLoggedMs === null || ms > lastLoggedMs)) lastLoggedMs = ms;
  }
  const earliestPlanMs = lastLoggedMs !== null ? lastLoggedMs + FEED_SESSION_MERGE_GAP_MIN * 60_000 : null;
  const loggedMs = args.loggedTimes
    .map((t) => (t ? planTimeMs(args.todayYmd, t) : null))
    .filter((ms): ms is number => ms !== null);
  const useUpMs = APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin * 60_000;
  const savedSlackMs = FEED_SESSION_MERGE_GAP_MIN * 60_000;
  const loggedCount = countLoggedFeeds(args.todayYmd, args.loggedTimes);
  const activeEdits = args.edits.filter((e) => {
    const ms = planTimeMs(args.todayYmd, e.time);
    if (ms === null) return false;
    // Changes for a numbered feed: used up once that many feeds are logged; until then they stay
    // unless their time is already past the last feed logged (owner, Dec 20 2026).
    if (typeof e.seq === 'number' && e.seq > 0) {
      return e.seq > loggedCount && (lastLoggedMs === null || ms > lastLoggedMs);
    }
    if (earliestPlanMs !== null && ms <= earliestPlanMs) return false;
    // A feed logged a little before a planned feed (after the plan was saved) is that feed: the
    // plan is used up and the suggestion takes over again from the logged feed (owner, Dec 20 2026).
    // A log's time is when the feed started, often entered a while later, hence the slack.
    const usedUp = loggedMs.some(
      (l) => l <= ms && ms - l < useUpMs && (e.savedAt === undefined || e.savedAt <= l + savedSlackMs)
    );
    return !usedUp;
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
  const replaceWithinMin = APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin;
  // No feed logged yet today: the day follows "feeds per day" from the milk formula settings,
  // and adjusts only once the day's first feed is logged (owner, Dec 19 2026).
  const recMl = rec.recommendedMl ?? args.recommendedFeedMl ?? 0;
  if (
    lastLoggedMs === null &&
    rec.recommendedDate === args.todayYmd &&
    args.feedsPerDay && args.feedsPerDay > 0 &&
    recMl > 0 &&
    args.targetMl !== null && args.targetMl > 0
  ) {
    const dayGoal = Math.max(recMl, args.targetMl - Math.max(0, args.totalMl));
    const suggested = spreadDayFeedsFromNextFeed({
      recMs: rec.recommendedTimestampMs,
      recMl,
      dateYmd: args.todayYmd,
      feedCount: args.feedsPerDay,
      totalMl: dayGoal,
      intervalMin: rec.subsequentIntervalMin,
      maxPerFeedMl: args.perFeedMaxMl,
    });
    const slots = applyEditsKeepingFirst(suggested, activeEdits, args.todayYmd, dayGoal, {
      replaceWithinMin,
      maxPerFeedMl: args.perFeedMaxMl,
    });
    return { slots, goalMl: dayGoal, activeEdits, earliestPlanMs };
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
    replaceWithinMin,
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
 * The next day's planned feeds. When the next feed suggestion falls on that day (after midnight),
 * the first one is the suggestion itself (its time and amount), then the rest of "feeds per day"
 * from the milk formula settings share what is left of the forecast total; otherwise the usual
 * feed times. Changes made by hand still override. Used by the forecast bar and the Next feed card, so they match (owner, Dec 19 2026).
 */
export function planNextDayFeeds(
  usual: Array<{ time: string; volumeMl: number }>,
  rec: NextFeedRecommendation | null,
  edits: MilkPlanEdit[],
  dateYmd: string,
  totalMl: number,
  opts: { maxPerFeedMl?: number | null; roundTo?: number; feedsPerDay?: number | null }
): PlannedFeedSlot[] {
  const replaceWithinMin = APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin;
  const recOnDay = rec && rec.recommendedDate === dateYmd && rec.recommendedMl !== null && rec.recommendedMl > 0;
  const recMs = recOnDay ? planTimeMs(dateYmd, rec.recommendedTime.slice(0, 5)) : null;
  if (rec && recMs !== null) {
    // The next feed first, then the rest of "feeds per day" (milk formula settings): the day
    // keeps that many feeds until its first feed is logged (owner, Dec 19 2026).
    const feedCount = opts.feedsPerDay && opts.feedsPerDay > 0 ? opts.feedsPerDay : Math.max(1, usual.length);
    const suggested = spreadDayFeedsFromNextFeed({
      recMs,
      recMl: rec.recommendedMl as number,
      dateYmd,
      feedCount,
      totalMl,
      intervalMin: rec.subsequentIntervalMin,
      maxPerFeedMl: opts.maxPerFeedMl,
      roundTo: opts.roundTo,
    });
    return applyEditsKeepingFirst(suggested, edits, dateYmd, totalMl, {
      replaceWithinMin,
      maxPerFeedMl: opts.maxPerFeedMl,
      roundTo: opts.roundTo,
    });
  }
  const suggested = usual
    .map((f) => ({ atMs: planTimeMs(dateYmd, f.time), volumeMl: f.volumeMl }))
    .filter((f): f is { atMs: number; volumeMl: number } => f.atMs !== null);
  return applyMilkPlanEdits(suggested, edits, dateYmd, totalMl, {
    replaceWithinMin,
    maxPerFeedMl: opts.maxPerFeedMl,
    roundTo: opts.roundTo,
  });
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
    feedsPerDay: 1,
  });
  return { ...today, slots: numberPlannedFeeds(slots, 0) };
}
