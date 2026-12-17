import type { HealthRecord, MedicineCourse } from '../types';
import { doseTimeForFeed, feedWindow, sameMedicine } from './medicineCourses';

/**
 * Medicine doses that went with a feed (Routine feed form, Records card).
 *
 * A dose saved with a feed carries the feed's table and id in `health.feed_table` /
 * `health.feed_id`. Doses saved before those columns existed (or before the owner ran the
 * SQL) are matched by their course instead: a dose of a course tied to feeds whose time is
 * exactly the time the feed form would have logged it for a feed. Pure functions only, so
 * they can be unit tested.
 */

export type FeedTable = 'routine' | 'meals';

export interface FeedRef {
  table: FeedTable;
  id: number;
}

/** A feed the doses can belong to: a milk feed row (`routine`) or a meal (`meals`). */
export interface FeedSlot extends FeedRef {
  date: string;
  time: string | null;
  durationMin: number | null;
}

export const feedKey = (ref: FeedRef): string => `${ref.table}:${ref.id}`;

/** The feed a dose was saved with, from its own columns (null for an ordinary dose). */
export function explicitFeedRef(dose: Pick<HealthRecord, 'feed_table' | 'feed_id'>): FeedRef | null {
  const table = dose.feed_table === 'routine' || dose.feed_table === 'meals' ? dose.feed_table : null;
  const id = Number(dose.feed_id);
  return table && Number.isFinite(id) && id > 0 ? { table, id } : null;
}

const slotMs = (date: string, time: string | null): number | null => {
  const ms = new Date(`${date}T${(time || '00:00').slice(0, 5)}`).getTime();
  return Number.isFinite(ms) ? ms : null;
};

const shiftDay = (date: string, days: number): string => {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Which feed each dose went with: dose id → feed. Saved links come first; a dose without one is
 * matched to the feed whose course dose time is the dose's own time (within a minute).
 */
export function linkDosesToFeeds(
  doses: HealthRecord[],
  feeds: FeedSlot[],
  courses: MedicineCourse[]
): Map<number, FeedRef> {
  const out = new Map<number, FeedRef>();
  const known = new Set(feeds.map(feedKey));
  const byDate = new Map<string, FeedSlot[]>();
  for (const f of feeds) {
    if (!f.date) continue;
    const list = byDate.get(f.date) ?? [];
    list.push(f);
    byDate.set(f.date, list);
  }
  const feedCourses = courses.filter((c) => feedWindow(c) !== null);

  for (const dose of doses) {
    if ((dose.kind ?? 'medicine') !== 'medicine' || !dose.date) continue;
    const ref = explicitFeedRef(dose);
    if (ref) {
      if (known.has(feedKey(ref))) out.set(dose.id, ref);
      continue;
    }
    const doseAt = slotMs(dose.date, dose.time);
    if (doseAt === null || !dose.time) continue;
    const matching = feedCourses.filter((c) => sameMedicine(c.medicine, dose.medicine));
    if (matching.length === 0) continue;
    let best: { ref: FeedRef; diff: number } | null = null;
    for (const day of [dose.date, shiftDay(dose.date, 1), shiftDay(dose.date, -1)]) {
      for (const f of byDate.get(day) ?? []) {
        const at = slotMs(f.date, f.time);
        if (at === null || !f.time) continue;
        for (const c of matching) {
          const diff = Math.abs(doseTimeForFeed(c, at, f.durationMin) - doseAt);
          if (diff < 60_000 && (!best || diff < best.diff)) best = { ref: { table: f.table, id: f.id }, diff };
        }
      }
    }
    if (best) out.set(dose.id, best.ref);
  }
  return out;
}

/** The same links grouped by feed (feedKey → doses, in time order). */
export function dosesByFeed(doses: HealthRecord[], links: Map<number, FeedRef>): Map<string, HealthRecord[]> {
  const out = new Map<string, HealthRecord[]>();
  for (const dose of doses) {
    const ref = links.get(dose.id);
    if (!ref) continue;
    const key = feedKey(ref);
    const list = out.get(key) ?? [];
    list.push(dose);
    out.set(key, list);
  }
  for (const list of out.values()) {
    list.sort((a, b) => `${a.date}T${a.time ?? ''}`.localeCompare(`${b.date}T${b.time ?? ''}`));
  }
  return out;
}
