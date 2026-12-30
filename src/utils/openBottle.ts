import type { BreastfeedingSession, MilkFreshnessConfig, MilkStashItem } from '../types';
import { roundMl } from './mlAmount';
import { computeStashFreshness, parseLocalDateTimeMs } from './stashFreshness';

/**
 * One fridge bottle (owner, Dec 30 2026): small pumps join the open bottle instead of each making
 * its own. The bottle keeps the date of its oldest milk, so its storage time never gets longer.
 */

/**
 * The fridge bottle new milk can join: a single bottle, never frozen, with more than the "use soon"
 * time left. The one that keeps longest is offered, so fresh milk does not run out early.
 */
export function openFridgeBottle(items: MilkStashItem[], nowMs: number, config: MilkFreshnessConfig): MilkStashItem | null {
  let best: { item: MilkStashItem; expires: number } | null = null;
  for (const item of items) {
    if (item.location !== 'fridge' || item.status !== 'available') continue;
    if (!(item.remainingVolumeMl > 0) || (item.containerCount ?? 1) > 1) continue;
    const f = computeStashFreshness(item, nowMs, config);
    if (f.state !== 'fresh' || f.isThawed) continue;
    if (!best || f.expiresAtMs > best.expires) best = { item, expires: f.expiresAtMs };
  }
  return best?.item ?? null;
}

export interface PumpedMilk {
  date: string;
  time: string;
  ml: number;
}

/** The oldest of some pumps: its date is the date of the bottle they share. */
export function oldestMilk<T extends { date: string; time: string }>(pumps: T[]): T | null {
  return pumps.reduce<T | null>((old, p) => (!old || `${p.date}T${p.time}` < `${old.date}T${old.time}` ? p : old), null);
}

/** Can these pumps join `bottle`, or would older milk leave the bottle past its storage time? */
export function canJoinBottle(bottle: MilkStashItem, pumps: PumpedMilk[], nowMs: number, config: MilkFreshnessConfig): boolean {
  return computeStashFreshness({ ...bottle, ...joinBottle(bottle, pumps) }, nowMs, config).state !== 'expired';
}

/** What changes on the bottle when these pumps are poured in. */
export function joinBottle(bottle: MilkStashItem, pumps: PumpedMilk[]): Partial<MilkStashItem> {
  const ml = pumps.reduce((sum, p) => sum + p.ml, 0);
  const change: Partial<MilkStashItem> = {
    initialVolumeMl: roundMl(bottle.initialVolumeMl + ml),
    remainingVolumeMl: roundMl(bottle.remainingVolumeMl + ml),
  };
  const old = oldestMilk(pumps);
  const oldMs = old ? parseLocalDateTimeMs(old.date, old.time) : null;
  const bottleMs = parseLocalDateTimeMs(bottle.expressedDate, bottle.expressedTime);
  if (old && oldMs !== null && bottleMs !== null && oldMs < bottleMs) {
    change.expressedDate = old.date;
    change.expressedTime = old.time;
  }
  return change;
}

/** The bottle a pump went into: the one it made, or the one it was poured into. */
export function bottleOfSession(session: Pick<BreastfeedingSession, 'id' | 'stashItemId'> | null, items: MilkStashItem[]): MilkStashItem | undefined {
  if (!session) return undefined;
  return items.find((it) => (session.stashItemId && it.id === session.stashItemId) || it.sourceSessionId === session.id);
}

/**
 * An edited pump in a shared bottle changes the bottle only by the difference, so the other pumps'
 * milk stays counted. Null: leave the bottle alone (nothing changed, or milk was already used).
 */
export function sharedBottleAfterEdit(
  bottle: MilkStashItem,
  before: Pick<BreastfeedingSession, 'volumeMl' | 'storageLocation'>,
  after: Pick<BreastfeedingSession, 'volumeMl' | 'storageLocation'>
): Partial<MilkStashItem> | null {
  if (bottle.status !== 'available' || bottle.remainingVolumeMl !== bottle.initialVolumeMl) return null;
  const inBottle = (s: typeof before) => (s.storageLocation === 'fed-fresh' ? 0 : s.volumeMl ?? 0);
  const next = roundMl(bottle.initialVolumeMl + inBottle(after) - inBottle(before));
  return next > 0 && next !== bottle.initialVolumeMl ? { initialVolumeMl: next, remainingVolumeMl: next } : null;
}
