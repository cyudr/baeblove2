import { describe, expect, it } from 'vitest';
import { checkFeedPlan, isFeedPlanKept, usualFeedsPerDay } from '../src/utils/feedPlanCheck';

describe('feed plan check', () => {
  const limits = { feedsPerDay: 6, minFeedMl: 65, maxFeedMl: 165 };

  it('offers more feeds or a larger maximum when the limits fall short', () => {
    const check = checkFeedPlan(limits, 1024, 7);
    expect(check?.mostMl).toBe(990);
    expect(check?.options).toEqual([
      { kind: 'feeds', feedsPerDay: 7, ml: 146 },
      { kind: 'size', feedsPerDay: 6, ml: 175 },
    ]);
  });

  it('says nothing when the limits reach the amount or no largest feed is set', () => {
    expect(checkFeedPlan(limits, 990, 7)).toBeNull();
    expect(checkFeedPlan({ ...limits, maxFeedMl: null }, 1024, 7)).toBeNull();
    expect(checkFeedPlan(limits, null, 7)).toBeNull();
  });

  it('never offers a feed above the sensible largest size or below the smallest feed', () => {
    const check = checkFeedPlan({ feedsPerDay: 3, minFeedMl: 120, maxFeedMl: 200 }, 900, 9);
    expect(check?.options).toEqual([{ kind: 'feeds', feedsPerDay: 5, ml: 180 }]);
  });

  it('stays quiet after Keep until the weight or the limits change', () => {
    const check = checkFeedPlan(limits, 1024, 7)!;
    const kept = [{ profileId: 'p1', weightKg: 5.8, feeds: 6, maxFeedMl: 165 }];
    expect(isFeedPlanKept(kept, 'p1', 6.2, check)).toBe(true);
    expect(isFeedPlanKept(kept, 'p1', 6.3, check)).toBe(false);
    expect(isFeedPlanKept(kept, 'p2', 5.8, check)).toBe(false);
    expect(isFeedPlanKept(kept, 'p1', 5.8, { ...check, maxFeedMl: 160 })).toBe(false);
  });

  it('needs a few full days before it uses the logged feeds', () => {
    expect(usualFeedsPerDay([7, 8, 0, 6])).toBeNull();
    expect(usualFeedsPerDay([7, 8, 6, 7])).toBe(7);
  });
});
