import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../src/appConfig';
import type { MilkStashItem } from '../src/types';
import { isStashUsableAt } from '../src/utils/stashFreshness';

const config = APP_CONFIG.breastfeeding.defaultFreshnessConfig;
const bottle = (over: Partial<MilkStashItem> = {}) =>
  ({
    id: 'b',
    expressedDate: '2026-01-01',
    expressedTime: '08:00',
    initialVolumeMl: 50,
    remainingVolumeMl: 50,
    location: 'fridge',
    status: 'available',
    ...over,
  }) as MilkStashItem;
const at = (date: string, time: string) => new Date(`${date}T${time}`).getTime();

describe('isStashUsableAt', () => {
  it('offers fridge milk for 4 days, and not after', () => {
    expect(isStashUsableAt(bottle(), at('2026-01-05', '07:00'), config)).toBe(true);
    expect(isStashUsableAt(bottle(), at('2026-01-05', '08:01'), config)).toBe(false);
  });

  it('keeps frozen milk far longer', () => {
    expect(isStashUsableAt(bottle({ location: 'freezer' }), at('2026-02-01', '08:00'), config)).toBe(true);
  });

  it('leaves out used, discarded and empty bottles', () => {
    const soon = at('2026-01-01', '09:00');
    expect(isStashUsableAt(bottle({ status: 'used' }), soon, config)).toBe(false);
    expect(isStashUsableAt(bottle({ status: 'discarded' }), soon, config)).toBe(false);
    expect(isStashUsableAt(bottle({ remainingVolumeMl: 0 }), soon, config)).toBe(false);
  });
});
