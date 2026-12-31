import { careDayOf, careDayStartMs, careTimeMs, feedMergeGapMin } from '../lib/dayTimes';
import { APP_CONFIG } from '../appConfig';
import { formatDurationHm, type DailyRoutineBucket, type NextFeedRecommendation } from './careInterpreter';
import { gapAtTimeMin } from './care/nextFeed';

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
  /** True for the next feed suggestion when it was due before this day began (still not logged after midnight). */
  overdueFromDayBefore?: boolean;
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
 * HH:MM of the day's logged feeds that the plan counts: milk and breastfeeds, or milk alone when the
 * setting leaves breastfeeds out (rec.breastfeedsCounted). A bottle given with a breastfeed then has
 * its own time instead of the breastfeed's.
 */
export function loggedFeedTimes(
  bucket: Pick<DailyRoutineBucket, 'feedEntries' | 'breastfeedEntries'> | null | undefined,
  rec: Pick<NextFeedRecommendation, 'breastfeedsCounted'> | null | undefined
): string[] {
  const milk = bucket?.feedEntries ?? [];
  if (rec?.breastfeedsCounted === false) {
    return milk.flatMap((e) => (e.parts ? e.parts.filter((p) => !p.isLatch || p.ml > 0).map((p) => p.time) : [e.time]));
  }
  return [...milk, ...(bucket?.breastfeedEntries ?? [])].map((e) => e.time);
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

/**
 * Local ms of HH:MM within a day (YYYY-MM-DD, breakpoint to breakpoint), or null when either is not
 * valid. A time before the daily breakpoint is after midnight, on the next calendar date.
 */
export const planTimeMs = (dateYmd: string, hhmm: string): number | null => careTimeMs(dateYmd, hhmm);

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
  const endMs = careDayStartMs(todayYmd, 1);
  let n = 0;
  for (let ts = rec.recommendedTimestampMs; ts < endMs && n < 48; ts += usualGapMs(rec, ts)) n += 1;
  return n;
}

/** The usual gap (ms) after a feed at this time: the gap of its own time of day (rec.gapByHour). */
export function usualGapMs(rec: NextFeedRecommendation, atMs: number): number {
  const min = rec.gapByHour?.length === 24 ? gapAtTimeMin(rec.gapByHour, atMs) : rec.subsequentIntervalMin;
  return Math.max(feedMergeGapMin(), min) * 60_000;
}

const toMinute = (ms: number) => Math.floor(ms / 60_000) * 60_000;

/** The next `count` feeds after fromMs, each a usual gap (× scale) after the one before. */
function feedsAfter(fromMs: number, count: number, gapAt: (ms: number) => number, scale = 1): number[] {
  const times: number[] = [];
  let atMs = fromMs;
  for (let i = 0; i < count; i++) {
    atMs += Math.max(feedMergeGapMin() * 60_000, toMinute(gapAt(atMs) * scale));
    times.push(atMs);
  }
  return times;
}

interface HandFeed {
  atMs: number;
  ml: number;
  /** Most suggested feeds that may come before it (a moved feed replaces its own number). */
  maxBefore: number;
}

interface DayTimesArgs {
  /** The first suggested feed: the next feed suggestion, or the new day's first feed. */
  firstMs: number;
  /** The last full feed before it (ms), when known. */
  lastFeedMs: number | null;
  gapAt: (ms: number) => number;
  hand: HandFeed[];
  /** Most suggested feeds in the day. */
  cap: number;
  endMs: number;
}

/**
 * Suggested feeds before the last feed set by hand (owner, Dec 27 2026: every projected time
 * adjusts). Between two fixed feeds there are as many as come closest to the usual gaps, stretched
 * or squeezed to fit. The next feed suggestion keeps its time when there is room after it, else it
 * comes forward, or gives way to the feed set by hand.
 */
