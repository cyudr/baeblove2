import { describe, expect, it } from 'vitest';
import { comparedWithUsual, usualMilkByNow } from '../src/utils/milkByNow';

const feed = (date: string, time: string, ml: number) => ({ ts: new Date(`${date}T${time}`).getTime(), parts: [0, ml] });
const now = new Date('2026-01-10T19:00').getTime();

describe('usualMilkByNow', () => {
  it('takes the middle day, counting only feeds up to the same time', () => {
    const feeds = [
      feed('2026-01-07', '08:00', 100),
      feed('2026-01-07', '22:00', 900),
      feed('2026-01-08', '08:00', 200),
      feed('2026-01-09', '19:00', 300),
      feed('2026-01-10', '08:00', 5000),
    ];
    expect(usualMilkByNow(feeds, now, '2026-01-10')).toBe(200);
  });

  it('counts a day whose feeds all came later as nothing by now', () => {
    const feeds = [feed('2026-01-07', '22:00', 100), feed('2026-01-08', '21:00', 100), feed('2026-01-09', '08:00', 300)];
    expect(usualMilkByNow(feeds, now, '2026-01-10')).toBe(0);
  });

  it('says nothing with fewer than 3 logged days, or only older ones', () => {
    expect(usualMilkByNow([feed('2026-01-09', '08:00', 100)], now, '2026-01-10')).toBeNull();
    const old = ['2025-12-30', '2025-12-31', '2026-01-01'].map((d) => feed(d, '08:00', 100));
    expect(usualMilkByNow(old, now, '2026-01-10')).toBeNull();
  });

  it('says how today compares', () => {
    expect(comparedWithUsual(607.8, 727)).toBe('today is 119 mL less');
    expect(comparedWithUsual(750, 727)).toBe('today is 23 mL more');
    expect(comparedWithUsual(727, 727)).toBe('the same as today');
  });
});
