import { describe, expect, it } from 'vitest';
import { courseDoseRecords, courseLastDay, pastCourses } from '../src/lib/medicineCourses';
import type { HealthRecord, MedicineCourse } from '../src/types';

const course = (over: Partial<MedicineCourse>): MedicineCourse => ({
  id: 'c1',
  profileId: 'p',
  medicine: 'Paracetamol',
  timesPerDay: 2,
  feedTiming: 'none',
  startDate: '2026-11-01',
  ...over,
});

let nextId = 1;
const dose = (date: string, time: string, medicine = 'paracetamol '): HealthRecord => ({
  id: nextId++,
  created_at: '',
  profile_id: 'p',
  date,
  time,
  kind: 'medicine',
  medicine,
  dose: 2.5,
  dose_unit: 'mL',
  symptom: null,
  interval_hours: null,
  name: 'Mum',
  remark: null,
});

describe('past medicine courses', () => {
  it('works out the last day from the end date or the early stop', () => {
    expect(courseLastDay(course({ endDate: '2026-11-05' }))).toBe('2026-11-05');
    expect(courseLastDay(course({ endDate: '2026-11-05', stoppedAt: '2026-11-03' }))).toBe('2026-11-02');
    expect(courseLastDay(course({ stoppedAt: '2026-11-04T00:00:00Z' }))).toBe('2026-11-03');
    expect(courseLastDay(course({}))).toBeNull();
  });

  it('lists doses of the same medicine logged while the course ran, newest first', () => {
    const c = course({ endDate: '2026-11-03' });
    const rows = [
      dose('2026-10-31', '08:00'),
      dose('2026-11-01', '08:00'),
      dose('2026-11-03', '20:00'),
      dose('2026-11-03', '08:00'),
      dose('2026-11-04', '08:00'),
      dose('2026-11-02', '08:00', 'Ibuprofen'),
    ];
    const got = courseDoseRecords(c, rows, '2026-12-19');
    expect(got.map((r) => `${r.date} ${r.time}`)).toEqual(['2026-11-03 20:00', '2026-11-03 08:00', '2026-11-01 08:00']);
  });

  it('keeps only ended courses, most recently ended first', () => {
    const list = pastCourses(
      [
        course({ id: 'a', endDate: '2026-11-05' }),
        course({ id: 'running' }),
        course({ id: 'b', startDate: '2026-12-01', stoppedAt: '2026-12-10' }),
        course({ id: 'future', endDate: '2026-12-25' }),
      ],
      '2026-12-19'
    );
    expect(list.map((c) => c.id)).toEqual(['b', 'a']);
  });
});
