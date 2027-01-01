import { describe, expect, it } from 'vitest';
import { placeRingTimes, ringPath, ringPieces } from '../src/lib/milkRing';

const round = (v: number) => Math.round(v * 1000) / 1000;
const pieces = (feeds: number[], whole: number) => ringPieces(feeds, whole, 0.01).map((p) => [round(p.start), round(p.end)]);

describe('ringPieces', () => {
  it('puts a break between feeds and none after the last', () => {
    expect(pieces([100, 50], 400)).toEqual([[0, 0.24], [0.25, 0.375]]);
  });

  it('also breaks between the last and first feed on a full ring, but not for a single feed', () => {
    expect(pieces([200, 200], 400)).toEqual([[0, 0.49], [0.5, 0.99]]);
    expect(pieces([400], 400)).toEqual([[0, 1]]);
  });

  it('still shows a very small feed', () => {
    expect(pieces([4, 100], 400)).toEqual([[0, 0.005], [0.01, 0.26]]);
  });
});

describe('ringPath', () => {
  it('never draws a whole ring as an empty arc', () => {
    const [from, to] = ringPath(0, 1, 40, 50).match(/-?[\d.]+ -?[\d.]+(?=[AL])/g) as string[];
    expect(from).not.toBe(to);
  });
});

describe('placeRingTimes', () => {
  it('gives every usual feed its time, outside the ring', () => {
    const placed = placeRingTimes(ringPieces([165, 165, 165, 160, 160, 130], 945, 0.01), 54, 26, 8);
    expect(placed.every((p) => p !== null && Math.hypot(p.x, p.y) > 54)).toBe(true);
  });

  it('leaves out the time of a small feed with no room beside a larger one', () => {
    const placed = placeRingTimes(ringPieces([10, 10, 150, 150], 900, 0.01), 54, 26, 8);
    expect(placed.map((p) => p !== null)).toEqual([true, false, true, true]);
  });
});
