import { APP_CONFIG } from '../appConfig';
import type { ActivityRecord, BreastfeedingSession, HealthRecord, RoutineRecord } from '../types';
import { clusterFeedSessions, parseRoutineRecordLocalTimestamp } from '../utils/care/routineBuckets';
import { activityKindOf, activitySpan } from '../utils/activitySummary';
import { formatMl } from '../utils/mlAmount';
import { formatSleepMinutes, noSleepSinceText, parseLocal } from '../utils/sleepSummary';
import { stoolWords } from '../utils/stoolTexture';
import { getActiveMedicines, getMedicineDoses } from './medicineDoses';
import type { QuickLogKind } from './quickLogIntent';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export interface FussyCheckLine {
  key: string;
  label: string;
  value: string;
  /** What tapping the line logs, and the word on its button. */
  log: QuickLogKind;
  action: string;
}

export interface FussyCheckInput {
  routine: RoutineRecord[];
  /** Nursing sessions, for a latch that was not also logged as a feed. */
  nursing: BreastfeedingSession[];
  health: HealthRecord[];
  sleep: { awakeMs: number | null; noSleepSinceMs: number | null };
  /** Start of the running sleep timer, when one runs. */
  asleepSinceMs: number | null;
  now: number;
}

const ago = (ms: number, now: number) => {
  const min = (now - ms) / MINUTE;
  return min < 1 ? 'just now' : `${formatSleepMinutes(min)} ago`;
};

/**
 * What to look at first when the baby is fussy, only from what was logged: it says what the records
 * say, not why the baby cries. Lines with nothing logged say so or are left out.
 */
export function fussyCheckLines({ routine, nursing, health, sleep, asleepSinceMs, now }: FussyCheckInput): FussyCheckLine[] {
  const lines: FussyCheckLine[] = [];

  const past = routine
    .map((r) => ({ r, ms: parseRoutineRecordLocalTimestamp(r) }))
    .filter((x): x is { r: RoutineRecord; ms: number } => x.ms !== null && x.ms <= now)
    .sort((a, b) => b.ms - a.ms);
  const fed = past.filter(({ r }) => (r.emb_mL ?? 0) > 0 || (r.formula_mL ?? 0) > 0 || (r.feed_duration_min ?? 0) > 0);
  const lastFeed = clusterFeedSessions(fed.map((x) => x.r))
    .filter((s) => s.startMs !== null)
    .reduce<{ ms: number; ml: number } | null>(
      (best, s) => (best === null || s.startMs! > best.ms ? { ms: s.startMs!, ml: s.totalMl } : best),
      null
    );
  const latchMs = nursing
    .filter((s) => s.sessionType === 'latch')
    .map((s) => parseLocal(s.date, s.time))
    .filter((ms): ms is number => ms !== null && ms <= now)
    .reduce<number | null>((a, b) => (a === null || b > a ? b : a), null);
  // A latch within 30 minutes of a feed log is that same feed.
  const latchIsLast = latchMs !== null && (lastFeed === null || latchMs > lastFeed.ms + 30 * MINUTE);
  lines.push({
    key: 'feed',
    label: 'Last feed',
    value: latchIsLast
      ? `${ago(latchMs!, now)}, breastfeed`
      : lastFeed
        ? `${ago(lastFeed.ms, now)}${lastFeed.ml > 0 ? `, ${formatMl(lastFeed.ml)} mL` : ''}`
        : 'none logged',
    log: 'feed',
    action: 'Feed',
  });

  lines.push({
    key: 'awake',
    label: asleepSinceMs !== null ? 'Sleep timer' : 'Awake',
    value:
      asleepSinceMs !== null
        ? `still running, ${formatSleepMinutes((now - asleepSinceMs) / MINUTE)}`
        : sleep.noSleepSinceMs !== null
          ? `no sleep logged since ${noSleepSinceText(sleep.noSleepSinceMs)}`
          : sleep.awakeMs !== null
            ? `for ${formatSleepMinutes(sleep.awakeMs / MINUTE)}`
            : 'no sleep logged',
    log: 'sleep',
    action: asleepSinceMs !== null ? 'Woke up' : 'Sleep',
  });

  const diaper = past.find(({ r }) => Boolean(r.diaper || r.stool));
  const stool = past.find(({ r }) => Boolean(r.stool) || /dirty|poo|stool|both|mixed/i.test(r.diaper ?? ''));
  lines.push({
    key: 'diaper',
    label: 'Last diaper',
    value: diaper ? `${ago(diaper.ms, now)}${diaper.r.diaper ? `, ${diaper.r.diaper.toLowerCase()}` : ''}` : 'none logged',
    log: 'diaper',
    action: 'Diaper',
  });
  if (stool) {
    const words = stoolWords(stool.r);
    lines.push({
      key: 'stool',
      label: 'Last stool',
      value: `${ago(stool.ms, now)}${words ? `, ${words.toLowerCase()}` : ''}`,
      log: 'diaper',
      action: 'Diaper',
    });
  }

  const doses = getMedicineDoses(health).filter((d) => d.ms <= now);
  for (const m of getActiveMedicines(doses, now)) {
    if (m.nextMs === null) continue;
    const at = new Date(m.nextMs);
    const sameDay = at.toDateString() === new Date(now).toDateString();
    const clock = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    lines.push({
      key: `medicine-${m.key}`,
      label: (m.last.medicine ?? '').trim(),
      value: m.nextMs <= now ? 'waiting time is over' : `next allowed ${sameDay ? '' : 'tomorrow '}at ${clock}`,
      log: 'medicine',
      action: 'Dose',
    });
  }
  return lines;
}

export type FussyPattern =
  /** Not enough logs to say anything yet. */
  | { state: 'collecting' }
  | { state: 'none'; total: number }
  | { state: 'usual'; fromHour: number; toHour: number; count: number; total: number };

/**
 * The part of the day most fussy spells started in, once the logs cover two weeks. Only says what
 * happened; nothing is predicted.
 */
export function fussyPattern(records: ActivityRecord[], now: number): FussyPattern {
  const { lookBackDays, minDays, minSpells, windowHours, minShare } = APP_CONFIG.activities.fussyPattern;
  const starts = records
    .filter((r) => activityKindOf(r) === 'fussy')
    .map((r) => activitySpan(r)?.start ?? parseLocal(r.date, r.time))
    .filter((ms): ms is number => ms !== null && ms <= now);
  if (!starts.some((ms) => now - ms >= minDays * DAY)) return { state: 'collecting' };
  const hours = starts.filter((ms) => now - ms <= lookBackDays * DAY).map((ms) => new Date(ms).getHours());
  if (hours.length < minSpells) return { state: 'collecting' };
  let best = { from: 0, count: 0 };
  for (let from = 0; from < 24; from += 1) {
    const count = hours.filter((h) => (h - from + 24) % 24 < windowHours).length;
    if (count > best.count) best = { from, count };
  }
  if (best.count / hours.length < minShare) return { state: 'none', total: hours.length };
  return { state: 'usual', fromHour: best.from, toHour: (best.from + windowHours) % 24, count: best.count, total: hours.length };
}
