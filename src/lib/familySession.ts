import { useEffect, useState } from 'react';
import { APP_CONFIG } from '../appConfig';
import { getSiteToken } from '../utils/authConfig';
import { supabase } from './supabase';

/**
 * Database sign-in for devices that passed the site password (server side: api/_familySession.ts).
 *
 * The server hands the device a session of one shared "family" user. supabase-js keeps it in
 * the same place as an email sign-in and refreshes it by itself, so every read, write and
 * live update goes out signed in. Until a session arrives the app uses the public key, as before.
 */

const FAMILY_EMAIL_PREFIX = 'baelove-family@';

export const isFamilyEmail = (email: string | null | undefined): boolean =>
  (email || '').toLowerCase().startsWith(FAMILY_EMAIL_PREFIX);

interface SessionTokens {
  access_token: string;
  refresh_token: string;
}

const isTokens = (v: unknown): v is SessionTokens =>
  Boolean(v) && typeof (v as SessionTokens).access_token === 'string' && typeof (v as SessionTokens).refresh_token === 'string';

/** True when this device already keeps a database session (family or email sign-in). */
export function hasStoredDatabaseSession(): boolean {
  try {
    const raw = localStorage.getItem(APP_CONFIG.auth.sessionStorageKey);
    return Boolean(raw && (JSON.parse(raw) as { refresh_token?: string })?.refresh_token);
  } catch {
    return false;
  }
}

/** Starts using a session the server just returned. Never throws. */
export async function adoptDatabaseSession(session: unknown): Promise<boolean> {
  if (!supabase || !isTokens(session)) return false;
  try {
    const { error } = await supabase.auth.setSession(session);
    return !error;
  } catch {
    return false;
  }
}

let pending: Promise<boolean> | null = null;

/**
 * Makes sure this device has a database session, asking the server for the family one when
 * it has none. Safe to call often: one request at a time, and nothing happens when a session
 * is already kept. Resolves false when none could be had (offline, or the server is not set
 * up for it); the app then carries on with the public key.
 */
export function ensureDatabaseSession(): Promise<boolean> {
  if (!supabase) return Promise.resolve(false);
  if (hasStoredDatabaseSession()) return Promise.resolve(true);
  if (pending) return pending;
  pending = (async () => {
    try {
      const token = getSiteToken();
      const res = await fetch(APP_CONFIG.auth.loginEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { 'x-site-password': token } : {}) },
        body: JSON.stringify({ session: true }),
      });
      if (!res.ok) return false;
      const data = (await res.json().catch(() => null)) as { session?: unknown } | null;
      return await adoptDatabaseSession(data?.session);
    } catch {
      return false;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

const NONE_UNTIL_KEY = 'bae_db_session_none_until_v1';
const RETRY_AFTER_MS = 12 * 60 * 60_000;
const MAX_WAIT_MS = 3500;

function recentlyUnavailable(): boolean {
  try {
    return Number(localStorage.getItem(NONE_UNTIL_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

/**
 * True once the app may open: this device has its database session, or none can be had right
 * now. `active` = the gate is open. The wait happens once per device; where the server gives
 * no session (not set up), that is remembered for half a day so later starts do not wait.
 */
export function useDatabaseSessionReady(active: boolean): boolean {
  const [ready, setReady] = useState(
    () => !supabase || hasStoredDatabaseSession() || recentlyUnavailable() || (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
  useEffect(() => {
    if (!active || !supabase) return;
    if (ready) {
      // Opened without waiting (no session was to be had last time, or no connection). Keep
      // trying quietly; when a session arrives, reload once so all data is read signed in.
      if (!hasStoredDatabaseSession()) {
        void ensureDatabaseSession().then((got) => {
          if (!got) return;
          try {
            localStorage.removeItem(NONE_UNTIL_KEY);
          } catch {
            /* ignore */
          }
          window.location.reload();
        });
      }
      return;
    }
    if (hasStoredDatabaseSession()) {
      setReady(true);
      return;
    }
    let live = true;
    const timer = setTimeout(() => live && setReady(true), MAX_WAIT_MS);
    void ensureDatabaseSession().then((got) => {
      try {
        if (got) localStorage.removeItem(NONE_UNTIL_KEY);
        else if (navigator.onLine !== false) localStorage.setItem(NONE_UNTIL_KEY, String(Date.now() + RETRY_AFTER_MS));
      } catch {
        /* storage full or blocked: only costs a short wait next time */
      }
      if (live) setReady(true);
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [active, ready]);
  return ready || !active;
}

/** Ends the family session on this device (lock, or leaving through sign out). */
export async function clearFamilySession(): Promise<void> {
  if (!supabase) return;
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session && isFamilyEmail(data.session.user.email)) await supabase.auth.signOut({ scope: 'local' });
  } catch {
    /* nothing kept that could not be cleared */
  }
}

export type DatabaseAccessKind = 'family' | 'email' | 'public';

/** How this device reaches the database right now (for the diagnostics screen). */
export async function databaseAccessKind(): Promise<DatabaseAccessKind> {
  if (!supabase) return 'public';
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return 'public';
    return isFamilyEmail(data.session.user.email) ? 'family' : 'email';
  } catch {
    return 'public';
  }
}
