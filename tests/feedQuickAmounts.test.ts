import { describe, expect, it } from 'vitest';
import { feedQuickAmounts } from '../src/utils/feedQuickAmounts';

const cfg = { count: 4, lookbackFeeds: 10, roundToMl: 5, defaultsMl: [30, 60, 90, 120] };

describe('feedQuickAmounts', () => {
  it('uses defaults without history', () => {
    expect(feedQuickAmounts([], cfg)).toEqual([30, 60, 90, 120]);
    expect(feedQuickAmounts([null, 0, undefined], cfg)).toEqual([30, 60, 90, 120]);
  });

  it('picks the most often logged amounts, rounded, smallest first', () => {
    const recent = [82, 80, 80, 100, 100, 100, 60, 45, 45, 45];
    expect(feedQuickAmounts(recent, cfg)).toEqual([45, 60, 80, 100]);
  });

  it('fills from defaults when there are few distinct amounts', () => {
    expect(feedQuickAmounts([70, 70, 70], cfg)).toEqual([30, 60, 70, 90]);
  });

  it('only looks at the most recent feeds and prefers recent amounts on ties', () => {
    const recent = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 5, 5, 5];
    expect(feedQuickAmounts(recent, cfg)).toEqual([10, 20, 30, 40]);
  });
});
