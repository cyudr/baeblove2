import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/appConfig', () => ({ APP_CONFIG: { storage: { historyWindow: { enabled: true, days: 90 } } } }));

import { chartRangeStart, daysBefore, initialHistoryFrom, isHistoryCovered } from '../src/lib/historyWindow';

describe('recent-history window', () => {
  it('starts on the first of the month, 90 to about 120 days back', () => {
    expect(initialHistoryFrom(new Date(2026, 11, 17))).toBe('2026-09-01');
    expect(initialHistoryFrom(new Date(2026, 11, 1))).toBe('2026-09-01');
    expect(initialHistoryFrom(new Date(2027, 0, 1))).toBe('2026-10-01');
    expect(initialHistoryFrom(new Date(2027, 2, 31))).toBe('2026-12-01');
  });

  it('knows when a day is already loaded', () => {
    expect(isHistoryCovered(null, 'all')).toBe(true);
    expect(isHistoryCovered('2026-09-01', null)).toBe(true);
    expect(isHistoryCovered('2026-09-01', '2026-09-01')).toBe(true);
    expect(isHistoryCovered('2026-09-01', '2026-08-31')).toBe(false);
    expect(isHistoryCovered('2026-09-01', 'all')).toBe(false);
  });

  it('works out where a chart range starts', () => {
    expect(daysBefore(8, '2026-12-17')).toBe('2026-12-09');
    expect(chartRangeStart('daily', 30, 4, 6, '2026-12-17')).toBe('2026-11-16');
    expect(chartRangeStart('weekly', 7, 12, 6, '2026-12-17')).toBe('2026-09-17');
    expect(chartRangeStart('monthly', 7, 4, 6, '2026-12-17') < '2026-06-01').toBe(true);
    expect(chartRangeStart('daily', 'all', 4, 6)).toBe('all');
    expect(chartRangeStart('monthly', 7, 4, 'all')).toBe('all');
  });
});
