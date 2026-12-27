import { careDayOf, careDayStartMs, careTimeMs, feedMergeGapMin } from '../lib/dayTimes';
import { APP_CONFIG } from '../appConfig';
import { formatDurationHm, type NextFeedRecommendation } from './careInterpreter';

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
  /**
   * True for an extra feed added by hand: it comes on top of the suggested feeds (which move up
   * one number) instead of replacing the one with its number (owner, Dec 23 2026).
   */
  added?: boolean;
}

export interface PlannedFeedSlot {
  /** When the feed is planned (local ms). */
  atMs: number;
  volumeMl: number;
  /** True when this feed was set by hand. */
  edited: boolean;
  /** Which feed of the day it is (1 = the day's first feed), when known. */
  feedNumber?: number;
  /** True for an extra feed added by hand. */
  added?: boolean;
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
    if (prev === null || v - prev > feedMergeGapMin() * 60_000) n += 1;
    prev = v;
  }
  return n;
}

/**
 * Logged times without the treats (small feeds well inside the usual gap, see
 * findTreatFeedStarts): a treat does not use up one of the day's planned feeds (owner, Dec 21 2026).
 */
export function withoutTreatTimes(dateYmd: string, loggedTimes: string[], treatStartMs: number[] | undefined): string[] {
  if (!treatStartMs || treatStartMs.length === 0) return loggedTimes;
  const spanMs = feedMergeGapMin() * 60_000;
  return loggedTimes.filter((t) => {
    const ms = t ? planTimeMs(dateYmd, t) : null;
    if (ms === null) return true;
    return !treatStartMs.some((start) => ms >= start - 60_000 && ms <= start + spanMs);
  });
}

/** Numbers a day's planned feeds in order, after the feeds already logged. */
export function numberPlannedFeeds(slots: PlannedFeedSlot[], loggedCount: number): PlannedFeedSlot[] {
  // Slots already numbered keep their number (a skipped feed keeps its number used up).
  return slots.map((s, i) => (s.feedNumber !== undefined ? s : { ...s, feedNumber: loggedCount + i + 1 }));
}

/**
 * Local ms of HH:MM within a day (YYYY-MM-DD, breakpoint to breakpoint), or null when either is not
 * valid. A time before the daily breakpoint is after midnight, on the next calendar date.
 */
export const planTimeMs = (dateYmd: string, hhmm: string): number | null => careTimeMs(dateYmd, hhmm);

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


/** Suggested feeds that still fit before todayYmd ends (the next daily breakpoint), from the next feed on (null: no suggestion). */
export function countFeedsLeftToday(rec: NextFeedRecommendation | null, todayYmd: string): number | null {
  if (!rec) return null;
  const stepMs = Math.max(feedMergeGapMin(), rec.subsequentIntervalMin) * 60_000;
  const endMs = careDayStartMs(todayYmd, 1);
  let n = 0;
  for (let ts = rec.recommendedTimestampMs; ts < endMs && n < 48; ts += stepMs) n += 1;
  return n;
}

/**
 * Gap between a new day's planned feeds (minutes): mostly 24 hours ÷ feeds a day, the rest the
 * next feed suggestion's learned gap (APP_CONFIG.feeding.milkForecast.newDayCadenceWeight).
 */
export function newDayIntervalMin(rec: NextFeedRecommendation, feedCount: number): number {
  const w = Math.min(1, Math.max(0, APP_CONFIG.feeding.milkForecast.newDayCadenceWeight));
  const cadence = (24 * 60) / Math.max(1, Math.round(feedCount));
  const learned = Math.max(feedMergeGapMin(), rec.subsequentIntervalMin);
  return Math.round((w * cadence + (1 - w) * learned) / 5) * 5;
}

/**
 * A day's feeds from the next feed suggestion on, before the day's first feed is logged: the
 * suggestion first (its time and amount), then the rest of "feeds per day" from the milk formula
 * settings, spaced at the suggestion's interval (closer when they would not fit before the day ends),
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
  const endMs = careDayStartMs(args.dateYmd, 1);
  const fitMs = Math.floor((endMs - args.recMs) / n / 60_000) * 60_000;
  const intervalMs = Math.max(feedMergeGapMin(), args.intervalMin) * 60_000;
  // A fresh day fits all its feeds before the day ends (after the first feed, planTodayFeeds keeps the gap instead).
  const stepMs = Math.max(feedMergeGapMin() * 60_000, Math.min(intervalMs, fitMs));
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

/**
 * Extra feeds for a new day: "feeds per day" is where the plan starts, not a limit (owner, Dec 22
 * 2026). Feeds are added at the usual gap while there are hours left before the day ends. While the
 * feeds would be above the per-feed maximum, or the day would still end a feed short of the target,
 * one more at a time is added and the day is spread evenly (APP_CONFIG.feeding.milkPlanEdits.fitMilk).
 * No feed is added when that would make the feeds smaller than minShareMl.
 */
