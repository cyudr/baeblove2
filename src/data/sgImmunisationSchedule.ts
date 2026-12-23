import { SG_BOOKLET_SOURCE } from './sgChildHealthBooklet';

/**
 * Singapore's National Childhood Immunisation Schedule (NCIS), from birth to age 17 years,
 * effective from 1 November 2020, as printed on page 73 of the Child Health Booklet (HPB).
 * Only the "recommended ages and doses for all children" cells are listed as doses; the two
 * rows that depend on a medical condition or run every year are notes.
 *
 * This is the default list. The family can override the due date of any dose, record what was
 * actually given, and add other vaccines; the doctor confirms what is due.
 */
export const SG_NCIS_SOURCE = {
  label: `${SG_BOOKLET_SOURCE.org} ${SG_BOOKLET_SOURCE.title}, page 73: National Childhood Immunisation Schedule (effective 1 November 2020)`,
  url: SG_BOOKLET_SOURCE.url,
} as const;

export interface NcisVaccine {
  /** Short name used in the record (`immunisations.vaccine`). */
  code: string;
  name: string;
}

export const NCIS_VACCINES: NcisVaccine[] = [
  { code: 'BCG', name: 'Bacillus Calmette-Guérin' },
  { code: 'HepB', name: 'Hepatitis B' },
  { code: 'DTaP', name: 'Diphtheria, tetanus and acellular pertussis (paediatric)' },
  { code: 'Tdap', name: 'Tetanus, reduced diphtheria and acellular pertussis' },
  { code: 'IPV', name: 'Inactivated poliovirus' },
  { code: 'Hib', name: 'Haemophilus influenzae type b' },
  { code: 'PCV', name: 'Pneumococcal conjugate (PCV10 or PCV13)' },
  { code: 'MMR', name: 'Measles, mumps and rubella' },
  { code: 'VAR', name: 'Varicella' },
  { code: 'HPV', name: 'Human papillomavirus (HPV2 or HPV4)' },
];

export interface NcisAgeSlot {
  id: string;
  /** Column heading in the booklet. */
  label: string;
  /** Age in months at the start of the column, used for the default due date. */
  months: number;
  /** End of the column's age range in months, when the booklet prints a range. */
  toMonths?: number;
}

export const NCIS_AGE_SLOTS: NcisAgeSlot[] = [
  { id: 'birth', label: 'Birth', months: 0 },
  { id: '2m', label: '2 months', months: 2 },
  { id: '4m', label: '4 months', months: 4 },
  { id: '6m', label: '6 months', months: 6 },
  { id: '12m', label: '12 months', months: 12 },
  { id: '15m', label: '15 months', months: 15 },
  { id: '18m', label: '18 months', months: 18 },
  { id: '10y', label: '10 to 11 years', months: 120, toMonths: 132 },
  { id: '12y', label: '12 to 13 years', months: 144, toMonths: 156 },
  { id: '13y', label: '13 to 14 years', months: 156, toMonths: 168 },
];

/**
 * Every stage a vaccine can be placed in: the booklet's columns plus the ages between them, for
 * vaccines the family adds. A stage without a vaccine is not shown.
 */
export const VACCINE_STAGES: NcisAgeSlot[] = [
  ...NCIS_AGE_SLOTS,
  { id: '3m', label: '3 months', months: 3 },
  { id: '5m', label: '5 months', months: 5 },
  { id: '7m', label: '7 months', months: 7 },
  { id: '9m', label: '9 months', months: 9 },
  { id: '2y', label: '2 years', months: 24 },
  { id: '3y', label: '3 years', months: 36 },
  { id: '4y', label: '4 years', months: 48 },
  { id: '5y', label: '5 years', months: 60 },
  { id: '6y', label: '6 years', months: 72 },
  { id: '7y', label: '7 years', months: 84 },
  { id: '8y', label: '8 years', months: 96 },
  { id: '9y', label: '9 years', months: 108 },
  { id: '15y', label: '15 to 17 years', months: 180, toMonths: 204 },
].sort((a, b) => a.months - b.months);

export type VaccineTag = 'required' | 'recommended' | 'optional';

export function isVaccineTag(v: unknown): v is VaccineTag {
  return v === 'required' || v === 'recommended' || v === 'optional';
}

/**
 * Starting tag of a schedule dose; the family can change it. Diphtheria and measles vaccination
 * is compulsory for children in Singapore (Infectious Diseases Act, cda.gov.sg/public/vaccinations),
 * so the DTaP primary doses and MMR start as required. Everything else on the schedule is recommended.
 */
export function defaultDoseTag(d: Pick<NcisDose, 'vaccine' | 'dose'>): VaccineTag {
  return d.vaccine === 'MMR' || (d.vaccine === 'DTaP' && d.dose.startsWith('D')) ? 'required' : 'recommended';
}

