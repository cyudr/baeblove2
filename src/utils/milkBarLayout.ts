import { APP_CONFIG } from '../appConfig';
import type { DailyRoutineBucket } from './careInterpreter';
import { roundMl } from './mlAmount';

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
  loggedBy: string[];
  recordIds: number[];
}

/** Milk on the bar given in one go: a feed, or the part of it before or after a breastfeed. */
export interface MilkSlice {
  key: string;
  startMl: number;
  endMl: number;
  /** How much of it is EBM; the rest is formula. */
  ebmMl: number;
  time: string;
  loggedBy: string[];
  recordIds: number[];
}

/** What the bar draws from left to right, each with its own time. */
export type MilkBarItem = { kind: 'milk'; slice: MilkSlice } | { kind: 'breast'; slot: BreastfeedSlot };

/**
 * The day's bottles and breastfeeds in time order. A feed that holds both (they count as one feed)
 * is taken apart, so every slice and every label keeps the time its own record was logged at.
 */
export function milkBarItems(bucket: Pick<DailyRoutineBucket, 'feedEntries' | 'breastfeedEntries'>): MilkBarItem[] {
  const feeds = [
    ...(bucket.feedEntries ?? []).map((feed) => ({ sortKey: feed.sortKey, feed, latch: null })),
    ...(bucket.breastfeedEntries ?? []).map((latch) => ({ sortKey: latch.sortKey, feed: null, latch })),
  ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const items: MilkBarItem[] = [];
  let ml = 0;
  const addMilk = (slice: Omit<MilkSlice, 'startMl' | 'endMl'>, amount: number) => {
    items.push({ kind: 'milk', slice: { ...slice, startMl: ml, endMl: ml + amount } });
    ml += amount;
  };
  for (const { sortKey, feed, latch } of feeds) {
    if (latch) {
      const { time, durationMin, loggedBy = [], recordIds = [] } = latch;
      items.push({ kind: 'breast', slot: { key: sortKey, atMl: ml, time, durationMin, loggedBy, recordIds } });
      continue;
    }
    if (!feed || feed.totalMl <= 0) continue;
    if (!feed.parts) {
      const { time, loggedBy = [], recordIds = [] } = feed;
      addMilk({ key: sortKey, time, loggedBy, recordIds, ebmMl: feed.ebmMl }, feed.totalMl);
      continue;
    }
    const firstOfFeed = items.length;
    for (const part of feed.parts) {
      const key = `${sortKey}-${part.id}`;
      const loggedBy = part.name ? [part.name] : [];
      const last = items.length > firstOfFeed ? items[items.length - 1] : null;
      if (part.isLatch) {
        if (last?.kind === 'breast') {
          // One side, then the other: one breastfeed.
          last.slot.durationMin += part.breastMin;
          last.slot.recordIds.push(part.id);
          last.slot.loggedBy.push(...loggedBy);
        } else {
          items.push({
            kind: 'breast',
            slot: { key, atMl: ml, time: part.time, durationMin: part.breastMin, loggedBy, recordIds: [part.id] },
          });
        }
      }
      if (part.ml <= 0) continue;
      if (!part.isLatch && last?.kind === 'milk') {
        last.slice.endMl += part.ml;
        last.slice.ebmMl += part.ebmMl;
        ml += part.ml;
        last.slice.recordIds.push(part.id);
        last.slice.loggedBy.push(...loggedBy);
      } else {
        addMilk(
          { key: `${key}-milk`, time: part.time, loggedBy: [...loggedBy], recordIds: [part.id], ebmMl: part.ebmMl },
          part.ml
        );
      }
    }
  }
  return items;
}

/** The breastfeeds among the items, in time order. */
export function breastfeedSlots(items: MilkBarItem[]): BreastfeedSlot[] {
  return items.flatMap((item) => (item.kind === 'breast' ? [item.slot] : []));
}

/** The bottles among the items, in time order. */
export function milkSlices(items: MilkBarItem[]): MilkSlice[] {
  return items.flatMap((item) => (item.kind === 'milk' ? [item.slice] : []));
}

/** One colour on the bar. */
export interface MilkFill {
  key: string;
  milk: 'ebm' | 'formula';
  ml: number;
  time: string;
  leftPct: number;
  widthPct: number;
}

/** The colours of the bottles, each at its own place; a bottle with both shows its EBM first. */
export function milkFills(slices: MilkSlice[], scale: Pick<MilkBarScale, 'startPct' | 'endPct'>): MilkFill[] {
  return slices.flatMap(({ key, startMl, endMl, ebmMl, time }) => {
    const leftPct = scale.startPct(startMl);
    const widthPct = scale.endPct(endMl) - leftPct;
    const ebmPct = widthPct * Math.min(1, ebmMl / (endMl - startMl));
    const formulaMl = roundMl(endMl - startMl - ebmMl);
    const fills: MilkFill[] = [];
    if (ebmMl > 0) fills.push({ key: `${key}-ebm`, milk: 'ebm', ml: roundMl(ebmMl), time, leftPct, widthPct: ebmPct });
    if (formulaMl > 0) {
      fills.push({ key: `${key}-formula`, milk: 'formula', ml: formulaMl, time, leftPct: leftPct + ebmPct, widthPct: widthPct - ebmPct });
    }
    return fills;
  });
}

export interface MilkBarScale {
  /** Width of slot `index`, % of the bar: a longer breastfeed is wider. */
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
    Math.min(cfg.breastfeedMaxWidthPct, cfg.breastfeedIconWidthPct + s.durationMin * cfg.breastfeedPctPerMin)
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
