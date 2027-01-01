import { OlderHistoryNote } from '../../common/OlderHistoryNote';
import React from 'react';
import { CaregiverFilter } from '../../common/CaregiverFilter';
import {
  ChevronDown,
  Pencil,
  Trash2,
} from 'lucide-react';
import { RemarkTooltipCell } from '../../common/RemarkTooltipCell';
import { KindToggle } from '../../common/KindToggle';
import { formatDayLabel } from '../../../utils/dayLabel';
import type {
  BreastfeedingSession,
  MilkStashItem,
} from '../../../types';
import {
  formatAgeFromBirthDate,
} from '../../../utils/ageCalculator';
import { deleteWithUndo } from '../../../lib/undoStore';
import { DraftRecords, NURSING_DRAFT_FORMS } from '../routine/DraftRecords';
import { DayFoldHeading, TodayShowAllButton, UnfoldAllButton, countDays, limitToDays } from '../../common/RecordDayFold';
import { RecentlyDeleted } from '../../common/RecentlyDeleted';
import { ResumeButton, useResumeNotice } from '../../common/ResumeRecord';
import { canResumeFrom, recordStartMs, resumeNursing } from '../../../lib/timerResume';
import { resumedNursingSession } from '../../../lib/nursingTimerStore';
import { roundMl } from '../../../utils/mlAmount';
import {
  formatSessionDuration,
  formatStorageLocationLabel,
  formatSideLabel,
  formatComfortLabel,
  NURSING_RECORD_TOGGLE,
  RecordKindTile,
  type SessionFilterMode,
  type StashEvent,
  type NursingRecord,
} from './nursingHelpers';

const DELETED_SOURCES = ['nursing', 'entries:breastfeeding_session', 'entries:milk_stash_item'];

export interface NursingRecordsCardProps {
  activeProfile: import("../../../types").ChildProfile | undefined;
  availableLoggers: string[];
  /** Deletes a session, and its feed in Routine when it has one. */
  deleteSession: (s: BreastfeedingSession) => Promise<void>;
  /** What the delete does to the session's feed in Routine, for the confirmation (none: undefined). */
  deleteSessionDetail: (s: BreastfeedingSession) => string | undefined;
  foldedLogLimit: 5;
  historyLoggerFilter: string[];
  isSessionTableExpanded: boolean;
  loadSessionIntoForm: (s: BreastfeedingSession) => void;
  loggerFilteredSessions: BreastfeedingSession[];
  nursingRecords: NursingRecord[];
  openEditStash: (item: MilkStashItem) => void;
  recordDayFolds: import("../../common/RecordDayFold").DayFolds;
  recordDayLimit: 7;
  /** Sessions that also have a feed in Routine. */
  routineSessionIds: Set<string>;
  runWithEditAuth: (action: () => void) => void;
  sessionFilter: SessionFilterMode[];
  setHistoryLoggerFilter: React.Dispatch<React.SetStateAction<string[]>>;
  setIsSessionTableExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setIsStashPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSessionFilter: React.Dispatch<React.SetStateAction<SessionFilterMode[]>>;
  stashEvents: StashEvent[];
}

