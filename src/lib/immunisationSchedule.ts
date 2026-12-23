import type { ImmunisationRecord } from '../types';
import {
  NCIS_DOSES,
  addMonths,
  combinationCovers,
  defaultDoseTag,
  isVaccineTag,
  parseDoseLabel,
  VACCINE_STAGES,
  type NcisAgeSlot,
  type NcisDose,
  type VaccineTag,
} from '../data/sgImmunisationSchedule';

/**
 * The immunisation schedule with the family's records applied. Shared by the Growth
 * Immunisation card and the Now strips; kept outside the card so screens that only need the
 * next due date do not load the whole card.
 */
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.toLowerCase();

/** Sent by the Next vaccines tile, so the folded Vaccines card unfolds. */
export const OPEN_VACCINES_EVENT = 'bae:open-vaccines';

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
  /** The family's tag when set, otherwise the schedule's own. */
  tag: VaccineTag;
  /** A vaccine the family added to this stage. */
  isOwn: boolean;
}

export interface Group {
  slot: NcisAgeSlot;
  items: ScheduleItem[];
  /** Earliest due date among doses not given yet. */
  nextDue: string | null;
  nextDueTo: string | null;
  allGiven: boolean;
  /** Doses not given yet, leaving out the optional ones. */
  openNeeded: number;
}

/**
 * Stage of a vaccine the family added: the one they picked, otherwise the last stage that starts
 * on or before its due date (or given date). Null when neither is known.
 */
export function stageOfRecord(record: ImmunisationRecord, birth: string | null): NcisAgeSlot | null {
  const picked = VACCINE_STAGES.find((s) => s.id === record.stage);
  if (picked) return picked;
  const date = record.due_date ?? record.given_date;
  if (!birth || !date) return null;
  let found: NcisAgeSlot | null = null;
  for (const s of VACCINE_STAGES) {
    const start = addMonths(birth, s.months);
    if (start && start <= date) found = s;
  }
  return found ?? VACCINE_STAGES[0];
}

/**
 * The next stage: the first with a dose still to give. A stage where only optional doses are left
 * counts until the following stage is due, so a skipped optional vaccine does not hold the
 * schedule back.
 */
export function nextStage(groups: Group[], birth: string | null, today: string): Group | null {
  const started = (g: Group) => {
    const start = birth ? addMonths(birth, g.slot.months) : null;
    return start !== null && start <= today;
  };
  return (
    groups.find((g, i) => !g.allGiven && (g.openNeeded > 0 || !groups.slice(i + 1).some(started))) ?? null
  );
}

/**
 * The schedule with the family's records applied: doses and the family's own vaccines grouped by
 * stage, the next due date of each group, and records without a stage. Used by the card and the Growth Now strip.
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
    const slot = VACCINE_STAGES.find((s) => s.id === dose.slot);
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
      tag: isVaccineTag(record?.tag) ? record.tag : defaultDoseTag(dose),
      isOwn: false,
    });
  }
  // The family's own vaccines join the stage they were put in.
  const ownRecords = records
    .filter((r) => !used.has(r.id))
    .sort((a, b) => (a.vaccine ?? '').localeCompare(b.vaccine ?? '') || a.id - b.id);
  for (const record of ownRecords) {
    const slot = stageOfRecord(record, birth);
    if (!slot) continue;
    used.add(record.id);
    items.push({
      dose: { vaccine: record.vaccine ?? 'Vaccine', dose: record.dose_label ?? '', slot: slot.id },
      slot,
      record,
      dueDate: record.due_date ?? (birth ? addMonths(birth, slot.months) : null),
      dueDateTo: record.due_date
        ? (record.due_date_to ?? null)
        : birth && slot.toMonths
          ? addMonths(birth, slot.toMonths)
          : null,
      dueIsOwn: Boolean(record.due_date),
      givenDate: record.given_date,
      tag: isVaccineTag(record.tag) ? record.tag : 'optional',
      isOwn: true,
    });
  }
  const groupList: Group[] = VACCINE_STAGES.map((slot) => {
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
      openNeeded: open.filter((i) => i.tag !== 'optional').length,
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

/**
 * The stages as the card shows them: those before the next one (`past`), those due more than
 * `laterAfterMonths` from today (`later`), and the ones between, which keep a row of their own.
 */
export function splitStages(
  groups: Group[],
  next: Group | null,
  birth: string | null,
  today: string,
  laterAfterMonths: number
): { past: Group[]; near: Group[]; later: Group[] } {
  if (!next) return { past: groups, near: [], later: [] };
  const at = groups.indexOf(next);
  const limit = addMonths(today, laterAfterMonths);
  const isLater = (g: Group) => {
    const due = g.nextDue ?? (birth ? addMonths(birth, g.slot.months) : null);
    return due !== null && limit !== null && due > limit;
  };
  const ahead = groups.slice(at + 1);
  return {
    past: groups.slice(0, at),
    near: [next, ...ahead.filter((g) => !isLater(g))],
    later: ahead.filter(isLater),
  };
}
