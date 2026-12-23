import { describe, expect, it } from 'vitest';
import { buildImmunisationSchedule, nextStage, splitStages } from '../src/lib/immunisationSchedule';
import { APP_CONFIG } from '../src/appConfig';
import { missingColumns } from '../src/lib/extraCareTables';
import type { ImmunisationRecord } from '../src/types';

const BIRTH = '2026-08-10';
let id = 1;
const rec = (r: Partial<ImmunisationRecord>): ImmunisationRecord => ({
  id: id++, created_at: '2026-12-01T00:00:00Z', profile_id: '1', vaccine: null, dose_label: null,
  due_date: null, given_date: null, place: null, batch: null, name: null, remark: null, ...r,
});
const build = (rows: ImmunisationRecord[]) => buildImmunisationSchedule(rows, 'girl', BIRTH);
const stage = (rows: ImmunisationRecord[], s: string) => build(rows).groups.find((g) => g.slot.id === s);
const giveAll = (slot: string) =>
  stage([], slot)!.items.map((i) => rec({ vaccine: i.dose.vaccine, dose_label: i.dose.dose, given_date: '2026-11-01' }));

describe('own vaccines on the schedule', () => {
  it('puts an own vaccine in the stage that was picked, counted with the rest', () => {
    const before = build([]).totalCount;
    const r = rec({ vaccine: 'Rotavirus', dose_label: 'D1', stage: '4m', tag: 'recommended' });
    const item = stage([r], '4m')!.items.find((i) => i.isOwn);
    expect(item).toMatchObject({ tag: 'recommended', dueDate: '2026-12-10', dueIsOwn: false });
    expect(build([r]).totalCount).toBe(before + 1);
    expect(build([r]).others).toEqual([]);
  });
  it('adds a stage between the booklet ages, in age order', () => {
    const ids = build([rec({ vaccine: 'Influenza', stage: '9m' })]).groups.map((g) => g.slot.id);
    expect(ids.slice(3, 6)).toEqual(['6m', '9m', '12m']);
    expect(build([]).groups.some((g) => g.slot.id === '9m')).toBe(false);
  });
  it('places older records without a stage by their date', () => {
    expect(stage([rec({ vaccine: 'Influenza', due_date: '2027-02-20' })], '6m')!.items.some((i) => i.isOwn)).toBe(true);
    expect(stage([rec({ vaccine: 'Typhoid', given_date: '2028-09-01' })], '2y')!.allGiven).toBe(true);
    expect(build([rec({ vaccine: 'Typhoid', stage: 'nonsense' })]).others).toHaveLength(1);
  });
});

describe('tags', () => {
  it('starts with the schedule tag and follows the family when changed', () => {
    const tag = (rows: ImmunisationRecord[]) => stage(rows, 'birth')!.items.find((i) => i.dose.vaccine === 'BCG')!.tag;
    expect(tag([])).toBe('recommended');
    expect(tag([rec({ vaccine: 'BCG', dose_label: 'D1', tag: 'optional' })])).toBe('optional');
    expect(stage([], '12m')!.items.find((i) => i.dose.vaccine === 'MMR')!.tag).toBe('required');
  });
});

describe('nextStage', () => {
  const next = (rows: ImmunisationRecord[], today: string) => nextStage(build(rows).groups, BIRTH, today)?.slot.id;
  const optional = rec({ vaccine: 'Rotavirus', stage: '2m', tag: 'optional' });
  const given = [...giveAll('birth'), ...giveAll('2m'), optional];
  it('is the first stage with a dose to give', () => {
    expect(next([], '2026-12-23')).toBe('birth');
    expect(next(giveAll('birth'), '2026-12-23')).toBe('2m');
  });
  it('keeps an optional dose until the following stage is due, then moves on', () => {
    expect(next(given, '2026-11-20')).toBe('2m');
    expect(next(given, '2026-12-10')).toBe('4m');
  });
});

describe('splitStages', () => {
  const split = (rows: ImmunisationRecord[], today: string) => {
    const { groups } = build(rows);
    const s = splitStages(groups, nextStage(groups, BIRTH, today), BIRTH, today, APP_CONFIG.immunisation.laterAfterMonths);
    return [s.past, s.near, s.later].map((l) => l.map((g) => g.slot.id).join(' '));
  };
  it('bundles past stages and those more than 6 months away', () => {
    expect(split([...giveAll('birth'), ...giveAll('2m')], '2026-12-23')).toEqual([
      'birth 2m', '4m 6m', '12m 15m 18m 10y 12y 13y',
    ]);
  });
  it('keeps the next stage out of the later ones, however far it is', () => {
    const all = ['birth', '2m', '4m', '6m', '12m', '15m', '18m'].flatMap(giveAll);
    expect(split(all, '2028-06-01').slice(1)).toEqual(['10y', '12y 13y']);
  });
});

describe('missingColumns', () => {
  const optional = ['due_date_to', 'stage', 'tag'];
  it('leaves out only the column that is named', () => {
    expect(missingColumns({ message: "Could not find the 'tag' column of 'immunisations' in the schema cache" }, optional)).toEqual(['tag']);
    expect(missingColumns({ message: 'column immunisations.stage does not exist' }, optional)).toEqual(['stage']);
    expect(missingColumns({ message: 'other' }, optional)).toEqual(optional);
  });
});
