import React, { useEffect, useMemo, useState } from 'react';
import { Moon, Sun, Play, Square, Plus, Lock, X, Trash2 } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { useApp } from '../../../context/AppContext';
import { CaregiverChips } from '../../common/CaregiverChips';
import { EditAuthModal } from '../../modals/EditAuthModal';
import type { SleepRecord } from '../../../types';

type SleepType = 'nap' | 'night';

interface RunningSleep {
  startMs: number;
  type: SleepType;
}

const MINUTE = 60_000;

// ---- running timer, kept in localStorage per profile ----------------------

function readTimers(): Record<string, RunningSleep> {
  try {
    const raw = window.localStorage.getItem(APP_CONFIG.sleep.timerStorageKey);
    const parsed = raw ? (JSON.parse(raw) as Record<string, RunningSleep>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeTimer(profileId: string, value: RunningSleep | null) {
  const all = readTimers();
  if (value) all[profileId] = value;
  else delete all[profileId];
  try {
    window.localStorage.setItem(APP_CONFIG.sleep.timerStorageKey, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the timer still runs until the page reloads.
  }
}

// ---- date helpers --------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeStr = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function parseLocal(date: string | null, time: string | null): number | null {
  if (!date) return null;
  const t = (time || '00:00').slice(0, 5);
  const ms = new Date(`${date}T${t}`).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function sleepSpan(r: SleepRecord): { start: number; end: number } | null {
  const start = parseLocal(r.date, r.time);
  if (start === null) return null;
  let end = parseLocal(r.end_date ?? r.date, r.end_time);
  if (end === null || !r.end_time) {
    end = r.duration_min ? start + r.duration_min * MINUTE : null;
  }
  if (end === null || end <= start) return null;
  return { start, end };
}

function defaultType(at: Date): SleepType {
  const h = at.getHours();
  return h >= APP_CONFIG.sleep.nightStartHour || h < APP_CONFIG.sleep.nightEndHour ? 'night' : 'nap';
}

export function formatSleepMinutes(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest} min`;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

// ---- form state ------------------------------------------------------------

interface SleepForm {
  editingId: number | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  type: SleepType;
  place: string;
  caregiver: string;
  remark: string;
  /** True when saving should stop the running timer. */
  fromTimer: boolean;
}

const inputClass =
  'mt-1 w-full min-w-0 px-3 h-11 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-indigo-500';
const labelClass = 'min-w-0 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300';

function chipClass(active: boolean) {
  return `min-h-9 px-3 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
    active
      ? 'bg-indigo-700 border-indigo-700 text-white'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200'
  }`;
}

/**
 * Routine sleep card: a sleep timer that survives refresh and a locked phone, today's total,
 * how long the baby has been awake, and the latest sleeps. Saved to the `sleep` table.
 */
export const SleepCard: React.FC = () => {
  const { activeProfile, sleep } = useApp();
  const profileId = activeProfile?.id ?? '';

  const [running, setRunning] = useState<RunningSleep | null>(() =>
    profileId ? readTimers()[profileId] ?? null : null
  );
  const [now, setNow] = useState(() => Date.now());
  const [form, setForm] = useState<SleepForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<SleepRecord | null>(null);

  // Reload the timer when the profile changes or another tab changes it.
  useEffect(() => {
    setRunning(profileId ? readTimers()[profileId] ?? null : null);
    const onStorage = (e: StorageEvent) => {
      if (e.key === APP_CONFIG.sleep.timerStorageKey) {
        setRunning(profileId ? readTimers()[profileId] ?? null : null);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [profileId]);

  // Tick every second while the timer runs, otherwise every minute (for "awake for").
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), running ? 1000 : 30_000);
    const onVisible = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [running]);

  const spans = useMemo(
    () =>
      sleep.activeRecords
        .map((r) => ({ record: r, span: sleepSpan(r) }))
        .filter((x): x is { record: SleepRecord; span: { start: number; end: number } } => x.span !== null)
        .sort((a, b) => b.span.start - a.span.start),
    [sleep.activeRecords]
  );

  const today = useMemo(() => {
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const dayStart = midnight.getTime();
    let totalMs = 0;
    let naps = 0;
    for (const { record, span } of spans) {
      const overlap = Math.min(span.end, now) - Math.max(span.start, dayStart);
      if (overlap > 0) {
        totalMs += overlap;
        if (record.sleep_type === 'nap') naps += 1;
      }
    }
    if (running) {
      const overlap = now - Math.max(running.startMs, dayStart);
      if (overlap > 0) totalMs += overlap;
    }
    return { totalMin: totalMs / MINUTE, naps };
  }, [spans, running, now]);

  const lastWake = spans.length ? Math.max(...spans.map((s) => s.span.end)) : null;
  const awakeMs = !running && lastWake !== null && lastWake <= now ? now - lastWake : null;
  const recent = spans.slice(0, APP_CONFIG.sleep.recentCount);

  const startTimer = () => {
    if (!profileId) return;
    const value: RunningSleep = { startMs: Date.now(), type: defaultType(new Date()) };
    writeTimer(profileId, value);
    setRunning(value);
    setError(null);
  };

  const cancelTimer = () => {
    if (!profileId) return;
    writeTimer(profileId, null);
    setRunning(null);
  };

  const openForm = (next: SleepForm) => {
    setError(null);
    setConfirmDelete(false);
    setForm(next);
  };

  const openWokeUp = () => {
    if (!running) return;
    const start = new Date(running.startMs);
    const end = new Date();
    openForm({
      editingId: null,
      startDate: toDateStr(start),
      startTime: toTimeStr(start),
      endDate: toDateStr(end),
      endTime: toTimeStr(end),
      type: running.type,
      place: '',
      caregiver: recent[0]?.record.name ?? '',
      remark: '',
      fromTimer: true,
    });
  };

  const openPast = () => {
    const end = new Date();
    const start = new Date(end.getTime() - 60 * MINUTE);
    openForm({
      editingId: null,
      startDate: toDateStr(start),
      startTime: toTimeStr(start),
      endDate: toDateStr(end),
      endTime: toTimeStr(end),
      type: defaultType(start),
      place: '',
      caregiver: recent[0]?.record.name ?? '',
      remark: '',
      fromTimer: false,
    });
  };

  const openEdit = (r: SleepRecord) => {
    openForm({
      editingId: r.id,
      startDate: r.date ?? '',
      startTime: (r.time ?? '').slice(0, 5),
      endDate: r.end_date ?? r.date ?? '',
      endTime: (r.end_time ?? '').slice(0, 5),
      type: r.sleep_type === 'night' ? 'night' : 'nap',
      place: r.place ?? '',
      caregiver: r.name ?? '',
      remark: r.remark ?? '',
      fromTimer: false,
    });
  };

  const formStart = form ? parseLocal(form.startDate, form.startTime) : null;
  const formEnd = form ? parseLocal(form.endDate, form.endTime) : null;
  const formMinutes =
    formStart !== null && formEnd !== null && formEnd > formStart ? (formEnd - formStart) / MINUTE : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (formMinutes === null) {
      setError('Woke up must be after fell asleep.');
      return;
    }
    if (formMinutes > 24 * 60) {
      setError('That is longer than 24 hours. Check the dates.');
      return;
    }
    setIsSaving(true);
    setError(null);
    const payload: Partial<SleepRecord> = {
      date: form.startDate,
      time: form.startTime,
      end_date: form.endDate,
      end_time: form.endTime,
      duration_min: Math.round(formMinutes),
      sleep_type: form.type,
      place: form.place || null,
      name: form.caregiver || null,
      remark: form.remark || null,
    };
    const res =
      form.editingId !== null ? await sleep.edit(form.editingId, payload) : await sleep.add(payload);
    setIsSaving(false);
    if (!res.record) {
      setError(res.error ?? 'Could not save this sleep.');
      return;
    }
    if (form.fromTimer) cancelTimer();
    setForm(null);
  };

  const handleDelete = async () => {
    if (!form || form.editingId === null) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const res = await sleep.remove(form.editingId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setForm(null);
  };

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-4 shadow-xs space-y-3 transition-colors">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
          <Moon className="w-3.5 h-3.5" />
          Sleep
        </div>
        <button
          type="button"
          onClick={openPast}
          className="min-h-9 px-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Log a past sleep
        </button>
      </div>

      {sleep.isMissing && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
          Sleeps can't be saved yet: the sleep table is not in Supabase. Run the setup SQL once in the
          Supabase SQL Editor. The timer still works on this device.
        </div>
      )}

      {running ? (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
              {running.type === 'night' ? 'Night sleep' : 'Nap'} since{' '}
              <span className="font-mono tabular-nums">{toTimeStr(new Date(running.startMs))}</span>
            </div>
            <div className="text-3xl font-black font-mono tabular-nums text-indigo-900 dark:text-indigo-200">
              {formatClock(now - running.startMs)}
            </div>
          </div>
          <button
            type="button"
            onClick={cancelTimer}
            className="min-h-11 px-3 rounded-2xl text-xs font-bold text-stone-600 dark:text-stone-300 bg-stone-100 dark:bg-stone-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={openWokeUp}
            className="min-h-11 px-4 rounded-2xl text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-4 h-4" />
            Woke up
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 grid grid-cols-2 gap-2">
            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Today</div>
              <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
                {formatSleepMinutes(today.totalMin)}
              </div>
              <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                {today.naps} {today.naps === 1 ? 'nap' : 'naps'}
              </div>
            </div>
            <div>
              <div className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">Awake for</div>
              <div className="text-lg font-black font-mono tabular-nums text-stone-900 dark:text-white">
                {awakeMs !== null ? formatSleepMinutes(awakeMs / MINUTE) : 'No sleep yet'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={startTimer}
            disabled={!profileId}
            className="min-h-[4.5rem] px-4 rounded-2xl text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 flex flex-col items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-5 h-5" />
            Start sleep
          </button>
        </div>
      )}

      {running && (
        <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
          Today so far: <span className="font-mono tabular-nums">{formatSleepMinutes(today.totalMin)}</span>
        </div>
      )}

      {recent.length > 0 && (
        <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
          {recent.map(({ record, span }) => (
            <li key={record.id}>
              <button
                type="button"
                onClick={() => setPendingEdit(record)}
                className="w-full min-h-11 py-2 flex items-center gap-2 text-left cursor-pointer"
                title="Edit this sleep"
              >
                {record.sleep_type === 'night' ? (
                  <Moon className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                )}
                <span className="min-w-0 flex-1 text-xs text-stone-700 dark:text-stone-200">
                  <span className="font-mono tabular-nums">
                    {new Date(span.start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{' '}
                    {toTimeStr(new Date(span.start))} to {toTimeStr(new Date(span.end))}
                  </span>
                  {record.place ? ` · ${record.place}` : ''}
                  {record.name ? ` · ${record.name}` : ''}
                </span>
                <span className="text-xs font-bold font-mono tabular-nums text-stone-900 dark:text-white">
                  {formatSleepMinutes((span.end - span.start) / MINUTE)}
                </span>
                <Lock className="w-3 h-3 text-stone-400 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setForm(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Sleep"
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {form.editingId !== null ? 'Edit sleep' : form.fromTimer ? 'Save sleep' : 'Log a past sleep'}
              </h3>
              <button
                type="button"
                onClick={() => setForm(null)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className={labelClass}>
                Fell asleep (date)
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Woke up (date)
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className={labelClass}>
                Time
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>
            <div className="text-xs text-stone-600 dark:text-stone-300">
              Length:{' '}
              <span className="font-bold font-mono tabular-nums">
                {formMinutes !== null ? formatSleepMinutes(formMinutes) : '–'}
              </span>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Type</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.sleep.types.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setForm({ ...form, type: t.id })}
                    className={chipClass(form.type === t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Where</div>
              <div className="flex flex-wrap gap-1.5">
                {APP_CONFIG.sleep.places.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setForm({ ...form, place: form.place === p ? '' : p })}
                    className={chipClass(form.place === p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className={`${labelClass} mb-1`}>Caregiver</div>
              <CaregiverChips value={form.caregiver} onChange={(v) => setForm({ ...form, caregiver: v })} />
            </div>

            <label className={`${labelClass} block`}>
              Remark
              <input
                type="text"
                value={form.remark}
                onChange={(e) => setForm({ ...form, remark: e.target.value })}
                placeholder="Optional"
                className={inputClass}
              />
            </label>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              {form.editingId !== null && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className={`min-h-11 px-3 rounded-2xl text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                    confirmDelete
                      ? 'bg-rose-600 text-white'
                      : 'bg-stone-100 dark:bg-stone-800 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                  {confirmDelete ? 'Tap again to delete' : 'Delete'}
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 min-h-11 rounded-2xl text-sm font-bold text-white bg-indigo-700 hover:bg-indigo-800 cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Saving…' : 'Save sleep'}
              </button>
            </div>
          </form>
        </div>
      )}

      <EditAuthModal
        isOpen={Boolean(pendingEdit)}
        title="Confirm Edit Sleep"
        description={
          pendingEdit
            ? `Check the box below to edit the sleep from ${pendingEdit.date ?? ''} ${(pendingEdit.time ?? '').slice(0, 5)}.`
            : undefined
        }
        onClose={() => setPendingEdit(null)}
        onAuthenticated={() => {
          if (pendingEdit) {
            const target = pendingEdit;
            setPendingEdit(null);
            openEdit(target);
          }
        }}
      />
    </div>
  );
};
