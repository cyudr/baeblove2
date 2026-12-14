import { useEffect, useState } from 'react';

/** Chrome/Edge/Samsung `beforeinstallprompt` event (not in the TS DOM lib). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Captured at module load: the browser can fire this before any component mounts.
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedThisSession = true;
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

export type InstallMode = 'prompt' | 'ios' | null;

/**
 * Whether to offer installing the web app.
 * - `prompt`: browser supports one-click install (Android Chrome, desktop Chrome/Edge).
 * - `ios`: show Add to Home Screen instructions.
 * - `null`: already installed / running as the installed app, or the browser can't install.
 * Chrome doesn't fire `beforeinstallprompt` once the app is installed, so the button hides there too.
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
    else if (isIos()) mode = 'ios';
  }

  const install = async () => {
    const evt = deferredPrompt;
    if (!evt) return;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    // A prompt event can only be used once.
    deferredPrompt = null;
    if (outcome === 'accepted') installedThisSession = true;
    notify();
  };

  return { mode, install };
}