function feedsBeforeHand(args: DayTimesArgs): { times: number[]; prevMs: number | null } {
  const { minSqueeze, squeezeBias } = APP_CONFIG.feeding.milkPlanEdits.aroundHand;
  const { firstMs, lastFeedMs, gapAt } = args;
  const times: number[] = [];
  let prevMs: number | null = null;
  for (const hand of args.hand) {
    // The feeds there would be without this one: usual[0..n-1] before it, usual[n] at or after it.
    const usual = prevMs === null ? [firstMs] : feedsAfter(prevMs, 1, gapAt);
    while (usual[usual.length - 1] < hand.atMs) usual.push(...feedsAfter(usual[usual.length - 1], 1, gapAt));
    const fromMs = prevMs ?? lastFeedMs;
    const fit = (n: number, base: number) => (hand.atMs - base) / Math.max(1, usual[n] - base);
    let n = usual.length - 1;
    const most = Math.max(0, Math.min(hand.maxBefore - times.length, args.cap - times.length));
    if (n > most) n = most;
    else if (n > 0) {
      const base = fromMs ?? firstMs;
      const squeeze = fit(n, base);
      const stretch = n > 1 || fromMs !== null ? fit(n - 1, base) : Infinity;
      if (squeeze < minSqueeze || squeeze < squeezeBias / stretch) n -= 1;
    }
    if (n > 0) {
      // The first suggested feed stays where it is unless that leaves too little room after it.
      const keepFirst = prevMs === null && (fromMs === null || fit(n, firstMs) >= minSqueeze);
      const base = keepFirst ? firstMs : (fromMs as number);
      const f = fit(n, base);
      for (let i = 0; i < n; i++) times.push(base + toMinute((usual[i] - base) * f));
    }
    prevMs = hand.atMs;
  }
  return { times, prevMs };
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
  /** Changes by hand still ahead. */
  activeEdits: MilkPlanEdit[];
  /** Planned feeds must come after this time (local ms); null = any time. */
  earliestPlanMs: number | null;
}

/**
 * One day's planned feeds, used for today and tomorrow. Times: the first suggested feed, then each
 * feed a usual gap for its time of day after the one before, around the feeds set by hand. Feeds
 * are added a little closer together (never under fitMilk.minGapRatio of the usual gap) while the
 * suggested feeds would be above the per-feed maximum. Amounts: the first suggested feed keeps
 * firstMl, a feed set by hand its own, and the others share what is left of the day's goal; feeds
 * are left out rather than planned below the smallest share. A fresh day (freshCount) keeps at
 * least that many feeds, and more when hours or milk are left (owner, Dec 22 2026).
 */
