export interface AlarmRequest {
  title: string;
  targetDate: Date;
  notes?: string;
}

export interface AlarmTriggerResult {
  method: 'android-clock' | 'calendar-alarm';
  timeLabel: string;
}

function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

function formatIcsLocalDateTime(dt: Date): string {
  return (
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}` +
    `T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`
  );
}

function formatIcsUtcStamp(dt: Date): string {
  return (
    `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}` +
    `T${pad2(dt.getUTCHours())}${pad2(dt.getUTCMinutes())}${pad2(dt.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function parseLocalDateTime(dateStr: string, timeStr: string): Date | null {
  const [y, m, d] = dateStr.trim().slice(0, 10).split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const [hh = 0, mm = 0] = (timeStr || '00:00').split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function downloadAlarmIcs(req: AlarmRequest): void {
  const startDt = new Date(req.targetDate.getTime());
  startDt.setSeconds(0, 0);
  const endDt = new Date(startDt.getTime() + 5 * 60_000);
  const nowDt = new Date();

  const summary = escapeIcsText(req.title);
  const description = escapeIcsText(req.notes || req.title);
  const uid = `alarm-${startDt.getTime()}-${Math.random().toString(36).slice(2, 8)}@baelove.local`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BaeLove//Care Alarm//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatIcsUtcStamp(nowDt)}`,
    `DTSTART:${formatIcsLocalDateTime(startDt)}`,
    `DTEND:${formatIcsLocalDateTime(endDt)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([`${lines.join('\r\n')}\r\n`], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const slug = req.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'care-alarm';
  const hhmm = `${pad2(startDt.getHours())}${pad2(startDt.getMinutes())}`;

  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-${hhmm}.ics`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

/**
 * Opens the device's native alarm / calendar-alert flow for the requested time.
 * - Android: launches Clock via `android.intent.action.SET_ALARM` with exact hour, minute, and label
 *   (automatically falling back to an `.ics` alarm file if the browser/iframe blocks `intent:`).
 * - iOS / macOS / Windows / Desktop: downloads/opens an RFC-5545 `.ics` file with a `VALARM`
 *   at `PT0M` (exact target time) so the native Calendar / Alert app opens pre-filled.
 */
export function openDeviceAlarm(req: AlarmRequest): AlarmTriggerResult {
  const hour = req.targetDate.getHours();
  const minute = req.targetDate.getMinutes();
  const timeLabel = `${pad2(hour)}:${pad2(minute)}`;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /android/i.test(ua);

  if (isAndroid) {
    const intentUri =
      `intent:#Intent;action=android.intent.action.SET_ALARM;` +
      `i.android.intent.extra.alarm.HOUR=${hour};` +
      `i.android.intent.extra.alarm.MINUTES=${minute};` +
      `S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(req.title)};` +
      `B.android.intent.extra.alarm.SKIP_UI=false;end`;

    let leftPage = false;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        leftPage = true;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const anchor = document.createElement('a');
    anchor.href = intentUri;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    window.setTimeout(() => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (!leftPage && document.visibilityState === 'visible') {
        downloadAlarmIcs(req);
      }
    }, 1200);

    return { method: 'android-clock', timeLabel };
  }

  downloadAlarmIcs(req);
  return { method: 'calendar-alarm', timeLabel };
}
