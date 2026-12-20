/**
 * Weigh-in with clothes on (Dec 2026): the parent types the scale reading (raw weight) and
 * the clothes weight; the weight saved in `growth.daily_weight` is raw − clothes.
 * Both inputs are also saved (`growth.raw_weight`, `growth.clothes_weight`).
 */
export function computeNetWeight(
  rawText: string,
  clothesText: string
): { netWeight: number | null; scaleError: string | null } {
  const raw = rawText.trim() !== '' ? parseFloat(rawText) : null;
  const clothes = clothesText.trim() !== '' ? parseFloat(clothesText) : null;
  if (raw === null || !Number.isFinite(raw)) {
    return {
      netWeight: null,
      scaleError: clothes !== null && clothes > 0 ? 'Enter the raw weight from the scale too.' : null,
    };
  }
  const c = clothes !== null && Number.isFinite(clothes) ? clothes : 0;
  if (c < 0) return { netWeight: null, scaleError: 'Clothes weight cannot be below 0.' };
  // Round to whole grams so 5.32 − 0.15 is 5.17, not 5.170000000000001.
  const net = Math.round((raw - c) * 1000) / 1000;
  if (net <= 0) return { netWeight: null, scaleError: 'Clothes weight must be less than the raw weight.' };
  return { netWeight: net, scaleError: null };
}
