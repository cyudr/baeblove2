import type { ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { checkSiteAccess } from './_siteAuth.ts';
import { getPushConfig, sendJson, type ApiRequest } from './_push.ts';

/**
 * Photos for Journal entries, kept in a private Supabase Storage bucket ("photos").
 *
 * GET    /api/photos?profileId=p1          { configured, photos: [{ key, url }] }  (links last one hour)
 * POST   /api/photos  { profileId, key, data }   data = base64 JPEG, already resized in the browser
 * DELETE /api/photos  { profileId, key }
 *
 * One photo per entry. The file path is `<profileId>/<key>.jpg`, where key names the entry
 * (w-<wish id>, n-<note id>, m-<milestone id>), so no database column is needed.
 *
 * The bucket is private and the browser key has no storage access: every read and write goes
 * through this route with SUPABASE_SERVICE_ROLE_KEY. When the site has a gate (site password or email
 * sign-in), the caller must send the token from /api/login (x-site-password) or their sign-in
 * session (Authorization: Bearer).
 */

const BUCKET = 'photos';
const LINK_SECONDS = 60 * 60;
const MAX_BYTES = 3 * 1024 * 1024;
const SAFE_ID = /^[A-Za-z0-9_-]{1,120}$/;

const isMissingBucket = (message: string | undefined) => /bucket.*not.*found|not_found|does not exist/i.test(message || '');

async function readLargeJson(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>;
  let text = '';
  if (typeof req.body === 'string') {
    text = req.body;
  } else {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_BYTES * 1.5) return {};
      chunks.push(buf);
    }
    text = Buffer.concat(chunks).toString('utf8');
  }
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE') {
      res.setHeader('Allow', 'GET, POST, DELETE');
      return sendJson(res, 405, { error: 'Use GET, POST or DELETE.' });
    }
    const cfg = getPushConfig();
    if (!cfg.supabaseUrl || !cfg.serviceKey) {
      // Not set up yet: the app hides its photo buttons.
      return sendJson(res, req.method === 'GET' ? 200 : 503, { configured: false, photos: [], error: 'Photos are not set up yet.' });
    }
    const auth = await checkSiteAccess(req);
    if (!auth.ok) return sendJson(res, auth.status, { error: auth.error });

    const storage = createClient(cfg.supabaseUrl, cfg.serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }).storage;
    const bucket = storage.from(BUCKET);

    if (req.method === 'GET') {
      const url = new URL(req.url || '/', 'http://localhost');
      const profileId = url.searchParams.get('profileId') || '';
      if (!SAFE_ID.test(profileId)) return sendJson(res, 400, { error: 'profileId is required.' });
      const listed = await bucket.list(profileId, { limit: 1000 });
      if (listed.error) {
        if (isMissingBucket(listed.error.message)) return sendJson(res, 200, { configured: true, photos: [] });
        return sendJson(res, 502, { error: `Could not list photos: ${listed.error.message}` });
      }
      const names = (listed.data ?? []).map((f) => f.name).filter((n) => /^[A-Za-z0-9_-]+\.jpg$/.test(n));
      if (names.length === 0) return sendJson(res, 200, { configured: true, photos: [] });
      const signed = await bucket.createSignedUrls(names.map((n) => `${profileId}/${n}`), LINK_SECONDS);
      if (signed.error) return sendJson(res, 502, { error: `Could not open photos: ${signed.error.message}` });
      const photos = (signed.data ?? [])
        .filter((s) => s.signedUrl && s.path)
        .map((s) => ({ key: (s.path as string).slice(profileId.length + 1).replace(/\.jpg$/, ''), url: s.signedUrl }));
      return sendJson(res, 200, { configured: true, photos });
    }

    const body = await readLargeJson(req);
    const profileId = typeof body.profileId === 'string' ? body.profileId : '';
    const key = typeof body.key === 'string' ? body.key : '';
    if (!SAFE_ID.test(profileId) || !SAFE_ID.test(key)) return sendJson(res, 400, { error: 'profileId and key are required.' });
    const path = `${profileId}/${key}.jpg`;

    if (req.method === 'DELETE') {
      const out = await bucket.remove([path]);
      if (out.error && !isMissingBucket(out.error.message)) {
        return sendJson(res, 502, { error: `Could not remove the photo: ${out.error.message}` });
      }
      return sendJson(res, 200, { ok: true });
    }

    const raw = typeof body.data === 'string' ? body.data.replace(/^data:image\/jpeg;base64,/, '') : '';
    const bytes = Buffer.from(raw, 'base64');
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return sendJson(res, 400, { error: 'A JPEG photo is required.' });
    }
    if (bytes.length > MAX_BYTES) return sendJson(res, 413, { error: 'The photo is too large.' });

    const put = () => bucket.upload(path, bytes, { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
    let saved = await put();
    if (saved.error && isMissingBucket(saved.error.message)) {
      // First photo ever: make the private bucket, then try once more.
      const made = await storage.createBucket(BUCKET, { public: false });
      if (made.error && !/already exists/i.test(made.error.message)) {
        return sendJson(res, 502, { error: `Could not create the photos bucket: ${made.error.message}` });
      }
      saved = await put();
    }
    if (saved.error) return sendJson(res, 502, { error: `Could not save the photo: ${saved.error.message}` });

    const signed = await bucket.createSignedUrl(path, LINK_SECONDS);
    if (signed.error || !signed.data?.signedUrl) return sendJson(res, 502, { error: 'Saved, but the photo could not be opened.' });
    return sendJson(res, 200, { ok: true, key, url: signed.data.signedUrl });
  } catch (err) {
    return sendJson(res, 500, { error: err instanceof Error ? err.message : 'Unexpected error.' });
  }
}