function planDay(args: {
  dateYmd: string;
  /** Number of the day's next feed (feeds logged + 1). */
  firstNumber: number;
  /** Null: no suggested feed on this day, only the ones set by hand. */
  firstMs: number | null;
  lastFeedMs: number | null;
  gapAt: (ms: number) => number;
  /** 24 hours ÷ feeds a day (ms): the squeeze limit counts from this when the usual gap is longer. */
  cadenceMs: number | null;
  /** A day with no feed logged yet: how many suggested feeds it starts from. */
  freshCount: number | null;
  /** Times to use as they are for a fresh day without changes by hand. */
  usualTimes?: number[];
  allowExtra: boolean;
  nextDayFeedMs?: number | null;
  edits: MilkPlanEdit[];
  firstMl: number | null;
  /** What the day's planned feeds add up to, for this many suggested feeds. */
  goalFor: (suggestedCount: number) => number;
  /** Without feeds a day: plan only as many feeds of about this size as the milk left needs. */
  typicalMl: number | null;
  usualFeedMl: number | null;
  minFeedMl: number | null;
  /** How far (mL) one last smallest feed may take the day past the goal to close a gap. */
  maxOverMl: number;
  /** How far (mL) the day may end under the goal before feeds are squeezed closer together. */
  maxUnderMl: number;
  maxPerFeedMl: number | null;
  /** Round the shared feeds to this step (mL); with lastTakesRest the last one takes the remainder. */
  roundTo: number;
  lastTakesRest: (suggestedCount: number) => boolean;
}): PlannedFeedSlot[] {
  const { fitMilk } = APP_CONFIG.feeding.milkPlanEdits;
  const { maxProjectedSlices, projectedRemainderAbsorbRatio } = APP_CONFIG.feeding.nextFeedPrediction;
  const endMs = careDayStartMs(args.dateYmd, 1);
  const lastOkMs = endMs - fitMilk.lastFeedBeforeDayEndMin * 60_000;
  const fresh = args.freshCount !== null;
  const { gapAt } = args;

  const hand: Array<HandFeed & { added: boolean }> = [];
  const skippedMs: number[] = [];
  for (const e of [...args.edits].sort((a, b) => a.time.localeCompare(b.time))) {
    const atMs = planTimeMs(args.dateYmd, e.time);
    if (atMs === null) continue;
    const ml = Math.max(0, Number(e.ml) || 0);
    const numbered = !e.added && typeof e.seq === 'number' && e.seq > 0;
    if (ml > 0) hand.push({ atMs, ml, added: e.added === true, maxBefore: numbered ? Math.max(0, (e.seq as number) - args.firstNumber) : Infinity });
    else skippedMs.push(atMs);
  }
  hand.sort((a, b) => a.atMs - b.atMs);
  const handMl = hand.reduce((sum, h) => sum + h.ml, 0);
  const maxMl = args.maxPerFeedMl && args.maxPerFeedMl > 0 ? args.maxPerFeedMl : null;
  const minShareMl = minPlannedShareMl(args.usualFeedMl ?? args.typicalMl, args.minFeedMl);
  const firstMl = args.firstMl !== null && args.firstMl > 0 ? args.firstMl : null;

  /** The first suggested feed keeps firstMl while no feed set by hand comes before it. */
  const keepsFirst = (times: number[]) =>
    firstMl !== null && times.length > 0 && !hand.some((h) => h.atMs < times[0]);
  /** What the suggested feeds other than the first one get each. */
  const shareOf = (times: number[]) => {
    const first = keepsFirst(times) ? 1 : 0;
    const others = times.length - first;
    const leftMl = Math.max(0, args.goalFor(times.length) - handMl - (first ? (firstMl as number) : 0));
    return { first, others, leftMl, each: others > 0 ? leftMl / others : 0 };
  };

  const layout = (cap: number): number[] => {
    if (args.firstMs === null) return [];
    const firstMs = args.firstMs;
    const anchors: HandFeed[] = args.nextDayFeedMs ? [...hand, { atMs: args.nextDayFeedMs, ml: 1, maxBefore: Infinity }] : hand;
    const { times: before, prevMs } = feedsBeforeHand({ firstMs, lastFeedMs: args.lastFeedMs, gapAt, hand: anchors, cap, endMs });
    if (args.nextDayFeedMs) return before.filter((t) => t < endMs);
    let left = cap - before.length;
    if (left <= 0) return before;
    const baseMs = prevMs ?? firstMs;
    /** Feeds after the last fixed one: `count` of them, the usual gaps × scale. */
    const tail = (count: number, scale: number) =>
      prevMs === null ? [firstMs, ...feedsAfter(firstMs, count - 1, gapAt, scale)].slice(0, count) : feedsAfter(prevMs, count, gapAt, scale);
    /** The scale that puts the last of `count` feeds at untilMs. */
    const scaleTo = (count: number, untilMs: number) => {
      const last = tail(count, 1)[count - 1];
      return last > baseMs ? Math.min(1, (untilMs - baseMs) / (last - baseMs)) : 1;
    };
    let after: number[];
    if (fresh) {
      // The moved feeds are part of the day's count, the added ones come on top.
      left = Math.min(left, Math.max(0, (args.freshCount as number) - before.length - hand.filter((h) => !h.added).length));
      if (args.usualTimes && prevMs === null) after = args.usualTimes.slice(0, left);
      else if (left > 0) {
        const scale = prevMs === null ? scaleTo(left, lastOkMs) : Math.max(fitMilk.minGapRatio, scaleTo(left, lastOkMs));
        after = tail(left, scale);
      } else after = [];
      after = after.filter((t) => t < endMs);
      if (args.allowExtra) {
        const canAdd = () => before.length + after.length < Math.min(cap, maxProjectedSlices);
        for (;;) {
          const next = after.length > 0 ? feedsAfter(after[after.length - 1], 1, gapAt)[0] : tail(1, 1)[0];
          if (!canAdd() || next > lastOkMs || shareOf([...before, ...after, next]).each < Math.max(1, minShareMl)) break;
          after.push(next);
        }
      }
    } else {
      after = [];
      let next = tail(1, 1)[0];
      while (next < endMs && after.length < Math.min(left, maxProjectedSlices)) {
        after.push(next);
        next = feedsAfter(next, 1, gapAt)[0];
      }
    }
    // Too much milk for these feeds (or, on a fresh day, a feed short of the target): one more at a time.
    if (cap === Infinity && args.typicalMl === null && (!fresh || args.allowExtra)) {
      for (;;) {
        const now = [...before, ...after];
        const s = shareOf(now);
        const tooMuch = maxMl !== null && (s.each - maxMl) * s.others > args.maxUnderMl;
        const smallestMl = Math.max(1, minShareMl - args.maxOverMl);
        const short = fresh
          ? tooMuch || args.goalFor(now.length + 1) - args.goalFor(now.length) >= Math.max(1, minShareMl)
          : s.others === 0
            ? s.leftMl >= smallestMl
            : tooMuch;
        const count = after.length + 1;
        if (!short || now.length >= maxProjectedSlices || (fresh && shareOf([...now, endMs]).each < Math.max(1, minShareMl))) break;
        const usual = tail(count, 1);
        const steps = prevMs === null ? count - 1 : count;
        const meanGapMs = steps > 0 ? (usual[count - 1] - baseMs) / steps : gapAt(baseMs);
        // Measured against 24 hours ÷ feeds a day when the usual gap is longer than that.
        const minScale = fitMilk.minGapRatio * Math.min(1, args.cadenceMs ? args.cadenceMs / meanGapMs : 1);
        let scale = scaleTo(count, lastOkMs);
        if (scale < minScale) {
          // A single last feed may come closer to the day's end, at the smallest gap.
          if (fresh || s.others > 0 || baseMs >= lastOkMs || baseMs + minScale * meanGapMs >= endMs) break;
          scale = minScale;
        }
        after = tail(count, scale);
      }
    }
    return [...before, ...after];
  };

  /** Feeds skipped by hand leave a hole: the others keep their times. */
  const isSkipped = (times: number[]) => {
    const holes = new Set<number>();
    for (const ms of skippedMs) {
      const near = times.filter((t) => !holes.has(t)).sort((a, b) => Math.abs(a - ms) - Math.abs(b - ms))[0];
      if (near !== undefined && Math.abs(near - ms) < gapAt(ms) / 2) holes.add(near);
    }
    return holes;
  };

  let times = layout(Infinity);
  let holes = isSkipped(times);
  let planned = times.filter((t) => !holes.has(t));
  const s = shareOf(planned);
  // The first suggested feed was skipped: the others share its milk too.
  const first = s.first === 1 && planned[0] === times[0];
  let leftMl = first || s.first === 0 ? s.leftMl : Math.max(0, args.goalFor(planned.length) - handMl);
  const others = first ? planned.length - 1 : planned.length;
  let count = others;
  if (!fresh && count > 0) {
    let need = count;
    if (args.typicalMl && args.typicalMl > 0) {
      need = leftMl > 0 ? Math.max(1, Math.ceil(leftMl / args.typicalMl - (projectedRemainderAbsorbRatio - 1))) : 0;
    } else if (leftMl <= 0) need = 0;
    if (need > 0 && minShareMl > 0 && leftMl / need < minShareMl) need = Math.floor(leftMl / minShareMl);
    // Not quite enough for the smallest feed: plan that feed anyway when it only goes slightly
    // over the target, instead of leaving a gap (owner, Dec 22 2026).
    if (need === 0 && leftMl > 0 && minShareMl - leftMl <= args.maxOverMl) {
      need = 1;
      leftMl = minShareMl;
    }
    count = Math.min(count, need);
  } else if (fresh && minShareMl > 0) {
    // Feeds above feeds a day are only kept while the feeds stay a fair size.
    const base = (args.freshCount as number) - (first ? 1 : 0) - hand.filter((h) => !h.added).length;
    count = Math.min(count, Math.max(base, Math.floor(leftMl / minShareMl)));
  }
  if (count < others) {
    // The feeds that stay are spread again, so no hole is left before a feed set by hand.
    times = layout(count + (first ? 1 : 0) + holes.size);
    holes = isSkipped(times);
    planned = times.filter((t) => !holes.has(t));
  }

  let share = count > 0 ? leftMl / count : 0;
  let lastMl: number | null = null;
  if (maxMl !== null && share > maxMl) share = Math.round(maxMl);
  else if (args.lastTakesRest(planned.length) && count > 1) {
    // Easy amounts: rounded to the step, and the last one takes what is left, so sizes may differ
    // slightly but still add up (owner, Dec 21 2026).
    const exact = share;
    share = Math.round(exact / args.roundTo) * args.roundTo;
    lastMl = Math.round(leftMl - share * (count - 1));
    if (maxMl !== null && (lastMl > maxMl || share > maxMl)) {
      share = Math.min(maxMl, Math.ceil(exact));
      lastMl = Math.min(Math.round(maxMl), Math.round(leftMl - share * (count - 1)));
    }
  } else {
    const step = args.lastTakesRest(planned.length) ? 1 : args.roundTo;
    share = Math.round(share / step) * step;
  }

  const lastTime = planned[planned.length - 1];
  const all: Array<PlannedFeedSlot & { hole?: boolean }> = [
    ...hand.map((h) => ({ atMs: h.atMs, volumeMl: h.ml, edited: true, ...(h.added ? { added: true } : {}) })),
    ...times.map((t) => ({
      atMs: t,
      volumeMl: first && t === times[0] ? (firstMl as number) : lastMl !== null && t === lastTime ? lastMl : share,
      edited: false,
      hole: holes.has(t),
    })),
  ].sort((a, b) => a.atMs - b.atMs);
  // Numbered in time order; a skipped feed keeps its number used up.
  return all
    .map((slot, i) => ({ ...slot, feedNumber: args.firstNumber + i }))
    .filter((slot) => !slot.hole && slot.volumeMl > 0)
    .map(({ hole: _hole, ...slot }) => slot);
}

