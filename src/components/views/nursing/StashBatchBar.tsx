import { StartAheadHint } from '../../common/TimeHints';
import { isAhead } from '../../../utils/timeChecks';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeft, Check, Trash2, Ban, X } from 'lucide-react';
import { APP_CONFIG } from '../../../appConfig';
import { deleteWithUndo, usePendingDeletes } from '../../../lib/undoStore';
import type {
  MilkStashItem,
  MilkStashLocation,
  MilkStashMovement,
  NewRoutineRecordInput,
} from '../../../types';
import { roundMl } from '../../../utils/mlAmount';

/**
 * Batch actions for the milk stash: several bags ticked in select mode get one action
 * (use, move or thaw, discard, delete). Like single deletes, nothing is saved for a few
 * seconds: the bags hide at once and one Undo brings the whole batch back. If a save fails
 * part way, the bags already changed are put back and the error is shown.
 */

type UpdateFn = (id: string, updates: Partial<MilkStashItem>) => Promise<{ error?: string }>;
type DeleteFn = (id: string) => Promise<{ error?: string }>;
type AddRoutineFn = (input: NewRoutineRecordInput) => Promise<{ error?: string }>;

interface StashBatchBarProps {
  /** Select mode is on. When off, the bar stays mounted (saves may still be running) but only shows errors. */
  active: boolean;
  /** Bags ticked now (still in the list, not waiting in an undo window). */
  selected: MilkStashItem[];
  /** Bags that can be ticked in the current filter. */
  selectableCount: number;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onDone: () => void;
  /** Ids waiting in an undo window or being saved; the list hides them. */
  onHiddenChange: (ids: Set<string>) => void;
  updateMilkStashItem: UpdateFn;
  deleteMilkStashItem: DeleteFn;
  addRoutineRecord: AddRoutineFn;
  profileId: string | null;
  defaultLoggedBy: string;
  todayDate: () => string;
  nowTime: () => string;
  locationLabel: (loc: MilkStashLocation) => string;
}

interface Batch {
  key: string;
  ids: string[];
  running: boolean;
}

const isFrozen = (loc: MilkStashLocation) => loc === 'freezer' || loc === 'deep-freezer';

const bagWord = (n: number) => (n === 1 ? '1 bag' : `${n} bags`);

/** The fields an action may change, copied so a failed batch can put them back. */
const snapshot = (item: MilkStashItem): Partial<MilkStashItem> => ({
  location: item.location,
  status: item.status,
  remainingVolumeMl: item.remainingVolumeMl,
  usedAt: item.usedAt,
  thawedAt: item.thawedAt,
  lastMovedAt: item.lastMovedAt,
  movementHistory: item.movementHistory,
});

