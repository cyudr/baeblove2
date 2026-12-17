import { siteAuthHeaders } from './siteAuthHeaders';

/** Automatic backups kept on the server (api/backups.ts, private "backups" storage bucket). */
export interface AutoBackupStatus {
  configured: boolean;
  count: number;
  latest: { file: string; date: string; bytes: number | null; url: string | null } | null;
  error?: string;
}

const ENDPOINT = '/api/backups';

export async function fetchAutoBackupStatus(): Promise<AutoBackupStatus | null> {
  try {
    const res = await fetch(ENDPOINT, { headers: await siteAuthHeaders(), cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as AutoBackupStatus;
    return typeof data?.configured === 'boolean' ? data : null;
  } catch {
    return null;
  }
}

/** Make a backup now. Returns a sentence to show on failure, or null when it worked. */
export async function runAutoBackupNow(): Promise<string | null> {
  try {
    const res = await fetch(ENDPOINT, { method: 'POST', headers: await siteAuthHeaders() });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (res.ok && data.ok) return null;
    return data.error || 'The backup could not be made. Please try again.';
  } catch {
    return 'No connection. Please try again when you are back online.';
  }
}
