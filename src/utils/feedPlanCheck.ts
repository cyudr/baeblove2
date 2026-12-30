import { APP_CONFIG, type MilkFormulaConfig } from '../appConfig';
import { sanitizeFeedSizeLimits } from './feedSizeLimits';

/** "Keep my limits": the limits and the weight they were kept at, so the question waits for a change. */
export interface KeptFeedLimits {
  profileId: string;
  weightKg: number;
  feeds: number;
  maxFeedMl: number;
}

export interface FeedPlanOption {
  kind: 'feeds' | 'size';
  feedsPerDay: number;
  /** About how much each feed is (feeds), or the new largest feed (size). */
  ml: number;
}

export interface FeedPlanCheck {
  feedsPerDay: number;
  maxFeedMl: number;
  mostMl: number;
  targetMl: number;
  /** Middle of the feeds a day logged lately; null with too few days. */
  loggedFeeds: number | null;
  options: FeedPlanOption[];
}

const cfg = APP_CONFIG.feeding.planCheck;

/** Middle of the feeds a day over full days with a feed; null with fewer than `minDays` of them. */
export function usualFeedsPerDay(counts: number[]): number | null {
  const sorted = counts.filter((n) => n > 0).sort((a, b) => a - b);
  if (sorted.length < cfg.minDays) return null;
  const mid = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Feeds a day × the largest feed against the recommended amount. Null when the limits reach it (or
 * no largest feed is set). Otherwise the ways to reach it: more feeds, or the same feeds with a
 * larger maximum, each only while it stays a sensible number.
 */
export function checkFeedPlan(
  config: Pick<MilkFormulaConfig, 'feedsPerDay' | 'minFeedMl' | 'maxFeedMl'>,
  targetMl: number | null,
  loggedFeeds: number | null
): FeedPlanCheck | null {
  const { minFeedMl, maxFeedMl } = sanitizeFeedSizeLimits(config);
  const { feedsPerDay } = config;
  if (maxFeedMl === null || targetMl === null || targetMl <= 0 || !(feedsPerDay > 0)) return null;
  const mostMl = Math.round(feedsPerDay * maxFeedMl);
  if (targetMl - mostMl < cfg.minShortMl) return null;

  const options: FeedPlanOption[] = [];
  const fewest = Math.ceil(targetMl / maxFeedMl);
  const feeds = Math.max(fewest, loggedFeeds ?? 0);
  const enough = (n: number) => n <= cfg.maxFeeds && (minFeedMl === null || targetMl / n >= minFeedMl);
  const chosen = enough(feeds) ? feeds : enough(fewest) ? fewest : null;
  if (chosen !== null) options.push({ kind: 'feeds', feedsPerDay: chosen, ml: Math.round(targetMl / chosen) });
  const larger = Math.ceil(targetMl / feedsPerDay / cfg.sizeStepMl) * cfg.sizeStepMl;
  if (larger <= cfg.maxFeedMl) options.push({ kind: 'size', feedsPerDay, ml: larger });
  return { feedsPerDay, maxFeedMl, mostMl, targetMl, loggedFeeds, options };
}

/** True while the same limits were kept and the weight has not changed enough to ask again. */
export function isFeedPlanKept(kept: KeptFeedLimits[], profileId: string, weightKg: number | null, check: FeedPlanCheck): boolean {
  const last = kept.filter((k) => k?.profileId === profileId).at(-1);
  if (!last || last.feeds !== check.feedsPerDay || last.maxFeedMl !== check.maxFeedMl) return false;
  return weightKg === null || Math.abs(weightKg - last.weightKg) < cfg.askAgainKg;
}
