import { describe, expect, it } from 'vitest';
import { indexByDay, labelStep, sequenceColour, sequenceNumbers, weekdayDays } from '../src/components/views/routine/rhythm/alignRhythmLayout';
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
    const { sequenceColours, laterColour } = APP_CONFIG.charts.alignRhythm;
    expect([sequenceColour(1), sequenceColour(8), sequenceColour(9)]).toEqual([sequenceColours[0], sequenceColours[7], laterColour]);
  });
});
