import type { DailyRoutineBucket } from '../utils/careInterpreter';

export interface MilkRingArc {
  kind: 'ebm' | 'formula';
  /** Where the arc starts and how long it is, along the ring's outline. */
  start: number;
  length: number;
}

/**
 * The day's feeds as arcs around the milk ring, in time order, with a break after each feed (owner, Jan 1
 * 2027). A feed of both milks is one piece in two colours. The break is cut from the feed's own arc, so
 * every feed still starts where the milk before it adds up to; a very small feed gets a smaller break.
 */
export function milkRingArcs(
  feeds: Pick<DailyRoutineBucket['feedEntries'][number], 'ebmMl' | 'formulaMl'>[],
  wholeMl: number,
  outline: number,
  gap: number,
): MilkRingArc[] {
  const measured = feeds.filter((f) => f.ebmMl + f.formulaMl > 0);
  const totalMl = measured.reduce((sum, f) => sum + f.ebmMl + f.formulaMl, 0);
  // On a full ring the last feed meets the first one, so it needs a break too.
  const full = totalMl >= wholeMl - 0.05;
  const arcs: MilkRingArc[] = [];
  let before = 0;
  measured.forEach((f, i) => {
    const ml = f.ebmMl + f.formulaMl;
    const start = (before / wholeMl) * outline;
    const length = (ml / wholeMl) * outline;
    const hasBreak = i < measured.length - 1 || (full && measured.length > 1);
    const drawn = hasBreak ? length - Math.min(gap, length / 2) : length;
    const ebm = (f.ebmMl / ml) * drawn;
    if (f.ebmMl > 0) arcs.push({ kind: 'ebm', start, length: ebm });
    if (f.formulaMl > 0) arcs.push({ kind: 'formula', start: start + ebm, length: drawn - ebm });
    before += ml;
  });
  return arcs;
}
