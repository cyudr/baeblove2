import { describe, expect, it } from 'vitest';
import { formatChartDay, formatClock, formatDateShort, formatDateWords, formatRecentDate } from '../src/utils/formatDate';
import { isNextDueStale, nothingSinceLabel } from '../src/utils/nextDue';

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

describe('dates in words (src/utils/formatDate.ts)', () => {
  it('writes Day at a glance dates as dd mmm yyyy', () => {
    expect(formatDateShort('2027-01-01')).toBe('01 Jan 2027');
    expect(formatDateShort('2026-09-29')).toBe('29 Sep 2026');
  });

  it('writes the day before a full month name, with the year only for other years', () => {
    const year = new Date().getFullYear();
    expect(formatDateWords(`${year}-12-16`)).toBe('16 December');
    expect(formatDateWords('2019-03-05')).toBe('5 March 2019');
    expect(formatDateWords(null)).toBe('');
  });

  it('keeps the short numeric form for charts and a 24-hour clock', () => {
    expect(formatChartDay('2026-12-16')).toBe('16/12');
    expect(formatClock(new Date(2026, 0, 1, 7, 5))).toBe('07:05');
  });

  it('says Today and Yesterday by the local calendar', () => {
    const now = new Date(2026, 11, 17, 0, 30);
    expect(formatRecentDate(ymd(now), now)).toBe('Today');
    expect(formatRecentDate(ymd(new Date(2026, 11, 16)), now)).toBe('Yesterday');
    expect(formatRecentDate('2026-12-13', now)).not.toMatch(/Today|Yesterday/);
  });
});

describe('next feed and next pump after a gap (src/utils/nextDue.ts)', () => {
  const now = new Date(2026, 11, 17, 12, 0).getTime();
  it('treats a time more than 12 hours ago as stale, not as due now', () => {
    expect(isNextDueStale(now - 13 * 3_600_000, now)).toBe(true);
    expect(isNextDueStale(now - 2 * 3_600_000, now)).toBe(false);
    expect(isNextDueStale(now + 3_600_000, now)).toBe(false);
    expect(isNextDueStale(null, now)).toBe(false);
  });

  it('names the last logged time in full words', () => {
    expect(nothingSinceLabel('feed', '2019-03-05', '10:15:00')).toBe('No feed logged since 5 March 2019, 10:15');
    expect(nothingSinceLabel('pump', null, null)).toBe('No pump logged recently');
  });
});