export function addExtraDayFeeds(args: {
  /** The day's feeds so far, in time order. */
  times: number[];
  dateYmd: string;
  gapMs: number;
  /** The first feed's own amount (mL), when it has one; the other feeds share the rest. */
  firstMl: number | null;
  /** What the day adds up to with this many feeds (mL). */
  goalForCount: (count: number) => number;
  targetMl: number | null;
  minShareMl: number;
  maxPerFeedMl: number | null;
}): number[] {
  const { minGapRatio, lastFeedBeforeDayEndMin } = APP_CONFIG.feeding.milkPlanEdits.fitMilk;
  const { maxProjectedSlices } = APP_CONFIG.feeding.nextFeedPrediction;
  const { gapMs, firstMl, goalForCount, targetMl, minShareMl, maxPerFeedMl } = args;
  let times = [...args.times];
  if (times.length === 0 || !(gapMs > 0)) return times;
  const lastOkMs = careDayStartMs(args.dateYmd, 1) - lastFeedBeforeDayEndMin * 60_000;
  const shareFor = (n: number) =>
    firstMl === null ? goalForCount(n) / n : n > 1 ? Math.max(0, goalForCount(n) - firstMl) / (n - 1) : 0;
  const canAdd = () => times.length < maxProjectedSlices && shareFor(times.length + 1) >= Math.max(1, minShareMl);
  while (canAdd() && times[times.length - 1] + gapMs <= lastOkMs) times.push(times[times.length - 1] + gapMs);
  const isShort = (n: number) =>
    (maxPerFeedMl !== null && maxPerFeedMl > 0 && shareFor(n) > maxPerFeedMl) ||
    (targetMl !== null && targetMl - goalForCount(n) >= Math.max(1, minShareMl));
  while (canAdd() && isShort(times.length)) {
    const n = times.length;
    const fitMs = Math.floor((lastOkMs - times[0]) / n / 60_000) * 60_000;
    if (fitMs < minGapRatio * gapMs || fitMs < feedMergeGapMin() * 60_000) break;
    const stepMs = Math.min(gapMs, fitMs);
    const firstMs = times[0];
    times = Array.from({ length: n + 1 }, (_, i) => firstMs + i * stepMs);
  }
  return times;
}

