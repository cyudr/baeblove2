/**
 * Dot sizes for day timelines (Overview "Feeding today", the Rhythm day views).
 * Dots follow the width of the timeline and never grow into their neighbours, so a narrow
 * phone or a busy day keeps every mark readable.
 */
export interface TimelineDotScale {
  /** Radius of the smallest and the largest dot, in px. */
  minR: number;
  maxR: number;
  /** Radius for a value between 0 and 1 (share of the day's largest), limited by the neighbours. */
  radius: (share: number, index: number) => number;
  /** Radius for a value between 0 and 1, not limited by the neighbours (sizes a stretched feed). */
  size: (share: number) => number;
}

/**
 * @param trackWidth  width of the timeline in px
 * @param trackHeight thickness of the timeline bar in px
 * @param xs          x position of every dot, in the order `radius` will be asked for them
 * @param opts.maxR   largest dot radius, when a lane needs a wider size range than the default
 */
export function timelineDotScale(
  trackWidth: number,
  trackHeight: number,
  xs: number[],
  opts: { maxR?: number } = {},
): TimelineDotScale {
  // Largest dot: a little taller than the bar, growing gently on wide screens.
  const maxR = opts.maxR ?? Math.min(trackHeight * 1.5, Math.max(trackHeight * 0.85, trackWidth / 64));
  const minR = Math.max(2.5, trackHeight * 0.5);
  const sorted = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x);
  const room = new Array<number>(xs.length).fill(Infinity);
  sorted.forEach((d, k) => {
    const left = k > 0 ? d.x - sorted[k - 1].x : Infinity;
    const right = k < sorted.length - 1 ? sorted[k + 1].x - d.x : Infinity;
    // Half the gap to the nearest neighbour, less a hairline so two dots never touch.
    room[d.i] = Math.min(left, right) / 2 - 0.5;
  });
  const size = (share: number) => minR + (maxR - minR) * Math.min(1, Math.max(0, share));
  return {
    minR,
    maxR,
    size,
    radius: (share, index) => {
      const wanted = size(share);
      // Marks logged minutes apart may touch, but never shrink below the smallest readable dot.
      return Math.max(minR, Math.min(wanted, room[index] ?? Infinity));
    },
  };
}

/** How a feed is drawn on a day timeline: a dot, or a pill stretched over the feed's duration. */
export type FeedMark =
  | { kind: 'dot'; cx: number; r: number }
  | { kind: 'pill'; x: number; width: number; height: number };

/**
 * A feed with a duration is stretched from its start to its end, and its height is chosen so the
 * pill covers about the same area as the dot would (π r²): the amount reads as area, the length
 * as how long the feed took. Feeds too short to be wider than their dot stay dots.
 *
 * @param xStart x of the feed's start
 * @param xEnd   x of the feed's end (start + duration); equal to xStart without a duration
 * @param r      the dot radius for this feed's amount
 * @param minHeight thinnest pill, so a small long feed stays visible
 */
export function feedMark(xStart: number, xEnd: number, r: number, minHeight = 3): FeedMark {
  const width = xEnd - xStart;
  if (!(width > 2 * r)) return { kind: 'dot', cx: xStart, r };
  const height = Math.min(2 * r, Math.max(minHeight, (Math.PI * r * r) / width));
  return { kind: 'pill', x: xStart, width, height };
}
