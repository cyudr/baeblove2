import type { ServerResponse } from 'node:http';
import { checkSitePassword, getServerSitePasswords } from './_siteAuth.ts';
import { db, getPushConfig, missingPushConfig, readJsonBody, sendJson, type ApiRequest } from './_push.ts';

/**
 * POST   /api/push-subscribe  { subscription: PushSubscriptionJSON, timeZone?, label? }  save this device
 * DELETE /api/push-subscribe  { endpoint }                                              forget this device
 *
 * The table is written with the service role key because the browser key has no access to it.
 * When the site has a password (bae_Key*), the caller must send it (x-site-password).
 */
export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'POST' && req.method !== 'DELETE') {
      res.setHeader('Allow', 'POST, DELETE');
      return sendJson(res, 405, { error: 'Use POST or DELETE.' });
    }
    if (getServerSitePasswords().length > 0) {
      const auth = checkSitePassword(req);
      if (!auth.ok) return sendJson(res, auth.status, { error: auth.error });
    }
    const cfg = getPushConfig();
    const missing = missingPushConfig(cfg);
    if (missing.length > 0) return sendJson(res, 503, { error: `Push is not set up yet. Missing: ${missing.join(', ')}.` });

    const body = await readJsonBody(req);

    if (req.method === 'DELETE') {
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
      if (!endpoint) return sendJson(res, 400, { error: 'endpoint is required.' });
      const out = await db(cfg, `push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });
      return sendJson(res, out.ok ? 200 : 502, out.ok ? { ok: true } : { error: 'Could not remove the device.' });
    }

    const sub = (body.subscription ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
    const endpoint = typeof sub.endpoint === 'string' ? sub.endpoint : '';
    const p256dh = typeof sub.keys?.p256dh === 'string' ? sub.keys.p256dh : '';
    const auth = typeof sub.keys?.auth === 'string' ? sub.keys.auth : '';
    if (!/^https:\/\//.test(endpoint) || !p256dh || !auth || endpoint.length > 2000) {
      return sendJson(res, 400, { error: 'A valid push subscription is required.' });
    }
    const row = {
      endpoint,
      p256dh,
      auth,
      time_zone: typeof body.timeZone === 'string' ? body.timeZone.slice(0, 64) : null,
      label: typeof body.label === 'string' ? body.label.slice(0, 120) : null,
      updated_at: new Date().toISOString(),
    };
    const out = await db(cfg, 'push_subscriptions?on_conflict=endpoint', {
      method: 'POST',
      body: [row],
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
    if (!out.ok) {
      const detail = (out.data as { message?: string } | null)?.message ?? `HTTP ${out.status}`;
      return sendJson(res, 502, { error: `Could not save the device: ${detail}` });
    }
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    return sendJson(res, 500, { error: err instanceof Error ? err.message : 'Unexpected error.' });
  }
}
