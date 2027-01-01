/**
 * Geometry of the "Feeding today" milk ring (owner, Jan 1 2027): one piece per feed in time order with a
 * break after each, today's projected feeds after the logged ones, and each feed's time outside the ring.
 * Angles are turns (0 to 1) clockwise from the top.
 */
export interface RingPiece {
  start: number;
  /** End of the drawn piece, before the break. */
  end: number;
}

/**
 * Where each feed sits on the ring. The break is cut from the feed's own piece, so every feed still starts
 * where the milk before it adds up to; a very small feed gets a smaller break.
 */
export function ringPieces(feedsMl: number[], wholeMl: number, gap: number): RingPiece[] {
  const full = feedsMl.reduce((sum, ml) => sum + ml, 0) >= wholeMl - 0.05;
  let before = 0;
  return feedsMl.map((ml, i) => {
    const start = before / wholeMl;
    const length = ml / wholeMl;
    before += ml;
    // On a full ring the last feed meets the first one, so it needs a break too.
    const hasBreak = i < feedsMl.length - 1 || (full && feedsMl.length > 1);
    return { start, end: start + length - (hasBreak ? Math.min(gap, length / 2) : 0) };
  });
}

/** A point on a circle around 0,0. */
export const ringPoint = (turn: number, r: number): [number, number] => [
  r * Math.sin(turn * 2 * Math.PI),
  -r * Math.cos(turn * 2 * Math.PI),
];

/** Outline of a piece of the ring between two radii. */
export function ringPath(start: number, end: number, inner: number, outer: number): string {
  // A whole circle cannot be one arc: it would start and end on the same point.
  const to = Math.min(end, start + 0.9999);
  const large = to - start > 0.5 ? 1 : 0;
  const p = (turn: number, r: number) => ringPoint(turn, r).map((v) => v.toFixed(2)).join(' ');
  return `M${p(start, outer)}A${outer} ${outer} 0 ${large} 1 ${p(to, outer)}L${p(to, inner)}A${inner} ${inner} 0 ${large} 0 ${p(start, inner)}Z`;
}

/**
 * Where each piece's time goes: outside the ring beside the middle of its piece. A time that would touch
 * another is left out, larger feeds first (a tap on the piece still shows it).
 */
export function placeRingTimes(pieces: RingPiece[], edge: number, width: number, height: number): ({ x: number; y: number } | null)[] {
  const out: ({ x: number; y: number } | null)[] = pieces.map(() => null);
  const placed: { x: number; y: number }[] = [];
  const order = pieces.map((_, i) => i).sort((a, b) => pieces[b].end - pieces[b].start - (pieces[a].end - pieces[a].start) || a - b);
  for (const i of order) {
    const [ux, uy] = ringPoint((pieces[i].start + pieces[i].end) / 2, 1);
    const r = edge + (Math.abs(ux) * width) / 2 + (Math.abs(uy) * height) / 2;
    const at = { x: ux * r, y: uy * r };
    if (placed.some((p) => Math.abs(p.x - at.x) < width + 2 && Math.abs(p.y - at.y) < height)) continue;
    placed.push(at);
    out[i] = at;
  }
  return out;
}
