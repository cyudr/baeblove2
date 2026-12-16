/** Number wording shared by every tab (style harmonisation H9, Dec 2026). */

/** 1 -> "1st", 22 -> "22nd", 47 -> "47th". */
export function ordinalNumber(n: number): string {
  const v = Math.round(n);
  const mod100 = Math.abs(v) % 100;
  const mod10 = Math.abs(v) % 10;
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : mod10 === 1 ? 'st' : mod10 === 2 ? 'nd' : mod10 === 3 ? 'rd' : 'th';
  return `${v}${suffix}`;
}

/** "47th percentile" (whole number, spelled out). Accepts numbers or numeric strings such as "47.2". */
export function formatPercentile(p: number | string | null | undefined): string {
  const n = typeof p === 'string' ? parseFloat(p) : p;
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  return `${ordinalNumber(n)} percentile`;
}
