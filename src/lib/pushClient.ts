import { getConfiguredPasswords } from '../utils/authConfig';

/**
 * Web push on this device: reminders that arrive when the app is closed.
 * The browser gives this device a push address; /api/push-subscribe stores it in the private
 * `push_subscriptions` table, and the server (api/push-run.ts) sends to it when a reminder is due.
 */

/** Public half of the push key pair. Empty until the owner adds it in Vercel. */
const VAPID_PUBLIC_KEY = ((import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '').trim();

export type PushStatus =
  | 'not-configured' // the owner has not added the keys yet
  | 'unsupported' // this browser cannot do web push (on iPhone: add the app to the Home Screen first)
  | 'blocked' // notifications are blocked in the browser settings
  | 'off'
  | 'on';

export const isPushConfigured = () => VAPID_PUBLIC_KEY.length > 0;

const isSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  try {
    return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  } catch {
    return null;
  }
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushConfigured()) return 'not-configured';
  if (!isSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

async function callApi(method: 'POST' | 'DELETE', body: unknown): Promise<string | null> {
  const password = getConfiguredPasswords()[0];
  try {
    const res = await fetch('/api/push-subscribe', {
      method,
      headers: { 'Content-Type': 'application/json', ...(password ? { 'x-site-password': password } : {}) },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    return data?.error ?? `The server answered ${res.status}.`;
  } catch {
    return 'Could not reach the server. Check the connection and try again.';
  }
}

/** Turns reminders on for this device. Returns an error message, or null when it worked. */
export async function enablePush(): Promise<string | null> {
  if (!isPushConfigured()) return 'Push reminders are not set up for this app yet.';
  if (!isSupported()) return 'This browser cannot receive push reminders.';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'Notifications were not allowed on this device.';
  const reg = await registration();
  if (!reg) return 'Could not start the background helper on this device.';
  await navigator.serviceWorker.ready;
  let sub: PushSubscription;
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY).buffer as ArrayBuffer }));
  } catch {
    return 'This device refused the push registration.';
  }
  const error = await callApi('POST', {
    subscription: sub.toJSON(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    label: navigator.userAgent.slice(0, 120),
  });
  if (error) await sub.unsubscribe().catch(() => undefined);
  return error;
}

/** Turns reminders off for this device. */
export async function disablePush(): Promise<string | null> {
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return null;
  const endpoint = sub.endpoint;
  await sub.unsubscribe().catch(() => undefined);
  return callApi('DELETE', { endpoint });
}
