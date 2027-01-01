import { describe, expect, it } from 'vitest';
import { placeMilkTimes, plannedFeedItems } from '../src/components/views/routine/rhythm/dayRhythmData';
import { careTimeMs } from '../src/lib/dayTimes';

describe('projected feeds on the day timeline', () => {
  it('shows only the feeds of that day, at their time', () => {
    const slots = [
      { atMs: careTimeMs('2026-03-04', '18:00') as number, volumeMl: 120, edited: false },
      { atMs: careTimeMs('2026-03-04', '21:30') as number, volumeMl: 90, edited: true },
      { atMs: careTimeMs('2026-03-05', '12:00') as number, volumeMl: 100, edited: false },
    ];
    const items = plannedFeedItems('2026-03-04', slots, (min) => min);
    expect(items.map((i) => [i.title, i.x1])).toEqual([
      ['18:00 · Projected feed', 1080],
      ['21:30 · Projected feed', 1290],
    ]);
    expect(items[1].rows.map((r) => r.label)).toEqual(['Amount', 'Set by hand']);
    expect(items.every((i) => !i.target)).toBe(true);
  });
});

describe('feed times on the Milk line', () => {
  const x = (min: number) => (min / 1440) * 270;
  const feed = (time: string) => ({ time, min: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) });

  it('puts a time above when the one before is in the way', () => {
    const placed = placeMilkTimes(['08:00', '09:50', '12:11'].map(feed), x, 270);
    expect(placed.map((p) => [p.time, p.above])).toEqual([['08:00', false], ['09:50', true], ['12:11', false]]);
  });

  it('never lets two times on the same side overlap, and stays inside the day', () => {
    const placed = placeMilkTimes(['00:01', '19:46', '20:17', '22:10', '22:30', '22:50', '23:59'].map(feed), x, 270);
    for (const side of [true, false]) {
      const xs = placed.filter((p) => p.above === side).map((p) => p.cx);
      xs.slice(1).forEach((cx, i) => expect(cx - xs[i]).toBeGreaterThanOrEqual(22));
    }
    expect(placed.every((p) => p.cx > 11 && p.cx < 260)).toBe(true);
  });
});