export const StashBatchBar: React.FC<StashBatchBarProps> = ({
  active,
  selected,
  selectableCount,
  onSelectAll,
  onClearSelection,
  onDone,
  onHiddenChange,
  updateMilkStashItem,
  deleteMilkStashItem,
  addRoutineRecord,
  profileId,
  defaultLoggedBy,
  todayDate,
  nowTime,
  locationLabel,
}) => {
  const [date, setDate] = useState<string>(todayDate);
  const [time, setTime] = useState<string>(nowTime);
  const [loggedBy, setLoggedBy] = useState<string>(defaultLoggedBy);
  const [logFeed, setLogFeed] = useState<boolean>(true);
  const [panel, setPanel] = useState<'none' | 'use' | 'move'>('none');
  const [batches, setBatches] = useState<Batch[]>([]);
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);

  // The undo window outlives the render that started it, so the save reads the latest functions.
  const opsRef = useRef({ updateMilkStashItem, deleteMilkStashItem, addRoutineRecord });
  opsRef.current = { updateMilkStashItem, deleteMilkStashItem, addRoutineRecord };

  const pending = usePendingDeletes();
  const pendingKeys = useMemo(() => new Set(pending.map((p) => p.key)), [pending]);

  // Drop batches that were undone (left the undo list without starting to save).
  useEffect(() => {
    setBatches((prev) => {
      const next = prev.filter((b) => b.running || pendingKeys.has(b.key));
      return next.length === prev.length ? prev : next;
    });
  }, [pendingKeys]);

  useEffect(() => {
    const ids = new Set<string>();
    for (const b of batches) for (const id of b.ids) ids.add(id);
    onHiddenChange(ids);
    // onHiddenChange is a state setter from the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batches]);

  const totalMl = selected.reduce((sum, i) => roundMl(sum + (i.remainingVolumeMl || 0)), 0);
  const count = selected.length;
  const stamp = () => `${date || todayDate()}T${time || nowTime()}`;
  const who = () => loggedBy.trim() || defaultLoggedBy;

  /** Hides the bags, then after the undo window saves each one; rolls back on the first failure. */
  const schedule = (
    items: MilkStashItem[],
    verb: string,
    label: string,
    build: (item: MilkStashItem) => Partial<MilkStashItem> | null,
    after?: () => Promise<string | null>
  ) => {
    if (items.length === 0) return;
    const key = `stash-batch:${Date.now()}`;
    const ids = items.map((i) => i.id);
    const originals = items.map((i) => ({ id: i.id, before: snapshot(i), updates: build(i) }));
    setBatches((prev) => [...prev, { key, ids, running: false }]);
    deleteWithUndo(
      key,
      label,
      () => {
        setBatches((prev) => prev.map((b) => (b.key === key ? { ...b, running: true } : b)));
        void (async () => {
          const done: typeof originals = [];
          let failure: string | null = null;
          for (const o of originals) {
            if (!o.updates) continue;
            const res = await opsRef.current.updateMilkStashItem(o.id, o.updates);
            if (res.error) {
              failure = res.error;
              break;
            }
            done.push(o);
          }
          if (failure) {
            const rollbackErrors: string[] = [];
            for (const o of done.reverse()) {
              const res = await opsRef.current.updateMilkStashItem(o.id, o.before);
              if (res.error) rollbackErrors.push(o.id);
            }
            setMessage({
              tone: 'error',
              text:
                rollbackErrors.length === 0
                  ? `Could not save: ${failure.replace(/\.+$/, "")}. Nothing was changed.`
                  : `Could not save: ${failure.replace(/\.+$/, "")}. ${bagWord(rollbackErrors.length)} could not be put back; please check the stash.`,
            });
          } else {
            const afterError = after ? await after() : null;
            setMessage(afterError ? { tone: 'error', text: afterError } : null);
          }
          setBatches((prev) => prev.filter((b) => b.key !== key));
        })();
      },
      verb
    );
    onClearSelection();
    setPanel('none');
  };

  const handleUse = () => {
    const items = [...selected];
    const usedAt = stamp();
    const ml = totalMl;
    const feedDate = date || todayDate();
    const feedTime = time || nowTime();
    const by = who();
    const shouldLog = logFeed && ml > 0;
    const names = items
      .map((i) => i.containerLabel || i.expressedDate)
      .slice(0, 4)
      .join(', ');
    schedule(
      items,
      'Used',
      `${bagWord(items.length)} (${ml} mL)`,
      () => ({ remainingVolumeMl: 0, status: 'used', usedAt }),
      shouldLog
        ? async () => {
            const res = await opsRef.current.addRoutineRecord({
              profile_id: profileId,
              date: feedDate,
              time: feedTime,
              emb_mL: ml,
              feeding_method: 'bottle',
              name: by,
              remark: `From stash: ${names}${items.length > 4 ? ` and ${items.length - 4} more` : ''}`,
            });
            return res.error
              ? `The bags were marked as used, but the ${ml} mL feed was not logged in Rhythms: ${res.error}`
              : null;
          }
        : undefined
    );
  };

  const handleMove = (target: MilkStashLocation) => {
    const items = selected.filter((i) => i.location !== target);
    const movedAt = stamp();
    const by = who();
    schedule(items, 'Moved', `${bagWord(items.length)} to ${locationLabel(target).toLowerCase()}`, (i) => {
      const thaws = isFrozen(i.location) && (target === 'fridge' || target === 'room');
      const movement: MilkStashMovement = {
        id: `mv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        fromLocation: i.location,
        toLocation: target,
        movedAt,
        loggedBy: by,
      };
      return {
        location: target,
        status: thaws ? 'thawing' : 'available',
        thawedAt: thaws ? movedAt : i.thawedAt,
        lastMovedAt: movedAt,
        movementHistory: [...(i.movementHistory ?? []), movement],
      };
    });
  };

  const handleDiscard = () => {
    const usedAt = stamp();
    schedule([...selected], 'Discarded', bagWord(selected.length), () => ({ status: 'discarded', usedAt }));
  };

  const handleDelete = () => {
    const items = [...selected];
    const key = `stash-batch:${Date.now()}`;
    const ids = items.map((i) => i.id);
    setBatches((prev) => [...prev, { key, ids, running: false }]);
    deleteWithUndo(key, bagWord(items.length), () => {
      setBatches((prev) => prev.map((b) => (b.key === key ? { ...b, running: true } : b)));
      void (async () => {
        const failed: string[] = [];
        let lastError = '';
        for (const id of ids) {
          const res = await opsRef.current.deleteMilkStashItem(id);
          if (res.error) {
            failed.push(id);
            lastError = res.error;
          }
        }
        setMessage(
          failed.length > 0
            ? {
                tone: 'error',
                text: `${bagWord(failed.length)} could not be deleted (${lastError}). Refresh to see them again.`,
              }
            : null
        );
        setBatches((prev) => prev.filter((b) => b.key !== key));
      })();
    });
    onClearSelection();
    setPanel('none');
  };

  const openPanel = (next: 'use' | 'move') => {
    if (panel !== next) {
      setDate(todayDate());
      setTime(nowTime());
    }
    setPanel(panel === next ? 'none' : next);
  };

  const hasFrozen = selected.some((i) => isFrozen(i.location));
  const actionBtn =
    'min-h-10 inline-flex items-center justify-center gap-1 px-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  const inputCls =
    'px-2 py-1 text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg text-stone-900 dark:text-white';

  const messageLine = message && (
    <div role="status" className="flex items-start justify-between gap-2">
      <p
        className={`text-xs font-medium ${
          message.tone === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-300'
        }`}
      >
        {message.text}
      </p>
      <button
        type="button"
        onClick={() => setMessage(null)}
        className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
        aria-label="Dismiss message"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  if (!active) {
    return messageLine ? (
      <div className="px-5 py-2.5 border-b border-stone-100 dark:border-stone-800">{messageLine}</div>
    ) : null;
  }

  return (
    <div className="px-5 py-3 border-b border-stone-100 dark:border-stone-800 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-stone-900 dark:text-white tabular-nums">
            {count === 0 ? 'No bags selected' : `${bagWord(count)} selected · ${totalMl} mL`}
          </span>
          <button
            type="button"
            onClick={count === selectableCount ? onClearSelection : onSelectAll}
            disabled={selectableCount === 0}
            className="px-2 py-1 font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-lg cursor-pointer disabled:opacity-40"
          >
            {count === selectableCount && count > 0 ? 'Clear all' : `Select all ${selectableCount}`}
          </button>
        </div>
        <button
          type="button"
          onClick={onDone}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 rounded-lg cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          Done
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          disabled={count === 0}
          onClick={() => openPanel('use')}
          aria-expanded={panel === 'use'}
          className={`${actionBtn} text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 border-emerald-200 dark:border-emerald-800`}
        >
          <Check className="w-3.5 h-3.5" />
          Use
        </button>
        <button
          type="button"
          disabled={count === 0}
          onClick={() => openPanel('move')}
          aria-expanded={panel === 'move'}
          className={`${actionBtn} text-stone-800 dark:text-stone-200 bg-white dark:bg-stone-900 hover:border-sky-400 border-stone-200 dark:border-stone-700`}
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          Move
        </button>
        <button
          type="button"
          disabled={count === 0}
          onClick={handleDiscard}
          className={`${actionBtn} text-rose-700 dark:text-rose-300 bg-white dark:bg-stone-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-stone-200 dark:border-stone-700`}
        >
          <Ban className="w-3.5 h-3.5" />
          Discard
        </button>
        <button
          type="button"
          disabled={count === 0}
          onClick={handleDelete}
          className={`${actionBtn} text-rose-700 dark:text-rose-300 bg-white dark:bg-stone-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-stone-200 dark:border-stone-700`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </button>
      </div>

      {panel !== 'none' && count > 0 && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-700 bg-white/70 dark:bg-stone-900/60 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
              {panel === 'use' ? 'Used at' : 'Moved at'}
            </span>
            <input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            <input type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
            <label className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
              <span>By</span>
              <input
                type="text"
                value={loggedBy}
                onChange={(e) => setLoggedBy(e.target.value)}
                placeholder={defaultLoggedBy}
                className={`w-22 font-normal ${inputCls}`}
              />
            </label>
          </div>

          <StartAheadHint
            date={date}
            time={time}
            onStart={(d, t) => {
              setDate(d);
              setTime(t);
            }}
          />

          {panel === 'use' ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={logFeed}
                  onChange={(e) => setLogFeed(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-600"
                />
                <span>Log one {totalMl} mL EBM feed to Rhythms</span>
              </label>
              <button
                type="button"
                onClick={handleUse}
                disabled={isAhead(date, time)}
                className="disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                Use all {bagWord(count)}
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-stone-800 dark:text-stone-200">Move to:</span>
                {APP_CONFIG.breastfeeding.stashLocations.map((loc) => {
                  const moving = selected.filter((i) => i.location !== loc.value).length;
                  return (
                    <button
                      key={loc.value}
                      type="button"
                      disabled={moving === 0 || isAhead(date, time)}
                      onClick={() => handleMove(loc.value)}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-sky-400 text-stone-800 dark:text-stone-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {loc.label}
                      {moving > 0 && moving < count ? ` (${moving})` : ''}
                    </button>
                  );
                })}
              </div>
              {hasFrozen && (
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Frozen bags moved to the fridge or room start thawing from this time. Bags already in the chosen place stay as they are.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {messageLine}
    </div>
  );
};
