import { describe, expect, it } from 'vitest';
import { earlierEvent, isInsideSleep, type UpEvent } from '../src/lib/wakePrompt';

const MIN = 60_000;
const start = new Date('2026-01-05T08:00').getTime();
const sleep = { startMs: start, type: 'nap' as const };
const event = (min: number, over: Partial<UpEvent> = {}): UpEvent => ({
  profileId: 'p1',
  kind: 'feed',
  atMs: start + min * MIN,
  caregiver: '',
  ...over,
});

describe('wake prompt', () => {
  it('asks about a feed logged inside the running sleep', () => {
    expect(isInsideSleep(event(160), sleep, start + 200 * MIN)).toBe(true);
  });

  it('does not ask without a running sleep, for the past, or for the future', () => {
    expect(isInsideSleep(event(160), null, start + 200 * MIN)).toBe(false);
    expect(isInsideSleep(event(-10), sleep, start + 200 * MIN)).toBe(false);
    expect(isInsideSleep(event(0), sleep, start + 200 * MIN)).toBe(false);
    expect(isInsideSleep(event(260), sleep, start + 200 * MIN)).toBe(false);
  });

  it('keeps the earlier of two events, per child', () => {
    const diaper = event(150, { kind: 'diaper' });
    expect(earlierEvent(event(160), diaper)).toBe(diaper);
    expect(earlierEvent(diaper, event(160))).toBe(diaper);
    const other = event(170, { profileId: 'p2' });
    expect(earlierEvent(diaper, other)).toBe(other);
  });
});
