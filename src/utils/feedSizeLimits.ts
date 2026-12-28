import type { MilkFormulaConfig } from '../appConfig';

/**
 * Minimum and maximum feed size (mL) set by the user in the Milk Intake Formula pop-up (owner,
 * Dec 21 2026). They are an additional clamp on top of the per-feed range worked out from the
 * daily range ÷ feeds a day. Stored as JSON in the `prepNote` text column of the profile's
 * `milk_formula_config` row in `appConfig` (that column is otherwise only used by scoop rows),
 * so they sync through the database without a schema change.
 */
export interface FeedSizeLimits {
  minFeedMl: number | null;
  maxFeedMl: number | null;
}

const clean = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
};

/** The limits as valid numbers (null = not set); a minimum above the maximum drops the maximum. */
export function sanitizeFeedSizeLimits(input: { minFeedMl?: unknown; maxFeedMl?: unknown } | null | undefined): FeedSizeLimits {
  const minFeedMl = clean(input?.minFeedMl);
  let maxFeedMl = clean(input?.maxFeedMl);
  if (minFeedMl !== null && maxFeedMl !== null && maxFeedMl < minFeedMl) maxFeedMl = null;
  return { minFeedMl, maxFeedMl };
}

/** Reads the limits from a milk_formula_config row's prepNote; anything else gives no limits. */
export function parseFeedSizeNote(prepNote: string | null | undefined): FeedSizeLimits {
  if (!prepNote || prepNote.trim()[0] !== '{') return { minFeedMl: null, maxFeedMl: null };
  try {
    const obj = JSON.parse(prepNote) as Record<string, unknown>;
    return sanitizeFeedSizeLimits({ minFeedMl: obj.minFeedMl, maxFeedMl: obj.maxFeedMl });
  } catch {
    return { minFeedMl: null, maxFeedMl: null };
  }
}

/**
 * Whether breastfeeds move the next feed time, from the same prepNote. Only "off" is saved, so a row
 * without it (or one that cannot be read) counts them.
 */
export function parseBreastfeedsCount(prepNote: string | null | undefined): boolean {
  if (!prepNote || prepNote.trim()[0] !== '{') return true;
  try {
    return (JSON.parse(prepNote) as Record<string, unknown>).breastfeedsCountForNextFeed !== false;
  } catch {
    return true;
  }
}

/** The prepNote text for the limits and the breastfeed switch; null when none is set. */
export function buildFeedSizeNote(
  config: Pick<MilkFormulaConfig, 'minFeedMl' | 'maxFeedMl' | 'breastfeedsCountForNextFeed'>
): string | null {
  const { minFeedMl, maxFeedMl } = sanitizeFeedSizeLimits(config);
  const breastfeedsOff = config.breastfeedsCountForNextFeed === false;
  if (minFeedMl === null && maxFeedMl === null && !breastfeedsOff) return null;
  return JSON.stringify({
    ...(minFeedMl !== null ? { minFeedMl } : {}),
    ...(maxFeedMl !== null ? { maxFeedMl } : {}),
    ...(breastfeedsOff ? { breastfeedsCountForNextFeed: false } : {}),
  });
}

/**
 * The per-feed range with the user's limits applied on top: never below the minimum feed size,
 * never above the maximum. Where the two disagree with the worked-out range, the user's limit wins.
 */
export function clampPerFeedRange(
  rangeMinMl: number | null,
  rangeMaxMl: number | null,
  limits: Pick<MilkFormulaConfig, 'minFeedMl' | 'maxFeedMl'> | null | undefined
): { minMl: number | null; maxMl: number | null } {
  const { minFeedMl, maxFeedMl } = sanitizeFeedSizeLimits(limits);
  let minMl = rangeMinMl;
  let maxMl = rangeMaxMl;
  if (minMl !== null && minFeedMl !== null) minMl = Math.max(minMl, minFeedMl);
  if (maxMl !== null && maxFeedMl !== null) maxMl = Math.min(maxMl, maxFeedMl);
  if (minMl !== null && maxMl !== null && minMl > maxMl) {
    // The worked-out range falls outside the user's limits: the limit that was set wins.
    if (maxFeedMl !== null && maxMl === maxFeedMl) minMl = maxMl;
    else maxMl = minMl;
  }
  return { minMl: minMl !== null ? Math.round(minMl) : null, maxMl: maxMl !== null ? Math.round(maxMl) : null };
}
