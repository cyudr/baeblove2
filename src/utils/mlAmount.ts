/**
 * Milk amounts (EBM, formula, pumped volumes, stash bags) keep one decimal place, for
 * example 92.5 mL (owner ask, Dec 18 2026). Use these helpers wherever an mL value is
 * typed, saved or summed, so sums never show float noise such as 120.30000000000001.
 */

/** Decimal places kept for mL amounts. */
export const ML_DECIMALS = 1;

/** Round an mL amount to one decimal place (92.46 -> 92.5). */
export function roundMl(n: number): number {
  const f = 10 ** ML_DECIMALS;
  return Math.round(n * f) / f;
}

/** Typed text -> mL with one decimal, or null when empty or not a number. */
export function parseMl(text: string | null | undefined): number | null {
  if (text === null || text === undefined) return null;
  const t = String(text).trim().replace(',', '.');
  if (t === '') return null;
  const n = parseFloat(t);
  return Number.isFinite(n) ? roundMl(n) : null;
}

/** mL number -> display text without float noise ("92.5", "90"). */
export function formatMl(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  return String(roundMl(n));
}
