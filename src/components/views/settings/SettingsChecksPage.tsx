import React, { useMemo, useState } from 'react';
import { useApp } from '../../../context/AppContext';
import { useHistoryNeed } from '../../../hooks/useHistoryNeed';
import { useAnsweredChecks } from '../../../lib/answeredChecks';
import { doesRecordMatchProfile } from '../../../utils/careInterpreter';
import { findRecordChecks, type RecordCheck, type RecordFix } from '../../../utils/recordChecks';
import { cardCls } from './settingsViewShared';

const BUTTON = 'min-h-10 shrink-0 rounded-xl px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50';
const PLAIN = `${BUTTON} border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-emerald-800 dark:text-emerald-300`;
const DARK = `${BUTTON} bg-emerald-700 text-white hover:bg-emerald-800`;

/**
 * Check records: records that look wrong by fixed rules (utils/recordChecks.ts), no AI. Each shows the
 * old and the new value; only the Save button changes something, and it can be undone.
 */
export const SettingsChecksPage: React.FC<{ onNavigateTab: (tab: string) => void }> = ({ onNavigateTab }) => {
  const {
    activeProfile, growthRecords, routineRecords, sleep, activeBreastfeedingSessions,
    editGrowthRecord, editRoutineRecord,
  } = useApp();
  // Mistakes can be as old as the records.
  const { ready } = useHistoryNeed('all');
  const [right, addRight] = useAnsweredChecks<string>('answered_record_checks');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ title: string; fixes: RecordFix[] }[]>([]);

  const checks = useMemo(
    () =>
      activeProfile
        ? findRecordChecks(
            {
              growth: growthRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)),
              routine: routineRecords.filter((r) => doesRecordMatchProfile(r, activeProfile)),
              sleep: sleep.activeRecords,
              nursing: activeBreastfeedingSessions,
            },
            right
          )
        : [],
    [activeProfile, growthRecords, routineRecords, sleep.activeRecords, activeBreastfeedingSessions, right]
  );

  const write = (fix: RecordFix, undo: boolean) => {
    if (fix.table === 'growth') return editGrowthRecord(fix.id, undo ? fix.before : fix.updates);
    if (fix.table === 'sleep') return sleep.edit(fix.id, undo ? fix.before : fix.updates);
    return editRoutineRecord(fix.id, undo ? fix.before : fix.updates);
  };

  /** Saves one by one and returns those that were saved, so a stop half way can still be undone. */
  const run = async (fixes: RecordFix[], undo: boolean): Promise<RecordFix[]> => {
    setSaving(true);
    setError(null);
    const done: RecordFix[] = [];
    try {
      for (const fix of fixes) {
        const res = await write(fix, undo);
        if (res.error) {
          setError(res.error);
          break;
        }
        done.push(fix);
      }
    } finally {
      setSaving(false);
    }
    return done;
  };

  const save = async (check: RecordCheck) => {
    const done = await run(check.fixes, false);
    if (done.length > 0) setSaved((prev) => [{ title: check.title, fixes: done }, ...prev]);
    if (done.length === check.fixes.length) setOpenKey(null);
  };
  const undo = async (item: { title: string; fixes: RecordFix[] }) => {
    const done = await run(item.fixes, true);
    setSaved((prev) =>
      prev.flatMap((s) => {
        if (s !== item) return [s];
        const rest = s.fixes.filter((f) => !done.includes(f));
        return rest.length > 0 ? [{ ...s, fixes: rest }] : [];
      })
    );
  };

  return (
    <div className="space-y-3">
      <section className={`${cardCls} px-4 py-1 divide-y divide-stone-100 dark:divide-stone-800`}>
        {!ready ? (
          <p className="py-4 text-sm text-stone-600 dark:text-stone-300">Loading the older records…</p>
        ) : checks.length === 0 ? (
          <p className="py-4 text-sm text-stone-600 dark:text-stone-300">Nothing looks wrong.</p>
        ) : (
          checks.map((c) => {
            const isOpen = openKey === c.key;
            const n = c.fixes.length;
            return (
              <div key={c.key} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-stone-900 dark:text-white tabular-nums">{c.title}</div>
                    <div className="text-xs text-stone-600 dark:text-stone-300 tabular-nums">{c.text}</div>
                  </div>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-label={`${n > 0 ? 'Fix' : 'Look'}: ${c.title}`}
                    className={PLAIN}
                    onClick={() => setOpenKey(isOpen ? null : c.key)}
                  >
                    {isOpen ? 'Close' : n === 0 ? 'Look' : n === 1 ? 'Fix' : `Fix ${n}`}
                  </button>
                </div>
                {isOpen && (
                  <div className="mt-2.5 rounded-2xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 p-3 space-y-2">
                    {c.details.map((d) => (
                      <div key={d.label} className="text-xs tabular-nums">
                        <div className="font-semibold text-stone-500 dark:text-stone-400">{d.label}</div>
                        <div className="text-stone-800 dark:text-stone-100 break-words">
                          {d.to === undefined ? (
                            d.from
                          ) : (
                            <>
                              Now {d.from}. New: <strong>{d.to}</strong>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {n > 0 ? (
                        <button type="button" disabled={saving} className={DARK} onClick={() => void save(c)}>
                          {saving ? 'Saving…' : n === 1 ? 'Save the new value' : `Save all ${n}`}
                        </button>
                      ) : (
                        <button type="button" className={DARK} onClick={() => onNavigateTab(c.tab)}>
                          Open the tab to edit
                        </button>
                      )}
                      <button type="button" disabled={saving} className={PLAIN} onClick={() => addRight([c.key])}>
                        This is right
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {error && <p role="alert" className="px-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400">{error}</p>}

      {saved.length > 0 && (
        <section className={`${cardCls} px-4 py-1 divide-y divide-stone-100 dark:divide-stone-800`} aria-label="Changed just now">
          {saved.map((s, i) => (
            <div key={`${s.title}-${saved.length - i}`} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0 text-xs text-stone-600 dark:text-stone-300">
                <strong className="text-stone-900 dark:text-white">{s.title}</strong> changed
              </div>
              <button type="button" disabled={saving} className={PLAIN} onClick={() => void undo(s)}>
                Undo
              </button>
            </div>
          ))}
        </section>
      )}

      <p className="px-1.5 text-xs text-stone-500 dark:text-stone-400">
        Nothing changes by itself. Every fix shows the old and the new value first, and can be undone while this page is open.
      </p>
    </div>
  );
};
