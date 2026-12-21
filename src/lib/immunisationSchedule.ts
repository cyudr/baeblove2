import type { ImmunisationRecord } from '../types';
import {
  NCIS_AGE_SLOTS,
  NCIS_DOSES,
  addMonths,
  combinationCovers,
  parseDoseLabel,
  type NcisAgeSlot,
  type NcisDose,
} from '../data/sgImmunisationSchedule';

/**
 * The immunisation schedule with the family's records applied. Shared by the Growth
 * Immunisation card and the Now strips; kept outside the card so screens that only need the
 * next due date do not load the whole card.
 */
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.toLowerCase();

export interface ScheduleItem {
  dose: NcisDose;
  slot: NcisAgeSlot;
  record: ImmunisationRecord | null;
  /** The family's own due date when set, otherwise the booklet age applied to the birth date. */
  dueDate: string | null;
  /** End of the due window: the family's own, or the booklet's age range. */
  dueDateTo: string | null;
  dueIsOwn: boolean;
  givenDate: string | null;
}

export interface Group {
  slot: NcisAgeSlot;
  items: ScheduleItem[];
  /** Earliest due date among doses not given yet. */
  nextDue: string | null;
  nextDueTo: string | null;
  allGiven: boolean;
}

/**
 * The schedule with the family's records applied: doses grouped by age, the next due date of
 * each group, and records outside the schedule. Used by the card and the Growth Now strip.
 */
export function buildImmunisationSchedule(
  records: ImmunisationRecord[],
  gender: string | undefined,
  birth: string | null
): { groups: Group[]; others: ImmunisationRecord[]; givenCount: number; totalCount: number } {
  const used = new Set<number>();
  const items: ScheduleItem[] = [];
  // Combined vaccines ("6-in-1, 2nd dose") fill every row they cover in the age column of
  // their first vaccine's dose (round 3 review, U1).
  const comboFor = new Map<NcisDose, ImmunisationRecord>();
  for (const r of records) {
    const covers = combinationCovers(r.vaccine);
    const code = covers ? parseDoseLabel(r.dose_label) : null;
    if (!covers || !code) continue;
    const anchor = NCIS_DOSES.find((d) => d.vaccine === covers[0] && d.dose === code);
    if (!anchor) continue;
    for (const d of NCIS_DOSES) {
      if (d.slot === anchor.slot && covers.includes(d.vaccine) && !comboFor.has(d)) comboFor.set(d, r);
    }
  }
  for (const dose of NCIS_DOSES) {
    if (dose.femalesOnly && gender === 'boy') continue;
    const slot = NCIS_AGE_SLOTS.find((s) => s.id === dose.slot);
    if (!slot) continue;
    const record =
      records.find((r) => same(r.vaccine, dose.vaccine) && same(r.dose_label, dose.dose)) ?? comboFor.get(dose) ?? null;
    if (record) used.add(record.id);
    const own = record?.due_date ?? null;
    items.push({
      dose,
      slot,
      record,
      dueDate: own ?? (birth ? addMonths(birth, slot.months) : null),
      dueDateTo: own
        ? (record?.due_date_to ?? null)
        : birth && slot.toMonths
          ? addMonths(birth, slot.toMonths)
          : null,
      dueIsOwn: Boolean(own),
      givenDate: record?.given_date ?? null,
    });
  }
  const groupList: Group[] = NCIS_AGE_SLOTS.map((slot) => {
    const own = items.filter((i) => i.slot.id === slot.id);
    const open = own.filter((i) => !i.givenDate);
    const first = open
      .filter((i) => i.dueDate)
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0];
    return {
      slot,
      items: own,
      nextDue: first?.dueDate ?? null,
      nextDueTo: first?.dueDateTo ?? null,
      allGiven: own.length > 0 && open.length === 0,
    };
  }).filter((g) => g.items.length > 0);
  return {
    groups: groupList,
    others: records
      .filter((r) => !used.has(r.id))
      .sort((a, b) => (b.given_date ?? b.due_date ?? '').localeCompare(a.given_date ?? a.due_date ?? '')),
    givenCount: items.filter((i) => i.givenDate).length,
    totalCount: items.length,
  };
}
