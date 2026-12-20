/**
 * Which milk a feed form shows: EBM alone, formula alone, or both (owner, Dec 20 2026:
 * "make EBM and formula sub tabs within the feed form, so I can toggle and input for each
 * or both as needed").
 */
export type MilkPart = 'ebm' | 'formula' | 'both';

export const MILK_PARTS: Array<{ value: MilkPart; label: string }> = [
  { value: 'ebm', label: 'EBM' },
  { value: 'formula', label: 'Formula' },
  { value: 'both', label: 'Both' },
];

const hasMl = (v: number | string | null | undefined): boolean => {
  if (v === null || v === undefined) return false;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isFinite(n) && n > 0;
};

/** The part that fits these amounts; `null` when neither has milk in it. */
export const milkPartFor = (
  ebm: number | string | null | undefined,
  formula: number | string | null | undefined,
): MilkPart | null => {
  const e = hasMl(ebm);
  const f = hasMl(formula);
  if (e && f) return 'both';
  if (e) return 'ebm';
  if (f) return 'formula';
  return null;
};

/** Whether the EBM or formula field is shown for this part. */
export const showsMilk = (part: MilkPart, key: 'ebm' | 'formula'): boolean =>
  part === 'both' || part === key;