/** Part of the Nursing screen, moved out of BreastfeedingView.tsx with its code unchanged. */
export const NursingRecordsCard: React.FC<NursingRecordsCardProps> = ({
  activeProfile,
  availableLoggers,
  deleteSession,
  deleteSessionDetail,
  foldedLogLimit,
  historyLoggerFilter,
  isSessionTableExpanded,
  loadSessionIntoForm,
  loggerFilteredSessions,
  nursingRecords,
  openEditStash,
  recordDayFolds,
  recordDayLimit,
  routineSessionIds,
  runWithEditAuth,
  sessionFilter,
  setHistoryLoggerFilter,
  setIsSessionTableExpanded,
  setIsStashPanelOpen,
  setSessionFilter,
  stashEvents,
}) => {
  const { notice, tell } = useResumeNotice();
  return (
    <>
      {(() => {
        const counts: Record<SessionFilterMode, number> = {
          latch: loggerFilteredSessions.filter((s) => s.sessionType === 'latch').length,
          expression: loggerFilteredSessions.filter((s) => s.sessionType === 'expression').length,
          stash: stashEvents.length,
        };
        const total = nursingRecords.length;
        const totalDays = countDays(nursingRecords, (r) => r.date);
        const canExpand = totalDays > recordDayLimit;
        // Several kinds can be picked; kept in the toggle's order. Empty shows all.
        const pickFilter = (next: SessionFilterMode[]) => {
          setSessionFilter(NURSING_RECORD_TOGGLE.map((t) => t.id).filter((id) => next.includes(id)));
          setIsSessionTableExpanded(false);
        };
        return (
          <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors">
            <div className="px-4 pt-4 pb-3 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[0.9375rem] font-bold text-stone-900 dark:text-white">Records</h3>
                <div className="flex items-center gap-1.5">
                {total > 0 && <UnfoldAllButton folds={recordDayFolds} />}
                {availableLoggers.length > 1 && (
                  <CaregiverFilter
                    loggers={availableLoggers}
                    value={historyLoggerFilter}
                    onChange={(v) => {
                      setHistoryLoggerFilter(v);
                      setIsSessionTableExpanded(false);
                    }}
                    label="Filter sessions by caregiver"
                  />
                )}
                </div>
              </div>
              <KindToggle
                label="Show records of"
                className="flex-wrap"
                items={NURSING_RECORD_TOGGLE.filter((t) => t.id !== 'stash' || counts.stash > 0 || sessionFilter.includes('stash')).map((t) => ({
                  kind: t.kind,
                  label: t.label,
                  count: counts[t.id],
                }))}
                selected={NURSING_RECORD_TOGGLE.filter((t) => sessionFilter.includes(t.id)).map((t) => t.kind)}
                onToggle={(kind) => {
                  const id = NURSING_RECORD_TOGGLE.find((t) => t.kind === kind)!.id;
                  pickFilter(sessionFilter.includes(id) ? sessionFilter.filter((f) => f !== id) : [...sessionFilter, id]);
                }}
                all={{ selected: sessionFilter.length === 0, onSelect: () => pickFilter([]), count: counts.latch + counts.expression + stashEvents.filter((e) => !(e.kind === 'stored' && e.item.sourceSessionId)).length }}
              />
            </div>

            <DraftRecords profileId={activeProfile?.id} forms={NURSING_DRAFT_FORMS} family />
            {notice}

            {total === 0 ? (
              <div className="px-6 pb-8 pt-4 text-center text-xs text-stone-500 dark:text-stone-400">
                {sessionFilter.length > 1
                  ? 'Nothing of these kinds logged yet.'
                  : sessionFilter[0] === 'latch'
                  ? 'No latches logged yet. Tap Latch to add one.'
                  : sessionFilter.length === 0
                    ? 'Nothing logged yet. Tap Pump or Latch, or use the live timer.'
                    : sessionFilter[0] === 'stash'
                      ? 'No stash batches yet. Tap + in Milk stash, or choose Fridge or Freezer when you log a pump.'
                      : 'No pump sessions logged yet. Tap Pump to add one.'}
              </div>
            ) : (
              <ul className="divide-y divide-stone-100 dark:divide-stone-800 border-t border-stone-100 dark:border-stone-800">
                {(isSessionTableExpanded ? nursingRecords : limitToDays(nursingRecords, (r) => r.date, recordDayLimit)).map((rec, idx, shown) => {
                  const startsDay = idx === 0 || shown[idx - 1].date !== rec.date;
                  // Same day heading as Routine and Growth records: day, age, totals (round 3 review, U15).
                  const dayHeader = startsDay && (() => {
                    const daySessions = nursingRecords.filter((r) => r.date === rec.date && r.type !== 'stash');
                    let pumpMl = 0;
                    let pumps = 0;
                    let latches = 0;
                    for (const r of daySessions) {
                      if (r.type === 'stash') continue;
                      if (r.s.sessionType === 'latch') latches += 1;
                      else {
                        pumps += 1;
                        pumpMl = roundMl(pumpMl + (r.s.volumeMl ?? 0));
                      }
                    }
                    const totals = [
                      pumps ? `${pumpMl} mL pumped (${pumps})` : null,
                      latches ? `${latches} ${latches === 1 ? 'latch' : 'latches'}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const age =
                      activeProfile?.type === 'baby' ? formatAgeFromBirthDate(activeProfile.dateOfEvent, rec.date) : null;
                    return (
                      <li>
                        <DayFoldHeading
                          label={formatDayLabel(rec.date, recordDayFolds.today)}
                          ageLabel={age}
                          totals={totals}
                          count={nursingRecords.filter((r) => r.date === rec.date).length}
                          open={recordDayFolds.isOpen(rec.date)}
                          onToggle={() => recordDayFolds.toggle(rec.date)}
                        />
                      </li>
                    );
                  })();
                  // A folded day shows its heading only.
                  if (!recordDayFolds.isOpen(rec.date)) {
                    return startsDay ? <React.Fragment key={rec.key}>{dayHeader}</React.Fragment> : null;
                  }
                  // Today lists its latest few rows until "Show all"; the button sits under the last listed row.
                  const dayRows = nursingRecords.filter((r) => r.date === rec.date);
                  const dayPos = dayRows.indexOf(rec);
                  const dayShown = Math.min(dayRows.length, recordDayFolds.rowLimit(rec.date));
                  if (dayPos >= dayShown) return null;
                  const dayMore = dayPos === dayShown - 1 &&
                    rec.date === recordDayFolds.today &&
                    !recordDayFolds.allOpen &&
                    dayRows.length > foldedLogLimit && (
                    <li>
                      <TodayShowAllButton folds={recordDayFolds} date={rec.date} count={dayRows.length} />
                    </li>
                  );
                  if (rec.type === 'stash') {
                    const e = rec.e;
                    return (
                      <React.Fragment key={rec.key}>
                        {dayHeader}
                        <li className="px-4 py-2.5 flex items-center gap-3">
                          <span className="w-11 shrink-0 font-mono text-[0.8125rem] font-bold tabular-nums text-stone-900 dark:text-white">
                            {e.time || '–'}
                          </span>
                          <RecordKindTile kind="stash" />
                          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <span className="flex items-baseline justify-between gap-2 min-w-0">
                              <span className={`text-[0.8125rem] font-semibold truncate ${e.kind === 'discarded' ? 'text-rose-700 dark:text-rose-300' : 'text-stone-900 dark:text-white'}`}>
                                {e.title}
                              </span>
                              <span className="font-mono text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">
                                {e.kind === 'stored' ? `${e.item.initialVolumeMl} mL` : e.item.status === 'available' || e.item.status === 'thawing' ? `${e.item.remainingVolumeMl} mL left` : ''}
                              </span>
                            </span>
                            <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                              <span className="min-w-0 break-words">{[e.loggedBy || null, e.detail].filter(Boolean).join(' · ')}</span>
                              {e.kind === 'stored' && e.item.notes && <RemarkTooltipCell remark={e.item.notes} label="Notes" />}
                            </div>
                          </div>
                          <div className="flex items-center shrink-0 -mr-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                runWithEditAuth(() => {
                                  setIsStashPanelOpen(true);
                                  openEditStash(e.item);
                                  window.requestAnimationFrame(() =>
                                    document.getElementById('nursing-stash')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                                  );
                                })
                              }
                              className="p-2 min-w-11 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                              title="Edit batch"
                              aria-label={`Edit stash batch ${e.detail} ${formatDayLabel(e.date)} ${e.time}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      {dayMore}
                    </React.Fragment>
                    );
                  }
                  const s = rec.s;
                  const isLatch = s.sessionType === 'latch';
                  const isHand = !isLatch && s.method === 'hand';
                  const typeLabel = isLatch ? 'Latch' : isHand ? 'Hand' : 'Pump';
                  const durationLabel = formatSessionDuration(s.durationMin, s.durationSec, true);
                  const mainValue = isLatch
                    ? durationLabel
                    : s.volumeMl !== undefined && s.volumeMl > 0
                      ? `${s.volumeMl} mL`
                      : s.durationMin > 0 || (s.durationSec ?? 0) > 0
                        ? durationLabel
                        : '—';
                  const split = isLatch
                    ? s.leftDurationSec !== undefined || s.rightDurationSec !== undefined
                      ? `Left ${formatSessionDuration(0, s.leftDurationSec ?? 0).replace(/^0 min$/, '0')} · Right ${formatSessionDuration(0, s.rightDurationSec ?? 0).replace(/^0 min$/, '0')}`
                      : s.leftDurationMin !== undefined || s.rightDurationMin !== undefined
                        ? `Left ${s.leftDurationMin ?? 0} · Right ${s.rightDurationMin ?? 0}`
                        : formatSideLabel(s.side)
                    : s.leftVolumeMl !== undefined || s.rightVolumeMl !== undefined
                      ? `Left ${s.leftVolumeMl ?? 0} · Right ${s.rightVolumeMl ?? 0}`
                      : s.volumeMl && (s.durationMin > 0 || (s.durationSec ?? 0) > 0)
                        ? durationLabel
                        : '';
                  const detail = [
                    !isLatch && s.storageLocation
                      ? s.storageLocation === 'fed-fresh'
                        ? 'Fed fresh'
                        : formatStorageLocationLabel(s.storageLocation)
                      : null,
                    s.comfortLevel && s.comfortLevel !== 'comfortable' ? formatComfortLabel(s.comfortLevel) : null,
                    routineSessionIds.has(s.id) ? 'In Routine' : null,
                  ].filter(Boolean);
                  return (
                    <React.Fragment key={s.id}>
                    {dayHeader}
                    <li
                      onClick={(ev) => {
                        if ((ev.target as HTMLElement).closest('button, a, input, [role="tooltip"]')) return;
                        runWithEditAuth(() => loadSessionIntoForm(s));
                      }}
                      className="px-4 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-stone-50/70 dark:hover:bg-stone-800/40"
                    >
                      <span className="w-11 shrink-0 font-mono text-[0.8125rem] font-bold tabular-nums text-stone-900 dark:text-white">
                        {s.time ? s.time.slice(0, 5) : '–'}
                      </span>
                      <RecordKindTile kind={isLatch ? 'latch' : 'pump'} />
                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className="flex items-baseline justify-between gap-2 min-w-0">
                          <span className="text-[0.8125rem] font-semibold text-stone-900 dark:text-white truncate">{typeLabel}</span>
                          <span className="font-mono text-sm font-bold text-stone-900 dark:text-white whitespace-nowrap">{mainValue}</span>
                        </span>
                        <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                          <span className="truncate">
                            {[s.loggedBy || null, ...detail].filter(Boolean).join(' · ') || 'Session'}
                          </span>
                          {s.notes && <RemarkTooltipCell remark={s.notes} label="Notes" />}
                        </div>
                        {split && <span className="font-mono text-[0.6875rem] text-stone-500 dark:text-stone-400">{split}</span>}
                      </div>
                      <div className="flex items-center shrink-0 -mr-1.5">
                        {canResumeFrom(recordStartMs(s)) && s.durationMin > 0 && !resumedNursingSession(s.id) && (
                          <ResumeButton what={`${typeLabel.toLowerCase()} ${s.time ? s.time.slice(0, 5) : ''}`} onClick={() => tell(resumeNursing(s))} />
                        )}
                        <button
                          type="button"
                          onClick={() => runWithEditAuth(() => loadSessionIntoForm(s))}
                          className="p-2 min-w-9 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                          title="Edit session"
                          aria-label={`Edit ${typeLabel.toLowerCase()} session ${s.date} ${s.time || ''}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {(
                          <button
                            type="button"
                            onClick={() =>
                              deleteWithUndo(`nursing:${s.id}`, `${typeLabel.toLowerCase()} ${s.time ? s.time.slice(0, 5) : ''}`.trim(), () =>
                                void deleteSession(s),
                                undefined,
                                deleteSessionDetail(s)
                              )
                            }
                            className="p-2 min-w-9 min-h-11 inline-flex items-center justify-center text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Delete session"
                            aria-label={`Delete ${typeLabel.toLowerCase()} session ${s.date} ${s.time || ''}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                    {dayMore}
                    </React.Fragment>
                  );
                })}
              </ul>
            )}

            {canExpand && (
              <button
                type="button"
                onClick={() => setIsSessionTableExpanded((prev) => !prev)}
                aria-expanded={isSessionTableExpanded}
                className="w-full px-5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/40 hover:bg-stone-100/80 dark:hover:bg-stone-800/80 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>{isSessionTableExpanded ? `Show latest ${recordDayLimit} days` : `Show all ${totalDays} days`}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${isSessionTableExpanded ? 'rotate-180' : ''}`}
                />
              </button>
            )}
            <OlderHistoryNote className="m-3" />
            <RecentlyDeleted sources={DELETED_SOURCES} forms={NURSING_DRAFT_FORMS} />
          </div>
        );
      })()}
    </>
  );
};