/** Smallest share (mL) a suggested feed is planned at: part of the usual feed, or the user's minimum. */
function minPlannedShareMl(usualFeedMl: number | null | undefined, minFeedMl: number | null | undefined): number {
  return Math.max((usualFeedMl ?? 0) * APP_CONFIG.feeding.milkPlanEdits.minShareRatio, minFeedMl ?? 0);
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

interface HandFeed {
  atMs: number;
  /** 0 = that feed is skipped: its number and place stay used up. */
  ml: number;
}

/** Where the suggested feeds go around the feeds set by hand, see layoutAroundHandFeeds. */
interface HandLayoutArgs {
  /** The first suggested feed (the next feed suggestion, or the new day's first feed). */
  firstMs: number;
  firstNumber: number;
  /** The usual gap between feeds. */
  gapMs: number;
  /** Feeds set by hand, by feed number. */
  hand: Map<number, HandFeed>;
  /** How many suggested feeds the day has (null: as many as fit at the gap). */
  feedCount: number | null;
  /** With feedCount: more feeds may follow at the gap while there are hours left. */
  allowExtra?: boolean;
  endMs: number;
  /** A feed added early the next day: today's last feeds keep a proper gap from it. */
  nextDayFeedMs?: number | null;
  /** Suggested feeds from this number on are left out. */
  beforeNumber?: number;
}

/**
 * Times of the suggested feeds on a day with a feed added by hand (owner, Dec 27 2026: every
 * projected time adjusts, also when the added feed is the first or last of the day). Feeds after a
 * feed set by hand follow it at the usual gap. Feeds before it are spread evenly up to it; the next
 * feed suggestion itself keeps its time, because it comes from the last feed logged. A feed there
 * is no room for before it is left out.
 */
function layoutAroundHandFeeds(args: HandLayoutArgs): { feeds: Array<{ atMs: number; num: number; isFirst: boolean }>; extra: number } {
  const { minGapRatio, lastFeedBeforeDayEndMin } = APP_CONFIG.feeding.milkPlanEdits.fitMilk;
  const { spreadMinGapRatio } = APP_CONFIG.feeding.milkPlanEdits;
  const { maxProjectedSlices } = APP_CONFIG.feeding.nextFeedPrediction;
  const { firstMs, gapMs, hand, endMs } = args;
  const mergeMs = feedMergeGapMin() * 60_000;
  const toMinute = (ms: number) => Math.floor(ms / 60_000) * 60_000;
  const lastOkMs = endMs - lastFeedBeforeDayEndMin * 60_000;
  const cutNumber = args.beforeNumber ?? Infinity;
  const anchors = [...hand].filter(([, h]) => h.ml > 0).sort((a, b) => a[1].atMs - b[1].atMs);
  const anchorNumbers = new Set(anchors.map(([num]) => num));
  const feeds: Array<{ atMs: number; num: number; isFirst: boolean }> = [];
  let left = args.feedCount ?? Infinity;
  let nextNum = args.firstNumber;
  /** The hand feed before the feeds being placed (null: none yet, they start at firstMs). */
  let prevMs: number | null = null;

  const place = (num: number, atMs: number) => {
    left -= 1;
    if (!hand.has(num) && atMs < endMs) feeds.push({ atMs, num, isFirst: atMs === firstMs && prevMs === null });
  };
  /** Up to `count` feeds spread evenly before untilMs, fewer when they would be too close. */
  const spreadUntil = (untilMs: number, count: number): number[] => {
    const minStepMs = Math.max(mergeMs, spreadMinGapRatio * gapMs);
    if (prevMs === null) {
      if (count < 1 || untilMs - firstMs <= mergeMs) return [];
      const n = Math.max(1, Math.min(count, Math.floor((untilMs - firstMs) / minStepMs)));
      const stepMs = toMinute((untilMs - firstMs) / n);
      return Array.from({ length: n }, (_, i) => firstMs + i * stepMs);
    }
    const fromMs = prevMs;
    const n = Math.max(0, Math.min(count, Math.floor((untilMs - fromMs) / minStepMs) - 1));
    const stepMs = toMinute((untilMs - fromMs) / (n + 1));
    return Array.from({ length: n }, (_, i) => fromMs + (i + 1) * stepMs);
  };

  for (const [seq, h] of anchors) {
    const nums: number[] = [];
    for (let n = nextNum; n < seq && n < cutNumber; n++) if (!anchorNumbers.has(n)) nums.push(n);
    spreadUntil(h.atMs, Math.min(nums.length, left)).forEach((t, i) => place(nums[i], t));
    nextNum = Math.max(nextNum, seq + 1);
    prevMs = h.atMs;
  }

  const placeNext = (atMs: number): boolean => {
    while (anchorNumbers.has(nextNum)) nextNum += 1;
    if (nextNum >= cutNumber || feeds.length >= maxProjectedSlices) return false;
    place(nextNum, atMs);
    nextNum += 1;
    return true;
  };
  const baseMs: number = prevMs ?? firstMs;
  if (args.nextDayFeedMs) {
    const gaps = Math.round((args.nextDayFeedMs - baseMs) / gapMs);
    const count = Math.min(left, prevMs === null ? Math.max(1, gaps) : gaps - 1);
    for (const t of spreadUntil(args.nextDayFeedMs, count)) if (!placeNext(t)) break;
    return { feeds, extra: 0 };
  }
  // After the last hand feed: at the usual gap, a little closer when a set number has to fit.
  let atMs = prevMs === null ? firstMs : prevMs + gapMs;
  let stepMs = gapMs;
  if (args.feedCount !== null && left > 0) {
    const steps = prevMs === null ? left - 1 : left;
    if (steps > 0) stepMs = toMinute(Math.min(gapMs, Math.max(minGapRatio * gapMs, (lastOkMs - baseMs) / steps)));
    if (prevMs !== null) atMs = prevMs + stepMs;
  }
  while (left > 0 && atMs < endMs && placeNext(atMs)) atMs += stepMs;
  let extra = 0;
  while (args.allowExtra && args.feedCount !== null && left <= 0 && atMs <= lastOkMs && placeNext(atMs)) {
    extra += 1;
    atMs += stepMs;
  }
  return { feeds, extra };
}

/**
 * One day's planned feeds, tracked by feed number (owner, Dec 20 2026). Suggested slots are
 * numbered from firstNumber; a change saved for a feed number replaces that feed (its time and
 * amount, or skips it); the suggested feeds after a moved feed move by as much, and stay at
 * least stepMs after the feed before them. The first suggested slot (the next feed suggestion) keeps firstMl; the other
 * suggested feeds share what is left of goalMl. Unless fixedCount, only as many of them are kept
 * as the amount left needs (at about typicalMl each, never under minShareRatio of it), so no
 * tiny leftover feed is planned. Older changes without a feed number replace by time. A feed added
 * by hand takes its number and the suggested feeds from there on move up one; all suggested times
 * then follow the feeds set by hand (layoutAroundHandFeeds).
 */
export function planDayBySequence(args: {
  dateYmd: string;
  firstNumber: number;
  suggestedTimes: number[];
  firstMl: number | null;
  goalMl: number;
  typicalMl: number | null;
  /** Usual feed (mL): no suggested feed is planned below minShareRatio of it. */
  minShareMl?: number | null;
  /** The user's minimum feed size (mL): a hard floor for a suggested feed's share. */
  minFeedMl?: number | null;
  /** How far (mL) one last smallest feed may take the day past goalMl to close a gap. */
  maxOverMl?: number;
  /** Round the shared feeds to this step (mL); the last one takes the remainder. */
  evenStepMl?: number;
  fixedCount: boolean;
  /** With fixedCount: how many of the suggested feeds are extra, dropped first when shares get too small. */
  extraFeeds?: number;
  stepMs: number;
  /** The usual gap between the day's feeds, for the times around a feed added by hand. */
  gapMs: number;
  /** With fixedCount: more feeds may be planned when an added feed leaves hours over. */
  allowExtra?: boolean;
  /** A feed added early the next day, which today's last feeds make room for (local ms). */
  nextDayFeedMs?: number | null;
  edits: MilkPlanEdit[];
  maxPerFeedMl?: number | null;
  roundTo?: number;
}): PlannedFeedSlot[] {
  const { replaceWithinMin } = APP_CONFIG.feeding.milkPlanEdits;
  const endMs = careDayStartMs(args.dateYmd, 1);
  const bySeq = new Map<number, { atMs: number; ml: number }>();
  const added = new Map<number, { atMs: number; ml: number }>();
  const legacy: Array<{ atMs: number; ml: number }> = [];
  for (const e of args.edits) {
    const atMs = planTimeMs(args.dateYmd, e.time);
    if (atMs === null) continue;
    const ml = Math.max(0, Number(e.ml) || 0);
    if (typeof e.seq === 'number' && e.seq > 0) {
      if (e.seq >= args.firstNumber) (e.added ? added : bySeq).set(e.seq, { atMs, ml });
    } else legacy.push({ atMs, ml });
  }
  type Draft = { atMs: number; ml: number; edited: boolean; isFirst: boolean; num?: number; added?: boolean };
  let drafts: Draft[] = [];
  let extraFeeds = args.extraFeeds ?? 0;
  const layoutArgs: HandLayoutArgs | null =
    (added.size > 0 || args.nextDayFeedMs) && args.suggestedTimes.length > 0
      ? {
          firstMs: args.suggestedTimes[0],
          firstNumber: args.firstNumber,
          gapMs: args.gapMs,
          hand: new Map([...bySeq, ...added]),
          feedCount: args.fixedCount ? args.suggestedTimes.length : null,
          allowExtra: args.allowExtra,
          endMs,
          nextDayFeedMs: args.nextDayFeedMs,
        }
      : null;
  let lastMs: number | null = null;
  // A feed moved by hand moves the suggested feeds after it by as much (they follow in sequence).
  let shiftMs = 0;
  let nextNum = args.firstNumber;
  if (layoutArgs) {
    const layout = layoutAroundHandFeeds(layoutArgs);
    drafts = layout.feeds.map((f) => ({ ...f, ml: 0, edited: false }));
    extraFeeds += layout.extra;
  } else args.suggestedTimes.forEach((t, i) => {
    const num = nextNum;
    nextNum += 1;
    const e = bySeq.get(num);
    if (e) {
      bySeq.delete(num);
      if (e.ml > 0) {
        drafts.push({ atMs: e.atMs, ml: e.ml, edited: true, isFirst: false, num });
        shiftMs = e.atMs - t;
        lastMs = e.atMs;
      }
      return;
    }
    const atMs = lastMs !== null ? Math.max(t + shiftMs, lastMs + args.stepMs) : t + shiftMs;
    if (atMs >= endMs) return;
    drafts.push({ atMs, ml: 0, edited: false, isFirst: i === 0, num });
    lastMs = atMs;
  });
  // Changes for feed numbers past the suggested ones.
  for (const [num, e] of bySeq) if (e.ml > 0) drafts.push({ atMs: e.atMs, ml: e.ml, edited: true, isFirst: false, num });
  for (const [num, e] of added)
    if (e.ml > 0) drafts.push({ atMs: e.atMs, ml: e.ml, edited: true, isFirst: false, num, added: true });
  // Older changes without a feed number: suggested feeds near them give way.
  const windowMs = replaceWithinMin * 60_000;
  const mergeMs = feedMergeGapMin() * 60_000;
  const kept = drafts.filter(
    (dr) =>
      dr.edited ||
      (legacy.every((l) => Math.abs(l.atMs - dr.atMs) >= windowMs) &&
        drafts.every((a) => !a.added || Math.abs(a.atMs - dr.atMs) > mergeMs))
  );
  for (const l of legacy) if (l.ml > 0) kept.push({ atMs: l.atMs, ml: l.ml, edited: true, isFirst: false });
  kept.sort((a, b) => a.atMs - b.atMs);

  const roundTo = args.roundTo && args.roundTo > 0 ? args.roundTo : 1;
  const fixedMl = kept.filter((k) => k.edited).reduce((sum, k) => sum + k.ml, 0);
  const firstMl = args.firstMl !== null && args.firstMl > 0 ? args.firstMl : null;
  const first = firstMl !== null ? kept.find((k) => k.isFirst) : undefined;
  if (first) first.ml = firstMl as number;
  const others = kept.filter((k) => !k.edited && k !== first);
  let leftMl = Math.max(0, args.goalMl - fixedMl - (first ? first.ml : 0));
  let count = others.length;
  if (!args.fixedCount && count > 0) {
    let need = count;
    if (args.typicalMl && args.typicalMl > 0) {
      const absorb = APP_CONFIG.feeding.nextFeedPrediction.projectedRemainderAbsorbRatio;
      need = leftMl > 0 ? Math.max(1, Math.ceil(leftMl / args.typicalMl - (absorb - 1))) : 0;
    } else if (leftMl <= 0) need = 0;
    const base = args.minShareMl && args.minShareMl > 0 ? args.minShareMl : args.typicalMl;
    const minShare = minPlannedShareMl(base, args.minFeedMl);
    if (need > 0 && minShare > 0 && leftMl / need < minShare) need = Math.floor(leftMl / minShare);
    // Not quite enough for the smallest feed: plan that feed anyway when it only goes slightly
    // over the target, instead of leaving a gap (owner, Dec 22 2026).
    if (need === 0 && leftMl > 0 && minShare - leftMl <= (args.maxOverMl ?? 0)) {
      need = 1;
      leftMl = minShare;
    }
    count = Math.min(count, need);
  } else if (extraFeeds > 0) {
    const minShare = minPlannedShareMl(args.minShareMl, args.minFeedMl);
    if (minShare > 0) count = Math.min(count, Math.max(count - extraFeeds, Math.floor(leftMl / minShare)));
  }
  const maxMl = args.maxPerFeedMl && args.maxPerFeedMl > 0 ? args.maxPerFeedMl : null;
  let share = count > 0 ? leftMl / count : 0;
  const capped = maxMl !== null && share > maxMl;
  if (maxMl !== null) share = Math.min(share, maxMl);
  share = Math.round(share / roundTo) * roundTo;
  if (share <= 0) count = 0;
  const keepOthers = new Set(others.slice(0, count));
  // Feeds left out for lack of milk: the ones that stay are spread again, so no hole is left.
  if (layoutArgs && count < others.length) {
    const times = new Map(
      layoutAroundHandFeeds({ ...layoutArgs, beforeNumber: others[count].num }).feeds.map((f) => [f.num, f.atMs])
    );
    for (const k of keepOthers) k.atMs = times.get(k.num as number) ?? k.atMs;
  }
  // Easy amounts: with evenStepMl the shared feeds are rounded to that step and the last one takes
  // what is left, so sizes may differ slightly but still add up (owner, Dec 21 2026).
  const step = args.evenStepMl && args.evenStepMl > 0 ? args.evenStepMl : 0;
  const lastOther = count > 1 && step > 0 && !capped ? others[count - 1] : undefined;
  let lastMl = share;
  if (lastOther) {
    share = Math.round(leftMl / count / step) * step;
    lastMl = Math.round(leftMl - share * (count - 1));
    if (maxMl !== null && (lastMl > maxMl || share > maxMl)) {
      // Rounding to the step would pass the maximum: use whole mL, so nothing is left unplanned.
      share = Math.min(maxMl, Math.ceil(leftMl / count));
      lastMl = Math.min(Math.round(maxMl), Math.round(leftMl - share * (count - 1)));
    }
  }
  return kept
    .filter((k) => k.edited || k === first || keepOthers.has(k))
    .map((k) => ({
      atMs: k.atMs,
      volumeMl: k.edited || k === first ? k.ml : k === lastOther ? lastMl : share,
      edited: k.edited,
      ...(k.num !== undefined ? { feedNumber: k.num } : {}),
      ...(k.added ? { added: true } : {}),
    }));
}

/**
 * Today's remaining feeds, shared by the Milk intake bar and the Next feed card so they always
 * match (owner, Dec 19 2026). The first suggested feed is the next feed suggestion (its time and
 * amount); the others share what is left of the day. A change made by hand on the bar overrides
 * the suggestion: it keeps its time and amount, and the suggested feeds near it give way.
 */
export function planTodayFeeds(args: Parameters<typeof planTodayFeedsUnnumbered>[0]): TodayFeedPlan {
  const plan = planTodayFeedsUnnumbered(args);
  const feedTimes = withoutTreatTimes(args.todayYmd, args.loggedTimes, args.rec?.treatStartMs);
  return { ...plan, slots: numberPlannedFeeds(plan.slots, countLoggedFeeds(args.todayYmd, feedTimes)) };
}

function planTodayFeedsUnnumbered(args: {
  rec: NextFeedRecommendation | null;
  todayYmd: string;
  totalMl: number;
  targetMl: number | null;
  recommendedFeedMl: number | null;
  perFeedMaxMl: number | null;
  /** The user's minimum feed size (mL): no suggested feed is planned below it. */
  minFeedMl?: number | null;
  /** HH:MM of the feeds logged today (milk and breastfeeds). */
  loggedTimes: string[];
  /** Today's changes by hand. */
  edits: MilkPlanEdit[];
  /** Tomorrow's changes by hand: a feed added soon after today ends moves today's last feeds. */
  nextDayEdits?: MilkPlanEdit[];
  /** "Feeds per day" from the milk formula settings: the day's plan until its first feed is logged. */
  feedsPerDay?: number | null;
}): TodayFeedPlan {
  let lastLoggedMs: number | null = null;
  for (const t of args.loggedTimes) {
    const ms = t ? planTimeMs(args.todayYmd, t) : null;
    if (ms !== null && (lastLoggedMs === null || ms > lastLoggedMs)) lastLoggedMs = ms;
  }
  const earliestPlanMs = lastLoggedMs !== null ? lastLoggedMs + feedMergeGapMin() * 60_000 : null;
  const feedTimes = withoutTreatTimes(args.todayYmd, args.loggedTimes, args.rec?.treatStartMs);
  const loggedMs = feedTimes
    .map((t) => (t ? planTimeMs(args.todayYmd, t) : null))
    .filter((ms): ms is number => ms !== null);
  const lastFeedMs = loggedMs.length > 0 ? Math.max(...loggedMs) : null;
  const useUpMs = APP_CONFIG.feeding.milkPlanEdits.replaceWithinMin * 60_000;
  const savedSlackMs = feedMergeGapMin() * 60_000;
  const loggedCount = countLoggedFeeds(args.todayYmd, feedTimes);
  const activeEdits = args.edits.filter((e) => {
    const ms = planTimeMs(args.todayYmd, e.time);
    if (ms === null) return false;
    // Changes for a numbered feed: used up once that many feeds are logged; until then they stay
    // unless their time is already past the last feed logged (owner, Dec 20 2026).
    if (typeof e.seq === 'number' && e.seq > 0) {
      // An added feed this close to the last feed logged is that feed.
      if (e.added && earliestPlanMs !== null && ms <= earliestPlanMs) return false;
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
  const endMs = careDayStartMs(args.todayYmd, 1);
  const recMl = rec.recommendedMl !== null && rec.recommendedMl > 0 ? rec.recommendedMl : args.recommendedFeedMl;
  const goalMl = args.targetMl !== null && args.targetMl > 0 ? Math.max(0, args.targetMl - Math.max(0, args.totalMl)) : 0;
  const maxOverMl = (args.targetMl ?? 0) * APP_CONFIG.feeding.milkPlanEdits.maxOverTargetPct;
  const stepMs = Math.max(feedMergeGapMin(), rec.subsequentIntervalMin) * 60_000;
  const recToday = careDayOf(rec.recommendedTimestampMs) === args.todayYmd;
  const perDay = args.feedsPerDay && args.feedsPerDay > 0 ? Math.round(args.feedsPerDay) : 0;
  // No feed logged yet today: the day starts from "feeds per day" in the milk formula settings
  // (owner, Dec 19 2026), with more feeds when hours or milk are left (owner, Dec 22 2026).
  const fromSetting =
    lastFeedMs === null && recToday && !!args.feedsPerDay && args.feedsPerDay > 0 && !!recMl && goalMl > 0;
  const suggestedTimes: number[] = [];
  let extraFeeds = 0;
  let dayGapMs = stepMs;
  const hasAdded = activeEdits.some((e) => e.added);
  const nextDayFeedMs = recToday ? earlyAddedFeedMs(args.nextDayEdits, nextDayYmd(args.todayYmd), endMs, stepMs) : null;
  if (recToday) {
    if (fromSetting) {
      const dayMl = Math.max(goalMl, recMl as number);
      const intervalMin = newDayIntervalMin(rec, args.feedsPerDay as number);
      dayGapMs = intervalMin * 60_000;
      for (const f of spreadDayFeedsFromNextFeed({
        recMs: rec.recommendedTimestampMs,
        recMl: recMl as number,
        dateYmd: args.todayYmd,
        feedCount: args.feedsPerDay as number,
        totalMl: dayMl,
        intervalMin,
      }))
        suggestedTimes.push(f.atMs);
      const withExtra = addExtraDayFeeds({
        times: suggestedTimes,
        dateYmd: args.todayYmd,
        gapMs: intervalMin * 60_000,
        firstMl: recMl as number,
        goalForCount: () => dayMl,
        targetMl: null,
        minShareMl: minPlannedShareMl(args.recommendedFeedMl, args.minFeedMl),
        maxPerFeedMl: args.perFeedMaxMl,
      });
      extraFeeds = withExtra.length - suggestedTimes.length;
      suggestedTimes.splice(0, suggestedTimes.length, ...withExtra);
    } else if (hasAdded || nextDayFeedMs !== null) {
      // The times follow the feeds added by hand (layoutAroundHandFeeds, from planDayBySequence).
      suggestedTimes.push(rec.recommendedTimestampMs);
      if (perDay > 0 && recMl)
        dayGapMs = gapAroundHandFeeds({
          firstMs: rec.recommendedTimestampMs,
          firstNumber: loggedCount + 1,
          edits: activeEdits,
          dateYmd: args.todayYmd,
          nextDayFeedMs,
          gapMs: stepMs,
          minGapMs:
            APP_CONFIG.feeding.milkPlanEdits.fitMilk.minGapRatio * Math.min(stepMs, (24 * 3_600_000) / perDay),
          firstMl: recMl,
          goalMl,
          maxPerFeedMl: args.perFeedMaxMl,
        });
    } else if (perDay > 0 && recMl) {
      // After the first feed: feeds follow the next feed at the suggested gap (which leans on
      // 24 hours ÷ feeds a day), as many as fit before the day ends (owner, Dec 21 2026).
      const { maxProjectedSlices } = APP_CONFIG.feeding.nextFeedPrediction;
      const { minGapRatio, lastFeedBeforeDayEndMin } = APP_CONFIG.feeding.milkPlanEdits.fitMilk;
      // The first planned feed: the next feed, or the change made by hand for that feed number.
      const firstEdit = activeEdits.find((e) => e.seq === loggedCount + 1 && Number(e.ml) > 0);
      const firstEditMs = firstEdit ? planTimeMs(args.todayYmd, firstEdit.time) : null;
      const startMs = firstEditMs ?? rec.recommendedTimestampMs;
      const firstMl = firstEdit ? Number(firstEdit.ml) : recMl;
      // When the milk left would not fit in those feeds (each above the per-feed maximum), one
      // more feed at a time is added and the feeds are spread evenly up to a little before
      // the day ends, never closer than minGapRatio of the gap, so feeds don't get so big.
      let gapMs = stepMs;
      const maxMl = args.perFeedMaxMl && args.perFeedMaxMl > 0 ? args.perFeedMaxMl : null;
      const leftMl = Math.max(0, goalMl - firstMl);
      const lastOkMs = endMs - lastFeedBeforeDayEndMin * 60_000;
      let others = Math.max(0, Math.floor((endMs - 1 - startMs) / stepMs));
      // No feed fits after the next one at the usual gap, but there is still about a small feed
      // to go: that adds a feed too (owner, Dec 22 2026).
      const feedMl = Math.max(1, minPlannedShareMl(args.recommendedFeedMl, args.minFeedMl) - maxOverMl);
      const isShort = () => (others === 0 ? leftMl >= feedMl : maxMl !== null && leftMl / others > maxMl);
      // Measured against 24 hours ÷ feeds a day when the learned gap is longer than that.
      const minGapMs = minGapRatio * Math.min(stepMs, (24 * 3_600_000) / perDay);
      if (startMs < lastOkMs) {
        while (isShort() && others < maxProjectedSlices) {
          let fitMs = Math.floor((lastOkMs - startMs) / (others + 1) / 60_000) * 60_000;
          // A single last feed may come closer to the day's end, at the smallest gap.
          if (others === 0 && fitMs < minGapMs && startMs + minGapMs < endMs) fitMs = Math.ceil(minGapMs / 60_000) * 60_000;
          if (fitMs < minGapMs || fitMs < feedMergeGapMin() * 60_000) break;
          others += 1;
          gapMs = Math.min(stepMs, fitMs);
        }
      }
      // Times past the day's end are offered too, so a feed moved earlier by hand makes room for one
      // more (planDayBySequence drops what stays past the day's end).
      for (let ts = rec.recommendedTimestampMs; ts < endMs + 12 * 3_600_000 && suggestedTimes.length < maxProjectedSlices; ts += gapMs)
        suggestedTimes.push(ts);
    } else {
      const { maxProjectedSlices } = APP_CONFIG.feeding.nextFeedPrediction;
      for (let ts = rec.recommendedTimestampMs; ts < endMs && suggestedTimes.length < maxProjectedSlices; ts += stepMs)
        suggestedTimes.push(ts);
    }
  }
  // The next feed suggestion stays the first planned feed even when the day's total is reached,
  // so the bar matches the Next feed card (owner, Dec 19 2026).
  const slots = planDayBySequence({
    dateYmd: args.todayYmd,
    firstNumber: loggedCount + 1,
    suggestedTimes,
    firstMl: recMl,
    goalMl: fromSetting ? Math.max(goalMl, recMl as number) : goalMl,
    // With feeds per day: as many as fit at the gap (fewer only to avoid tiny feeds); otherwise as
    // many as the amount left needs.
    typicalMl: perDay > 0 ? null : args.recommendedFeedMl,
    minShareMl: args.recommendedFeedMl,
    minFeedMl: args.minFeedMl,
    maxOverMl,
    evenStepMl: APP_CONFIG.feeding.milkPlanEdits.shareStepMl,
    fixedCount: fromSetting,
    extraFeeds,
    stepMs: feedMergeGapMin() * 60_000,
    gapMs: dayGapMs,
    allowExtra: fromSetting,
    nextDayFeedMs,
    edits: activeEdits,
    maxPerFeedMl: args.perFeedMaxMl,
  });
  return { slots, goalMl, activeEdits, earliestPlanMs };
}

/** The first feed added by hand on the next day, when it is too soon after dayEndMs for another feed between. */
function earlyAddedFeedMs(edits: MilkPlanEdit[] | undefined, dateYmd: string, dayEndMs: number, gapMs: number): number | null {
  const times = (edits ?? [])
    .filter((e) => e.added && Number(e.ml) > 0)
    .map((e) => planTimeMs(dateYmd, e.time))
    .filter((ms): ms is number => ms !== null && ms - dayEndMs < APP_CONFIG.feeding.milkPlanEdits.fitMilk.minGapRatio * gapMs);
  return times.length > 0 ? Math.min(...times) : null;
}

/**
 * The gap for today's feeds around the ones added by hand: the usual gap, or a shorter one (never
 * below minGapMs) when the milk left would make the suggested feeds larger than the maximum.
 */
function gapAroundHandFeeds(args: {
  firstMs: number;
  firstNumber: number;
  edits: MilkPlanEdit[];
  dateYmd: string;
  nextDayFeedMs: number | null;
  gapMs: number;
  minGapMs: number;
  firstMl: number;
  goalMl: number;
  maxPerFeedMl: number | null;
}): number {
  const maxMl = args.maxPerFeedMl && args.maxPerFeedMl > 0 ? args.maxPerFeedMl : null;
  if (maxMl === null) return args.gapMs;
  const hand = new Map<number, HandFeed>();
  for (const e of args.edits) {
    const atMs = planTimeMs(args.dateYmd, e.time);
    if (atMs !== null && e.seq) hand.set(e.seq, { atMs, ml: Math.max(0, Number(e.ml) || 0) });
  }
  const handMl = [...hand.values()].reduce((sum, h) => sum + h.ml, 0);
  const endMs = careDayStartMs(args.dateYmd, 1);
  const lastOkMs = endMs - APP_CONFIG.feeding.milkPlanEdits.fitMilk.lastFeedBeforeDayEndMin * 60_000;
  let best = { gapMs: args.gapMs, count: -1 };
  for (let gapMs = args.gapMs; gapMs >= Math.min(args.gapMs, args.minGapMs); gapMs -= 5 * 60_000) {
    const { feeds } = layoutAroundHandFeeds({ ...args, gapMs, hand, feedCount: null, endMs });
    if (gapMs < args.gapMs && feeds.some((f) => f.atMs > lastOkMs)) continue;
    const first = feeds.some((f) => f.isFirst) ? 1 : 0;
    const count = feeds.length - first;
    if (count > best.count) best = { gapMs, count };
    const leftMl = args.goalMl - handMl - first * args.firstMl;
    if (leftMl <= count * maxMl) break;
  }
  return best.gapMs;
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
    // A plan at another time, or set by hand, is one exact time.
    nightRange: sameTime && !first.edited ? rec.nightRange : null,
    isDue: sameTime && !first.edited ? rec.isDue : first.atMs <= nowMs,
    recommendedMl: Math.round(first.volumeMl * 10) / 10,
    // Gap from the last feed to the planned feed, shown like the suggestion's (owner, Dec 19 2026).
    gapFromLastLabel: (() => {
      const lastMs = new Date(`${rec.lastFeedDate}T${(rec.lastFeedTime ?? '').slice(0, 5)}`).getTime();
      if (!Number.isFinite(lastMs)) return null;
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
 * The next day's planned feeds. When the next feed suggestion falls on that day (after the next daily breakpoint),
 * the first one is the suggestion itself (its time and amount), then the rest of "feeds per day"
 * from the milk formula settings share what is left of the forecast total; otherwise the usual
 * feed times. With opts.extra, more feeds than that are planned when there are hours left or the
 * forecast is short of the target (owner, Dec 22 2026). Changes made by hand still override. Used by
 * the forecast bar and the Next feed card, so they match (owner, Dec 19 2026).
 */
export function planNextDayFeeds(
  usual: Array<{ time: string; volumeMl: number }>,
  rec: NextFeedRecommendation | null,
  edits: MilkPlanEdit[],
  dateYmd: string,
  totalMl: number,
  opts: {
    maxPerFeedMl?: number | null;
    roundTo?: number;
    feedsPerDay?: number | null;
    /** Allows more feeds than feeds per day, heading for targetMl. */
    extra?: { targetMl: number | null; usualFeedMl: number | null; minFeedMl?: number | null };
    /**
     * The last feed planned the evening before (local ms): the day's first feed keeps a full gap from
     * it. When the next feed suggestion is on this day, that is a feed set by hand before it, and the
     * suggestion follows it.
     */
    previousFeedMs?: number | null;
  }
): PlannedFeedSlot[] {
  const recOnDay = rec && careDayOf(rec.recommendedTimestampMs) === dateYmd && rec.recommendedMl !== null && rec.recommendedMl > 0;
  const recMs = recOnDay ? planTimeMs(dateYmd, rec.recommendedTime.slice(0, 5)) : null;
  const feedCount = opts.feedsPerDay && opts.feedsPerDay > 0 ? opts.feedsPerDay : Math.max(1, usual.length);
  let times: number[];
  let firstMl: number | null = null;
  let gapMin: number;
  if (rec && recMs !== null) {
    // The next feed first, then the rest of "feeds per day" (milk formula settings).
    gapMin = newDayIntervalMin(rec, feedCount);
    const followsMs = opts.previousFeedMs ? opts.previousFeedMs + gapMin * 60_000 : null;
    if (followsMs === null) firstMl = rec.recommendedMl as number;
    const startMs = followsMs !== null ? Math.max(followsMs, careDayStartMs(dateYmd)) : recMs;
    times = spreadDayFeedsFromNextFeed({ recMs: startMs, recMl: rec.recommendedMl as number, dateYmd, feedCount, totalMl, intervalMin: gapMin }).map(
      (f) => f.atMs
    );
  } else {
    gapMin = (24 * 60) / feedCount;
    times = usual
      .map((f) => planTimeMs(dateYmd, f.time))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    // A late last feed the evening before: the first feed waits a full gap after it, and the rest
    // follow at the new day's gap (owner, Dec 22 2026).
    if (rec && opts.previousFeedMs && times.length > 0) {
      const newDayGapMin = newDayIntervalMin(rec, feedCount);
      const earliestMs = opts.previousFeedMs + newDayGapMin * 60_000;
      if (times[0] < earliestMs) {
        gapMin = newDayGapMin;
        times = spreadDayFeedsFromNextFeed({
          recMs: earliestMs,
          recMl: totalMl / feedCount,
          dateYmd,
          feedCount,
          totalMl,
          intervalMin: gapMin,
        }).map((f) => f.atMs);
      }
    }
  }
  let goalMl = totalMl;
  let extraFeeds = 0;
  if (opts.extra && times.length > 0) {
    const baseCount = times.length;
    const targetMl = opts.extra.targetMl;
    // With an extra feed the day heads for the daily target, so no gap is left.
    const goalForCount = (n: number) => (n > baseCount && targetMl !== null ? Math.max(totalMl, targetMl) : totalMl);
    times = addExtraDayFeeds({
      times,
      dateYmd,
      gapMs: gapMin * 60_000,
      firstMl,
      goalForCount,
      targetMl,
      minShareMl: minPlannedShareMl(opts.extra.usualFeedMl, opts.extra.minFeedMl),
      maxPerFeedMl: opts.maxPerFeedMl ?? null,
    });
    extraFeeds = times.length - baseCount;
    goalMl = goalForCount(times.length);
  }
  return planDayBySequence({
    dateYmd,
    firstNumber: 1,
    suggestedTimes: times,
    firstMl,
    goalMl,
    typicalMl: null,
    minShareMl: opts.extra?.usualFeedMl,
    minFeedMl: opts.extra?.minFeedMl,
    fixedCount: true,
    extraFeeds,
    stepMs: feedMergeGapMin() * 60_000,
    gapMs: gapMin * 60_000,
    allowExtra: !!opts.extra,
    edits,
    maxPerFeedMl: opts.maxPerFeedMl,
    // With extra feeds the last one takes the remainder, so the day adds up to the target.
    ...(extraFeeds > 0 ? { evenStepMl: opts.roundTo } : { roundTo: opts.roundTo }),
  });
}

/** A day's planned feeds as the pop-up for adding a feed needs them. */
export type NumberedSlot = Pick<PlannedFeedSlot, 'atMs' | 'feedNumber'> & { edited?: boolean };

/** Takes an added feed out again: the feeds after it move back one number. */
export function withoutAddedFeed(edits: MilkPlanEdit[], seq: number): MilkPlanEdit[] {
  return edits
    .filter((e) => !(e.added && e.seq === seq))
    .map((e) => (e.seq !== undefined && e.seq > seq ? { ...e, seq: e.seq - 1 } : e));
}

/**
 * Adds an extra feed to a day's changes. It gets the number of the first planned feed after it, and
 * changes saved for that feed and later ones move up one number, so they stay with their feed. A
 * suggested feed it would count as the same feed with goes after it, whichever is first.
 * @param slots the day's planned feeds before the change
 * @param nextNumber the number of the day's next feed (feeds logged + 1), for a day with no plan
 * @param replaceSeq the added feed being moved or resized, if any
 */
export function withAddedFeed(
  edits: MilkPlanEdit[],
  feed: { time: string; ml: number; savedAt?: number },
  dateYmd: string,
  slots: NumberedSlot[],
  nextNumber: number,
  replaceSeq: number | null = null
): MilkPlanEdit[] {
  const atMs = planTimeMs(dateYmd, feed.time);
  if (atMs === null) return edits;
  let base = edits;
  let others = slots.filter((s) => s.feedNumber !== undefined) as Array<{ atMs: number; feedNumber: number; edited?: boolean }>;
  if (replaceSeq !== null) {
    base = withoutAddedFeed(edits, replaceSeq);
    others = others
      .filter((s) => s.feedNumber !== replaceSeq)
      .map((s) => (s.feedNumber > replaceSeq ? { ...s, feedNumber: s.feedNumber - 1 } : s));
  }
  const mergeMs = feedMergeGapMin() * 60_000;
  // An added feed moved later passes the suggested feed it lands on (that one was timed after it).
  const old = replaceSeq !== null ? edits.find((e) => e.added && e.seq === replaceSeq) : undefined;
  const oldMs = old ? planTimeMs(dateYmd, old.time) : null;
  const nearMs = oldMs !== null && atMs > oldMs ? -mergeMs : mergeMs;
  const later = others.filter((s) => (s.edited ? s.atMs > atMs : s.atMs >= atMs - nearMs)).map((s) => s.feedNumber);
  const seq =
    later.length > 0
      ? Math.min(...later)
      : Math.max(nextNumber - 1, ...others.map((s) => s.feedNumber), ...base.map((e) => e.seq ?? 0)) + 1;
  return [
    ...base.map((e) => (e.seq !== undefined && e.seq >= seq ? { ...e, seq: e.seq + 1 } : e)),
    { ...feed, seq, added: true },
  ];
}

/**
 * The feed set by hand that would count as the same feed as one at this time (within the merge gap),
 * if any. Suggested feeds don't count: they move out of the way (owner, Dec 27 2026).
 */
export function plannedFeedNear(atMs: number, slots: NumberedSlot[], exceptNumber?: number): NumberedSlot | null {
  const mergeMs = feedMergeGapMin() * 60_000;
  return (
    slots.find((s) => s.edited && (exceptNumber === undefined || s.feedNumber !== exceptNumber) && Math.abs(s.atMs - atMs) <= mergeMs) ??
    null
  );
}

/**
 * The time the pop-up starts at for a feed added by hand: a usual gap after the day's last feed,
 * or, when that is past the day's end, the middle of the longest gap still ahead.
 * @param startMs planned feeds can start from here (the last feed logged, now, or the day's start)
 */
export function defaultAddedFeedMs(dateYmd: string, startMs: number, slots: NumberedSlot[], gapMin: number): number {
  const endMs = careDayStartMs(dateYmd, 1);
  const stepMs = 5 * 60_000;
  const round = (ms: number) => Math.min(endMs - 60_000, Math.round(ms / stepMs) * stepMs);
  const points = [startMs, ...slots.map((s) => s.atMs).filter((t) => t > startMs).sort((a, b) => a - b)];
  const afterLast = round(points[points.length - 1] + gapMin * 60_000);
  if (points[points.length - 1] + gapMin * 60_000 < endMs - stepMs) return afterLast;
  points.push(endMs);
  let best = 0;
  for (let i = 1; i < points.length - 1; i++) if (points[i + 1] - points[i] > points[best + 1] - points[best]) best = i;
  return round((points[best] + points[best + 1]) / 2);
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
  if (careDayOf(rec.recommendedTimestampMs) !== tomorrow) return today;
  const slots = planNextDayFeeds([], rec, args.nextDayEdits, tomorrow, rec.recommendedMl ?? 0, {
    maxPerFeedMl: args.perFeedMaxMl,
    feedsPerDay: 1,
  });
  return { ...today, slots: numberPlannedFeeds(slots, 0) };
}
