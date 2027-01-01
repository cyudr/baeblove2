import { describe, expect, it } from 'vitest';
import { milkRingArcs } from '../src/lib/milkRingArcs';

const ebm = (ml: number) => ({ ebmMl: ml, formulaMl: 0 });
const formula = (ml: number) => ({ ebmMl: 0, formulaMl: ml });

describe('milkRingArcs', () => {
  it('draws feeds in time order with a break between them, none after the last', () => {
    expect(milkRingArcs([ebm(100), formula(50)], 400, 400, 4)).toEqual([
      { kind: 'ebm', start: 0, length: 96 },
      { kind: 'formula', start: 100, length: 50 },
    ]);
  });

  it('keeps a feed of both milks in one piece', () => {
    expect(milkRingArcs([{ ebmMl: 60, formulaMl: 40 }], 400, 400, 4)).toEqual([
      { kind: 'ebm', start: 0, length: 60 },
      { kind: 'formula', start: 60, length: 40 },
    ]);
  });

  it('also breaks between the last and first feed on a full ring, but not for a single feed', () => {
    expect(milkRingArcs([ebm(200), ebm(200)], 400, 400, 4).map((a) => a.length)).toEqual([196, 196]);
    expect(milkRingArcs([ebm(400)], 400, 400, 4).map((a) => a.length)).toEqual([400]);
  });

  it('still shows a very small feed, and nothing for a feed with no amount', () => {
    expect(milkRingArcs([ebm(4), ebm(0), ebm(100)], 400, 400, 4)).toEqual([
      { kind: 'ebm', start: 0, length: 2 },
      { kind: 'ebm', start: 4, length: 100 },
    ]);
  });
});
