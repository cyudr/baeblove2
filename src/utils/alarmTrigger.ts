export interface AlarmRequest {
  title: string;
  targetDate: Date;
  notes?: string;
}

export interface AlarmTriggerResult {
  platform: 'android' | 'windows' | 'apple' | 'other';
  timeLabel: string;
}

function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

export function parseLocalDateTime(dateStr: string, timeStr: string): Date | null {
  const [y, m, d] = dateStr.trim().slice(0, 10).split('-').map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const [hh = 0, mm = 0] = (timeStr || '00:00').split(':').map((n) => parseInt(n, 10));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function triggerProtocolUri(uri: string): void {
  const anchor = document.createElement('a');
  anchor.href = uri;
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Launches the device's native Clock / Set Alarm app directly (no .ics file download):
 * - Android: opens native Clock Set Alarm screen pre-filled with exact hour, minute, and label
 *   via `android.intent.action.SET_ALARM`.
 * - Windows: opens the native Windows Clock / Alarms app via `ms-clock:` and copies the target
 *   time to clipboard for quick entry.
 * - iOS / iPadOS / macOS: invokes Apple's native Clock Alarms scheme (`clock-alarm://`) and
 *   copies the target time to clipboard.
 */
export function openDeviceAlarm(req: AlarmRequest): AlarmTriggerResult {
  const hour = req.targetDate.getHours();
  const minute = req.targetDate.getMinutes();
  const timeLabel = `${pad2(hour)}:${pad2(minute)}`;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platformStr = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
  const isAndroid = /android/i.test(ua);
  const isWindows = /windows/i.test(ua) || /win/i.test(platformStr);
  const isApple =
    /iphone|ipad|ipod|macintosh|mac os x/i.test(ua) ||
    (/mac/i.test(platformStr) && typeof navigator !== 'undefined');

  if (isAndroid) {
    const intentUri =
      `intent:#Intent;action=android.intent.action.SET_ALARM;` +
      `i.android.intent.extra.alarm.HOUR=${hour};` +
      `i.android.intent.extra.alarm.MINUTES=${minute};` +
      `S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(req.title)};` +
      `B.android.intent.extra.alarm.SKIP_UI=false;end`;
    triggerProtocolUri(intentUri);
    return { platform: 'android', timeLabel };
  }

  // Copy exact time & title for OS clock schemes that don't accept URL time parameters
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(`${timeLabel} — ${req.title}`).catch(() => {
      // Ignore clipboard permission errors
    });
  }

  if (isWindows) {
    triggerProtocolUri('ms-clock:');
    return { platform: 'windows', timeLabel };
  }

  if (isApple) {
    triggerProtocolUri('clock-alarm://');
    return { platform: 'apple', timeLabel };
  }

  // Fallback native clock URI on other desktop OSes
  triggerProtocolUri('clock-alarm://');
  return { platform: 'other', timeLabel };
}
