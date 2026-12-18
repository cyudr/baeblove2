import { APP_CONFIG } from '../appConfig';

export type SleepKind = 'nap' | 'night';

/**
 * Sleep type picked from the time baby fell asleep: "night" from APP_CONFIG.sleep.nightStartHour
 * (9 PM) until nightEndHour (4 AM), "nap" otherwise. The family can tap to change it.
 */
export function sleepTypeAt(at: Date): SleepKind {
  const h = at.getHours();
  const { nightStartHour, nightEndHour } = APP_CONFIG.sleep;
  return h >= nightStartHour || h < nightEndHour ? 'night' : 'nap';
}

/** Hour as "9 PM", "4 AM", for the hint under the type chips. */
export function formatHour12(h: number): string {
  const suffix = h < 12 ? 'AM' : 'PM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr} ${suffix}`;
}
