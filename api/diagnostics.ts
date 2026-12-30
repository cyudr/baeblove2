import type { ServerResponse } from 'node:http';
import { MIN_KEY_LENGTH } from './quick-add.ts';
import { createECDH } from 'node:crypto';
import { checkSitePassword, getServerSitePasswords } from './_siteAuth.ts';
import { createGeminiClient, getConfiguredGeminiKeys, getErrorStatus } from './_geminiKeys.ts';
import { backupStatus } from './_backup.ts';
import { FAMILY_EMAIL_PREFIX, getFamilySession } from './_familySession.ts';
import { mcpSetupProblem } from './_mcpAuth.ts';
import { getPushConfig, sendJson, type ApiRequest } from './_push.ts';

/**
 * GET /api/diagnostics?part=env|services|all
 *
 * Site diagnostics for History tools: which settings keys exist, and whether the services
 * behind them answer. It reports existence and health ONLY.
 *
 * Rules this file must keep:
 *  - Never put a key, a part of a key, its length, or a provider's raw error text in the answer.
 *    Every note below is a fixed sentence chosen by status code.
 *  - Never log. Nothing here writes to the console.
 *  - Read only: no row, file or setting is created or changed, and no Gemini text is generated.
 *
 * When the site has a password (bae_Key*), the caller must send it (x-site-password).
 */

type State = 'ok' | 'missing' | 'optional' | 'problem';

interface Item {
  id: string;
  label: string;
  state: State;
  note: string;
  link?: { href: string; label: string };
}

const has = (name: string) => (process.env[name] || '').trim().length > 0;

function keyItem(name: string, purpose: string, required: boolean, missingNote?: string): Item {
  const present = has(name);
  return {
    id: name,
    label: name,
    state: present ? 'ok' : required ? 'missing' : 'optional',
    note: present ? `Set. ${purpose}` : missingNote ?? `Not set. ${purpose}`,
  };
}

