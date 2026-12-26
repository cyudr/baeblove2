import type { ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import * as webpushModule from 'web-push';
import { db, getPushConfig, missingPushConfig, sendJson, type ApiRequest } from './_push.ts';

/**
 * POST /api/push-run   (header x-cron-secret: PUSH_CRON_SECRET)
 *
 * Called every minute by the scheduler (Supabase pg_cron). Finds reminders that became due in
 * the last few minutes and sends one push per reminder to every saved device. The only thing
 * it writes to existing data is `alarms.push_sent_at`, so the same reminder is not sent twice;
 * the reminder itself (time, repeat, status) is never changed here.
 */

// web-push is CommonJS: depending on the runtime it arrives as the namespace or under `default`.
const webpush: typeof webpushModule =
  (webpushModule as unknown as { default?: typeof webpushModule }).default ?? webpushModule;

const WINDOW_MINUTES = 10;
const DEFAULT_TIME_ZONE = 'Asia/Singapore';

interface AlarmRow {
  id: number;
  alarm_time: string | null;
  alarm_date: string | null;
  alarm_label: string | null;
  remark: string | null;
  status: string | null;
  repeat_rule: string | null;
  push_sent_at: string | null;
}

interface SubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  time_zone: string | null;
}

/** The time zone picked by hand in Settings (`setting:day_times`), or null on Automatic. */
export function pickedTimeZone(rows: unknown): string | null {
  for (const row of Array.isArray(rows) ? rows : []) {
    let payload = (row as { payload?: unknown }).payload;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch {
        continue;
      }
    }
    const zone = (payload as { data?: { value?: { timeZone?: unknown } } } | null)?.data?.value?.timeZone;
    if (typeof zone === 'string' && zone && zone !== 'auto') return zone;
  }
  return null;
}

/** "Now" as wall-clock time in the family's time zone, held in a Date's UTC fields. */
function wallClockNow(timeZone: string, now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')));
}

/** The most recent time this reminder was due, at or before `wallNow` (wall-clock, see above). */
export function latestOccurrence(alarm: AlarmRow, wallNow: Date): Date | null {
  const t = (alarm.alarm_time ?? '').match(/^(\d{1,2}):(\d{2})/);
  if (!t) return null;
  const hh = Number(t[1]);
  const mm = Number(t[2]);
  const d = (alarm.alarm_date ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const base = d
    ? new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), hh, mm))
    : new Date(Date.UTC(wallNow.getUTCFullYear(), wallNow.getUTCMonth(), wallNow.getUTCDate(), hh, mm));
  if (base.getTime() > wallNow.getTime()) return null;

  const rule = (alarm.repeat_rule ?? 'once').trim().toLowerCase();
  const everyHours = rule === 'every_2h' ? 2 : rule === 'every_3h' ? 3 : rule === 'every_4h' ? 4 : 0;
  if (everyHours) {
    const step = everyHours * 3_600_000;
    return new Date(base.getTime() + Math.floor((wallNow.getTime() - base.getTime()) / step) * step);
  }
  if (rule === 'daily' || rule === 'weekdays' || rule === 'weekends') {
    const day = new Date(Date.UTC(wallNow.getUTCFullYear(), wallNow.getUTCMonth(), wallNow.getUTCDate(), hh, mm));
    if (day.getTime() > wallNow.getTime()) day.setUTCDate(day.getUTCDate() - 1);
    for (let i = 0; i < 7 && day.getTime() >= base.getTime(); i++) {
      const dow = day.getUTCDay();
      const weekend = dow === 0 || dow === 6;
      if (rule === 'daily' || (rule === 'weekdays' && !weekend) || (rule === 'weekends' && weekend)) return day;
      day.setUTCDate(day.getUTCDate() - 1);
    }
    return base;
  }
  return base;
}

