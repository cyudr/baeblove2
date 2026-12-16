/**
 * One way to name a day in record lists and charts: "Today", "Yesterday", otherwise the full
 * date ("Monday, 14 December"). Full words only, no shortened day or month names.
 */
const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD. */
export const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function shiftYmd(date: string, days: number): string {
  const d = new Date(`${date}T12:00`);
  d.setDate(d.getDate() + days);
  return toYmd(d);
}

export function formatDayLabel(date: string, today: string = toYmd(new Date())): string {
  if (date === today) return 'Today';
  if (date === shiftYmd(today, -1)) return 'Yesterday';
  const d = new Date(`${date}T12:00`);
  if (!Number.isFinite(d.getTime())) return date;
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
