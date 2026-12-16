import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Shared helpers for the web push routes (push-subscribe, push-run).
 *
 * Server-only secrets, read from process.env at request time:
 *   SUPABASE_SERVICE_ROLE_KEY  reads `alarms`, reads/writes `push_subscriptions` (a table the
 *                              browser key has no access to)
 *   VAPID_PRIVATE_KEY          signs push messages (public half: VITE_VAPID_PUBLIC_KEY)
 *   PUSH_CRON_SECRET           shared secret the scheduler sends to /api/push-run
 */

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

const clean = (v: string | undefined) => (v || '').trim().replace(/^['"]+|['"]+$/g, '').trim();

export function getPushConfig() {
  const supabaseUrl = clean(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL).replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  return {
    supabaseUrl,
    serviceKey: clean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    vapidPublic: clean(process.env.VITE_VAPID_PUBLIC_KEY),
    vapidPrivate: clean(process.env.VAPID_PRIVATE_KEY),
    vapidSubject: clean(process.env.VAPID_SUBJECT) || 'mailto:admin@example.com',
    cronSecret: clean(process.env.PUSH_CRON_SECRET),
    timeZone: clean(process.env.PUSH_TIMEZONE),
  };
}

/** Names of the settings that are still missing, for a clear setup error. */
export function missingPushConfig(cfg: ReturnType<typeof getPushConfig>, needCron = false): string[] {
  const missing: string[] = [];
  if (!cfg.supabaseUrl) missing.push('VITE_SUPABASE_URL');
  if (!cfg.serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!cfg.vapidPublic) missing.push('VITE_VAPID_PUBLIC_KEY');
  if (!cfg.vapidPrivate) missing.push('VAPID_PRIVATE_KEY');
  if (needCron && !cfg.cronSecret) missing.push('PUSH_CRON_SECRET');
  return missing;
}

export async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 64 * 1024) return {};
    chunks.push(buf);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    return {};
  }
}

/** Calls the Supabase REST API with the service role key. */
export async function db(
  cfg: ReturnType<typeof getPushConfig>,
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {}
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    method: init.method ?? 'GET',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json',
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  return { ok: res.ok, status: res.status, data };
}
