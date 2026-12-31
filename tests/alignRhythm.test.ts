import { describe, expect, it } from 'vitest';
import { indexByDay, labelStep, layerOrder, markPath, sequenceBands, sequenceColour, sequenceNumbers, weekdayDays } from '../src/components/views/routine/rhythm/alignRhythmLayout';
import { APP_CONFIG } from '../src/appConfig';
import { pinchAxis } from '../src/hooks/usePinchZoomXY';
import type { RoutineRecord } from '../src/types';

describe('Align chart layout', () => {
  it('puts each weekday of whole weeks in its own column, newest week last', () => {
    // 25 December 2026 is a Friday.
    const { weeks, days } = weekdayDays('2026-12-25', 14);
    expect(weeks).toBe(2);
    expect(days.filter((d) => d.column === 4)).toEqual([
      { date: '2026-12-18', column: 4, week: 0 },
      { date: '2026-12-25', column: 4, week: 1 },
    ]);
    expect(new Set(days.map((d) => `${d.column}:${d.week}`)).size).toBe(14);
    expect(weekdayDays('2026-12-25', 3).days).toHaveLength(7);
  });

  it('gives a sleep over midnight to both days', () => {
    const span = { id: '1', start: new Date('2026-12-24T21:00').getTime(), end: new Date('2026-12-25T05:00').getTime(), running: false, night: true };
    const day = indexByDay([{ id: 1, date: '2026-12-25', time: '08:00' } as RoutineRecord], [], [], [span], []);
    expect(day('2026-12-24').sleepSpans).toEqual([span]);
    expect(day('2026-12-25').sleepSpans).toEqual([span]);
    expect(day('2026-12-25').routine).toHaveLength(1);
    expect(day('2026-12-26')).toEqual({ routine: [], meals: [], medicine: [], sleepSpans: [], activities: [] });
  });

  it('spaces labels and reads the pinch direction', () => {
    expect(labelStep(12, 30, [1, 2, 3, 6])).toBe(3);
    expect(labelStep(2, 30, [1, 2, 3, 6])).toBe(6);
    expect(pinchAxis(100, 10)).toBe('x');
    expect(pinchAxis(10, -100)).toBe('y');
    expect(pinchAxis(80, 80)).toBe('both');
  });

  it('numbers each kind from midnight and keeps a top-up in its feed', () => {
    const feed = (id: number, time: string) => ({ id, date: '2026-12-25', time, formula_mL: 60 }) as RoutineRecord;
    const rows = [feed(12, '09:00'), feed(10, '06:00'), feed(11, '06:20')];
    const numbers = sequenceNumbers(
      [
        { key: 'd|milk:12', lane: 'milk', x1: 540 },
        { key: 'd|milk:10', lane: 'milk', x1: 360 },
        { key: 'd|diaper:21', lane: 'diaper', x1: 400 },
        { key: 'd|milk:11', lane: 'milk', x1: 380 },
        { key: 'd|diaper:20', lane: 'diaper', x1: 100 },
      ],
      rows
    );
    expect(Object.fromEntries(numbers)).toEqual({ 'd|milk:10': 1, 'd|milk:11': 1, 'd|milk:12': 2, 'd|diaper:20': 1, 'd|diaper:21': 2 });
  });

  it('gives a sleep moved to another place one number', () => {
    const min = 60_000;
    const sleeps = [
      { id: '1', start: 0, end: 40 * min },
      { id: '2', start: 40 * min, end: 63 * min },
      { id: '3', start: 100 * min, end: 120 * min },
    ];
    const items = sleeps.map((s) => ({ key: `d|sleep:${s.id}`, lane: 'sleep', x1: s.start }));
    expect([...sequenceNumbers(items, [], sleeps).values()]).toEqual([1, 1, 2]);
  });

  it('draws the kind switched on last on top, and bars under dots until then', () => {
    expect(layerOrder(['milk', 'sleep'], [])).toEqual(['sleep', 'milk']);
    expect(layerOrder(['milk', 'diaper', 'sleep'], ['sleep', 'milk', 'diaper'])).toEqual(['sleep', 'milk', 'diaper']);
    expect(layerOrder(['milk', 'sleep'], ['diaper', 'milk', 'sleep'])).toEqual(['milk', 'sleep']);
    expect(layerOrder(['milk', 'meal', 'bath'], ['milk'])).toEqual(['bath', 'meal', 'milk']);
  });

  it('joins the same number across days and stops where a day lacks it', () => {
    const mark = (n: number, cx: number, y1: number, y2: number) => ({ n, cx, y1, y2 });
    const bands = sequenceBands(
      [
        [mark(1, 10, 20, 24), mark(1, 10, 30, 34), mark(2, 10, 60, 62)],
        [mark(1, 30, 22, 32)],
        [mark(1, 50, 22, 32), mark(2, 50, 60, 70)],
      ],
      6
    );
    expect(bands).toEqual([{ key: '1:0', n: 1, path: 'M10 20C20 20 20 22 30 22C40 22 40 22 50 22L50 32C40 32 40 32 30 32C20 32 20 34 10 34Z' }]);
    expect(sequenceBands([[mark(1, 0, 10, 10)], [mark(1, 10, 10, 10)]], 6)[0].path).toBe('M0 7C5 7 5 7 10 7L10 13C5 13 5 13 0 13Z');
  });

  it('gives every kind its own shape', () => {
    const kinds = ['diaper', 'meal', 'medicine', 'activity', 'fussy'] as const;
    expect(new Set(kinds.map((k) => markPath(k, 10, 4, 6, 14))).size).toBe(kinds.length);
    expect(markPath('activity', 10, 4, 6, 14)).toBe('M10 6L14 14L6 14Z');
    // Rounded rectangles.
    for (const k of ['milk', 'sleep', 'bath'] as const) expect(markPath(k, 10, 4, 6, 14)).toBeNull();
  });

  it('shades each kind from light to dark and stops at the last step', () => {
    const light = (hex: string) => [1, 3, 5].reduce((sum, at) => sum + parseInt(hex.slice(at, at + 2), 16), 0);
    for (const [kind, steps] of Object.entries(APP_CONFIG.charts.alignRhythm.sequenceSteps)) {
      const shades = Array.from({ length: steps }, (_, i) => sequenceColour(kind as keyof typeof APP_CONFIG.charts.alignRhythm.sequenceSteps, i + 1));
      expect(shades.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
      expect(shades.slice(1).every((c, i) => light(c) < light(shades[i]))).toBe(true);
    }
    expect(sequenceColour('milk', 20)).toBe(sequenceColour('milk', 8));
    expect(sequenceColour('milk', 1)).not.toBe(sequenceColour('sleep', 1));
  });
});