/**
 * Today's remaining feeds, shared by the Milk intake bar and the Next feed card so they always
 * match (owner, Dec 19 2026). The first suggested feed is the next feed suggestion (its time and
 * amount), then planDay adds the rest of the day around the changes made by hand.
 */
export function planTodayFeeds(args: {
  rec: NextFeedRecommendation | null;
  todayYmd: string;
  totalMl: number;
  targetMl: number | null;
  recommendedFeedMl: number | null;
  perFeedMaxMl: number | null;
  /** The user's minimum feed size (mL): no suggested feed is planned below it. */
  minFeedMl?: number | null;
  /** HH:MM of the feeds logged today (loggedFeedTimes). */
  loggedTimes: string[];
  /** Today's changes by hand. */
  edits: MilkPlanEdit[];
  /** Tomorrow's changes by hand: a feed planned soon after today ends moves today's last feeds. */
  nextDayEdits?: MilkPlanEdit[];
  /** "Feeds per day" from the milk formula settings: the day's plan until its first feed is logged. */
  feedsPerDay?: number | null;
}): TodayFeedPlan {
  const { rec, todayYmd } = args;
  const toMs = (times: string[]) => times.map((t) => (t ? planTimeMs(todayYmd, t) : null)).filter((ms): ms is number => ms !== null);
  const lastLoggedMs = args.loggedTimes.length > 0 ? Math.max(...toMs(args.loggedTimes), 0) || null : null;
  const earliestPlanMs = lastLoggedMs !== null ? lastLoggedMs + feedMergeGapMin() * 60_000 : null;
  const feedTimes = withoutTreatTimes(todayYmd, args.loggedTimes, rec?.treatStartMs);
  const lastFeedMs = Math.max(...toMs(feedTimes), 0) || null;
  const loggedCount = countLoggedFeeds(todayYmd, feedTimes);
  const activeEdits = args.edits.filter((e) => isPlanAhead(e, { rec, dateYmd: todayYmd, earliestPlanMs, lastFeedMs, loggedCount }));
  if (!rec) return { slots: [], goalMl: 0, activeEdits, earliestPlanMs };

  const endMs = careDayStartMs(todayYmd, 1);
  const recMl = rec.recommendedMl !== null && rec.recommendedMl > 0 ? rec.recommendedMl : args.recommendedFeedMl;
  const goalMl = args.targetMl !== null && args.targetMl > 0 ? Math.max(0, args.targetMl - Math.max(0, args.totalMl)) : 0;
  const perDay = args.feedsPerDay && args.feedsPerDay > 0 ? Math.round(args.feedsPerDay) : 0;
  // A feed that was due just before midnight and is still not logged is today's first feed: without
  // it the day had no projected feeds at all until the next feed was logged.
  const recDay = careDayOf(rec.recommendedTimestampMs);
  const overdueFromDayBefore = nextDayYmd(recDay) === todayYmd;
  const firstMs =
    recDay === todayYmd
      ? rec.recommendedTimestampMs
      : overdueFromDayBefore
        ? Math.max(careDayStartMs(todayYmd), earliestPlanMs ?? 0)
        : null;
  // No feed logged yet today: the day starts from "feeds per day" in the milk formula settings
  // (owner, Dec 19 2026), with more feeds when hours or milk are left (owner, Dec 22 2026).
  const fresh = lastFeedMs === null && firstMs !== null && perDay > 0 && !!recMl && goalMl > 0;
  const dayMl = fresh ? Math.max(goalMl, recMl as number) : goalMl;
  const slots = planDay({
    dateYmd: todayYmd,
    firstNumber: loggedCount + 1,
    firstMs,
    lastFeedMs: lastFeedMs ?? recLastFeedMs(rec),
    gapAt: (ms) => usualGapMs(rec, ms),
    cadenceMs: perDay > 0 ? (24 * 3_600_000) / perDay : null,
    freshCount: fresh ? perDay : null,
    allowExtra: fresh,
    nextDayFeedMs: firstMs !== null ? earlyPlannedFeedMs(args.nextDayEdits, nextDayYmd(todayYmd), endMs, usualGapMs(rec, endMs)) : null,
    edits: activeEdits,
    firstMl: recMl,
    goalFor: () => dayMl,
    // With feeds per day: as many as fit at the usual gaps (fewer only to avoid tiny feeds);
    // otherwise as many as the amount left needs.
    typicalMl: perDay > 0 ? null : args.recommendedFeedMl,
    usualFeedMl: args.recommendedFeedMl,
    minFeedMl: args.minFeedMl ?? null,
    maxOverMl: (args.targetMl ?? 0) * APP_CONFIG.feeding.milkPlanEdits.maxOverTargetPct,
    maxUnderMl: (args.targetMl ?? 0) * APP_CONFIG.feeding.milkPlanEdits.maxUnderTargetPct,
    maxPerFeedMl: args.perFeedMaxMl,
    roundTo: APP_CONFIG.feeding.milkPlanEdits.shareStepMl,
    lastTakesRest: () => true,
  });
  if (overdueFromDayBefore) {
    const first = slots.find((s) => !s.edited && s.atMs === firstMs);
    if (first) first.overdueFromDayBefore = true;
  }
  return { slots, goalMl, activeEdits, earliestPlanMs };
}

