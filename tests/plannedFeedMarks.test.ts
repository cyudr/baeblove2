import { describe, expect, it } from 'vitest';
import { plannedFeedItems } from '../src/components/views/routine/rhythm/dayRhythmData';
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
