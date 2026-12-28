import { StartAheadHint } from '../common/TimeHints';
import { DATE_AHEAD_ERROR, isAhead } from '../../utils/timeChecks';
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { CaregiverChips } from '../common/CaregiverChips';
import { getLocalTodayDateStr } from '../../utils/ageCalculator';
import type { CompletedMilestone } from '../../types';

interface MilestoneRecordEditorProps {
  record: CompletedMilestone;
}

/**
 * Date, caregiver and note of a ticked milestone, saved to the database
 * (the milestone's row in `entries`). A tick saves today's date; change it here.
 */
export const MilestoneRecordEditor: React.FC<MilestoneRecordEditorProps> = ({ record }) => {
  const { updateCompletedMilestone } = useApp();
  const [date, setDate] = useState(record.dateAchieved.slice(0, 10));
  const [loggedBy, setLoggedBy] = useState(record.loggedBy ?? '');
  const [notes, setNotes] = useState(record.notes ?? '');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  // Follow changes made on another device.
  useEffect(() => {
    setDate(record.dateAchieved.slice(0, 10));
    setLoggedBy(record.loggedBy ?? '');
    setNotes(record.notes ?? '');
  }, [record.dateAchieved, record.loggedBy, record.notes]);

  const changed =
    date !== record.dateAchieved.slice(0, 10) ||
    loggedBy.trim() !== (record.loggedBy ?? '') ||
    notes.trim() !== (record.notes ?? '');

  const save = async () => {
    if (!date) return;
    if (isAhead(date, '')) {
      setError(DATE_AHEAD_ERROR);
      return;
    }
    setStatus('saving');
    setError(null);
    const result = await updateCompletedMilestone(record.milestoneId, {
      dateAchieved: date,
      loggedBy,
      notes,
    });
    if (result.error) {
      setError(result.error);
      setStatus('idle');
    } else {
      setStatus('saved');
    }
  };

  const field =
    'w-full h-10 px-3 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400';

  return (
    <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 p-3 space-y-2.5">
      <label className="block">
        <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">Date reached</span>
        <input
          type="date"
          value={date}
          max={getLocalTodayDateStr()}
          onChange={(e) => {
            setDate(e.target.value);
            setStatus('idle');
          }}
          className={field}
        />
      </label>
      <StartAheadHint date={date} time="" onStart={(d) => setDate(d)} />
      <div>
        <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">Caregiver</span>
        <CaregiverChips
          value={loggedBy}
          onChange={(v) => {
            setLoggedBy(v);
            setStatus('idle');
          }}
        />
      </div>
      <label className="block">
        <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">Note</span>
        <textarea
          rows={2}
          value={notes}
          placeholder="How it happened, who was there"
          onChange={(e) => {
            setNotes(e.target.value);
            setStatus('idle');
          }}
          className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
        />
      </label>
      {error && <p className="text-xs font-semibold text-rose-700 dark:text-rose-400">Not saved: {error}</p>}
      <div className="flex items-center justify-end gap-2">
        {status === 'saved' && !changed && (
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Saved</span>
        )}
        <button
          type="button"
          onClick={() => void save()}
          disabled={!changed || !date || status === 'saving'}
          className="h-9 px-4 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-default"
        >
          {status === 'saving' ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
};