/** When the feed the suggestion is timed from started (local ms). */
function recLastFeedMs(rec: NextFeedRecommendation): number | null {
  const ms = new Date(`${rec.lastFeedDate}T${(rec.lastFeedTime ?? '').slice(0, 5)}`).getTime();
  return Number.isFinite(ms) && ms < rec.recommendedTimestampMs ? ms : null;
}

/**
 * Whether a change by hand is still ahead. It is used up by a feed logged since it was saved that
 * came shortly before it, or once as many feeds are logged as its number (owner, Dec 20 2026: logged
 * feeds count, not saved plans). An added feed is on top of the others, so it stays while it is
 * still a good gap after the last feed logged.
 */
function isPlanAhead(
  e: MilkPlanEdit,
  day: { rec: NextFeedRecommendation | null; dateYmd: string; earliestPlanMs: number | null; lastFeedMs: number | null; loggedCount: number }
): boolean {
  const ms = planTimeMs(day.dateYmd, e.time);
  if (ms === null) return false;
  if (day.earliestPlanMs !== null && ms <= day.earliestPlanMs) return false;
  if (day.lastFeedMs === null) return true;
  // A log's time is when the feed started, often entered a while later, hence the slack.
  if (e.savedAt !== undefined && e.savedAt > day.lastFeedMs + feedMergeGapMin() * 60_000) return true;
  const { replaceWithinMin, keepAfterGapRatio } = APP_CONFIG.feeding.milkPlanEdits;
  const sinceMs = ms - day.lastFeedMs;
  if (sinceMs < replaceWithinMin * 60_000) return false;
  const numberReached = typeof e.seq === 'number' && e.seq > 0 && e.seq <= day.loggedCount;
  return !numberReached || (e.added === true && day.rec !== null && sinceMs >= keepAfterGapRatio * usualGapMs(day.rec, day.lastFeedMs));
}

