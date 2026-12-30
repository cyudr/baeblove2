import type { ServerResponse } from 'node:http';
import { backupPhotoLinks, backupStatus, runBackup } from './_backup.ts';
import { checkSiteAccess } from './_siteAuth.ts';
import { sendJson, type ApiRequest } from './_push.ts';

/**
 * Automatic backups, for Settings > Reports & backup.
 *
 * GET  /api/backups   { configured, count, latest: { file, date, savedAt, bytes, url } }  (link lasts one hour)
 * GET  /api/backups?photos=1   { photos: [{ path, url }] }, the photo copies
 * POST /api/backups   make a backup now; answers like /api/backup-run
 *
 * Same access rule as photos: the token from /api/login or an email sign-in session when the
 * site has a gate.
 */
export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return sendJson(res, 405, { error: 'Use GET or POST.' });
    }
    const access = await checkSiteAccess(req);
    if (!access.ok) return sendJson(res, access.status, { error: access.error });
    if (req.method === 'GET' && new URL(req.url || '/', 'http://localhost').searchParams.get('photos') === '1') {
      return sendJson(res, 200, { photos: await backupPhotoLinks() });
    }
    if (req.method === 'GET') return sendJson(res, 200, await backupStatus());
    const result = await runBackup();
    return sendJson(res, result.ok ? 200 : 502, result);
  } catch {
    return sendJson(res, 500, { ok: false, error: 'The backup failed unexpectedly.' });
  }
}
