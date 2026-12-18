import { APP_CONFIG } from '../appConfig';

/**
 * Quick amount chips for one milk (EBM or formula): the amounts this child is fed most often,
 * smallest first. `recentMl` = that milk's amount in recent feeds, newest first (0 / null skipped).
 * With too little history the list is filled from the config defaults.
 */
export function feedQuickAmounts(
  recentMl: ReadonlyArray<number | null | undefined>,
  cfg: { count: number; lookbackFeeds: number; roundToMl: number; defaultsMl: readonly number[] } = APP_CONFIG
    .feeding.quickAmounts,
): number[] {
  const step = Math.max(1, cfg.roundToMl);
  const counts = new Map<number, { n: number; firstSeen: number }>();
  let seen = 0;
  for (const raw of recentMl) {
    if (seen >= cfg.lookbackFeeds) break;
    if (raw === null || raw === undefined || !(raw > 0)) continue;
    const v = Math.max(step, Math.round(raw / step) * step);
    const c = counts.get(v);
    if (c) c.n += 1;
    else counts.set(v, { n: 1, firstSeen: seen });
    seen += 1;
  }
  // Most often first; ties go to the more recent amount.
  const picked = [...counts.entries()]
    .sort((a, b) => b[1].n - a[1].n || a[1].firstSeen - b[1].firstSeen)
    .slice(0, cfg.count)
    .map(([v]) => v);
  for (const d of cfg.defaultsMl) {
    if (picked.length >= cfg.count) break;
    if (!picked.includes(d)) picked.push(d);
  }
  return picked.sort((a, b) => a - b);
}