/** The first feed set by hand on the next day, when it is too soon after dayEndMs for another feed between. */
function earlyPlannedFeedMs(edits: MilkPlanEdit[] | undefined, dateYmd: string, dayEndMs: number, gapMs: number): number | null {
  const times = (edits ?? [])
    .filter((e) => Number(e.ml) > 0)
    .map((e) => planTimeMs(dateYmd, e.time))
    .filter((ms): ms is number => ms !== null && ms - dayEndMs < APP_CONFIG.feeding.milkPlanEdits.fitMilk.minGapRatio * gapMs);
  return times.length > 0 ? Math.min(...times) : null;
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
  // Overdue since before midnight: the card keeps the time it was due.
  const sameTime = first.atMs === rec.recommendedTimestampMs || first.overdueFromDayBefore === true;
  const sameMl = rec.recommendedMl === null || Math.round(first.volumeMl) === Math.round(rec.recommendedMl);
  if (sameTime && sameMl && !first.edited) return rec;
  if (first.overdueFromDayBefore) return { ...rec, recommendedMl: Math.round(first.volumeMl * 10) / 10 };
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
 * The next day's planned feeds. The first one is the next feed suggestion when that falls on this
 * day, else a usual gap after today's last planned feed (opts.previousFeedMs), else the baby's usual
 * feed times. The rest of "feeds per day" follow at the usual gaps of their time of day and share
 * what is left of the forecast total. With opts.extra, more feeds than that are planned when there
 * are hours left or the forecast is short of the target (owner, Dec 22 2026). Changes made by hand
 * override. Used by the forecast bar and the Next feed card, so they match (owner, Dec 19 2026).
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
    /** The last feed planned the evening before (local ms): this day's first feed follows it. */
    previousFeedMs?: number | null;
  }
): PlannedFeedSlot[] {
  const usualTimes = usual
    .map((f) => planTimeMs(dateYmd, f.time))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const feedCount = Math.max(1, Math.round(opts.feedsPerDay && opts.feedsPerDay > 0 ? opts.feedsPerDay : usual.length));
  const evenGapMs = (24 * 3_600_000) / feedCount;
  const gapAt = (ms: number) => (rec ? usualGapMs(rec, ms) : evenGapMs);
  const previousMs = opts.previousFeedMs ?? null;
  const recOnDay = rec !== null && careDayOf(rec.recommendedTimestampMs) === dateYmd && rec.recommendedMl !== null && rec.recommendedMl > 0;
  const followsPrevious = rec !== null && previousMs !== null;
  const firstMs = followsPrevious
    ? Math.max(previousMs + toMinute(gapAt(previousMs)), careDayStartMs(dateYmd))
    : recOnDay
      ? rec.recommendedTimestampMs
      : (usualTimes[0] ?? null);
  const useUsual = !followsPrevious && !recOnDay;
  const freshCount = useUsual ? usualTimes.length : feedCount;
  const targetMl = opts.extra?.targetMl ?? null;
  const moved = edits.filter((e) => !e.added && Number(e.ml) > 0).length;
  return planDay({
    dateYmd,
    firstNumber: 1,
    firstMs,
    lastFeedMs: previousMs ?? (recOnDay ? recLastFeedMs(rec) : null),
    gapAt,
    cadenceMs: evenGapMs,
    freshCount,
    usualTimes: useUsual ? usualTimes : undefined,
    allowExtra: !!opts.extra,
    edits,
    firstMl: recOnDay && !followsPrevious ? rec.recommendedMl : null,
    // With an extra feed the day heads for the daily target, so no gap is left.
    goalFor: (count) => (targetMl !== null && count + moved > freshCount ? Math.max(totalMl, targetMl) : totalMl),
    typicalMl: null,
    usualFeedMl: opts.extra?.usualFeedMl ?? null,
    minFeedMl: opts.extra?.minFeedMl ?? null,
    maxOverMl: 0,
    maxUnderMl: (targetMl ?? 0) * APP_CONFIG.feeding.milkPlanEdits.maxUnderTargetPct,
    maxPerFeedMl: opts.maxPerFeedMl ?? null,
    roundTo: opts.roundTo ?? 1,
    lastTakesRest: (count) => count + moved > freshCount,
  });
}

