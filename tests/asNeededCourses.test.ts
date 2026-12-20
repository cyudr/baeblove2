import { describe, expect, it } from 'vitest';
import { courseDoseWarning, courseStatus, describeSchedule, isCourseDueAt } from '../src/lib/medicineCourses';
import type { HealthRecord, MedicineCourse } from '../src/types';

const course = (over: Partial<MedicineCourse> = {}): MedicineCourse => ({
  id: 'c1',
  profileId: 'p',
  medicine: 'Paracetamol',
  timesPerDay: 1,
  asNeeded: true,
  maxPer24h: 4,
  intervalHours: 4,
  feedTiming: 'none',
  startDate: '2026-12-01',
  ...over,
});

let nextId = 1;
const dose = (date: string, time: string): HealthRecord => ({
  id: nextId++,
  created_at: '',
  profile_id: 'p',
  date,
  time,
  kind: 'medicine',
  medicine: 'paracetamol',
  dose: 2.5,
  dose_unit: 'mL',
  symptom: null,
  interval_hours: 4,
  name: 'Mum',
  remark: null,
});
const at = (date: string, time: string) => new Date(`${date}T${time}`).getTime();

describe('only when needed courses with a 24-hour limit', () => {
  it('describes the limit', () => {
    expect(describeSchedule(course())).toBe('Only when needed, up to 4 times in 24 hours, at least 4 hours apart');
    expect(describeSchedule(course({ maxPer24h: null, intervalHours: null }))).toBe('Only when needed');
  });

  it('counts doses over the last 24 hours, across midnight', () => {
    const doses = [dose('2026-12-10', '14:00'), dose('2026-12-10', '20:00'), dose('2026-12-11', '02:00')];
    const s = courseStatus(course(), doses, at('2026-12-11', '07:00'));
    expect(s.givenLast24h).toBe(3);
    expect(s.maxPer24h).toBe(4);
    expect(s.nextAllowedMs).toBe(at('2026-12-11', '06:00'));
    expect(courseDoseWarning(course(), doses, at('2026-12-11', '07:00'))).toBeNull();
  });

  it('holds the next dose until the oldest counted dose is 24 hours old', () => {
    const doses = ['08:00', '12:00', '16:00', '20:00'].map((t) => dose('2026-12-10', t));
    const s = courseStatus(course(), doses, at('2026-12-11', '01:00'));
    expect(s.givenLast24h).toBe(4);
    expect(s.nextAllowedMs).toBe(at('2026-12-11', '08:00'));
    expect(courseDoseWarning(course(), doses, at('2026-12-11', '01:00'))).toContain('allows up to 4');
    expect(courseDoseWarning(course(), doses, at('2026-12-11', '08:30'))).toBeNull();
  });

  it('warns when the wait between doses has not passed', () => {
    const doses = [dose('2026-12-10', '08:00')];
    expect(courseDoseWarning(course(), doses, at('2026-12-10', '10:00'))).toContain('Less than 4 hours');
  });

  it('is never due by itself', () => {
    const s = courseStatus(course(), [], at('2026-12-10', '10:00'));
    expect(isCourseDueAt(course(), s, at('2026-12-10', '10:00'))).toBe(false);
  });

  it('ignores a limit on a scheduled course', () => {
    const c = course({ asNeeded: false, timesPerDay: 2 });
    expect(courseStatus(c, [], at('2026-12-10', '10:00')).maxPer24h).toBeNull();
  });
});
