import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { BreastfeedingSession, ExpressionMethod, MilkStashItem, MilkStorageLocation } from '../../../types';
import { formatMl, parseMl, roundMl } from '../../../utils/mlAmount';
import { isAhead } from '../../../utils/timeChecks';
import { getLocalTodayDateStr } from '../../../utils/ageCalculator';

interface Row {
  key: number;
  time: string;
  min: string;
  ml: string;
}
type Place = Extract<MilkStorageLocation, 'fridge' | 'freezer' | 'fed-fresh'> | 'none';

const PLACES: Array<{ value: Place; label: string }> = [
  { value: 'fridge', label: 'Fridge, one bottle' },
  { value: 'freezer', label: 'Freezer, one bag' },
  { value: 'fed-fresh', label: 'Fed fresh' },
  { value: 'none', label: 'Not kept' },
];
const field =
  'w-full min-w-0 h-11 px-2 text-sm font-mono text-center bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500';
const chip = (on: boolean) =>
  `min-h-10 px-3 rounded-full border text-xs font-bold cursor-pointer ${
    on
      ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-stone-900 dark:border-white'
      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
  }`;

/** Past pumps of one day in one list with one Save (owner, Dec 30 2026: 31 forms filled in one by one). */
export const SeveralPumpsSheet: React.FC<{
  onClose: () => void;
  loggers: string[];
  defaultLoggedBy: string;
  method: ExpressionMethod;
  sessions: BreastfeedingSession[];
  addBreastfeedingSession: (
    s: Omit<BreastfeedingSession, 'id' | 'profileId'>
  ) => Promise<{ session?: BreastfeedingSession; error?: string }>;
  /** Puts the saved pumps' milk away together. */
  store: (sessions: BreastfeedingSession[], location: 'fridge' | 'freezer', loggedBy: string) => Promise<{ error?: string }>;
  /** The fridge bottle today's milk would join. */
  openBottle: MilkStashItem | null;
  onSaved: (notice: string) => void;
}> = ({ onClose, loggers, defaultLoggedBy, method, sessions, addBreastfeedingSession, store, openBottle, onSaved }) => {
  const [date, setDate] = useState(getLocalTodayDateStr());
  const [rows, setRows] = useState<Row[]>([{ key: 1, time: '', min: '15', ml: '' }]);
  const [place, setPlace] = useState<Place>('fridge');
  const [loggedBy, setLoggedBy] = useState(loggers[0] || defaultLoggedBy);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pumps already saved when a later one failed: their milk is put away with the next Save.
  const [done, setDone] = useState<BreastfeedingSession[]>([]);

  const patch = (key: number, next: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...next } : r)));
  const addRow = () =>
    setRows((all) => {
      const last = all[all.length - 1];
      return [...all, { key: Math.max(0, ...all.map((r) => r.key)) + 1, time: '', min: last?.min ?? '15', ml: last?.ml ?? '' }];
    });

  const totalMl = roundMl(rows.reduce((sum, r) => sum + Math.max(0, parseMl(r.ml) ?? 0), 0));
  const loggedTimes = new Set(sessions.filter((s) => s.sessionType === 'expression' && s.date === date).map((s) => s.time.slice(0, 5)));
  const twice = rows.filter((r, i) => r.time && (loggedTimes.has(r.time) || rows.findIndex((o) => o.time === r.time) !== i));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    if (rows.some((r) => !r.time)) return setError('Fill in the time of every row, or remove the row.');
    if (rows.some((r) => !((parseFloat(r.min) || 0) > 0) && !((parseMl(r.ml) ?? 0) > 0)))
      return setError('Every row needs minutes or mL.');
    if (rows.some((r) => isAhead(date, r.time))) return setError('One of these times is still to come. Check the date and time.');
    setSaving(true);
    const saved = [...done];
    let problem: string | null = null;
    let left = [...rows].sort((a, b) => a.time.localeCompare(b.time));
    for (const r of left) {
      const res = await addBreastfeedingSession({
        date,
        time: r.time,
        sessionType: 'expression',
        method,
        side: 'both',
        durationMin: Math.max(0, Math.round(parseFloat(r.min) || 0)),
        volumeMl: Math.max(0, parseMl(r.ml) ?? 0),
        storageLocation: place === 'none' ? undefined : place,
        comfortLevel: 'comfortable',
        loggedBy: loggedBy.trim() || defaultLoggedBy,
        notes: place === 'none' && (parseMl(r.ml) ?? 0) > 0 ? 'Milk not kept' : undefined,
      });
      if (res.error || !res.session) {
        problem = res.error ?? 'Could not save.';
        break;
      }
      saved.push(res.session);
      left = left.filter((x) => x.key !== r.key);
    }
    if (problem) {
      setRows(left);
      setDone(saved);
      setSaving(false);
      setError(`${saved.length} saved. The rows still here are not: ${problem}`);
      return;
    }
    const kept = place === 'fridge' || place === 'freezer' ? await store(saved, place, loggedBy.trim() || defaultLoggedBy) : {};
    setSaving(false);
    const count = `${saved.length} ${saved.length === 1 ? 'pump' : 'pumps'} saved`;
    onSaved(kept.error ? `${count}, but the milk was not added to the stash: ${kept.error}` : `${count}.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      onClick={saving ? undefined : onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add several pumps"
    >
      <form
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-stone-900 dark:text-white">Add several pumps</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
          Date
          <input
            type="date"
            value={date}
            max={getLocalTodayDateStr()}
            required
            disabled={done.length > 0}
            onChange={(e) => setDate(e.target.value)}
            className={`mt-1 ${field} text-left px-3`}
          />
        </label>

        <div className="space-y-2">
          <div className="grid grid-cols-[1.4fr_1fr_1fr_2.5rem] gap-2 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
            <span>Time</span>
            <span>Minutes</span>
            <span>mL</span>
            <span />
          </div>
          {rows.map((r, i) => (
            <div key={r.key} className="grid grid-cols-[1.4fr_1fr_1fr_2.5rem] gap-2">
              <input type="time" value={r.time} aria-label={`Time, row ${i + 1}`} onChange={(e) => patch(r.key, { time: e.target.value })} className={field} />
              <input type="number" min="0" inputMode="numeric" value={r.min} placeholder="0" aria-label={`Minutes, row ${i + 1}`} onChange={(e) => patch(r.key, { min: e.target.value })} className={field} />
              <input type="number" min="0" step="0.1" inputMode="decimal" value={r.ml} placeholder="0" aria-label={`mL, row ${i + 1}`} onChange={(e) => patch(r.key, { ml: e.target.value })} className={field} />
              <button
                type="button"
                disabled={rows.length === 1}
                onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
                aria-label={`Remove row ${i + 1}`}
                className="w-10 h-11 flex items-center justify-center text-stone-500 dark:text-stone-400 disabled:opacity-30 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={addRow}
              className="shrink-0 min-h-11 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Another row
            </button>
            <p className="text-xs text-stone-500 dark:text-stone-400">A new row copies the minutes and mL above it.</p>
          </div>
          {twice.length > 0 && (
            <p role="note" className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
              There is already a pump at {[...new Set(twice.map((r) => r.time))].join(', ')}.
            </p>
          )}
        </div>

        {loggers.length > 1 && (
          <div role="group" aria-label="Caregiver" className="flex flex-wrap gap-1.5">
            {loggers.map((n) => (
              <button key={n} type="button" aria-pressed={loggedBy === n} onClick={() => setLoggedBy(n)} className={chip(loggedBy === n)}>
                {n}
              </button>
            ))}
          </div>
        )}

        <div>
          <div className="text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">Where did it go?</div>
          <div role="group" aria-label="Milk destination" className="flex flex-wrap gap-1.5">
            {PLACES.map((p) => (
              <button key={p.value} type="button" aria-pressed={place === p.value} onClick={() => setPlace(p.value)} className={chip(place === p.value)}>
                {p.label}
              </button>
            ))}
          </div>
          {place === 'fridge' && totalMl > 0 && (
            <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
              {openBottle ? `Joins the open fridge bottle (${openBottle.remainingVolumeMl} mL) unless this milk is too old for it.` : 'Makes one bottle.'}{' '}
              A bottle keeps the date of its oldest milk.
            </p>
          )}
        </div>

        <div className="sticky bottom-0 -mx-4 px-4 pt-2 pb-1 bg-white dark:bg-stone-900 border-t border-stone-100 dark:border-stone-800 space-y-2">
          {error && <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}
          <button
            type="submit"
            disabled={saving}
            className="w-full h-[3.25rem] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving…' : `Save ${rows.length} ${rows.length === 1 ? 'pump' : 'pumps'}${totalMl > 0 ? `, ${formatMl(totalMl)} mL` : ''}`}
          </button>
        </div>
      </form>
    </div>
  );
};
