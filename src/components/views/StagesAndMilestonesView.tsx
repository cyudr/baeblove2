import { RecentlyDeleted } from '../common/RecentlyDeleted';
import { SUB_TAB_TRACK, subTabButton } from '../common/subTabStyles';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { withDeleteConfirm } from '../../lib/deleteConfirm';
import { useQuickLogIntent } from '../../lib/quickLogIntent';
import { milestoneTitle, titleOfMilestone } from '../../utils/milestoneTitle';
import { ChevronLeft, ChevronRight, Heart, Pencil, Plus, Sparkles, StickyNote, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { doesNoteMatchProfile } from '../../utils/careInterpreter';
import { StagesAndWishesView } from './StagesAndWishesView';
import { MilestonesView } from './MilestonesView';
import { EntryPhoto } from '../common/EntryPhoto';
import { photoKey, removePhoto, useProfilePhotos } from '../../lib/photoClient';
import { FetalHubView } from './FetalHubView';
import { EditAuthModal } from '../modals/EditAuthModal';
import { CaregiverChips } from '../common/CaregiverChips';
import { FoldCard } from '../common/FoldCard';
import type { NoteRecord } from '../../types';
import {
  formatProfileAge,
  getProfileAgeDays,
  getStageStops,
  nearestBracketMonths,
  stopIndexForAge,
  stopTitle,
} from '../../utils/stageTimeline';

/** 'notes' is the Journal tab (kept as 'notes' so existing navigation into this tab still works). */
/** What each sub tab lists, for its Recently deleted section. */
const JOURNAL_SOURCES = ['notes', 'notes:question', 'entries:love_note'];
const MILESTONE_SOURCES = ['entries:completed_milestone'];
const PREGNANCY_SOURCES = ['entries:kick_session', 'entries:completed_milestone'];

export type StagesMilestonesSubTab = 'stages' | 'milestones' | 'notes';

interface StagesAndMilestonesViewProps {
  subTab: StagesMilestonesSubTab;
  setSubTab: (subTab: StagesMilestonesSubTab) => void;
  onOpenLoveNoteModal: (stageLabel: string) => void;
  onOpenFormulaModal: () => void;
  onOpenCustomMilestoneModal: () => void;
  onOpenLogModal: () => void;
  onOpenProfileModal?: () => void;
}

interface JournalEntry {
  key: string;
  kind: 'wish' | 'note' | 'milestone';
  sortTime: number;
  dateLabel: string;
  who: string;
  text: string;
  remark?: string | null;
  stageLabel: string;
  wishId?: string;
  note?: NoteRecord;
}

function formatNoteDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function localDateStr(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const StagesAndMilestonesView: React.FC<StagesAndMilestonesViewProps> = ({
  subTab,
  setSubTab,
  onOpenLoveNoteModal,
  onOpenFormulaModal,
  onOpenCustomMilestoneModal,
  onOpenLogModal,
  onOpenProfileModal,
}) => {
  const {
    activeProfile,
    isEntriesLoading,
    activeLoveNotes,
    deleteLoveNote,
    noteRecords,
    activeCompletedMilestones,
    addNoteRecord,
    editNoteRecord,
    removeNoteRecord,
    isEditUnlocked,
  } = useApp();

  const isFetal = activeProfile?.type === 'fetal';
  const stops = useMemo(() => getStageStops(isFetal), [isFetal]);
  const ageDays = getProfileAgeDays(activeProfile);
  const currentIdx = ageDays === null ? -1 : stopIndexForAge(stops, ageDays);
  const ageLine = formatProfileAge(activeProfile);

  const [selIdx, setSelIdx] = useState(() => Math.max(0, currentIdx));
  const [bracketMonths, setBracketMonths] = useState(() =>
    nearestBracketMonths(ageDays === null ? 2 : ageDays / 30.4375)
  );
  const currentBracket = !isFetal && ageDays !== null ? nearestBracketMonths(ageDays / 30.4375) : null;

  // Snap back to "now" when the profile (or its age) changes.
  useEffect(() => {
    setSelIdx(Math.max(0, currentIdx));
    if (currentBracket !== null) setBracketMonths(currentBracket);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfile?.id, activeProfile?.dateOfEvent, currentIdx]);

  const safeIdx = Math.min(selIdx, stops.length - 1);
  const stop = stops[safeIdx];
  const nextStop = stops[safeIdx + 1] ?? null;

  // ---- Timeline scrolling -------------------------------------------------
  const rulerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const row = rulerRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-stop="${stop.key}"]`);
    if (row && chip) row.scrollTo({ left: Math.max(0, chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2), behavior: 'smooth' });
  }, [stop.key, subTab]);

  const photos = useProfilePhotos(activeProfile?.id);
  const wishStageLabels = useMemo(() => new Set(activeLoveNotes.map((n) => n.stageLabel)), [activeLoveNotes]);

  // ---- Journal: notes table + love notes ----------------------------------
  const profileNotes = useMemo(() => {
    if (!activeProfile) return noteRecords;
    return noteRecords.filter((n) => doesNoteMatchProfile(n, activeProfile));
  }, [noteRecords, activeProfile]);

  const stageLabelOnDate = (dateStr: string | null): string => {
    if (!dateStr || !activeProfile) return 'Other';
    const days = getProfileAgeDays(activeProfile, dateStr);
    if (days === null) return 'Other';
    if (!isFetal && dateStr < activeProfile.dateOfEvent.slice(0, 10)) return 'Before birth';
    return stops[stopIndexForAge(stops, days)].label;
  };

  const journal: JournalEntry[] = useMemo(() => {
    const wishes: JournalEntry[] = activeLoveNotes.map((n) => ({
      key: `w-${n.id}`,
      kind: 'wish',
      sortTime: Date.parse(`${n.date}T12:00:00`) || 0,
      dateLabel: n.date,
      who: n.author || 'Family',
      text: n.content,
      stageLabel: n.stageLabel || 'Other',
      wishId: n.id,
    }));
    const notes: JournalEntry[] = profileNotes.map((n) => ({
      key: `n-${n.id}`,
      kind: 'note',
      sortTime: Date.parse(n.created_at) || 0,
      dateLabel: formatNoteDate(n.created_at),
      who: n.name || 'Unnamed caregiver',
      text: n.notes || '',
      remark: n.remark,
      stageLabel: stageLabelOnDate(localDateStr(n.created_at)),
      note: n,
    }));
    // Ticked milestones, on the date they were achieved.
    const milestones: JournalEntry[] = activeCompletedMilestones
      .filter((c) => Boolean(c.dateAchieved))
      .map((c) => {
        const day = c.dateAchieved.slice(0, 10);
        return {
          key: `m-${c.milestoneId}`,
          kind: 'milestone' as const,
          sortTime: Date.parse(`${day}T12:00:00`) || 0,
          dateLabel: day,
          who: c.loggedBy || 'Family',
          text: milestoneTitle(c) || 'Milestone',
          remark: c.notes,
          stageLabel: stageLabelOnDate(day),
        };
      });
    return [...wishes, ...notes, ...milestones].sort((a, b) => b.sortTime - a.sortTime);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLoveNotes, profileNotes, activeCompletedMilestones, activeProfile?.id, activeProfile?.dateOfEvent, stops]);

  /** Set when the Milestones sub tab is reached through a link that points at the checklist. */
  const [openChecklistOnArrive, setOpenChecklistOnArrive] = useState(false);
  const [journalFilter, setJournalFilter] = useState<'all' | 'wish' | 'note' | 'milestone'>('all');
  const journalGroups = useMemo(() => {
    const groups: Array<{ label: string; entries: JournalEntry[] }> = [];
    journal
      .filter((e) => journalFilter === 'all' || e.kind === journalFilter)
      .forEach((e) => {
        const g = groups.find((x) => x.label === e.stageLabel);
        if (g) g.entries.push(e);
        else groups.push({ label: e.stageLabel, entries: [e] });
      });
    return groups;
  }, [journal, journalFilter]);

  // A wish or note added from this page opens its stage card, so the new entry is in view.
  const journalBeforeAdd = useRef<Set<string> | null>(null);
  const [addedTo, setAddedTo] = useState<{ label: string; n: number } | null>(null);
  const rememberJournalBeforeAdd = () => {
    journalBeforeAdd.current = new Set(journal.map((e) => e.key));
  };
  useEffect(() => {
    const before = journalBeforeAdd.current;
    if (!before) return;
    const added = journal.find((e) => !before.has(e.key));
    if (!added) return;
    journalBeforeAdd.current = null;
    setAddedTo((prev) => ({ label: added.stageLabel, n: (prev?.n ?? 0) + 1 }));
  }, [journal]);

  const groupTitle = (label: string): string => {
    const s = stops.find((x) => x.label === label);
    return s ? `${label} · ${stopTitle(s)}` : label;
  };

  /** Folded line of a Journal stage card, for example "2 wishes, 1 note". */
  const groupSummary = (entries: JournalEntry[]): string => {
    const count = (kind: JournalEntry['kind'], one: string, many: string) => {
      const n = entries.filter((e) => e.kind === kind).length;
      return n === 0 ? null : `${n} ${n === 1 ? one : many}`;
    };
    return [count('wish', 'wish', 'wishes'), count('note', 'note', 'notes'), count('milestone', 'milestone', 'milestones')]
      .filter(Boolean)
      .join(', ');
  };

  // ---- Note sheet ---------------------------------------------------------
  const [noteSheetOpen, setNoteSheetOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [noteAuthor, setNoteAuthor] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteRemark, setNoteRemark] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [pendingAuthNote, setPendingAuthNote] = useState<NoteRecord | null>(null);

  const openNewNote = () => {
    rememberJournalBeforeAdd();
    setEditingNoteId(null);
    // Keep the last name typed this session; quick fill is Mum/Dad only.
    setNoteBody('');
    setNoteRemark('');
    setNoteError(null);
    setNoteSheetOpen(true);
  };

  // Quick log "Note" from any tab opens a new Journal note.
  useQuickLogIntent(['note'], () => {
    setSubTab('notes');
    openNewNote();
  });

  const openEditNote = (note: NoteRecord) => {
    setEditingNoteId(note.id);
    setNoteAuthor(note.name ?? '');
    setNoteBody(note.notes ?? '');
    setNoteRemark(note.remark ?? '');
    setNoteError(null);
    setNoteSheetOpen(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoteError(null);
    if (!noteBody.trim()) {
      setNoteError('Please enter a note before saving.');
      return;
    }
    setIsSavingNote(true);
    try {
      const payload = {
        name: noteAuthor.trim() || null,
        notes: noteBody.trim(),
        remark: noteRemark.trim() || null,
      };
      const res = editingNoteId !== null ? await editNoteRecord(editingNoteId, payload) : await addNoteRecord(payload);
      if (res.error) {
        setNoteError(res.error);
      } else {
        setNoteSheetOpen(false);
        setEditingNoteId(null);
        setNoteBody('');
        setNoteRemark('');
      }
    } finally {
      setIsSavingNote(false);
    }
  };

  if (isEntriesLoading && !activeProfile) {
    return (
      <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-10 text-center text-xs text-stone-500 dark:text-stone-400">
        Loading profiles and stages...
      </div>
    );
  }

  const tabs: Array<{ id: StagesMilestonesSubTab; label: string }> = [
    { id: 'stages', label: 'This stage' },
    { id: 'milestones', label: isFetal ? 'Pregnancy Hub' : 'Milestones' },
    { id: 'notes', label: 'Journal' },
  ];

  const relation = currentIdx < 0 ? 0 : safeIdx - currentIdx;

  return (
    <div className="space-y-3">
      {/* Header + tabs */}
      <div className="space-y-3 px-1 pt-1">
        <div className="min-w-0">
          <h2 className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">Stages</h2>
          {activeProfile && (
            <p className="text-[0.8125rem] text-stone-500 dark:text-stone-400 break-words">
              {activeProfile.name}
              {ageLine && <span className="font-mono"> · {ageLine}</span>}
            </p>
          )}
        </div>
        <div role="tablist" className={SUB_TAB_TRACK.replace('bg-stone-100', 'bg-stone-200/80')}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              onClick={() => {
                setOpenChecklistOnArrive(false);
                setAddedTo(null);
                setSubTab(t.id);
              }}
              className={subTabButton(subTab === t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* No profile yet */}
      {!activeProfile && (
        <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-3xl border border-amber-200/80 dark:border-amber-900/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <p className="text-xs text-stone-700 dark:text-stone-300">
              Add a baby or pregnancy profile to follow your child&apos;s exact age and save wishes, notes and milestone ticks.
            </p>
          </div>
          {onOpenProfileModal && (
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add profile
            </button>
          )}
        </div>
      )}

      {/* Age timeline */}
      {subTab === 'stages' && (
        <section
          aria-label="Age timeline"
          className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 py-3 space-y-2 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 px-3">
            <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
              {isFetal ? 'Weeks of pregnancy' : 'Weeks in year 1, then months'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelIdx(Math.max(0, safeIdx - 1))}
                aria-label="Previous stage"
                className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {currentIdx >= 0 && (
                <button
                  type="button"
                  onClick={() => setSelIdx(currentIdx)}
                  className="h-9 px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs font-bold text-amber-900 dark:text-amber-200 cursor-pointer"
                >
                  Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelIdx(Math.min(stops.length - 1, safeIdx + 1))}
                aria-label="Next stage"
                className="w-9 h-9 rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div ref={rulerRef} className="flex gap-1.5 overflow-x-auto px-3 pb-0.5 scrollbar-none">
            {stops.map((s, i) => {
              const isSel = i === safeIdx;
              const isNow = i === currentIdx;
              const hasWish = wishStageLabels.has(s.label);
              return (
                <button
                  key={s.key}
                  type="button"
                  data-stop={s.key}
                  onClick={() => setSelIdx(i)}
                  aria-pressed={isSel}
                  aria-label={`${s.label}${isNow ? ', now' : ''}${hasWish ? ', has a wish' : ''}`}
                  className={`shrink-0 w-[3.25rem] h-14 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                    isSel
                      ? 'bg-stone-900 dark:bg-stone-100 border-stone-900 dark:border-stone-100 text-white dark:text-stone-900'
                      : isNow
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                        : 'bg-stone-50 dark:bg-stone-800/60 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  <span className="text-[0.625rem] font-semibold opacity-80">{s.unit}</span>
                  <span className="font-mono text-base font-bold leading-none">{s.num}</span>
                  <span className={`w-1.5 h-1.5 rounded-full ${hasWish ? 'bg-rose-500' : 'bg-transparent'}`} />
                </button>
              );
            })}
          </div>
          <p className="px-3 text-[0.6875rem] text-stone-500 dark:text-stone-400">
            <span className="font-bold text-rose-600 dark:text-rose-400">Dot</span>: a wish was written
            {currentIdx >= 0 && (
              <>
                {' · '}
                <span className="font-bold text-amber-700 dark:text-amber-400">Amber</span>: now
              </>
            )}
          </p>
        </section>
      )}

      {/* Active tab */}
      {subTab === 'stages' && (
        <StagesAndWishesView
          stop={stop}
          nextStop={nextStop}
          relation={relation}
          ageDays={ageDays}
          onOpenLoveNoteModal={onOpenLoveNoteModal}
          onOpenLogModal={onOpenLogModal}
          onSeeAllMilestones={(months) => {
            setBracketMonths(months);
            setOpenChecklistOnArrive(true);
            setSubTab('milestones');
          }}
        />
      )}

      {subTab === 'milestones' &&
        (isFetal ? (
          <FetalHubView onOpenLogModal={onOpenLogModal} onOpenFormulaModal={onOpenFormulaModal} />
        ) : (
          <MilestonesView
            bracketMonths={bracketMonths}
            onSelectBracket={setBracketMonths}
            currentBracketMonths={currentBracket}
            ageMonths={ageDays !== null ? ageDays / 30.4375 : null}
            onOpenCustomMilestoneModal={onOpenCustomMilestoneModal}
            checklistOpen={openChecklistOnArrive}
          />
        ))}

      {subTab === 'notes' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                rememberJournalBeforeAdd();
                onOpenLoveNoteModal(currentIdx >= 0 ? stops[currentIdx].label : stop.label);
              }}
              disabled={!activeProfile}
              className="h-14 rounded-2xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-[0.9375rem] font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Heart className="w-4 h-4 fill-white" /> Wish
            </button>
            <button
              type="button"
              onClick={openNewNote}
              className="h-14 rounded-2xl bg-sky-700 hover:bg-sky-800 text-white text-[0.9375rem] font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <StickyNote className="w-4 h-4" /> Note
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `All (${journal.length})`],
                ['wish', 'Wishes'],
                ['note', 'Notes'],
                ['milestone', 'Milestones'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setJournalFilter(id)}
                aria-pressed={journalFilter === id}
                className={`h-9 px-3.5 rounded-full border text-xs font-bold cursor-pointer ${
                  journalFilter === id
                    ? 'bg-stone-900 dark:bg-stone-100 border-stone-900 dark:border-stone-100 text-white dark:text-stone-900'
                    : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {journalGroups.length === 0 ? (
            <div className="bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 p-8 text-center text-xs text-stone-500 dark:text-stone-400">
              Nothing here yet. Write a wish for your child, or jot down a quick note.
            </div>
          ) : (
            journalGroups.map((g) => (
              <FoldCard
                key={g.label}
                title={groupTitle(g.label)}
                summary={groupSummary(g.entries)}
                openSignal={addedTo?.label === g.label ? addedTo.n : 0}
              >
                {g.entries.map((e) => {
                  const isWish = e.kind === 'wish';
                  const isMilestone = e.kind === 'milestone';
                  return (
                    <div
                      key={e.key}
                      className="bg-stone-50 dark:bg-stone-800/50 rounded-2xl border border-stone-200 dark:border-stone-800 px-3.5 py-3 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[0.6875rem] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            isWish
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : isMilestone
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                          }`}
                        >
                          {isWish ? 'Wish' : isMilestone ? 'Milestone' : 'Note'}
                        </span>
                        <span className="flex-1 min-w-0 truncate text-xs text-stone-500 dark:text-stone-400">
                          {e.who} · {e.dateLabel}
                        </span>
                        {isMilestone ? (
                          <button
                            type="button"
                            onClick={() => setSubTab('milestones')}
                            className="h-9 px-2 text-[0.6875rem] font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer shrink-0"
                          >
                            Checklist
                          </button>
                        ) : (
                          <span className="flex items-center shrink-0">
                            {e.note && (
                              <button
                                type="button"
                                onClick={() => (isEditUnlocked ? openEditNote(e.note!) : setPendingAuthNote(e.note!))}
                                aria-label="Edit note"
                                className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-800 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                withDeleteConfirm(isWish ? 'wish' : 'note', () => {
                                  if (e.wishId) deleteLoveNote(e.wishId);
                                  if (e.note) void removeNoteRecord(e.note.id);
                                  // The entry's photo goes with it (nothing happens when there is none).
                                  if (activeProfile && photos.urls[photoKey(e.key)]) void removePhoto(activeProfile.id, e.key);
                                })
                              }
                              aria-label={isWish ? 'Delete wish' : 'Delete note'}
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        )}
                      </div>
                      <p className={`text-sm leading-relaxed text-stone-900 dark:text-stone-100 whitespace-pre-wrap break-words ${isWish ? 'font-serif italic' : ''}`}>
                        {isWish ? `“${e.text}”` : e.text || '—'}
                      </p>
                      {e.remark && (
                        <p className="text-xs text-stone-500 dark:text-stone-400 break-words">{isMilestone ? '' : 'Remark: '}{e.remark}</p>
                      )}
                      {activeProfile && <EntryPhoto profileId={activeProfile.id} entryKey={e.key} label={e.text || 'Journal entry'} />}
                    </div>
                  );
                })}
              </FoldCard>
            ))
          )}
        </div>
      )}

      {subTab === 'notes' && <RecentlyDeleted sources={JOURNAL_SOURCES} milestoneTitle={titleOfMilestone} card />}
      {subTab === 'milestones' && !isFetal && <RecentlyDeleted sources={MILESTONE_SOURCES} milestoneTitle={titleOfMilestone} card />}
      {subTab === 'milestones' && isFetal && <RecentlyDeleted sources={PREGNANCY_SOURCES} milestoneTitle={titleOfMilestone} card />}

      {/* Note sheet */}
      {noteSheetOpen && (
        <div
          className="fixed inset-0 z-50 bae-overlay bg-stone-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setNoteSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={editingNoteId !== null ? 'Edit note' : 'Add a note'}
        >
          <form
            onSubmit={handleSaveNote}
            onClick={(e) => e.stopPropagation()}
            className="bae-panel w-full sm:max-w-lg overflow-y-auto bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {editingNoteId !== null ? 'Edit note' : 'Add a note'}
              </h3>
              <button
                type="button"
                onClick={() => setNoteSheetOpen(false)}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1">
              <span className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">By</span>
              <CaregiverChips value={noteAuthor} onChange={setNoteAuthor} />
            </div>

            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
              Note
              <textarea
                rows={4}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="An observation, a question for the doctor, a funny moment..."
                className="mt-1 w-full px-3 py-2 text-base sm:text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500 resize-none"
              />
            </label>

            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300">
              Remark (optional)
              <input
                type="text"
                value={noteRemark}
                onChange={(e) => setNoteRemark(e.target.value)}
                placeholder="e.g. pediatrician visit, follow-up"
                className="mt-1 w-full h-11 px-3 text-base sm:text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
              />
            </label>

            {noteError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-700 dark:text-rose-300">
                {noteError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSavingNote}
              className="w-full h-12 rounded-2xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white text-base font-bold cursor-pointer"
            >
              {isSavingNote ? 'Saving...' : editingNoteId !== null ? 'Update note' : 'Save note'}
            </button>
          </form>
        </div>
      )}

      <EditAuthModal
        isOpen={Boolean(pendingAuthNote)}
        title="Confirm Edit Note"
        description={pendingAuthNote ? `Check the box below to edit note #${pendingAuthNote.id}.` : undefined}
        onClose={() => setPendingAuthNote(null)}
        onAuthenticated={() => {
          if (pendingAuthNote) {
            const target = pendingAuthNote;
            setPendingAuthNote(null);
            openEditNote(target);
          }
        }}
      />
    </div>
  );
};