function checkEnv(): Item[] {
  const items: Item[] = [];
  const cfg = getPushConfig();

  // Database
  items.push({
    id: 'VITE_SUPABASE_URL',
    label: 'VITE_SUPABASE_URL',
    state: !has('VITE_SUPABASE_URL') ? 'missing' : /^https?:\/\/[^\s/]+/.test(cfg.supabaseUrl) ? 'ok' : 'problem',
    note: !has('VITE_SUPABASE_URL')
      ? 'Not set. The app cannot reach the database.'
      : /^https?:\/\/[^\s/]+/.test(cfg.supabaseUrl)
        ? 'Set, and it is a web address. Database address.'
        : 'Set, but it is not a web address.',
  });
  const anyPublicKey = has('VITE_SUPABASE_PUB_KEY') || has('VITE_SUPABASE_ANON_KEY');
  items.push({
    id: 'supabase-public-key',
    label: 'Supabase public key',
    state: anyPublicKey ? 'ok' : 'missing',
    note: anyPublicKey
      ? 'Set (VITE_SUPABASE_PUB_KEY or VITE_SUPABASE_ANON_KEY). Public database key used by the app.'
      : 'Not set (VITE_SUPABASE_PUB_KEY or VITE_SUPABASE_ANON_KEY). The app cannot read or save logs.',
  });
  items.push(
    keyItem(
      'SUPABASE_SERVICE_ROLE_KEY',
      'Server key for photos, push reminders and the daily backup.',
      false,
      'Not set. Photos, push reminders and the daily backup stay switched off.'
    )
  );

  // Gemini
  const anyGemini = has('VITE_GEMINI_KEY_FREE') || has('VITE_GEMINI_KEY') || has('GEMINI_API_KEY');
  for (const name of ['VITE_GEMINI_KEY_FREE', 'VITE_GEMINI_KEY', 'GEMINI_API_KEY']) {
    const present = has(name);
    items.push({
      id: name,
      label: name,
      state: present ? 'ok' : anyGemini ? 'optional' : 'missing',
      note: present
        ? 'Set. Gemini key.'
        : anyGemini
          ? 'Not set. Another Gemini key is in use.'
          : 'Not set. Gemini features need at least one Gemini key.',
    });
  }
  items.push(keyItem('GEMINI_MODEL', 'Overrides the default Gemini model.', false, 'Not set. The default model is used.'));

  // Site password
  const gateOn = (process.env.baepass_Key || '').trim() === '1';
  const passwordCount = getServerSitePasswords().length;
  items.push({
    id: 'baepass_Key',
    label: 'baepass_Key',
    state: has('baepass_Key') ? 'ok' : 'optional',
    note: gateOn ? 'Set. The site password gate is on.' : 'The site password gate is off.',
  });
  items.push({
    id: 'bae_Key',
    label: 'bae_Key',
    state: passwordCount > 0 ? 'ok' : gateOn ? 'missing' : 'optional',
    note:
      passwordCount > 0
        ? `Set. ${passwordCount} site ${passwordCount === 1 ? 'password is' : 'passwords are'} configured (names starting with bae_Key).`
        : gateOn
          ? 'Not set, but the gate is on: nobody can unlock the site.'
          : 'Not set. Protected tools open without a password.',
  });

  // Email sign-in
  const signInOn = ['1', 'true'].includes((process.env.VITE_REQUIRE_SIGN_IN || '').trim().toLowerCase());
  items.push({
    id: 'VITE_REQUIRE_SIGN_IN',
    label: 'VITE_REQUIRE_SIGN_IN',
    state: signInOn ? 'ok' : 'optional',
    note: signInOn
      ? 'Set. The app asks for an email sign-in, with the site password as a second way in.'
      : 'Email sign-in is off. The app opens the way it did before.',
  });

  // Push reminders
  const pushStarted = has('VITE_VAPID_PUBLIC_KEY') || has('VAPID_PRIVATE_KEY') || has('PUSH_CRON_SECRET');
  const pushNote = 'Not set. Push reminders stay switched off.';
  items.push(keyItem('VITE_VAPID_PUBLIC_KEY', 'Public half of the push key pair.', pushStarted, pushNote));
  items.push(keyItem('VAPID_PRIVATE_KEY', 'Private half of the push key pair.', pushStarted, pushNote));
  items.push(
    keyItem(
      'PUSH_CRON_SECRET',
      'Secret the every-minute reminder check sends.',
      pushStarted,
      pushStarted ? 'Not set. The every-minute reminder check cannot run without it.' : pushNote
    )
  );
  items.push(keyItem('VAPID_SUBJECT', 'Contact address shown to push services.', false, 'Not set. A placeholder address is used.'));
  items.push(keyItem('PUSH_TIMEZONE', 'Time zone for reminder times.', false, "Not set. The first device's time zone is used."));
  const connectorProblem = mcpSetupProblem();
  items.push({
    id: 'BAEBLOVE_MCP_SECRET',
    label: 'BAEBLOVE_MCP_SECRET',
    state: !has('BAEBLOVE_MCP_SECRET') ? 'optional' : connectorProblem ? 'problem' : 'ok',
    note: !has('BAEBLOVE_MCP_SECRET')
      ? 'Not set. The Claude connector stays switched off.'
      : connectorProblem ?? 'Set. Key for the read-only Claude connector.',
  });
  const logKeyShort = (process.env.BAEBLOVE_LOG_KEY ?? '').trim().length < MIN_KEY_LENGTH;
  items.push({
    id: 'BAEBLOVE_LOG_KEY',
    label: 'BAEBLOVE_LOG_KEY',
    state: !has('BAEBLOVE_LOG_KEY') ? 'optional' : logKeyShort ? 'problem' : 'ok',
    note: !has('BAEBLOVE_LOG_KEY')
      ? 'Not set. Voice logging stays switched off.'
      : logKeyShort
        ? `Too short. Use at least ${MIN_KEY_LENGTH} characters.`
        : 'Set. Key for voice logging, which can only add a diaper or a bottle.',
  });
  return items;
}

/** One fixed sentence per outcome, so no provider text (which could echo a key) reaches the browser. */
function httpNote(status: number, what: string): { state: State; note: string } {
  if (status >= 200 && status < 300) return { state: 'ok', note: `${what} answered.` };
  if (status === 401 || status === 403) return { state: 'problem', note: `${what} refused the key.` };
  if (status === 429) return { state: 'problem', note: `${what} is rate limited right now.` };
  if (status === 0) return { state: 'problem', note: `${what} could not be reached.` };
  return { state: 'problem', note: `${what} answered with an error (code ${status}).` };
}

