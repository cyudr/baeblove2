import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { APP_CONFIG } from '../appConfig';
import { createOfflineFetch, setReplayTokenProvider } from './offlineQueue';

export const ENTRIES_TABLE = APP_CONFIG.storage.tables.entries;
export const GROWTH_TABLE = APP_CONFIG.storage.tables.growth;
export const ROUTINE_TABLE = APP_CONFIG.storage.tables.routine;
export const NOTES_TABLE = APP_CONFIG.storage.tables.notes;
export const NURSING_TABLE = APP_CONFIG.storage.tables.nursing;
export const SONGS_TABLE = APP_CONFIG.storage.tables.songs;
export const ALARMS_TABLE = APP_CONFIG.storage.tables.alarms;
export const MILK_FORMULA_TABLE = APP_CONFIG.storage.tables.milkFormula;

function stripWrappingQuotes(value: string | undefined): string {
  if (!value) return '';
  return value.trim().replace(/^['"]+|['"]+$/g, '').trim();
}

/**
 * Normalizes VITE_SUPABASE_URL to the bare project origin (https://<ref>.supabase.co).
 * Prevents PostgREST PGRST125 ("Invalid path specified in request URL") when a user
 * configures a URL containing `/rest/v1`, a trailing path, quotes, or a Supabase dashboard URL.
 */
function normalizeSupabaseUrl(raw: string | undefined): string {
  const cleaned = stripWrappingQuotes(raw);
  if (!cleaned) return '';

  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(withScheme);

    // Handle pasted Supabase Dashboard URLs: https://supabase.com/dashboard/project/<ref>/...
    if (
      parsed.hostname === 'supabase.com' ||
      parsed.hostname === 'app.supabase.com' ||
      parsed.hostname.endsWith('.supabase.com')
    ) {
      const match = parsed.pathname.match(/\/(?:dashboard\/)?project\/([a-z0-9-]+)/i);
      if (match?.[1]) {
        return `https://${match[1]}.supabase.co`;
      }
    }

    // Always strip any path (such as /rest/v1 or /rest/v1/routine) so @supabase/supabase-js
    // appends /rest/v1/<table> cleanly without duplicating segments.
    return parsed.origin;
  } catch {
    return cleaned.replace(/\/+$/, '');
  }
}

const supabaseUrl = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const supabaseKey = stripWrappingQuotes(
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
    (import.meta.env.VITE_SUPABASE_PUB_KEY as string | undefined)
);

const hasValidConfig = Boolean(
  supabaseUrl &&
    supabaseKey &&
    !supabaseUrl.includes('your-project-id') &&
    !supabaseKey.includes('your-supabase-anon-key') &&
    !supabaseKey.includes('your-supabase-publishable-key')
);

export const isSupabaseConfigured = hasValidConfig;

export const supabase: SupabaseClient | null = hasValidConfig
  ? createClient(supabaseUrl, supabaseKey, {
      // Keeps new logs on the device while offline and sends them later (see offlineQueue.ts).
      global: { fetch: createOfflineFetch((input, init) => fetch(input, init)) },
      // Email sign-in session (see authSession.ts). Kept on the device and refreshed quietly.
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: APP_CONFIG.auth.sessionStorageKey,
      },
      realtime: {
        params: {
          eventsPerSecond: APP_CONFIG.storage.realtimeEventsPerSecond,
        },
      },
    })
  : null;

/** The signed-in person's access token, or null when nobody is signed in. */
async function currentAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

// Logs saved offline are sent later with whoever is signed in at that moment.
setReplayTokenProvider(currentAccessToken);

/**
 * PostgREST's OpenAPI description of the database (tables, columns and their Postgres types).
 * Read-only. Returns null when Supabase is not configured or the project does not serve it
 * to this key; the database check then falls back to probing each table.
 */
export async function fetchRestOpenApi(): Promise<Record<string, unknown> | null> {
  if (!hasValidConfig) return null;
  try {
    const token = (await currentAccessToken()) ?? supabaseKey;
    const res = await fetch(`${supabaseUrl}/rest/v1/`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, Accept: 'application/openapi+json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Record<string, unknown>;
    return body && typeof body === 'object' && body.definitions ? body : null;
  } catch {
    return null;
  }
}
