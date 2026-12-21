import { APP_CONFIG } from '../appConfig';
import type { HealthRecord } from '../types';

/**
 * Medicine dose helpers shared by the Routine Medicine card and the Now strips. They live
 * outside the card so screens that only need the numbers do not load the whole card.
 */
const HOUR = 3_600_000;

export function parseLocalDoseTime(date: string | null, time: string | null): number | null {
  if (!date) return null;
  const ms = new Date(`${date}T${(time ?? '00:00').slice(0, 5) || '00:00'}`).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export interface ActiveMedicine {
  key: string;
  last: HealthRecord;
  lastMs: number;
  /** Earliest time the next dose is allowed, when a waiting time was saved. */
  nextMs: number | null;
}

/** Medicine doses with a valid date, newest first. */
export function getMedicineDoses(records: HealthRecord[]): Array<{ record: HealthRecord; ms: number }> {
  return records
    .filter((r) => (r.kind ?? 'medicine') === 'medicine' && (r.medicine ?? '').trim())
    .map((r) => ({ record: r, ms: parseLocalDoseTime(r.date, r.time) }))
    .filter((d): d is { record: HealthRecord; ms: number } => d.ms !== null)
    .sort((a, b) => b.ms - a.ms);
}

/** One entry per medicine given in the last `activeWindowHours`, with when the next dose is allowed. */
export function getActiveMedicines(doses: Array<{ record: HealthRecord; ms: number }>, now: number): ActiveMedicine[] {
  const cutoff = now - APP_CONFIG.medicine.activeWindowHours * HOUR;
  const seen = new Set<string>();
  const out: ActiveMedicine[] = [];
  for (const d of doses) {
    const key = (d.record.medicine ?? '').trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (d.ms < cutoff) continue;
    const hours = Number(d.record.interval_hours);
    out.push({
      key,
      last: d.record,
      lastMs: d.ms,
      nextMs: Number.isFinite(hours) && hours > 0 ? d.ms + hours * HOUR : null,
    });
  }
  return out;
}