async function probe(url: string, key: string, timeoutMs = 8000): Promise<{ status: number; ms: number; code: string }> {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    let code = '';
    if (!res.ok) {
      // Only the short Postgres/PostgREST error code is kept (for example 42P01), never the message.
      const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
      if (body && typeof body.code === 'string' && /^[A-Za-z0-9]{3,10}$/.test(body.code)) code = body.code;
    }
    return { status: res.status, ms: Date.now() - started, code };
  } catch {
    return { status: 0, ms: Date.now() - started, code: '' };
  }
}

const withMs = (note: string, ms: number) => `${note} (${ms} ms)`;

async function getJson(url: string, key: string): Promise<{ status: number; body: Record<string, unknown> | null }> {
  try {
    const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
    return { status: res.status, body: res.ok ? ((await res.json()) as Record<string, unknown>) : null };
  } catch {
    return { status: 0, body: null };
  }
}

const SIGN_IN_SETTINGS = 'https://supabase.com/dashboard/project/_/auth/providers';
const USERS_PAGE = 'https://supabase.com/dashboard/project/_/auth/users';

/** Reads Supabase's public sign-in settings: may strangers make an account or enter without one? */
export function signUpItem(settings: Record<string, unknown> | null): Item {
  const base = { id: 'sign-ups', label: 'New sign-ups' };
  if (typeof settings?.disable_signup !== 'boolean') {
    return { ...base, state: 'problem', note: 'Could not be checked: the sign-in service did not say.', link: { href: SIGN_IN_SETTINGS, label: 'Open' } };
  }
  if (settings.disable_signup) return { ...base, state: 'ok', note: 'Closed. Only accounts that already exist can sign in.' };
  const anonymous = (settings.external as { anonymous_users?: unknown } | undefined)?.anonymous_users === true;
  return {
    ...base,
    state: 'problem',
    note: anonymous
      ? 'Open: anyone could enter without an account. In Supabase, turn off "Allow new users to sign up" and "Allow anonymous sign-ins", then save.'
      : 'Open: anyone could make an account and reach the records. In Supabase, turn off "Allow new users to sign up", then save.',
    link: { href: SIGN_IN_SETTINGS, label: 'Close it' },
  };
}

async function checkSignUps(url: string, publicKey: string): Promise<Item> {
  return signUpItem((await getJson(`${url}/auth/v1/settings`, publicKey)).body);
}

/** How many accounts exist. Counts only: no address leaves the server. */
async function checkAccounts(url: string, serviceKey: string): Promise<Item> {
  const base = { id: 'accounts', label: 'Accounts', link: { href: USERS_PAGE, label: 'See list' } };
  const { body } = await getJson(`${url}/auth/v1/admin/users?page=1&per_page=200`, serviceKey);
  const users = Array.isArray(body?.users) ? (body.users as Array<{ email?: string }>) : null;
  if (!users) return { ...base, state: 'problem', note: 'The accounts could not be counted.' };
  const others = users.filter((u) => !(u.email || '').toLowerCase().startsWith(FAMILY_EMAIL_PREFIX)).length;
  return {
    ...base,
    state: 'ok',
    note:
      others === 0
        ? 'Only the shared family account exists.'
        : `${others}${users.length >= 200 ? ' or more' : ''} besides the shared family account. Check that you know ${others === 1 ? 'it' : 'each one'}.`,
  };
}

async function checkLastBackup(): Promise<Item> {
  const base = { id: 'last-backup', label: 'Last backup' };
  const status = await backupStatus().catch(() => null);
  if (!status || status.error) return { ...base, state: 'problem', note: 'The backups could not be listed.' };
  if (!status.latest) return { ...base, state: 'problem', note: 'None yet. Make one in Settings, Reports & backup.' };
  const hours = (Date.now() - Date.parse(status.latest.savedAt || `${status.latest.date}T00:00:00Z`)) / 3600000;
  const age = hours < 1 ? 'Less than an hour ago' : hours < 48 ? `${Math.floor(hours)} h ago` : `${Math.floor(hours / 24)} days ago`;
  return {
    ...base,
    // One run a day, which Vercel may start up to an hour late.
    state: hours > 50 ? 'problem' : 'ok',
    note: `${age}. ${status.count} kept, one more each day.`,
    ...(status.latest.url ? { link: { href: status.latest.url, label: 'Download' } } : {}),
  };
}

