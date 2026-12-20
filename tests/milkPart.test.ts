import { describe, expect, it } from 'vitest';
import { milkPartFor, showsMilk } from '../src/utils/milkPart';

describe('milkPartFor', () => {
  it('picks the part from the amounts', () => {
    expect(milkPartFor(60, 40)).toBe('both');
    expect(milkPartFor(60, null)).toBe('ebm');
    expect(milkPartFor('0', '90')).toBe('formula');
    expect(milkPartFor(null, '')).toBeNull();
    expect(milkPartFor(0, 0)).toBeNull();
  });
});

describe('showsMilk', () => {
  it('shows one field or both', () => {
    expect(showsMilk('ebm', 'ebm')).toBe(true);
    expect(showsMilk('ebm', 'formula')).toBe(false);
    expect(showsMilk('formula', 'ebm')).toBe(false);
    expect(showsMilk('both', 'formula')).toBe(true);
  });
});
