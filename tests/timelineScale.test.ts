import { describe, expect, it } from 'vitest';
import { feedMark, timelineDotScale } from '../src/utils/timelineScale';

describe('day timeline dots (src/utils/timelineScale.ts)', () => {
  it('never lets two neighbouring dots overlap when there is room for the smallest dot', () => {
    const xs = [10, 22, 40, 200, 214];
    const scale = timelineDotScale(320, 8, xs);
    const radii = xs.map((_, i) => scale.radius(1, i));
    for (let i = 1; i < xs.length; i += 1) {
      expect(radii[i - 1] + radii[i]).toBeLessThanOrEqual(xs[i] - xs[i - 1]);
    }
  });

  it('keeps marks logged minutes apart at the smallest readable size', () => {
    const scale = timelineDotScale(320, 8, [100, 102]);
    expect(scale.radius(1, 0)).toBe(scale.minR);
    expect(scale.radius(1, 1)).toBe(scale.minR);
  });

  it('gives a lone dot the full size for the largest value', () => {
    const scale = timelineDotScale(320, 8, [100]);
    expect(scale.radius(1, 0)).toBeCloseTo(scale.maxR);
    expect(scale.radius(0, 0)).toBeLessThanOrEqual(scale.radius(1, 0));
  });

  it('uses a given largest radius when one is passed', () => {
    const scale = timelineDotScale(320, 6, [100], { maxR: 9 });
    expect(scale.maxR).toBe(9);
    expect(scale.radius(1, 0)).toBeCloseTo(9);
  });
});

describe('feedMark', () => {
  it('keeps short feeds as dots', () => {
    expect(feedMark(100, 105, 4)).toEqual({ kind: 'dot', cx: 100, r: 4 });
  });
  it('stretches a feed over its duration with about the dot area', () => {
    const m = feedMark(100, 120, 6);
    expect(m.kind).toBe('pill');
    if (m.kind !== 'pill') return;
    expect(m.width).toBe(20);
    expect(m.width * m.height).toBeCloseTo(Math.PI * 36, 5);
  });
  it('never gets thinner than the minimum height', () => {
    const m = feedMark(0, 400, 3);
    expect(m.kind === 'pill' && m.height).toBe(3);
  });
});
