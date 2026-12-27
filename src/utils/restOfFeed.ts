import { APP_CONFIG } from '../appConfig';
import type { RoutineRecord } from '../types';
import { clusterFeedSessions, parseRoutineRecordLocalTimestamp } from './care/routineBuckets';

/**
 * A feed given in two bottles (a small one with the medicine in it, then the rest): the amount
 * left of the usual feed when a new feed is logged at `atMs`, soon after a small bottle. Null when the
 * last bottle was a full feed, too long ago, or a top-up after a full feed.
 */
export function restOfFeedMl(records: RoutineRecord[], usualFeedMl: number | null, atMs: number): number | null {
  const cfg = APP_CONFIG.feeding.restOfFeed;
  if (!usualFeedMl || usualFeedMl <= 0 || !Number.isFinite(atMs)) return null;
  const before = records.filter((r) => {
    const ts = parseRoutineRecordLocalTimestamp(r);
    return ts !== null && ts <= atMs;
  });
  const sessions = clusterFeedSessions(before).filter((s) => s.startMs !== null);
  const last = sessions[sessions.length - 1];
  if (!last || last.lastRawMs === null || last.hasUnmeasuredFeed || last.hasBreastfeed || last.totalMl <= 0) return null;
  if (atMs - last.lastRawMs > cfg.withinMin * 60_000) return null;
  if (last.totalMl >= cfg.smallRatio * usualFeedMl) return null;
  const previous = sessions[sessions.length - 2];
  if (
    previous &&
    previous.totalMl >= cfg.smallRatio * usualFeedMl &&
    last.startMs! - previous.startMs! < cfg.topUpWithinMin * 60_000
  ) {
    return null;
  }
  const rest = Math.round((usualFeedMl - last.totalMl) / cfg.roundToMl) * cfg.roundToMl;
  return rest > 0 ? rest : null;
}
