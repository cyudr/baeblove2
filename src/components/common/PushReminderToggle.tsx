import React, { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { disablePush, enablePush, getPushStatus, type PushStatus } from '../../lib/pushClient';

/** Settings → Reminders: turn on reminders that arrive when the app is closed (this device). */
export const PushReminderToggle: React.FC = () => {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getPushStatus().then(setStatus);
  }, []);

  // Until the keys are in Vercel there is nothing the user can do here, so show nothing.
  if (!status || status === 'not-configured') return null;

  const toggle = async () => {
    setBusy(true);
    setError(null);
    const err = status === 'on' ? await disablePush() : await enablePush();
    setError(err);
    setStatus(await getPushStatus());
    setBusy(false);
  };

  const text: Record<Exclude<PushStatus, 'not-configured'>, string> = {
    on: 'On for this device. Reminders arrive even when baeblove is closed.',
    off: 'Off for this device. Turn on to get reminders when baeblove is closed.',
    blocked: 'Notifications are blocked for baeblove in this browser. Allow them in the browser settings first.',
    unsupported:
      'This browser cannot receive them. On iPhone or iPad, add baeblove to the Home Screen and open it from there.',
  };

  return (
    <section className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 space-y-2 transition-colors">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">Reminders when the app is closed</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">{text[status]}</p>
          </div>
        </div>
        {(status === 'on' || status === 'off') && (
          <button
            type="button"
            onClick={() => void toggle()}
            disabled={busy}
            className={`shrink-0 min-h-10 px-3 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60 ${
              status === 'on'
                ? 'bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-100'
                : 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
            }`}
          >
            {busy ? 'Working' : status === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
      {error && <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>}
    </section>
  );
};
