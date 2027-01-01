import React, { useCallback, useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import type { ResumeResult } from '../../lib/timerResume';

/** The Resume button of a saved record that had a timer (timerResume.ts), next to Edit and Delete. */
export const ResumeButton: React.FC<{ what: string; onClick: () => void }> = ({ what, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="p-2 min-w-9 min-h-11 inline-flex items-center justify-center text-emerald-700 dark:text-emerald-400 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
    title="Resume the timer"
    aria-label={`Resume the timer of ${what}`}
  >
    <Play className="w-3.5 h-3.5" />
  </button>
);

/** One line saying what Resume or Restore did. It goes away by itself. */
export function useResumeNotice(): { notice: React.ReactNode; tell: (result: ResumeResult) => void } {
  const [result, setResult] = useState<ResumeResult | null>(null);
  useEffect(() => {
    if (!result) return;
    const id = window.setTimeout(() => setResult(null), 10_000);
    return () => window.clearTimeout(id);
  }, [result]);
  const notice = result && (
    <p
      role="status"
      className={`mx-4 my-2 px-3 py-2 rounded-xl text-xs font-semibold ${
        result.ok
          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
          : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
      }`}
    >
      {result.text}
    </p>
  );
  return { notice, tell: useCallback((r: ResumeResult) => setResult(r), []) };
}
