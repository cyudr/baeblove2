import { describe, expect, it } from 'vitest';
import { APP_CONFIG } from '../src/appConfig';
import type { RoutineRecord } from '../src/types';
import { stoolEmptiedShare, stoolLineWidth, stoolMarks } from '../src/utils/stoolMarks';

const row = (id: number, time: string, diaper: string | null, stool: string | null, load: string | null = 'x1') =>
  ({ id, created_at: '', date: '2026-12-18', time, diaper, stool, 'diaper load': load }) as RoutineRecord;
const NOW = new Date(2026, 11, 18, 20).getTime();

describe('stoolMarks', () => {
  it('marks only diapers with stool, oldest first, with their colour and load', () => {
    const marks = stoolMarks(
      [
        row(1, '12:00:00', 'Dirty', 'Y', 'x3'),
        row(2, '08:00:00', 'Mixed', null),
        row(3, '09:00:00', 'Wet', null),
        row(4, '10:00:00', null, 'P'),
        row(5, '23:00:00', 'Dirty', 'BR'),
      ],
      NOW
    );
    expect(marks.map((m) => [m.id, m.load, m.label, m.warning])).toEqual([
      [2, 1, 'Stool, colour not logged', false],
      [4, 1, 'Pale stool', true],
      [1, 3, 'Yellow stool', false],
    ]);
    expect(marks[2].colour).toBe(APP_CONFIG.diaper.stoolChartColours.Y);
    expect(marks[0].colour).toBe(APP_CONFIG.diaper.stoolUnknownChartColour);
  });
});

describe('stoolLineWidth', () => {
  it('grows with the load up to the full size', () => {
    expect(stoolLineWidth(1, 2, 8)).toBe(2);
    expect(stoolLineWidth(2, 2, 8)).toBe(4);
    expect(stoolLineWidth(4, 2, 8)).toBe(8);
    expect(stoolLineWidth(9, 2, 8)).toBe(8);
  });
});

describe('stoolEmptiedShare', () => {
  it('takes off more for a bigger load, up to the limit', () => {
    expect([1, 2, 4, 9].map(stoolEmptiedShare)).toEqual([0.2, 0.4, 0.8, 0.8]);
  });
});
