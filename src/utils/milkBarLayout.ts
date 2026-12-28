import { APP_CONFIG } from '../appConfig';
import type { DailyFeedEntry, DailyRoutineBucket } from './careInterpreter';

/**
 * Height of the rows above and below the bar: a time, and a breastfeed's minutes beyond it. The same
 * on every day of the strip, so the bars join.
 */
export const MILK_BAR_LABEL_ROW = 'h-[1.75rem]';

/** A breastfeed on the Milk intake bar: no millilitres, so it gets a slot of its own between the feeds. */
export interface BreastfeedSlot {
  key: string;
  /** Millilitres fed before it that day: where on the bar its slot is cut in. */
  atMl: number;
  time: string;
  /** Minutes at the breast (0 when not logged). */
  durationMin: number;
  /** Milk from a bottle in the same feed, mL (0 for a breastfeed alone). */
  withMl: number;
  loggedBy: string[];
  recordIds: number[];
}

/** The day's breastfeeds in time order, also those that were followed by a bottle in the same feed. */
export function breastfeedSlots(bucket: Pick<DailyRoutineBucket, 'feedEntries' | 'breastfeedEntries'>): BreastfeedSlot[] {
  const slots: Array<BreastfeedSlot & { sortKey: string }> = [];
  const feeds: DailyFeedEntry[] = bucket.feedEntries ?? [];
  const mlBefore = (sortKey: string) =>
    feeds.reduce((sum, f) => (f.sortKey < sortKey ? sum + Math.max(0, f.totalMl) : sum), 0);
  for (const b of bucket.breastfeedEntries ?? []) {
    slots.push({
      key: `alone-${b.sortKey}`,
      sortKey: b.sortKey,
      atMl: mlBefore(b.sortKey),
      time: b.time,
      durationMin: b.durationMin,
      withMl: 0,
      loggedBy: b.loggedBy ?? [],
      recordIds: b.recordIds ?? [],
    });
  }
  for (const f of feeds) {
    if (!f.hasBreastfeed) continue;
    slots.push({
      key: `with-${f.sortKey}`,
      sortKey: f.sortKey,
      atMl: mlBefore(f.sortKey),
      time: f.time,
      durationMin: f.breastfeedMin ?? 0,
      withMl: f.totalMl,
      loggedBy: f.loggedBy ?? [],
      recordIds: f.recordIds ?? [],
    });
  }
  return slots.sort((a, b) => a.sortKey.localeCompare(b.sortKey)).map(({ sortKey: _sortKey, ...slot }) => slot);
}

export interface MilkBarScale {
  /** Width of slot `index`, % of the bar: as wide as the breastfeed was long. */
  slotPct: (index: number) => number;
  /** Where milk that starts at `ml` begins, % (after the slots cut in there). */
  startPct: (ml: number) => number;
  /** Where milk that ends at `ml` stops, % (before the slots cut in there). */
  endPct: (ml: number) => number;
  /** Left edge of slot `index`, %. */
  slotLeftPct: (index: number) => number;
}

/** Millilitres to a place on the bar, with room kept for the breastfeed slots. No slots: plain ml / scale. */
export function milkBarScale(
  slots: Pick<BreastfeedSlot, 'atMl' | 'durationMin'>[],
  scaleMaxMl: number
): MilkBarScale {
  const cfg = APP_CONFIG.charts.milkIntakeBar;
  const wanted = slots.map((s) =>
    Math.max(cfg.breastfeedMinWidthPct, Math.min(cfg.breastfeedMaxWidthPct, s.durationMin * cfg.breastfeedPctPerMin))
  );
  const wantedTotal = wanted.reduce((sum, w) => sum + w, 0);
  // A day with many breastfeeds shrinks them all alike, so a longer one stays wider.
  const shrink = wantedTotal > cfg.breastfeedSlotsMaxPct ? cfg.breastfeedSlotsMaxPct / wantedTotal : 1;
  const widths = wanted.map((w) => w * shrink);
  const milkPct = 100 - wantedTotal * shrink;
  // Sums of decimals: a hundredth of a millilitre apart is the same place.
  const eps = 0.01;
  const at = (ml: number) => (Math.max(0, ml) / Math.max(1, scaleMaxMl)) * milkPct;
  const slotsWhere = (test: (atMl: number, index: number) => boolean) =>
    widths.reduce((sum, w, i) => (test(slots[i].atMl, i) ? sum + w : sum), 0);
  const clamp = (pct: number) => Math.max(0, Math.min(100, pct));
  return {
    slotPct: (index) => widths[index],
    startPct: (ml) => clamp(at(ml) + slotsWhere((atMl) => atMl <= ml + eps)),
    endPct: (ml) => clamp(at(ml) + slotsWhere((atMl) => atMl < ml - eps)),
    slotLeftPct: (index) => clamp(at(slots[index].atMl) + slotsWhere((_atMl, i) => i < index)),
  };
}
