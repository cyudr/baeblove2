import { describe, expect, it } from 'vitest';
import { formatOverviewCaption, normaliseOverviewCaption, overviewCaptionTemplate } from '../src/lib/overviewCaption';

describe('Overview header caption', () => {
  it('uses the default words when nothing is saved', () => {
    expect(formatOverviewCaption(undefined, '3 months 26 days')).toBe('3 months 26 days of loving you');
    expect(formatOverviewCaption('   ', '26 days')).toBe('26 days of loving you');
    expect(overviewCaptionTemplate(null)).toBe('{age} of loving you');
  });

  it('puts the age wherever {age} is written, as many times as written', () => {
    expect(formatOverviewCaption('Our sunshine for {age}', '1 year')).toBe('Our sunshine for 1 year');
    expect(formatOverviewCaption('{age} / {age}', '2 days')).toBe('2 days / 2 days');
  });

  it('shows words without an age as written', () => {
    expect(formatOverviewCaption('Little bean', '5 days')).toBe('Little bean');
  });

  it('saves nothing for blank or default words, and trims and caps the rest', () => {
    expect(normaliseOverviewCaption('  ')).toBeUndefined();
    expect(normaliseOverviewCaption(' {age} of loving you ')).toBeUndefined();
    expect(normaliseOverviewCaption('  {age}   with   us ')).toBe('{age} with us');
    expect(normaliseOverviewCaption('x'.repeat(200))).toHaveLength(80);
  });
});
