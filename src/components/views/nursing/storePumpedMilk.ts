import type {
  BreastfeedingSession,
  ExpressionMethod,
  MilkContainerType,
  MilkStashItem,
  MilkStashLocation,
} from '../../../types';
import { joinBottle, oldestMilk } from '../../../utils/openBottle';
import { roundMl } from '../../../utils/mlAmount';
import { buildDefaultBatchLabel } from './nursingHelpers';

/** Puts the milk of saved pumps into the stash: poured into `bottle`, or as one new bottle or bag. */
export async function storePumpedMilk({
  sessions,
  bottle,
  location,
  method,
  loggedBy,
  notes,
  addMilkStashItem,
  updateMilkStashItem,
  updateBreastfeedingSession,
}: {
  sessions: BreastfeedingSession[];
  /** The open fridge bottle, or null for a new one. */
  bottle: MilkStashItem | null;
  location: MilkStashLocation;
  method: ExpressionMethod;
  loggedBy: string;
  notes?: string;
  addMilkStashItem: (item: Omit<MilkStashItem, 'id' | 'profileId'>) => Promise<{ item?: MilkStashItem; error?: string }>;
  updateMilkStashItem: (id: string, updates: Partial<MilkStashItem>) => Promise<{ error?: string }>;
  updateBreastfeedingSession: (id: string, updates: Partial<BreastfeedingSession>) => Promise<{ error?: string }>;
}): Promise<{ error?: string }> {
  const milk = sessions.filter((s) => (s.volumeMl ?? 0) > 0);
  const oldest = oldestMilk(milk);
  if (!oldest) return {};
  let stashId: string | undefined;
  if (bottle) {
    const res = await updateMilkStashItem(
      bottle.id,
      joinBottle(bottle, milk.map((s) => ({ date: s.date, time: s.time, ml: s.volumeMl ?? 0 })))
    );
    if (res.error) return res;
    stashId = bottle.id;
  } else {
    const ml = roundMl(milk.reduce((sum, s) => sum + (s.volumeMl ?? 0), 0));
    const containerType: MilkContainerType = location === 'freezer' || location === 'deep-freezer' ? 'storage-bag' : 'bottle';
    const res = await addMilkStashItem({
      expressedDate: oldest.date,
      expressedTime: oldest.time,
      initialVolumeMl: ml,
      remainingVolumeMl: ml,
      containerCount: 1,
      containerType,
      containerLabel: buildDefaultBatchLabel(containerType, oldest.date, oldest.time),
      location,
      status: 'available',
      sourceSessionId: oldest.id,
      sourceMethod: method,
      loggedBy,
      notes,
    });
    if (res.error) return { error: res.error };
    stashId = res.item?.id;
  }
  if (stashId) for (const s of milk) await updateBreastfeedingSession(s.id, { stashItemId: stashId });
  return {};
}
