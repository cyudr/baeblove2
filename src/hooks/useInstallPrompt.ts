import { useEffect, useState } from 'react';
import { APP_CONFIG } from '../appConfig';

/** Chrome/Edge/Samsung `beforeinstallprompt` event (not in the TS DOM lib). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Captured at module load: the browser can fire this before any component mounts.
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
const INSTALLED_KEY = APP_CONFIG.ui.preferencesCache.installedStorageKey;

/** Remembered on this device, so the button stays hidden on later visits in the browser too. */
const readInstalledFlag = () => {
  try {
    return window.localStorage.getItem(INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
};
const writeInstalledFlag = (installed: boolean) => {
  try {
    if (installed) window.localStorage.setItem(INSTALLED_KEY, '1');
    else window.localStorage.removeItem(INSTALLED_KEY);
  } catch {
    /* private mode: the flag just lasts for this visit */
  }
};
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    // The browser only offers this when the app is NOT installed (for example after an uninstall).
    installedThisSession = false;
    writeInstalledFlag(false);
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedThisSession = true;
    writeInstalledFlag(true);
    notify();
  });
}

const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** iPhone/iPad Safari (and iOS Chrome/Firefox): no install prompt, only Share → Add to Home Screen. */
const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

// Opened as the installed app: remember it for browser visits that share this storage.
if (isStandalone()) writeInstalledFlag(true);

export type InstallMode = 'prompt' | 'ios' | null;

/**
 * Whether to offer installing the web app.
 * - `prompt`: browser supports one-click install (Android Chrome, desktop Chrome/Edge).
 * - `ios`: show Add to Home Screen instructions.
 * - `null`: already installed / running as the installed app, or the browser can't install.
 * Chrome doesn't fire `beforeinstallprompt` once the app is installed, so the button hides there too.
 * iPhone/iPad Safari cannot detect a Home Screen install, so the instructions carry an
 * "I have added it" button; the answer is remembered in localStorage on this device.
 */
export function useInstallPrompt() {
  const [, force] = useState(0);
  useEffect(() => {
    const rerender = () => force((n) => n + 1);
    listeners.add(rerender);
    const mq = window.matchMedia?.('(display-mode: standalone)');
    mq?.addEventListener?.('change', rerender);
    return () => {
      listeners.delete(rerender);
      mq?.removeEventListener?.('change', rerender);
    };
  }, []);

  let mode: InstallMode = null;
  if (!isStandalone() && !installedThisSession) {
    if (deferredPrompt) mode = 'prompt';
    else if (isIos() && !readInstalledFlag()) mode = 'ios';
  }

  const install = async () => {
    const evt = deferredPrompt;
    if (!evt) return;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    // A prompt event can only be used once.
    deferredPrompt = null;
    if (outcome === 'accepted') {
      installedThisSession = true;
      writeInstalledFlag(true);
    }
    notify();
  };

  /** iPhone/iPad: Safari cannot see the Home Screen, so the user confirms it once. */
  const markInstalled = () => {
    installedThisSession = true;
    writeInstalledFlag(true);
    notify();
  };

  return { mode, install, markInstalled };
}
