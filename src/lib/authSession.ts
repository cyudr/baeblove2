/**
 * Email and password sign-in (Supabase Auth).
 *
 * Switched on with VITE_REQUIRE_SIGN_IN=1 once the owner has created the family's accounts in
 * the Supabase dashboard. Until then the app opens exactly as before. Accounts are created by
 * the owner only: the app has no sign-up form.
 */
import { useEffect, useState } from 'react';
import { APP_CONFIG } from '../appConfig';
import { isFamilyEmail } from './familySession';
import { isSupabaseConfigured, supabase } from './supabase';

function flagOn(raw: unknown): boolean {
  const v = String(raw ?? '').trim().replace(/^['"]+|['"]+$/g, '').toLowerCase();
  return v === '1' || v === 'true';
}

/** True when the site asks for an email sign-in before the app opens. */
export const isSignInRequired: boolean = flagOn(import.meta.env.VITE_REQUIRE_SIGN_IN) && isSupabaseConfigured;

export type AuthStatus = 'loading' | 'in' | 'out';

export interface AuthState {
  status: AuthStatus;
  email: string | null;
}

/** Email of the session kept on this device, even if it could not be refreshed (offline). */
function storedEmail(): string | null {
  try {
    const raw = localStorage.getItem(APP_CONFIG.auth.sessionStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { user?: { email?: string }; refresh_token?: string };
    // The shared family session (site password) is not an email sign-in.
    if (isFamilyEmail(parsed?.user?.email)) return null;
    return parsed?.refresh_token ? (parsed.user?.email ?? '') : null;
  } catch {
    return null;
  }
}

/** Follows the sign-in state. Stays "out" forever when sign-in is not switched on. */
export function useAuthSession(): AuthState {
  const [state, setState] = useState<AuthState>(() => {
    if (!isSignInRequired) return { status: 'out', email: null };
    const email = storedEmail();
    // A session kept on the device opens the app straight away (also without a connection).
    return email !== null ? { status: 'in', email } : { status: 'loading', email: null };
  });

  useEffect(() => {
    if (!isSignInRequired || !supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && isFamilyEmail(session.user.email)) {
        // Came in with the site password: the email sign-in state stays "out".
        setState((s) => (s.status === 'in' ? s : { status: 'out', email: null }));
      } else if (session) {
        setState({ status: 'in', email: session.user.email ?? '' });
      } else if (event === 'SIGNED_OUT') {
        setState({ status: 'out', email: null });
      } else if (event === 'INITIAL_SESSION') {
        // No usable session. Offline with a saved one: stay in, the logs queue until back online.
        const email = storedEmail();
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setState(email !== null && offline ? { status: 'in', email } : { status: 'out', email: null });
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return state;
}

/** Signs in. Returns null on success, or a sentence to show. */
export async function signInWithEmail(email: string, password: string): Promise<string | null> {
  if (!supabase) return 'The database is not connected, so sign-in is not available.';
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return null;
    if (error.status === 400 || /invalid login credentials/i.test(error.message)) {
      return 'That email and password do not match an account.';
    }
    if (/not confirmed/i.test(error.message)) return 'This account has not been confirmed yet. Ask the site owner.';
    if (error.status === 429) return 'Too many tries. Please wait a minute and try again.';
    return 'Sign-in did not work. Check your connection and try again.';
  } catch {
    return 'Sign-in did not work. Check your connection and try again.';
  }
}

export async function signOutEverywhereOnThisDevice(): Promise<void> {
  if (!supabase) return;
  try {
    // "local" ends the session on this device only; other family devices stay signed in.
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    /* the local session is cleared even when the server cannot be reached */
  }
}

/** Changes the signed-in person's password. Returns null on success, or a sentence to show. */
export async function changeOwnPassword(newPassword: string): Promise<string | null> {
  if (!supabase) return 'The database is not connected.';
  if (newPassword.length < APP_CONFIG.auth.minPasswordLength) {
    return `Use at least ${APP_CONFIG.auth.minPasswordLength} characters.`;
  }
  try {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (!error) return null;
    if (/different from the old/i.test(error.message)) return 'The new password must be different from the current one.';
    if (/weak|at least|characters/i.test(error.message)) return 'That password is too weak. Try a longer one.';
    return 'The password could not be changed. Try again.';
  } catch {
    return 'The password could not be changed. Check your connection and try again.';
  }
}