function inQuietHours(rows: Array<Record<string, unknown>>, wallNow: Date): boolean {
  const cur = wallNow.getUTCHours() * 60 + wallNow.getUTCMinutes();
  const minutes = (v: unknown) => {
    const m = String(v ?? '').match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  return rows.some((r) => {
    if (r.quiet_hours_enabled !== true) return false;
    const start = minutes(r.quiet_hours_start);
    const end = minutes(r.quiet_hours_end);
    if (start === null || end === null || start === end) return false;
    return start < end ? cur >= start && cur < end : cur >= start || cur < end;
  });
}

function secretMatches(supplied: string, expected: string): boolean {
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendJson(res, 405, { error: 'Use POST.' });
    }
    const cfg = getPushConfig();
    const missing = missingPushConfig(cfg, true);
    if (missing.length > 0) return sendJson(res, 503, { error: `Push is not set up yet. Missing: ${missing.join(', ')}.` });

    const header = req.headers['x-cron-secret'];
    const supplied = (Array.isArray(header) ? header[0] : header || '').trim();
    if (!supplied || !secretMatches(supplied, cfg.cronSecret)) return sendJson(res, 401, { error: 'Not allowed.' });

    const subsRes = await db(cfg, 'push_subscriptions?select=endpoint,p256dh,auth,time_zone');
    if (!subsRes.ok) return sendJson(res, 502, { error: 'Could not read push_subscriptions. Has the setup SQL been run?' });
    const subs = (subsRes.data as SubRow[]) ?? [];
    if (subs.length === 0) return sendJson(res, 200, { ok: true, devices: 0, sent: 0 });

    const alarmsRes = await db(
      cfg,
      'alarms?select=id,alarm_time,alarm_date,alarm_label,remark,status,repeat_rule,push_sent_at&alarm_time=not.is.null'
    );
    if (!alarmsRes.ok) return sendJson(res, 502, { error: 'Could not read alarms. Has the setup SQL (push_sent_at) been run?' });
    const alarms = (alarmsRes.data as AlarmRow[]) ?? [];

    const now = new Date();
    const settingRes = await db(cfg, 'entries?select=payload&payload->>__entry_key=eq.setting:day_times&order=updated_at.desc&limit=1');
    const picked = settingRes.ok ? pickedTimeZone(settingRes.data) : null;
    const timeZone = picked || cfg.timeZone || subs.find((s) => s.time_zone)?.time_zone || DEFAULT_TIME_ZONE;
    let wallNow: Date;
    try {
      wallNow = wallClockNow(timeZone, now);
    } catch {
      wallNow = wallClockNow(DEFAULT_TIME_ZONE, now);
    }
    const offsetMs = wallNow.getTime() - now.getTime();

    const due = alarms.filter((a) => {
      const status = (a.status ?? 'active').toLowerCase();
      if (status !== 'active' && status !== 'snoozed') return false;
      const occ = latestOccurrence(a, wallNow);
      if (!occ) return false;
      if (wallNow.getTime() - occ.getTime() > WINDOW_MINUTES * 60_000) return false;
      const occReal = occ.getTime() - offsetMs;
      const sent = a.push_sent_at ? Date.parse(a.push_sent_at) : NaN;
      return !(Number.isFinite(sent) && sent >= occReal);
    });
    if (due.length === 0) return sendJson(res, 200, { ok: true, devices: subs.length, sent: 0 });

    const quietRes = await db(cfg, 'appConfig?select=quiet_hours_enabled,quiet_hours_start,quiet_hours_end&quiet_hours_enabled=is.true');
    if (quietRes.ok && inQuietHours((quietRes.data as Array<Record<string, unknown>>) ?? [], wallNow)) {
      return sendJson(res, 200, { ok: true, devices: subs.length, sent: 0, quietHours: true });
    }

    webpush.setVapidDetails(cfg.vapidSubject, cfg.vapidPublic, cfg.vapidPrivate);
    let sent = 0;
    const gone: string[] = [];
    for (const alarm of due) {
      // Mark first: a reminder delivered once and never twice matters more than a retry.
      const mark = await db(cfg, `alarms?id=eq.${alarm.id}`, {
        method: 'PATCH',
        body: { push_sent_at: now.toISOString() },
        prefer: 'return=minimal',
      });
      if (!mark.ok) continue;
      const payload = JSON.stringify({
        title: alarm.alarm_label || 'baeblove reminder',
        body: [alarm.alarm_time?.slice(0, 5), alarm.remark].filter(Boolean).join(' · '),
        tag: `alarm-${alarm.id}`,
        url: '/',
      });
      for (const s of subs) {
        if (gone.includes(s.endpoint)) continue;
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 600 });
          sent += 1;
        } catch (err) {
          const code = (err as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(s.endpoint);
        }
      }
    }
    // Devices that unsubscribed or reinstalled: their saved address no longer exists.
    for (const endpoint of gone) {
      await db(cfg, `push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });
    }
    return sendJson(res, 200, { ok: true, devices: subs.length, reminders: due.length, sent, removedDevices: gone.length });
  } catch (err) {
    return sendJson(res, 500, { error: err instanceof Error ? err.message : 'Unexpected error.' });
  }
}
