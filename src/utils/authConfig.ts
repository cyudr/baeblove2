import { APP_CONFIG } from '../appConfig';
import { getCookie, setCookie, deleteCookie } from './cookieUtils';

declare const __BAEPASS_KEY__: string | undefined;
declare const __BAE_HAS_KEYS__: boolean | undefined;

export const AUTH_COOKIE_NAME = APP_CONFIG.auth.cookieName;

/**
 * Checks whether password protection is enabled (1) or disabled (0).
 * Configured via the environment variable "baepass_Key".
 */
export function isPasswordProtectionEnabled(): boolean {
  let rawToggle: string | undefined;

  // 1. Check define constant injected by vite.config.ts
  if (typeof __BAEPASS_KEY__ !== 'undefined') {
    rawToggle = __BAEPASS_KEY__;
  }

  // 2. Check import.meta.env.
  // SECURITY: only ever read named properties (import.meta.env.NAME). Touching the
  // whole import.meta.env object (Object.entries, bracket access, truthiness check)
  // makes Vite inline EVERY VITE_* variable into the public bundle, including
  // server-only secrets such as VITE_GEMINI_KEY / VITE_GEMINI_KEY_FREE.
  if (!rawToggle) {
    rawToggle = import.meta.env.baepass_Key || import.meta.env.VITE_baepass_Key;
  }

  const normalized = String(rawToggle ?? '0').trim().toLowerCase();
  return normalized === '1' || normalized === 'true';
}

/**
 * True when the deployment has a site password (a variable starting with "bae_Key").
 * Only this yes/no is built into the app; the password itself stays on the server and is
 * checked by /api/login.
 */
export function hasSitePassword(): boolean {
  return typeof __BAE_HAS_KEYS__ !== 'undefined' && __BAE_HAS_KEYS__ === true;
}

/* ---------- token from /api/login ---------- */

const TOKEN_KEY = APP_CONFIG.auth.siteTokenStorageKey;

interface StoredSiteToken {
  token: string;
  expiresAt: number;
}

function readStoredToken(): StoredSiteToken | null {
  try {
    const raw = window.localStorage.getItem(TOKEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredSiteToken>) : null;
    if (!parsed || typeof parsed.token !== 'string' || typeof parsed.expiresAt !== 'number') return null;
    if (parsed.expiresAt < Date.now()) return null;
    return { token: parsed.token, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

/** The token that proves the site password was entered on this device, if there is a live one. */
export function getSiteToken(): string | null {
  return readStoredToken()?.token ?? null;
}

function storeToken(token: string, expiresAt: number): void {
  try {
    window.localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expiresAt }));
  } catch {
    // Storage blocked: the app still opens for this visit; photos and push ask the server without it.
  }
}

function clearToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export interface PasswordCheck {
  isValid: boolean;
  error?: string;
  /** Database session from the server (see src/lib/familySession.ts), when it gave one. */
  session?: unknown;
}

/**
 * Asks the server whether `attempt` is the site password. On success the returned token is
 * kept on this device (used for photos and push reminders).
 */
export async function verifySitePassword(attempt: string): Promise<PasswordCheck> {
  const clean = attempt.trim();
  if (!clean) return { isValid: false, error: 'Please enter the password.' };
  let res: Response;
  try {
    res = await fetch(APP_CONFIG.auth.loginEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: clean }),
    });
  } catch {
    return { isValid: false, error: 'Could not reach the server to check the password. Check the connection and try again.' };
  }
  const data = (await res.json().catch(() => null)) as
    | { ok?: boolean; token?: string; expiresAt?: number; error?: string; session?: unknown }
    | null;
  if (res.ok && data?.ok) {
    if (typeof data.token === 'string' && typeof data.expiresAt === 'number') storeToken(data.token, data.expiresAt);
    return { isValid: true, session: data.session ?? null };
  }
  if (res.status === 401) return { isValid: false, error: 'That password is not correct.' };
  if (res.status === 429) return { isValid: false, error: data?.error ?? 'Too many wrong tries. Wait ten minutes and try again.' };
  if (res.status === 503) return { isValid: false, error: 'No site password is set on the server.' };
  return { isValid: false, error: 'The password could not be checked right now. Please try again.' };
}

/** True when this device was opened with the site password (cookie present), whatever the gate setting. */
export function hasSitePasswordCookie(): boolean {
  const cookieAuth = getCookie(AUTH_COOKIE_NAME);
  if (cookieAuth !== '1' && cookieAuth !== 'true') return false;
  // Devices unlocked before the server check existed have no token yet: ask once more.
  return !hasSitePassword() || getSiteToken() !== null;
}

/**
 * Checks if the user is currently authenticated via browser cookies.
 */
export function isUserAuthenticated(): boolean {
  if (!isPasswordProtectionEnabled()) {
    return true; // Password protection is disabled
  }
  return hasSitePasswordCookie();
}

/**
 * Marks the user as authenticated in browser cookies (valid for 30 days).
 */
export function authenticateUser(): void {
  setCookie(AUTH_COOKIE_NAME, '1', APP_CONFIG.auth.sessionDurationDays);
}

/**
 * Signs out the user and re-locks the site.
 */
export function logoutUser(): void {
  deleteCookie(AUTH_COOKIE_NAME);
  clearToken();
}

/**
 * Validates security passkey specifically for destructive profile deletion.
 * If a site password is configured, requires entering it (checked on the server).
 * If none is configured, requires typing the confirmation keyword "DELETE".
 */
export async function verifyDeletionPassword(attempt: string): Promise<PasswordCheck> {
  const clean = attempt.trim();
  if (!clean) {
    return { isValid: false, error: 'Password or confirmation code is required.' };
  }

  if (hasSitePassword()) {
    const check = await verifySitePassword(clean);
    if (check.isValid) return check;
    return {
      isValid: false,
      error: check.error === 'That password is not correct.'
        ? 'Incorrect security password. Please re-enter the authorized passkey.'
        : check.error,
    };
  }

  // Fallback when no bae_Key passwords are set in env
  const normalizedClean = clean.toLowerCase();
  if (
    APP_CONFIG.auth.deleteFallbackKeywords.some(
      (kw) => kw.toLowerCase() === normalizedClean
    )
  ) {
    return { isValid: true };
  }

  return { isValid: false, error: 'Please enter "DELETE" to confirm permanent deletion.' };
}
