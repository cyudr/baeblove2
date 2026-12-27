import type { BreastfeedingSession, MilkStashItem } from '../types';
import { roundMl } from './mlAmount';
import { parseLocalDateTimeMs } from './stashFreshness';

/**
 * Which stash bottles a feed's breast milk came from (Dec 27 2026: 8 feeds with expressed milk in a
 * row were logged without picking a bottle, so the stash kept counting milk that had been fed).
 */
export interface StashTake {
  item: MilkStashItem;
  ml: number;
}

/** Pumped and fed fresh this short a time before the feed: the milk never went into the stash. */
const FRESH_HOURS = 4;

/**
 * Bottles for `ml` in the order given (oldest first), or null when the stash does not hold that much:
 * then most of the milk came from elsewhere and nothing is taken by itself.
 */
export function takeFromStash(ml: number, bottles: MilkStashItem[]): StashTake[] | null {
  if (!(ml > 0)) return null;
  const out: StashTake[] = [];
  let left = roundMl(ml);
  for (const item of bottles) {
    if (left <= 0) break;
    if (!(item.remainingVolumeMl > 0)) continue;
    const take = Math.min(left, item.remainingVolumeMl);
    out.push({ item, ml: roundMl(take) });
    left = roundMl(left - take);
  }
  return left > 0 ? null : out;
}

/** True when milk pumped just before this feed was logged as fed fresh. */
export function wasPumpedFresh(sessions: BreastfeedingSession[], feedMs: number): boolean {
  return sessions.some((s) => {
    if (s.sessionType !== 'expression' || s.storageLocation !== 'fed-fresh' || !((s.volumeMl ?? 0) > 0)) return false;
    const at = parseLocalDateTimeMs(s.date, s.time);
    return at !== null && at <= feedMs && feedMs - at <= FRESH_HOURS * 3_600_000;
  });
}

/**
 * What an edited pump session means for the bottle it made: fed fresh means the bottle is gone, a
 * new amount changes a bottle nobody has used. Null: leave the bottle alone.
 */
export function bottleAfterSessionEdit(
  bottle: MilkStashItem | undefined,
  session: Pick<BreastfeedingSession, 'date' | 'time' | 'volumeMl' | 'storageLocation'>
): Partial<MilkStashItem> | null {
  if (!bottle || bottle.status !== 'available' || bottle.remainingVolumeMl !== bottle.initialVolumeMl) return null;
  if (session.storageLocation === 'fed-fresh') {
    return { remainingVolumeMl: 0, status: 'used', usedAt: `${session.date}T${session.time}` };
  }
  const ml = session.volumeMl ?? 0;
  return ml > 0 && ml !== bottle.initialVolumeMl ? { initialVolumeMl: ml, remainingVolumeMl: ml } : null;
}

/** "Takes 2.8 mL from 3 bottles, oldest first". */
export function stashTakeText(take: StashTake[]): string {
  const ml = roundMl(take.reduce((sum, t) => sum + t.ml, 0));
  return `Takes ${ml} mL from ${take.length === 1 ? 'the oldest bottle' : `${take.length} bottles, oldest first`}`;
}
