import { describe, expect, it } from 'vitest';
import { computeNetWeight } from '../src/utils/growthScale';

describe('computeNetWeight', () => {
  it('subtracts clothes from the raw weight in whole grams', () => {
    expect(computeNetWeight('5.32', '0.15')).toEqual({ netWeight: 5.17, scaleError: null });
  });
  it('treats empty clothes as weighed bare', () => {
    expect(computeNetWeight('4.2', '')).toEqual({ netWeight: 4.2, scaleError: null });
  });
  it('is empty when nothing is typed', () => {
    expect(computeNetWeight('', '')).toEqual({ netWeight: null, scaleError: null });
  });
  it('asks for the raw weight when only clothes are typed', () => {
    expect(computeNetWeight('', '0.2').scaleError).toMatch(/raw weight/);
  });
  it('refuses clothes heavier than the raw weight', () => {
    expect(computeNetWeight('0.3', '0.5').netWeight).toBeNull();
    expect(computeNetWeight('0.3', '0.5').scaleError).toMatch(/less than/);
  });
});