export interface NcisDose {
  vaccine: string;
  /** D1, D2, D3 = dose; B1, B2 = booster, as printed in the booklet. */
  dose: string;
  slot: string;
  /** The booklet marks these doses "(Females)". */
  femalesOnly?: boolean;
}

const row = (vaccine: string, cells: Array<[slot: string, dose: string]>, femalesOnly = false): NcisDose[] =>
  cells.map(([slot, dose]) => ({ vaccine, dose, slot, ...(femalesOnly ? { femalesOnly } : {}) }));

export const NCIS_DOSES: NcisDose[] = [
  ...row('BCG', [['birth', 'D1']]),
  ...row('HepB', [['birth', 'D1'], ['2m', 'D2'], ['6m', 'D3']]),
  ...row('DTaP', [['2m', 'D1'], ['4m', 'D2'], ['6m', 'D3'], ['18m', 'B1']]),
  ...row('Tdap', [['10y', 'B2']]),
  ...row('IPV', [['2m', 'D1'], ['4m', 'D2'], ['6m', 'D3'], ['18m', 'B1'], ['10y', 'B2']]),
  ...row('Hib', [['2m', 'D1'], ['4m', 'D2'], ['6m', 'D3'], ['18m', 'B1']]),
  ...row('PCV', [['4m', 'D1'], ['6m', 'D2'], ['12m', 'B1']]),
  ...row('MMR', [['12m', 'D1'], ['15m', 'D2']]),
  ...row('VAR', [['12m', 'D1'], ['15m', 'D2']]),
  ...row('HPV', [['12y', 'D1'], ['13y', 'D2']], true),
];

/** Rows of the schedule that are not single doses for every child. */
export const NCIS_NOTES: string[] = [
  'Influenza (INF): annual vaccination or per season for all children age 6 months to under 5 years (6 to 59 months); from 5 to 17 years for children with a specific medical condition or indication.',
  'Pneumococcal polysaccharide (PPSV23): one or two doses for children and adolescents age 2 to 17 years with a specific medical condition or indication.',
];

/**
 * Combined vaccines given in Singapore clinics, and the schedule rows each one covers. A record
 * of "6-in-1, 2nd dose" fills DTaP, IPV, Hib and the Hepatitis B dose of the same age column.
 * Matched by name, ignoring case, spaces and dashes.
 */
export const NCIS_COMBINATIONS: Array<{ names: string[]; covers: string[] }> = [
  { names: ['6in1', 'sixin1', 'hexavalent', 'infanrixhexa', 'hexaxim', 'vaxelis'], covers: ['DTaP', 'IPV', 'Hib', 'HepB'] },
  { names: ['5in1', 'fivein1', 'pentavalent', 'pentaxim', 'infanrixipvhib'], covers: ['DTaP', 'IPV', 'Hib'] },
  { names: ['4in1', 'fourin1', 'dtapipv', 'infanrixipv', 'tetraxim'], covers: ['DTaP', 'IPV'] },
  { names: ['mmrv', 'prioritetra', 'priorixtetra', 'proquad'], covers: ['MMR', 'VAR'] },
];

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The schedule rows a combined vaccine name covers, or null when the name is not a combination. */
export function combinationCovers(vaccine: string | null | undefined): string[] | null {
  const key = squash(vaccine ?? '');
  if (!key) return null;
  const hit = NCIS_COMBINATIONS.find((c) => c.names.some((n) => key === n || key.startsWith(n)));
  return hit ? hit.covers : null;
}

/**
 * Reads a free-text dose label ("2nd dose", "Dose 2", "D2", "second", "Booster 1", "B1") as the
 * booklet's code (D2, B1). Null when no number is found.
 */
export function parseDoseLabel(label: string | null | undefined): string | null {
  const t = (label ?? '').trim().toLowerCase();
  if (!t) return null;
  const words: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
  const digit = t.match(/(\d)/)?.[1];
  const word = Object.keys(words).find((w) => t.includes(w));
  const n = digit ? Number(digit) : word ? words[word] : null;
  if (!n) return null;
  return `${/^b|booster/.test(t) ? 'B' : 'D'}${n}`;
}

export function doseText(dose: string): string {
  const m = dose.match(/^([DB])(\d)$/);
  if (!m) return dose;
  return `${m[1] === 'D' ? 'Dose' : 'Booster'} ${m[2]}`;
}

/** yyyy-mm-dd of `birth` plus whole calendar months. */
export function addMonths(birth: string, months: number): string | null {
  const m = birth.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1 + months, 1);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(Number(m[3]), lastDay));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
