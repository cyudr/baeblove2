import { isNightAt } from '../lib/dayTimes';

export type SleepKind = 'nap' | 'night';

/**
 * Sleep type picked from the time baby fell asleep: "night" when that is in the family's night
 * (Settings, Day, units & display), "nap" otherwise. The family can tap to change it.
 */
export const sleepTypeAt = (at: Date): SleepKind => (isNightAt(at) ? 'night' : 'nap');
