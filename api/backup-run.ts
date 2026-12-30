import { timingSafeEqual } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { isBackupDue, runBackup } from './_backup.ts';
import { getPushConfig, sendJson, type ApiRequest } from './_push.ts';

/**
 * GET /api/backup-run   the daily automatic backup, started by Vercel Cron (see vercel.json).
 *
 * No new secret is needed. A caller that sends PUSH_CRON_SECRET in the x-cron-secret header
 * (the same header /api/push-run uses) always gets a fresh backup. Any other caller, Vercel
 * Cron included, only starts one when the newest backup is at least 12 hours old, and is
 * told nothing about the data, so calling this address again and again does nothing.
 */
const DUE_AFTER_HOURS = 12;

function hasCronSecret(req: ApiRequest): boolean {
  const secret = getPushConfig().cronSecret;
  const header = req.headers['x-cron-secret'];
  const supplied = (Array.isArray(header) ? header[0] : header || '').trim();
  if (!secret || !supplied) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendJson(res, 405, { error: 'Use GET.' });
    }
    if (hasCronSecret(req)) {
      const result = await runBackup();
      return sendJson(res, result.ok ? 200 : 502, result);
    }
    if (!(await isBackupDue(DUE_AFTER_HOURS))) return sendJson(res, 200, { ok: true, skipped: true });
    const result = await runBackup();
    return sendJson(res, result.ok ? 200 : 502, { ok: result.ok });
  } catch {
    return sendJson(res, 500, { ok: false });
  }
}
