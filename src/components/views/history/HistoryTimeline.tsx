import React from 'react';
import { caregiverFilterLabel } from '../../../utils/caregiver';
import { APP_CONFIG } from '../../../appConfig';
import {
  getLocalTodayDateStr,
} from '../../../utils/ageCalculator';
import {
  Plus,
  ChevronDown,
} from 'lucide-react';
import { DATA_KINDS, type DataKind } from '../../../lib/dataKinds';
import {
  type PendingEditAction,
  RECORD_KIND_CHIPS,
  type RecordKindChip,
} from './historyShared';

export interface HistoryTimelineProps {
  TIMELINE_KIND_STYLE: Record<"baby" | "fetal" | "growth" | "routine" | RecordKindChip, {
        icon: React.ComponentType<{
            className?: string;
        }>;
        cls: string;
    }>;
  formatTimelineDay: (date: string) => string;
  loggerFilter: string[];
  onOpenLogModal: () => void;
  openTimelineDays: Set<string>;
  pickedKinds: RecordKindChip[];
  setPendingEditAction: React.Dispatch<React.SetStateAction<PendingEditAction | null>>;
  setTimelineDays: React.Dispatch<React.SetStateAction<number>>;
  timelineDayGroups: {
        date: string;
        entries: {
            key: string;
            date: string;
            time: string;
            kind: 'routine' | 'growth' | 'baby' | 'fetal' | RecordKindChip;
            /** Shared kind whose icon and colour the row uses, when it differs from `kind` (pump vs latch). */
            iconKind?: DataKind;
            title: string;
            sub: string;
            who: string;
            editAction: PendingEditAction;
        }[];
    }[];
  timelineDays: number;
  toggleTimelineDay: (date: string) => void;
}

/** All records timeline of the Records screen, moved out of HistoryLogsView.tsx with its code unchanged. */
export const HistoryTimeline: React.FC<HistoryTimelineProps> = ({
  TIMELINE_KIND_STYLE,
  formatTimelineDay,
  loggerFilter,
  onOpenLogModal,
  openTimelineDays,
  pickedKinds,
  setPendingEditAction,
  setTimelineDays,
  timelineDayGroups,
  timelineDays,
  toggleTimelineDay,
}) => {
    if (timelineDayGroups.length === 0) {
      return (
        <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-8 text-center space-y-3">
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {pickedKinds.length > 0
              ? `No ${pickedKinds.length > 1 ? 'records of these kinds' : `${RECORD_KIND_CHIPS.find((c) => c.id === pickedKinds[0])!.label.toLowerCase()} records`}${loggerFilter.length === 0 ? '' : ` by ${caregiverFilterLabel(loggerFilter)}`} yet.`
              : loggerFilter.length === 0
                ? 'Nothing logged yet. Everything you log shows up here, newest first.'
                : `Nothing logged by ${caregiverFilterLabel(loggerFilter)}.`}
          </p>
          <button
            type="button"
            onClick={onOpenLogModal}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 rounded-xl cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log a measurement</span>
          </button>
        </div>
      );
    }
    const visible = timelineDayGroups.slice(0, timelineDays);
    const todayDate = getLocalTodayDateStr();
    const previewCount = APP_CONFIG.ui.historyTodayPreviewCount;
    return (
      <div className="space-y-3">
        {visible.map((group) => {
          const isOpen = openTimelineDays.has(group.date);
          // Folded: only today shows its latest few entries; other days show the header alone.
          const shown = isOpen ? group.entries : group.date === todayDate ? group.entries.slice(0, previewCount) : [];
          const hidden = group.entries.length - shown.length;
          return (
          <section
            key={group.date || 'none'}
            className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 px-4 py-1.5"
          >
            <button
              type="button"
              onClick={() => toggleTimelineDay(group.date)}
              aria-expanded={isOpen}
              className="w-full min-h-11 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">{formatTimelineDay(group.date)}</h3>
              <span className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {group.entries.length} {group.entries.length === 1 ? 'entry' : 'entries'}
                <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {shown.map((entry) => {
              const style = entry.iconKind
                ? { icon: DATA_KINDS[entry.iconKind].icon, cls: `${DATA_KINDS[entry.iconKind].soft} ${DATA_KINDS[entry.iconKind].text}` }
                : TIMELINE_KIND_STYLE[entry.kind];
              const Icon = style.icon;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => setPendingEditAction(entry.editAction)}
                  title="Tap to edit"
                  className="w-full min-h-13 py-2 border-t border-stone-100 dark:border-stone-800 flex items-center gap-2.5 text-left cursor-pointer hover:bg-stone-50/80 dark:hover:bg-stone-800/40"
                >
                  <span className="w-11 shrink-0 font-mono tabular-nums text-xs text-stone-500 dark:text-stone-400">
                    {entry.time || '—'}
                  </span>
                  <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${style.cls}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-stone-900 dark:text-white break-words">{entry.title}</span>
                    {entry.sub && (
                      <span className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 break-words">{entry.sub}</span>
                    )}
                    {entry.who && (
                      <span className="block text-xs font-semibold text-stone-600 dark:text-stone-300 truncate">{entry.who}</span>
                    )}
                  </span>
                </button>
              );
            })}
            {!isOpen && shown.length > 0 && hidden > 0 && (
              <button
                type="button"
                onClick={() => toggleTimelineDay(group.date)}
                className="w-full min-h-11 border-t border-stone-100 dark:border-stone-800 text-xs font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
              >
                Show all {group.entries.length} entries
              </button>
            )}
          </section>
          );
        })}
        {timelineDayGroups.length > timelineDays ? (
          <button
            type="button"
            onClick={() => setTimelineDays((n) => n + APP_CONFIG.ui.historyTimelineDaysStep)}
            className="w-full h-11 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
          >
            Show older days ({timelineDayGroups.length - timelineDays} more)
          </button>
        ) : (
          <p className="text-center text-xs text-stone-500 dark:text-stone-400">
            Tap a day to unfold it, and an entry to edit it. Use the Feeds &amp; diapers or Growth chips to delete.
          </p>
        )}
      </div>
    );
};
