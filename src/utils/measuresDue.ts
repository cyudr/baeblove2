import { APP_CONFIG } from '../appConfig';

export interface MeasuresDue {
  /** "Length and head", "Length" or "Head size". */
  label: string;
  /** Newest date of the measure that has waited longest; null when one was never measured. */
  lastDate: string | null;
  weeksAgo: number | null;
}

interface MeasureRow {
  date: string;
  lengthCm?: number | null;
  headCm?: number | null;
}

const dayNumber = (ymd: string) => Math.round(new Date(`${ymd.slice(0, 10)}T12:00:00`).getTime() / 86_400_000);

/** Length and head size not measured for a while (APP_CONFIG.measuresDue: how long depends on age). Null when neither is due. */
export function measuresDue(rows: MeasureRow[], ageDays: number | null, today: string): MeasuresDue | null {
  if (ageDays === null || ageDays < 0) return null;
  const rule = APP_CONFIG.measuresDue.find((r) => ageDays < r.untilAgeDays);
  if (!rule) return null;
  const last = (has: (r: MeasureRow) => boolean) =>
    rows.filter((r) => has(r) && r.date && r.date.slice(0, 10) <= today).map((r) => r.date.slice(0, 10)).sort().at(-1) ?? null;
  const waited = (date: string | null) => (date ? dayNumber(today) - dayNumber(date) : ageDays);
  const length = last((r) => (r.lengthCm ?? 0) > 0);
  const head = last((r) => (r.headCm ?? 0) > 0);
  const due = [
    { name: 'Length', date: length },
    { name: 'Head size', date: head },
  ].filter((m) => waited(m.date) >= rule.everyDays);
  if (due.length === 0) return null;
  const oldest = due.reduce((a, b) => (waited(b.date) > waited(a.date) ? b : a)).date;
  const lastDate = due.some((m) => m.date === null) ? null : oldest;
  return {
    label: due.length === 2 ? 'Length and head' : due[0].name,
    lastDate,
    weeksAgo: lastDate ? Math.floor(waited(lastDate) / 7) : null,
  };
}
