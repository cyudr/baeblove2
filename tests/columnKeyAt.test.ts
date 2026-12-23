import { describe, expect, it } from 'vitest';
import { columnKeyAt } from '../src/hooks/useTouchInspect';

/** A strip showing screen x 100 to 200 of ten 20 px columns that start at x 40. */
const box = (left: number, width: number) => ({ left, width, right: left + width });
const strip = (count = 10) =>
  ({
    getBoundingClientRect: () => box(100, 100),
    querySelectorAll: () =>
      Array.from({ length: count }, (_, i) => ({
        // The last column has a label wider than itself.
        getBoundingClientRect: () => (i === count - 1 ? box(40 + i * 20 - 6, 32) : box(40 + i * 20, 20)),
        getAttribute: () => `day${i}`,
      })),
  }) as unknown as HTMLElement;

describe('columnKeyAt', () => {
  it('finds the column under the finger', () => {
    expect(columnKeyAt(strip(), 101)).toBe('day3');
    expect(columnKeyAt(strip(), 119)).toBe('day3');
    expect(columnKeyAt(strip(), 121)).toBe('day4');
  });

  it('stays on the columns in view when the finger leaves the strip', () => {
    expect(columnKeyAt(strip(), 10)).toBe('day3');
    expect(columnKeyAt(strip(), 400)).toBe('day7');
  });

  it('handles one column and none', () => {
    expect(columnKeyAt(strip(1), 150)).toBe('day0');
    expect(columnKeyAt(strip(0), 150)).toBeNull();
    expect(columnKeyAt(null, 150)).toBeNull();
  });
});
