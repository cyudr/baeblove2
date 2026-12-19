import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import type { RoutineRecord } from '../../types';
import { useApp } from '../../context/AppContext';
import { EditAuthModal } from '../modals/EditAuthModal';
import { requestRecordEdit, type RecordEditTarget } from '../../lib/recordEditIntent';
import { DATA_KINDS, type DataKind } from '../../lib/dataKinds';
import { activityKindOf, activityTitle } from '../../utils/activitySummary';
import { formatMl } from '../../utils/mlAmount';
import { formatDateWords } from '../../utils/formatDate';

/**
 * Edit a record from the Rhythms charts (owner, Dec 19 2026): tap a dot, bar or day column, then
 * "Edit" in its tip. One record opens its own edit form (edit lock asked as usual); a day column
 * holding several records asks which one first.
 *
 * The Routine tab provides this around the Rhythms card. Outside it (Overview) there is no
 * provider, so the charts show no Edit button.
 */
export type RhythmEditTarget = { kind: 'routine'; record: RoutineRecord } | Exclude<RecordEditTarget, { kind: 'immunisation' | 'nursing' }>;

interface RhythmEditApi {
  /** Open the edit form for one record, or a picker when there are several (`title` heads it). */
  edit: (targets: RhythmEditTarget[], title?: string) => void;
}

const RhythmEditContext = React.createContext<RhythmEditApi | null>(null);

/** The Rhythms edit handler, or null where records can't be edited from the charts. */
export function useRhythmEdit(): RhythmEditApi | null {
  return React.useContext(RhythmEditContext);
}

/** Saved rows only: rows still waiting in the offline queue have a temporary negative id. */
export const isEditableTarget = (t: RhythmEditTarget) => t.record.id > 0;

const hhmm = (time: string | null | undefined) => (time ?? '').slice(0, 5);

/** Time, kind, title and detail of a record, for the picker list. */
export function describeEditTarget(t: RhythmEditTarget): { time: string; kind: DataKind; title: string; detail: string } {
  const r = t.record;
  const by = r.name ? `By ${r.name}` : '';
  const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');
  switch (t.kind) {
    case 'routine': {
      const row = t.record;
      const milk = [
        row.emb_mL ? `Breast milk ${formatMl(row.emb_mL)} mL` : '',
        row.formula_mL ? `Formula ${formatMl(row.formula_mL)} mL` : '',
        row.feed_duration_min ? `Breastfeed ${row.feed_duration_min} min` : '',
      ].filter(Boolean);
      const diaper = row.diaper || row.stool ? `Diaper: ${row.diaper || 'stool'}` : '';
      const kind: DataKind = milk.length ? 'milk' : 'diaper';
      return { time: hhmm(row.time), kind, title: milk.length ? DATA_KINDS.milk.label : DATA_KINDS.diaper.label, detail: join(...milk, milk.length ? diaper : '', by) };
    }
    case 'sleep': {
      const s = t.record;
      const end = hhmm(s.end_time);
      return {
        time: hhmm(s.time),
        kind: 'sleep',
        title: s.sleep_type === 'night' ? 'Night sleep' : 'Nap',
        detail: join(end ? `to ${end}${s.end_date && s.end_date !== s.date ? ' next day' : ''}` : 'no end time', by),
      };
    }
    case 'activity': {
      const a = t.record;
      return { time: hhmm(a.time), kind: activityKindOf(a), title: activityTitle(a), detail: join(a.duration_min ? `${a.duration_min} min` : '', by) };
    }
    case 'meal': {
      const m = t.record;
      return { time: hhmm(m.time), kind: 'meal', title: m.food || DATA_KINDS.meal.label, detail: join(m.amount ?? '', m.first_time ? 'First time' : '', by) };
    }
    case 'medicine': {
      const h = t.record;
      const dose = h.dose !== null && h.dose !== undefined ? `${h.dose} ${h.dose_unit ?? ''}`.trim() : '';
      return { time: hhmm(h.time), kind: 'medicine', title: (h.medicine ?? '').trim() || DATA_KINDS.medicine.label, detail: join(dose, by) };
    }
  }
}

const authTitle = (t: RhythmEditTarget) =>
  t.kind === 'sleep' ? 'Confirm Edit Sleep' : t.kind === 'activity' ? 'Confirm Edit Activity' : t.kind === 'medicine' ? 'Confirm Edit Dose' : 'Confirm Edit Meal';