async function checkServices(): Promise<Item[]> {
  const items: Item[] = [];
  const cfg = getPushConfig();
  const publicKey = (process.env.VITE_SUPABASE_PUB_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();

  // Database with the public key (what the app itself uses).
  if (!cfg.supabaseUrl || !publicKey) {
    items.push({ id: 'db-public', label: 'Database, public key', state: 'missing', note: 'Not checked: the address or the public key is not set.' });
  } else {
    const r = await probe(`${cfg.supabaseUrl}/rest/v1/entries?select=id&limit=1`, publicKey);
    // Since SEC-2 (close-database.sql) the tables are closed to the public key on purpose:
    // Postgres then answers "permission denied" (code 42501, HTTP 401 or 403). That is the
    // expected, safe state, not an outage; the family sign-in line below says whether devices
    // still reach the data.
    const closedOnPurpose = (r.status === 401 || r.status === 403) && r.code === '42501';
    const out = closedOnPurpose
      ? { state: 'ok' as State, note: 'Closed to the public key, as intended. Only signed-in devices and the server reach the data.' }
      : httpNote(r.status, 'The database');
    items.push({ id: 'db-public', label: 'Database, public key', state: out.state, note: withMs(out.note, r.ms) });
  }

  // Sign-in service (Supabase Auth). Only asks whether it answers; no account is touched.
  if (cfg.supabaseUrl && publicKey) {
    const r = await probe(`${cfg.supabaseUrl}/auth/v1/settings`, publicKey);
    const out = httpNote(r.status, 'The sign-in service');
    items.push({ id: 'auth', label: 'Sign-in service', state: out.state, note: withMs(out.note, r.ms) });
  }

  // Who can get in: new accounts must be closed, because every signed-in account reaches all records.
  if (cfg.supabaseUrl && publicKey) items.push(await checkSignUps(cfg.supabaseUrl, publicKey));
  if (cfg.supabaseUrl && cfg.serviceKey) items.push(await checkAccounts(cfg.supabaseUrl, cfg.serviceKey));
  if (cfg.supabaseUrl && cfg.serviceKey) items.push(await checkLastBackup());

  // Family database sign-in (devices that came in with the site password).
  {
    const started = Date.now();
    const family = await getFamilySession();
    items.push({
      id: 'family-session',
      label: 'Family database sign-in',
      state: family.ok ? 'ok' : cfg.serviceKey ? 'problem' : 'optional',
      note: family.ok
        ? withMs('Works. Devices that pass the site password are signed in to the database.', Date.now() - started)
        : `Not available: ${family.reason} Devices use the public key.`,
    });
  }

  // Database, storage and push tables with the server key.
  if (!cfg.supabaseUrl || !cfg.serviceKey) {
    items.push({ id: 'db-server', label: 'Database, server key', state: 'optional', note: 'Not checked: SUPABASE_SERVICE_ROLE_KEY is not set.' });
  } else {
    const r = await probe(`${cfg.supabaseUrl}/rest/v1/push_subscriptions?select=id&limit=1`, cfg.serviceKey);
    const tableMissing = r.status === 404 || r.code === '42P01' || r.code === 'PGRST205';
    if (tableMissing) {
      items.push({
        id: 'db-server',
        label: 'Database, server key',
        state: 'problem',
        note: 'The server key works, but the push_subscriptions table is missing. Run the web push SQL (part 1).',
      });
    } else {
      const out = httpNote(r.status, 'The database');
      items.push({ id: 'db-server', label: 'Database, server key', state: out.state, note: withMs(out.note, r.ms) });
    }

    const col = await probe(`${cfg.supabaseUrl}/rest/v1/alarms?select=push_sent_at&limit=1`, cfg.serviceKey);
    items.push({
      id: 'push-column',
      label: 'Reminder push column',
      state: col.status >= 200 && col.status < 300 ? 'ok' : col.status === 400 || col.code === '42703' ? 'problem' : httpNote(col.status, 'The database').state,
      note:
        col.status >= 200 && col.status < 300
          ? 'alarms.push_sent_at exists.'
          : col.status === 400 || col.code === '42703'
            ? 'alarms.push_sent_at is missing. Run the web push SQL (part 1).'
            : httpNote(col.status, 'The database').note,
    });

    const bucket = await probe(`${cfg.supabaseUrl}/storage/v1/bucket/photos`, cfg.serviceKey);
    const bucketOk = bucket.status >= 200 && bucket.status < 300;
    const bucketAbsent = bucket.status === 400 || bucket.status === 404;
    items.push({
      id: 'photos-bucket',
      label: 'Photo storage',
      state: bucketOk ? 'ok' : bucketAbsent ? 'optional' : httpNote(bucket.status, 'Storage').state,
      note: bucketOk
        ? withMs('The private photos bucket exists.', bucket.ms)
        : bucketAbsent
          ? 'Storage answered. The photos bucket is made when the first photo is added.'
          : httpNote(bucket.status, 'Storage').note,
    });
  }

  // Gemini: ask for the model's details with each key. No text is generated, so no quota is spent on answers.
  const geminiKeys = getConfiguredGeminiKeys();
  const model = (process.env.GEMINI_MODEL || 'gemini-4-hydrogen').trim();
  if (geminiKeys.length === 0) {
    items.push({ id: 'gemini', label: 'Gemini', state: 'missing', note: 'Not checked: no Gemini key is set.' });
  }
  for (const k of geminiKeys) {
    const started = Date.now();
    let status = 200;
    try {
      await createGeminiClient(k.apiKey).models.get({ model });
    } catch (err) {
      status = getErrorStatus(err) || 0;
    }
    const ms = Date.now() - started;
    const out =
      status === 404
        ? { state: 'problem' as State, note: 'Gemini accepted the key, but the configured model was not found.' }
        : status === 400
          ? { state: 'problem' as State, note: 'Gemini refused the key.' }
          : httpNote(status, 'Gemini');
    items.push({ id: `gemini-${k.source}`, label: `Gemini, ${k.source}`, state: out.state, note: withMs(out.note, ms) });
  }

  // Push keys: do the two halves belong together? Nothing is sent.
  if (!cfg.vapidPublic && !cfg.vapidPrivate) {
    items.push({ id: 'push-keys', label: 'Push key pair', state: 'optional', note: 'Not checked: the push keys are not set.' });
  } else if (!cfg.vapidPublic || !cfg.vapidPrivate) {
    items.push({ id: 'push-keys', label: 'Push key pair', state: 'problem', note: 'Only one half of the push key pair is set.' });
  } else {
    let pairOk = false;
    try {
      const ecdh = createECDH('prime256v1');
      ecdh.setPrivateKey(Buffer.from(cfg.vapidPrivate, 'base64url'));
      pairOk = ecdh.getPublicKey().equals(Buffer.from(cfg.vapidPublic, 'base64url'));
    } catch {
      pairOk = false;
    }
    items.push({
      id: 'push-keys',
      label: 'Push key pair',
      state: pairOk ? 'ok' : 'problem',
      note: pairOk ? 'The public and private halves belong together.' : 'The public and private halves do not belong together.',
    });
  }
  return items;
}

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendJson(res, 405, { error: 'Use GET.' });
    }
    if (getServerSitePasswords().length > 0) {
      const auth = checkSitePassword(req);
      if (!auth.ok) return sendJson(res, auth.status, { error: 'Site password required.' });
    }
    const part = new URL(req.url || '/', 'http://localhost').searchParams.get('part') || 'all';
    const out: { env?: Item[]; services?: Item[] } = {};
    if (part === 'env' || part === 'all') out.env = checkEnv();
    if (part === 'services' || part === 'all') out.services = await checkServices();
    if (!out.env && !out.services) return sendJson(res, 400, { error: 'part must be env, services or all.' });
    return sendJson(res, 200, out);
  } catch {
    // Deliberately no error text: an unexpected message could carry a value.
    return sendJson(res, 500, { error: 'The diagnostics could not run.' });
  }
}
