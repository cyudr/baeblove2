/**
 * One way to write dates and times (style harmonisation H8, Dec 2026).
 * Day before month, full month names (no "Dec" shortcuts), 24-hour times.
 * Charts, where space is tight, use the numeric day/month form "16/12".
 */
const pad = (n: number) => String(n).padStart(2, '0');

function parseYmd(ymd: string): Date | null {
  const d = new Date(`${ymd.slice(0, 10)}T12:00`);
  return Number.isFinite(d.getTime()) ? d : null;
}

/** "16 December", or "16 December 2025" when not this year. With weekday: "Tuesday 15 December". */
export function formatDateWords(ymd: string | null | undefined, opts: { weekday?: boolean } = {}): string {
  if (!ymd) return '';
  const d = parseYmd(ymd);
  if (!d) return ymd;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', {
    ...(opts.weekday ? { weekday: 'long' as const } : {}),
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' as const }),
  }).replace(',', '');
}

/** Chart axis day label: "16/12". */
export function formatChartDay(ymd: string | null | undefined): string {
  if (!ymd) return '';
  const d = parseYmd(ymd);
  if (!d) return ymd;
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

/** 24-hour clock "07:05" for a Date. */
export function formatClock(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