export const RhythmEditProvider: React.FC<{
  /** Opens a routine row (milk feed or diaper) in the feed form; asks for the edit lock itself. */
  onEditRoutine: (row: RoutineRecord) => void;
  children: React.ReactNode;
}> = ({ onEditRoutine, children }) => {
  const { isEditUnlocked } = useApp();
  const [pick, setPick] = useState<{ targets: RhythmEditTarget[]; title: string } | null>(null);
  const [pendingAuth, setPendingAuth] = useState<Exclude<RhythmEditTarget, { kind: 'routine' }> | null>(null);
  const routineRef = useRef(onEditRoutine);
  routineRef.current = onEditRoutine;
  const unlockedRef = useRef(isEditUnlocked);
  unlockedRef.current = isEditUnlocked;

  const open = useCallback((t: RhythmEditTarget) => {
    if (t.kind === 'routine') routineRef.current(t.record);
    else if (unlockedRef.current) requestRecordEdit(t);
    else setPendingAuth(t);
  }, []);

  const edit = useCallback(
    (targets: RhythmEditTarget[], title?: string) => {
      const list = targets.filter(isEditableTarget);
      if (list.length === 0) return;
      if (list.length === 1) open(list[0]);
      else
        setPick({
          targets: [...list].sort((a, b) => hhmm(a.record.time).localeCompare(hhmm(b.record.time))),
          title: title ?? 'Which record to edit?',
        });
    },
    [open]
  );
  const api = useMemo(() => ({ edit }), [edit]);

  return (
    <RhythmEditContext.Provider value={api}>
      {children}
      {pick && (
        <RecordPicker
          title={pick.title}
          targets={pick.targets}
          onPick={(t) => {
            setPick(null);
            open(t);
          }}
          onClose={() => setPick(null)}
        />
      )}
      <EditAuthModal
        isOpen={Boolean(pendingAuth)}
        title={pendingAuth ? authTitle(pendingAuth) : undefined}
        description={
          pendingAuth
            ? `Check the box below to edit the ${
                pendingAuth.kind === 'medicine'
                  ? `${pendingAuth.record.medicine ?? 'medicine'} dose`
                  : pendingAuth.kind === 'activity'
                    ? activityTitle(pendingAuth.record).toLowerCase()
                    : pendingAuth.kind
              } from ${pendingAuth.record.date ?? ''} ${hhmm(pendingAuth.record.time)}.`
            : undefined
        }
        onClose={() => setPendingAuth(null)}
        onAuthenticated={() => {
          const target = pendingAuth;
          setPendingAuth(null);
          if (target) requestRecordEdit(target);
        }}
      />
    </RhythmEditContext.Provider>
  );
};

/** A day column holds several records: pick the one to edit. */
const RecordPicker: React.FC<{
  title: string;
  targets: RhythmEditTarget[];
  onPick: (t: RhythmEditTarget) => void;
  onClose: () => void;
}> = ({ title, targets, onPick, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const firstDate = targets[0]?.record.date?.slice(0, 10) ?? null;
  return (
    <div
      className="fixed inset-0 z-[70] bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bae-rhythm-pick-title"
        className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 relative"
      >
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200 flex items-center justify-center shrink-0">
              <Pencil className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="bae-rhythm-pick-title" className="text-sm font-bold text-stone-900 dark:text-white">
                {title}
              </h3>
              {firstDate && (
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">{formatDateWords(firstDate, { weekday: true })}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="mt-4 space-y-2">
          {targets.map((t) => {
            const d = describeEditTarget(t);
            const style = DATA_KINDS[d.kind];
            const Icon = style.icon;
            return (
              <button
                key={`${t.kind}:${t.record.id}`}
                type="button"
                onClick={() => onPick(t)}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border border-stone-200 dark:border-stone-700 hover:border-stone-400 dark:hover:border-stone-500 text-left cursor-pointer"
              >
                <span className="w-11 shrink-0 font-mono text-xs font-bold tabular-nums text-stone-900 dark:text-white">{d.time || 'No time'}</span>
                <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${style.soft}`} aria-hidden="true">
                  <Icon className={`w-3.5 h-3.5 ${style.text}`} />
                </span>
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-xs font-semibold text-stone-900 dark:text-white truncate">{d.title}</span>
                  {d.detail && <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400 truncate">{d.detail}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
