import { useCallback, useEffect, useState } from 'react';
import { APP_CONFIG } from '../appConfig';
import { preferenceChanged, type PreferenceKey } from './syncedPreferences';

/**
 * Answers to questions the app asks about past records ("awake", "do not know", "this is right"), so
 * they are not asked again. One list per question, kept on the device and in the database
 * (lib/syncedPreferences.ts).
 */
type AnsweredKey = Extract<PreferenceKey, 'answered_sleep_gaps' | 'answered_record_checks' | 'answered_feed_limits'>;

const cfg = APP_CONFIG.storage.answeredChecks;
const CHANGED = 'bae-answered-checks';

function read<T>(key: AnsweredKey): T[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(cfg.storageKeys[key]) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** The answers of one question, and a function that adds some. The newest `keep` stay. */
export function useAnsweredChecks<T>(key: AnsweredKey): [T[], (added: T[]) => void] {
  const [items, setItems] = useState<T[]>(() => read<T>(key));
  useEffect(() => {
    const reload = () => setItems(read<T>(key));
    reload();
    window.addEventListener(CHANGED, reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(CHANGED, reload);
      window.removeEventListener('storage', reload);
    };
  }, [key]);
  const add = useCallback(
    (added: T[]) => {
      if (added.length === 0) return;
      const next = [...read<T>(key), ...added].slice(-cfg.keep);
      setItems(next);
      try {
        window.localStorage.setItem(cfg.storageKeys[key], JSON.stringify(next));
      } catch {
        return; // storage blocked: the answer holds until the page closes
      }
      preferenceChanged(key);
      window.dispatchEvent(new Event(CHANGED));
    },
    [key]
  );
  return [items, add];
}
