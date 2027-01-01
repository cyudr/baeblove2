import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { CloudOff, RefreshCw, AlertTriangle } from 'lucide-react';
import { discardQueuedWrite, flushOfflineQueue, getOfflineState, subscribeOffline } from '../../lib/offlineQueue';
import { retryUnfinishedReads, useUnfinishedReads } from '../../lib/unfinishedReads';
import { APP_CONFIG } from '../../appConfig';

/**
 * Small status strip above the bottom bar: shown only while offline, while logs made offline
 * are waiting or being sent, when the database refused one of them, or while some records have
 * not come in yet (cards would look empty without a reason).
 */
export const OfflineBanner: React.FC = () => {
  const state = useSyncExternalStore(subscribeOffline, getOfflineState, getOfflineState);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [showFailed, setShowFailed] = useState(false);

  const failed = state.failed;
  const isMissingRecords = useUnfinishedReads().length > 0;
  const [showMissing, setShowMissing] = useState(false);
  useEffect(() => {
    // A short hiccup is put right before anyone needs to read about it.
    const timer = window.setTimeout(() => setShowMissing(isMissingRecords), isMissingRecords ? APP_CONFIG.storage.reads.noticeDelayMs : 0);
    return () => window.clearTimeout(timer);
  }, [isMissingRecords]);
  const missing = state.online && showMissing && isMissingRecords;
  if (state.online && state.pending === 0 && failed.length === 0 && !missing) return null;

  const waiting = `${state.pending} ${state.pending === 1 ? 'log' : 'logs'}`;
  const text = !state.online
    ? state.pending > 0
      ? `Offline. ${waiting} kept on this device, sent when you are back online.`
      : 'Offline. New logs are kept on this device and sent when you are back online.'
    : state.pending > 0
      ? state.syncing
        ? `Sending ${waiting} made offline.`
        : `${waiting} made offline waiting to be sent.`
      : '';

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 pl-3 pr-[5.5rem] pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-lg px-3 py-2 space-y-2">
        {text && (
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-100">
            {state.online ? (
              <RefreshCw className={`w-4 h-4 shrink-0 text-sky-600 ${state.syncing ? 'animate-spin' : ''}`} />
            ) : (
              <CloudOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span className="min-w-0 flex-1">{text}</span>
            {state.online && state.pending > 0 && !state.syncing && (
              <button
                type="button"
                onClick={() => void flushOfflineQueue()}
                className="shrink-0 min-h-9 px-2.5 rounded-lg text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer"
              >
                Send now
              </button>
            )}
          </div>
        )}
        {missing && (
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-100">
            <RefreshCw className="w-4 h-4 shrink-0 text-sky-600 animate-spin" />
            <span className="min-w-0 flex-1">
              Some records have not loaded yet, so cards can be empty or out of date. Trying again.
            </span>
            <button
              type="button"
              onClick={retryUnfinishedReads}
              className="shrink-0 min-h-9 px-2.5 rounded-lg text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer"
            >
              Try now
            </button>
          </div>
        )}
        {failed.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="min-w-0 flex-1">
                {failed.length} {failed.length === 1 ? 'log' : 'logs'} made offline could not be saved. They are
                still kept on this device.
              </span>
              <button
                type="button"
                onClick={() => setShowFailed((v) => !v)}
                className="shrink-0 min-h-9 px-2.5 rounded-lg text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
              >
                {showFailed ? 'Hide' : 'Details'}
              </button>
            </div>
            {showFailed && (
              <ul className="max-h-48 overflow-y-auto space-y-1.5">
                {failed.map((f) => (
                  <li key={f.key} className="rounded-xl bg-stone-50 dark:bg-stone-800 p-2 text-xs space-y-1">
                    <div className="font-bold text-stone-900 dark:text-white">
                      {f.table} · {new Date(f.queuedAt).toLocaleString()}
                    </div>
                    <div className="text-rose-700 dark:text-rose-300 break-words">{f.error}</div>
                    <div className="font-mono text-stone-600 dark:text-stone-300 break-all">
                      {JSON.stringify(f.body.length === 1 ? f.body[0] : f.body)}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmKey === f.key) {
                          discardQueuedWrite(f.key);
                          setConfirmKey(null);
                        } else setConfirmKey(f.key);
                      }}
                      className={`min-h-9 px-2.5 rounded-lg text-xs font-bold cursor-pointer ${
                        confirmKey === f.key ? 'bg-rose-600 text-white' : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {confirmKey === f.key ? 'Tap again to remove this log' : 'Remove'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => void flushOfflineQueue(true)}
              className="w-full min-h-10 rounded-xl text-xs font-bold text-white bg-stone-900 dark:bg-stone-100 dark:text-stone-900 cursor-pointer"
            >
              Try sending again
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
