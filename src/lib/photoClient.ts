import { useEffect, useSyncExternalStore } from 'react';
import { APP_CONFIG } from '../appConfig';
import { getConfiguredPasswords } from '../utils/authConfig';

/**
 * Photos on Journal entries (one per entry), kept in a private Supabase Storage bucket.
 * The browser never talks to the bucket: /api/photos lists, saves and removes them and hands
 * back links that last one hour. Until the owner adds SUPABASE_SERVICE_ROLE_KEY in Vercel the
 * route answers "not configured" and the photo buttons stay hidden.
 */

interface ProfilePhotos {
  /** null = not asked yet. */
  configured: boolean | null;
  urls: Record<string, string>;
  loadedAt: number;
}

const EMPTY: ProfilePhotos = { configured: null, urls: {}, loadedAt: 0 };
const store = new Map<string, ProfilePhotos>();
const loading = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const headers = (): Record<string, string> => {
  const password = getConfiguredPasswords()[0];
  return { 'Content-Type': 'application/json', ...(password ? { 'x-site-password': password } : {}) };
};

/** Entry key to a safe file name (letters, digits, dash and underscore only). */
export const photoKey = (entryKey: string) => entryKey.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);

async function load(profileId: string, force = false): Promise<void> {
  const current = store.get(profileId);
  const fresh = current && Date.now() - current.loadedAt < APP_CONFIG.photos.linkRefreshMs;
  if (loading.has(profileId) || (fresh && !force)) return;
  loading.add(profileId);
  try {
    const res = await fetch(`/api/photos?profileId=${encodeURIComponent(profileId)}`, { headers: headers() });
    const data = (await res.json().catch(() => null)) as { configured?: boolean; photos?: Array<{ key: string; url: string }> } | null;
    if (res.ok && data) {
      const urls: Record<string, string> = {};
      for (const p of data.photos ?? []) urls[p.key] = p.url;
      store.set(profileId, { configured: data.configured === true, urls, loadedAt: Date.now() });
    } else if (!current) {
      store.set(profileId, { configured: false, urls: {}, loadedAt: Date.now() });
    }
  } catch {
    // Offline or no server route (plain Vite preview): keep what we have, hide the buttons otherwise.
    if (!current) store.set(profileId, { configured: false, urls: {}, loadedAt: Date.now() });
  } finally {
    loading.delete(profileId);
    emit();
  }
}

/** Photos of one profile: whether the feature is set up, and a link for each entry that has one. */
export function useProfilePhotos(profileId: string | undefined): ProfilePhotos {
  const snapshot = useSyncExternalStore(subscribe, () => (profileId ? store.get(profileId) ?? EMPTY : EMPTY));
  useEffect(() => {
    if (profileId) void load(profileId);
  }, [profileId]);
  return snapshot;
}

/** Shrinks a picked image to a JPEG the server accepts. Returns base64 without the data: prefix. */
async function toJpegBase64(file: File): Promise<string> {
  const { maxEdgePx, jpegQuality } = APP_CONFIG.photos;
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('This file could not be read as a picture.'));
      el.src = bitmapUrl;
    });
    const scale = Math.min(1, maxEdgePx / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This device could not prepare the picture.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', jpegQuality).replace(/^data:image\/jpeg;base64,/, '');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/** Saves (or replaces) the photo of one entry. Returns an error message, or null when it worked. */
export async function savePhoto(profileId: string, entryKey: string, file: File): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Photos need a connection. Try again when you are online.';
  try {
    const data = await toJpegBase64(file);
    const key = photoKey(entryKey);
    const res = await fetch('/api/photos', { method: 'POST', headers: headers(), body: JSON.stringify({ profileId, key, data }) });
    const out = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
    if (!res.ok || !out?.url) return out?.error ?? `The server answered ${res.status}.`;
    const current = store.get(profileId) ?? { configured: true, urls: {}, loadedAt: Date.now() };
    store.set(profileId, { ...current, configured: true, urls: { ...current.urls, [key]: out.url } });
    emit();
    return null;
  } catch (err) {
    return err instanceof Error && err.message ? err.message : 'Could not save the photo.';
  }
}

/** Removes the photo of one entry. Returns an error message, or null when it worked. */
export async function removePhoto(profileId: string, entryKey: string): Promise<string | null> {
  const key = photoKey(entryKey);
  try {
    const res = await fetch('/api/photos', { method: 'DELETE', headers: headers(), body: JSON.stringify({ profileId, key }) });
    if (!res.ok) {
      const out = (await res.json().catch(() => null)) as { error?: string } | null;
      return out?.error ?? `The server answered ${res.status}.`;
    }
    const current = store.get(profileId);
    if (current) {
      const urls = { ...current.urls };
      delete urls[key];
      store.set(profileId, { ...current, urls });
      emit();
    }
    return null;
  } catch {
    return 'Could not reach the server. Check the connection and try again.';
  }
}