/** A day's planned feeds as the pop-up for adding a feed needs them. */
export type NumberedSlot = Pick<PlannedFeedSlot, 'atMs' | 'feedNumber'> & { edited?: boolean };

/** Takes the feed added by hand at this time out again; changes for later feeds move back one number. */
export function withoutAddedFeed(edits: MilkPlanEdit[], time: string): MilkPlanEdit[] {
  const removed = edits.find((e) => e.added && e.time === time);
  if (!removed) return edits;
  const { seq } = removed;
  return edits
    .filter((e) => e !== removed)
    .map((e) => (seq !== undefined && e.seq !== undefined && e.seq > seq ? { ...e, seq: e.seq - 1 } : e));
}

/**
 * Adds an extra feed to a day's changes; the suggested feeds are timed around it when the day is
 * planned. Changes saved for later feeds move up one number, so they stay with their feed.
 * @param slots the day's planned feeds before the change
 * @param nextNumber the number of the day's next feed (feeds logged + 1)
 * @param replaceTime the time of the added feed being moved or resized, if any
 */
export function withAddedFeed(
  edits: MilkPlanEdit[],
  feed: { time: string; ml: number; savedAt?: number },
  dateYmd: string,
  slots: NumberedSlot[],
  nextNumber: number,
  replaceTime: string | null = null
): MilkPlanEdit[] {
  const atMs = planTimeMs(dateYmd, feed.time);
  if (atMs === null) return edits;
  const replacedMs = replaceTime !== null ? planTimeMs(dateYmd, replaceTime) : null;
  const before = slots.filter((s) => s.atMs !== replacedMs && s.atMs < atMs).length;
  const rest = (replaceTime !== null ? withoutAddedFeed(edits, replaceTime) : edits).filter((e) => e.time !== feed.time);
  const isLater = (e: MilkPlanEdit) => (planTimeMs(dateYmd, e.time) ?? 0) > atMs;
  return [
    ...rest.map((e) => (e.seq !== undefined && isLater(e) ? { ...e, seq: e.seq + 1 } : e)),
    { ...feed, seq: nextNumber + before, added: true },
  ];
}

/**
 * The feed set by hand that would count as the same feed as one at this time (within the merge gap),
 * if any. Suggested feeds don't count: they move out of the way (owner, Dec 27 2026).
 */
export function plannedFeedNear(atMs: number, slots: NumberedSlot[], exceptMs?: number | null): NumberedSlot | null {
  const mergeMs = feedMergeGapMin() * 60_000;
  return slots.find((s) => s.edited && s.atMs !== exceptMs && Math.abs(s.atMs - atMs) <= mergeMs) ?? null;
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
  return { ...today, slots };
}
