/**
 * Planned feeds on the Milk intake bar with the changes made by hand (tap a projected slice).
 * A changed feed keeps its time and amount. Suggested feeds close to it are replaced by it, and
 * the suggested feeds left share what is still to go, so the day still heads for its total.
 */

/** One change: a planned feed at HH:MM with this many mL (0 = skip a suggested feed there). */
export interface MilkPlanEdit {
  time: string;
  ml: number;
}

export interface PlannedFeedSlot {
  /** When the feed is planned (local ms). */
  atMs: number;
  volumeMl: number;
  /** True when this feed was set by hand. */
  edited: boolean;
}

/** Local ms of HH:MM on a YYYY-MM-DD day, or null when either is not valid. */
export function planTimeMs(dateYmd: string, hhmm: string): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd);
  const t = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!d || !t) return null;
  const h = Number(t[1]);
  const m = Number(t[2]);
  if (h > 23 || m > 59) return null;
  return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), h, m, 0, 0).getTime();
}

/**
 * Merges the suggested feeds with the hand changes for one day.
 * @param suggested the suggested feeds (times and amounts) before any change
 * @param edits the day's changes; their times are on dateYmd
 * @param totalMl what all planned feeds together should add up to
 * @param opts.replaceWithinMin a suggested feed this close to a change is dropped
 * @param opts.maxPerFeedMl a suggested feed never gets more than this
 * @param opts.roundTo amounts of the suggested feeds are rounded to this (mL)
 */
export function applyMilkPlanEdits(
  suggested: Array<{ atMs: number; volumeMl: number }>,
  edits: MilkPlanEdit[],
  dateYmd: string,
  totalMl: number,
  opts: { replaceWithinMin: number; maxPerFeedMl?: number | null; roundTo?: number }
): PlannedFeedSlot[] {
  const fixed = edits
    .map((e) => ({ atMs: planTimeMs(dateYmd, e.time), ml: Math.max(0, Number(e.ml) || 0) }))
    .filter((e): e is { atMs: number; ml: number } => e.atMs !== null);
  if (fixed.length === 0) {
    return suggested.map((s) => ({ atMs: s.atMs, volumeMl: s.volumeMl, edited: false }));
  }
  const windowMs = Math.max(0, opts.replaceWithinMin) * 60_000;
  const kept = suggested.filter((s) => fixed.every((f) => Math.abs(f.atMs - s.atMs) >= windowMs));
  const fixedMl = fixed.reduce((sum, f) => sum + f.ml, 0);
  const roundTo = opts.roundTo && opts.roundTo > 0 ? opts.roundTo : 1;
  let share = kept.length > 0 ? Math.max(0, totalMl - fixedMl) / kept.length : 0;
  if (opts.maxPerFeedMl && opts.maxPerFeedMl > 0) share = Math.min(share, opts.maxPerFeedMl);
  share = Math.round(share / roundTo) * roundTo;
  const slots: PlannedFeedSlot[] = [
    ...fixed.filter((f) => f.ml > 0).map((f) => ({ atMs: f.atMs, volumeMl: f.ml, edited: true })),
    ...(share > 0 ? kept.map((s) => ({ atMs: s.atMs, volumeMl: share, edited: false })) : []),
  ];
  return slots.sort((a, b) => a.atMs - b.atMs);
}
