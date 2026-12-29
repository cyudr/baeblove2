import { afterEach, describe, expect, it } from 'vitest';
import { buildDayData, buildDayItems } from '../src/components/views/routine/rhythm/dayRhythmData';
import { sanitizeDayTimes, setActiveDayTimes } from '../src/lib/dayTimes';
import { clusterFeedSessions } from '../src/utils/careInterpreter';
import { DATA_KINDS } from '../src/lib/dataKinds';
import type { RoutineRecord } from '../src/types';

const DATE = '2026-12-25';
const feed = (id: number, time: string, more: Partial<RoutineRecord> = {}) => ({ id, date: DATE, time, formula_mL: 30, ...more }) as RoutineRecord;
const day = (routine: RoutineRecord[]) =>
  buildDayData(DATE, { routine, meals: [], medicine: [], sleepSpans: [], activities: [], runningBath: null, runningActivity: null, runningFussy: null });
const milk = (routine: RoutineRecord[]) => buildDayItems(DATE, day(routine), (min) => min).filter((i) => i.lane === 'milk');

afterEach(() => setActiveDayTimes(sanitizeDayTimes(null)));

describe('Feeds on the Rhythms Day and Align charts', () => {
  it('shows logs counted as the same feed as one mark that lists each of them', () => {
    const rows = [feed(3, '10:45', { emb_mL: 20, formula_mL: null, name: 'Mum' }), feed(1, '10:00'), feed(2, '10:20', { remark: 'Sleepy' }), feed(4, '13:00')];
    const data = day(rows);
    expect(data.feeds.map((f) => [f.id, f.ml])).toEqual([[1, 80], [4, 30]]);
    expect(data.totalMl).toBe(110);
    const [group, single] = milk(rows);
    expect(group).toMatchObject({ key: `${DATE}|milk:1`, title: '10:00 to 10:45 · Milk', x1: 600, x2: 600 });
    expect(group.target).toBeUndefined();
    expect(group.rows.map((r) => [r.label, r.value])).toEqual([['3 feeds counted as one', '80 mL'], ['Breast milk', '20 mL'], ['Formula', '60 mL']]);
    expect(group.parts?.map((p) => [p.time, p.what, p.detail, p.target.record.id])).toEqual([
      ['10:00', 'Formula 30 mL', '', 1],
      ['10:20', 'Formula 30 mL', 'Sleepy', 2],
      ['10:45', 'Breast milk 20 mL', 'Logged by Mum', 3],
    ]);
    expect(single).toMatchObject({ title: '13:00 · Milk', target: { kind: 'routine', record: { id: 4 } } });
    expect(single.parts).toBeUndefined();
  });

  it('stretches a combined feed to the end of its last log only when a duration was logged', () => {
    const [group] = milk([feed(1, '10:00', { feed_duration_min: 10 }), feed(2, '10:20', { feed_duration_min: 15 })]);
    expect([group.x1, group.x2]).toEqual([600, 635]);
  });

  it('keeps feeds further apart than the merge gap as their own marks', () => {
    expect(milk([feed(1, '10:00'), feed(2, '10:31')])).toHaveLength(2);
  });

  it('follows the window chosen in Settings, and ignores one that makes no sense', () => {
    const rows = [feed(1, '10:00'), feed(2, '10:40')];
    setActiveDayTimes(sanitizeDayTimes({ feedGroupMin: 45 }));
    expect(milk(rows)).toHaveLength(1);
    expect(clusterFeedSessions(rows)).toHaveLength(1);
    setActiveDayTimes(sanitizeDayTimes({ feedGroupMin: 20 }));
    expect(clusterFeedSessions([feed(1, '10:00'), feed(2, '10:25')])).toHaveLength(2);
    for (const bad of [0, -5, 1000, NaN, '45' as unknown as number]) expect(sanitizeDayTimes({ feedGroupMin: bad }).feedGroupMin).toBe(30);
  });

  it('marks feeds that hold a breastfeed, and names it in violet in the details', () => {
    const latch = { formula_mL: null, feeding_method: 'latch', feed_duration_min: 20 };
    const rows = [feed(1, '08:00', latch), feed(2, '12:00', latch), feed(3, '12:25'), feed(4, '16:00', { feed_duration_min: 20 })];
    expect(day(rows).feeds.map((f) => f.breastfed)).toEqual([true, true, false]);
    const tips = milk(rows);
    expect(tips.map((t) => t.rows.map((r) => [r.label, r.value]))).toEqual([
      [['Breastfeed', '20 min']],
      [['2 feeds counted as one', undefined], ['Formula', '30 mL'], ['Breastfeed', '20 min']],
      [['Formula', '30 mL'], ['Duration', '20 min']],
    ]);
    expect(tips[0].rows[0].colour).toBe(DATA_KINDS.latch.chart);
    expect(tips[1].parts?.map((p) => p.what)).toEqual(['Breastfeed 20 min', 'Formula 30 mL']);
  });
});
