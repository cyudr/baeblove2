import { describe, expect, it } from 'vitest';
import { formatMl, parseMl, roundMl } from '../src/utils/mlAmount';

describe('mL amounts keep one decimal', () => {
  it('parses typed text to one decimal', () => {
    expect(parseMl('92.5')).toBe(92.5);
    expect(parseMl('92.46')).toBe(92.5);
    expect(parseMl('92,4')).toBe(92.4);
    expect(parseMl('90')).toBe(90);
    expect(parseMl('')).toBeNull();
    expect(parseMl('  ')).toBeNull();
    expect(parseMl('abc')).toBeNull();
    expect(parseMl(undefined)).toBeNull();
  });

  it('sums without float noise', () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(roundMl(0.1 + 0.2)).toBe(0.3);
    expect(formatMl(90.1 + 30.2)).toBe('120.3');
    expect(formatMl(90)).toBe('90');
    expect(formatMl(null)).toBe('');
  });
});
