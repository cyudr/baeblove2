import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../src/appConfig';
import type { MilkStashItem } from '../src/types';
import { canJoinBottle, joinBottle, openFridgeBottle, sharedBottleAfterEdit } from '../src/utils/openBottle';

const config = APP_CONFIG.breastfeeding.defaultFreshnessConfig;
const bottle = (over: Partial<MilkStashItem> = {}) =>
  ({
    id: 'b', expressedDate: '2026-01-03', expressedTime: '08:00', initialVolumeMl: 20, remainingVolumeMl: 20,
    location: 'fridge', status: 'available', ...over,
  }) as MilkStashItem;
const now = new Date('2026-01-04T08:00').getTime();

describe('one fridge bottle', () => {
  it('offers the freshest usable fridge bottle only', () => {
    const old = bottle({ id: 'old', expressedDate: '2026-01-02' });
    expect(openFridgeBottle([old, bottle()], now, config)?.id).toBe('b');
    // Less than a day left, frozen or empty: a new bottle instead.
    expect(openFridgeBottle([bottle({ expressedDate: '2025-12-31', expressedTime: '10:00' })], now, config)).toBeNull();
    expect(openFridgeBottle([bottle({ location: 'freezer' })], now, config)).toBeNull();
    expect(openFridgeBottle([bottle({ remainingVolumeMl: 0 })], now, config)).toBeNull();
  });

  it('adds the milk and keeps the date of the oldest milk', () => {
    expect(joinBottle(bottle(), [{ date: '2026-01-04', time: '07:00', ml: 5.5 }])).toEqual({ initialVolumeMl: 25.5, remainingVolumeMl: 25.5 });
    expect(joinBottle(bottle(), [{ date: '2026-01-02', time: '07:00', ml: 5 }])).toMatchObject({ expressedDate: '2026-01-02', expressedTime: '07:00' });
  });

  it('does not let milk that is too old spoil the bottle', () => {
    expect(canJoinBottle(bottle(), [{ date: '2025-12-20', time: '07:00', ml: 5 }], now, config)).toBe(false);
  });

  it('changes a shared bottle only by the difference of an edited pump', () => {
    const pump = (volumeMl: number, storageLocation: 'fridge' | 'fed-fresh' = 'fridge') => ({ volumeMl, storageLocation });
    expect(sharedBottleAfterEdit(bottle(), pump(5), pump(8))).toEqual({ initialVolumeMl: 23, remainingVolumeMl: 23 });
    expect(sharedBottleAfterEdit(bottle(), pump(5), pump(5, 'fed-fresh'))).toEqual({ initialVolumeMl: 15, remainingVolumeMl: 15 });
    expect(sharedBottleAfterEdit(bottle({ remainingVolumeMl: 10 }), pump(5), pump(8))).toBeNull();
  });
});
