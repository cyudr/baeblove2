import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import { FullHistoryLoading } from '../common/FullHistoryLoading';
import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { APP_CONFIG } from '../../appConfig';
import { doesNoteMatchProfile, doesRecordMatchProfile } from '../../utils/careInterpreter';
import {
  IMPORT_TABLES,
  IMPORT_TABLES_BY_KEY,
  TARGET_NEW,
  TARGET_SKIP,
  buildProfileGroups,
  classifyRows,
  describeRow,
  formatValue,
  guessProfileTargets,
  parseImportFiles,
  type ClassifiedRow,
  type ImportTableKey,
  type ParsedImport,
  type ProfileTarget,
} from '../../utils/backupImport';
import { writeImport, type ImportWriteResult, type NewProfileToCreate } from '../../lib/backupImportWriter';
import { backdropClose } from '../../utils/backdropClose';

interface BackupImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Step = 'pick' | 'review' | 'confirm' | 'saving' | 'done';

/** Rows listed per table before "show all"; keeps long imports quick to scroll. */
const LIST_LIMIT = 50;

const shared = (r: { profile_id?: string | number | null }) =>
  r.profile_id === null || r.profile_id === undefined || String(r.profile_id).trim() === '';

export const BackupImportModal: React.FC<BackupImportModalProps> = ({ isOpen, onClose }) => {
  const app = useApp();
  const {
    profiles,
    activeProfileId,
    growthRecords,
    routineRecords,
    nursingRecords,
    noteRecords,
    songRecords,
    alarmRecords,
    breastfeedingSessions,
    babyMeasurements,
    fetalMeasurements,
    completedMilestones,
    kickSessions,
    loveNotes,
    milkStashItems,
    medicineCourses,
    sleep,
    activities,
    health,
    meals,
    immunisations,
    activeSongs,
    refreshAllData,
  } = app;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('pick');
  const [isReading, setIsReading] = useState(false);
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [targets, setTargets] = useState<Record<string, ProfileTarget>>({});
  /** Rows the user turned on or off, by row uid (otherwise new = on, conflict = off). */
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [openTables, setOpenTables] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [result, setResult] = useState<ImportWriteResult | null>(null);

  const groups = useMemo(() => (parsed ? buildProfileGroups(parsed) : []), [parsed]);
  const groupsWithRows = groups.filter((g) => g.rowCount > 0);

  const existingFor = useMemo(() => {
    const cache = new Map<string, Record<string, unknown>[]>();
    return (table: ImportTableKey, profileId: string): Record<string, unknown>[] => {
      const cacheKey = `${table}|${profileId}`;
      const hit = cache.get(cacheKey);
      if (hit) return hit;
      const profile = profiles.find((p) => p.id === profileId);
      if (!profile) return [];
      const mine = <T extends { profile_id?: string | number | null; name?: string | null }>(rows: T[]) =>
        rows.filter((r) => doesRecordMatchProfile(r, profile));
      const mineOrShared = <T extends { profile_id?: string | number | null; name?: string | null }>(rows: T[]) =>
        rows.filter((r) => shared(r) || doesRecordMatchProfile(r, profile));
      const byProfileId = <T extends { profileId: string }>(rows: T[]) => rows.filter((r) => r.profileId === profileId);
      let out: Record<string, unknown>[];
      switch (table) {
        case 'growth':
          out = mine(growthRecords) as unknown as Record<string, unknown>[];
          break;
        case 'routine':
          out = mine(routineRecords) as unknown as Record<string, unknown>[];
          break;
        case 'nursing':
          out = [
            ...(mineOrShared(nursingRecords) as unknown as Record<string, unknown>[]),
            ...byProfileId(breastfeedingSessions).map((s) => ({ ...s, name: s.loggedBy, remark: s.notes })),
          ];
          break;
        case 'notes':
          out = noteRecords.filter((n) => doesNoteMatchProfile(n, profile)) as unknown as Record<string, unknown>[];
          break;
        case 'songs':
          out = mineOrShared(songRecords) as unknown as Record<string, unknown>[];
          break;
        case 'alarms':
          out = mineOrShared(alarmRecords) as unknown as Record<string, unknown>[];
          break;
        case 'sleep':
          out = mine(sleep.records) as unknown as Record<string, unknown>[];
          break;
        case 'activities':
          out = mine(activities.records) as unknown as Record<string, unknown>[];
          break;
        case 'health':
          out = mine(health.records) as unknown as Record<string, unknown>[];
          break;
        case 'meals':
          out = mine(meals.records) as unknown as Record<string, unknown>[];
          break;
        case 'immunisations':
          out = mine(immunisations.records) as unknown as Record<string, unknown>[];
          break;
        case 'baby_measurements':
          out = byProfileId(babyMeasurements) as unknown as Record<string, unknown>[];
          break;
        case 'fetal_measurements':
          out = byProfileId(fetalMeasurements) as unknown as Record<string, unknown>[];
          break;
        case 'milestones':
          out = byProfileId(completedMilestones) as unknown as Record<string, unknown>[];
          break;
        case 'kick_sessions':
          out = byProfileId(kickSessions) as unknown as Record<string, unknown>[];
          break;
        case 'love_notes':
          out = byProfileId(loveNotes) as unknown as Record<string, unknown>[];
          break;
        case 'milk_stash':
          out = byProfileId(milkStashItems) as unknown as Record<string, unknown>[];
          break;
        case 'medicine_courses':
          out = byProfileId(medicineCourses) as unknown as Record<string, unknown>[];
          break;
        default:
          out = [];
      }
      cache.set(cacheKey, out);
      return out;
    };
  }, [
    profiles,
    growthRecords,
    routineRecords,
    nursingRecords,
    noteRecords,
    songRecords,
    alarmRecords,
    breastfeedingSessions,
    babyMeasurements,
    fetalMeasurements,
    completedMilestones,
    kickSessions,
    loveNotes,
    milkStashItems,
    medicineCourses,
    sleep.records,
    activities.records,
    health.records,
    meals.records,
    immunisations.records,
  ]);

  const classified = useMemo<ClassifiedRow[]>(
    () => (parsed ? classifyRows(parsed, targets, existingFor) : []),
    [parsed, targets, existingFor]
  );

  const isIncluded = (c: ClassifiedRow): boolean => {
    if (c.status === 'new') return overrides[c.row.uid] ?? true;
    if (c.status === 'conflict') {
      if (!IMPORT_TABLES_BY_KEY[c.row.table].allowAddOnConflict) return false;
      return overrides[c.row.uid] ?? false;
    }
    return false;
  };

  const byTable = useMemo(() => {
    const map = new Map<ImportTableKey, ClassifiedRow[]>();
    for (const c of classified) {
      const list = map.get(c.row.table) ?? [];
      list.push(c);
      map.set(c.row.table, list);
    }
    return IMPORT_TABLES.filter((t) => map.has(t.key)).map((t) => ({ def: t, rows: map.get(t.key)! }));
  }, [classified]);

  const totals = useMemo(() => {
    const t = { new: 0, conflict: 0, duplicate: 0, invalid: 0, skipped: 0 };
    for (const c of classified) t[c.status] += 1;
    return t;
  }, [classified]);

  const selected = classified.filter(isIncluded);
  const selectedByTable = IMPORT_TABLES.map((t) => ({
    def: t,
    count: selected.filter((c) => c.row.table === t.key).length,
  })).filter((x) => x.count > 0);

  const newProfilesToCreate: NewProfileToCreate[] = groups
    .filter((g) => g.source && targets[g.key] === TARGET_NEW)
    .filter((g) => selected.some((c) => c.targetKey === `new:${g.key}`))
    .map((g) => ({ targetKey: `new:${g.key}`, source: g.source! }));

  // Duplicates and clean-ups are judged against the whole history, not only the recent months.
  const fullHistory = useHistoryNeed(isOpen ? 'all' : null);
  if (!isOpen) return null;
  if (!fullHistory.ready) return <FullHistoryLoading onClose={onClose} />;

  const reset = () => {
    setStep('pick');
    setParsed(null);
    setTargets({});
    setOverrides({});
    setOpenTables({});
    setShowAll({});
    setResult(null);
  };

  const handleClose = () => {
    if (step === 'saving') return;
    reset();
    onClose();
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsReading(true);
    try {
      const next = await parseImportFiles(Array.from(files));
      const nextGroups = buildProfileGroups(next);
      setParsed(next);
      setTargets(guessProfileTargets(nextGroups, profiles, activeProfileId));
      setOverrides({});
      setStep('review');
    } finally {
      setIsReading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const setRow = (uid: string, on: boolean) => setOverrides((prev) => ({ ...prev, [uid]: on }));

  const setTableNew = (rows: ClassifiedRow[], on: boolean) =>
    setOverrides((prev) => {
      const next = { ...prev };
      for (const c of rows) if (c.status === 'new') next[c.row.uid] = on;
      return next;
    });

  const handleSave = async () => {
    setStep('saving');
    setProgress({ done: 0, total: selected.length });
    const res = await writeImport(selected, newProfilesToCreate, {
      profiles,
      addSleep: (input) => sleep.add(input),
      addActivities: (input) => activities.add(input),
      addHealth: (input) => health.add(input),
      addMeals: (input) => meals.add(input),
      addImmunisations: (input) => immunisations.add(input),
      songRoom: Math.max(0, APP_CONFIG.songs.maxSongs - activeSongs.length),
      onProgress: (done, total) => setProgress({ done, total }),
    });
    await refreshAllData();
    setResult(res);
    setStep('done');
  };

  const targetName = (targetKey: string | null): string => {
    if (!targetKey) return '';
    if (targetKey.startsWith('new:')) {
      const g = groups.find((x) => `new:${x.key}` === targetKey);
      return g ? `${g.label} (new)` : 'New child';
    }
    return profiles.find((p) => p.id === targetKey)?.name ?? '';
  };

  const showChildNames = new Set(classified.map((c) => c.targetKey).filter(Boolean)).size > 1;

  const sectionLabel = 'text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400';
  const primaryBtn =
    'h-11 px-4 rounded-2xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-sm font-bold hover:bg-stone-800 dark:hover:bg-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5';
  const subtleBtn =
    'h-11 px-4 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-bold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5';

  const statChip = (label: string, value: number, cls: string) => (
    <div className={`rounded-2xl px-3 py-2 ${cls}`}>
      <div className="text-lg font-black font-mono tabular-nums leading-tight">{value}</div>
      <div className="text-[0.6875rem] font-semibold">{label}</div>
    </div>
  );

  const renderRowLine = (c: ClassifiedRow) => {
    const def = IMPORT_TABLES_BY_KEY[c.row.table];
    return (
      <span className="min-w-0">
        <span className="block text-xs text-stone-800 dark:text-stone-200 break-words">
          {describeRow(def, c.row.values) || 'Empty row'}
        </span>
        <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400 break-words">
          {showChildNames && c.targetKey ? `${targetName(c.targetKey)} · ` : ''}
          {c.row.source}, row {c.row.rowNumber}
          {c.reason ? ` · ${c.reason}` : ''}
        </span>
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs" {...backdropClose(handleClose)}>
      <div className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-2xl w-full p-5 shadow-2xl border border-stone-200 dark:border-stone-800 relative transition-colors">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-stone-900 dark:text-white">Import backup or spreadsheet</h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Only adds rows after you confirm. Nothing already saved is changed or deleted.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={step === 'saving'}
            aria-label="Close"
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP: pick files */}
        {step === 'pick' && (
          <div className="mt-4 space-y-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReading}
              className="w-full border-2 border-dashed border-stone-200 dark:border-stone-700 hover:border-stone-400 dark:hover:border-stone-500 rounded-2xl p-6 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors bg-stone-50/40 dark:bg-stone-800/30"
            >
              {isReading ? (
                <Loader2 className="w-6 h-6 text-stone-400 animate-spin" />
              ) : (
                <Upload className="w-6 h-6 text-stone-400" />
              )}
              <span className="text-sm font-bold text-stone-800 dark:text-stone-200">
                {isReading ? 'Reading files…' : 'Choose files'}
              </span>
              <span className="text-xs text-stone-500 dark:text-stone-400 text-center">
                A child's backup .zip, the full backup .json, or .xlsx / .csv sheets
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".zip,.json,.xlsx,.xls,.xlsm,.ods,.csv,.tsv,application/zip,application/json,text/csv"
              onChange={(e) => void handleFiles(e.target.files)}
              className="hidden"
              aria-label="Choose files to import"
            />
            <div className="rounded-2xl bg-stone-50 dark:bg-stone-800/60 p-3 text-xs text-stone-600 dark:text-stone-300 space-y-1.5">
              <p>
                Your own spreadsheet works too: give it the same column names as the app's export (for example{' '}
                <span className="font-mono">date</span>, <span className="font-mono">time</span>,{' '}
                <span className="font-mono">daily_weight</span>). Name the file or sheet after the log (growth,
                routine, nursing, sleep, meals and so on) or let the columns tell which log it is.
              </p>
              <p>
                Dates as YYYY-MM-DD or DD/MM/YYYY, times as 24-hour HH:MM. Add a{' '}
                <span className="font-mono">profile_id</span> or <span className="font-mono">child</span> column to
                split rows between children.
              </p>
            </div>
          </div>
        )}

        {/* STEP: review */}
        {step === 'review' && parsed && (
          <div className="mt-4 space-y-4">
            {/* Files read */}
            <div className="space-y-1.5">
              <div className={sectionLabel}>Files</div>
              <ul className="space-y-1">
                {parsed.notes.map((n, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs">
                    {n.kind === 'read' ? (
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 ${
                          n.kind === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-stone-400'
                        }`}
                      />
                    )}
                    <span className="min-w-0 break-words">
                      <span className="font-semibold text-stone-800 dark:text-stone-200">{n.source}</span>
                      <span className="text-stone-500 dark:text-stone-400"> · {n.text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {parsed.rows.length === 0 ? (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-900 dark:text-amber-200">
                No logs were found in these files. Check that the columns match the app's export.
              </div>
            ) : (
              <>
                {/* Child mapping */}
                {groupsWithRows.length > 0 && (
                  <div className="space-y-2">
                    <div className={sectionLabel}>Which child</div>
                    {groupsWithRows.map((g) => (
                      <div
                        key={g.key}
                        className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 rounded-2xl border border-stone-200 dark:border-stone-700 p-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-stone-900 dark:text-white break-words">{g.label}</div>
                          <div className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                            {g.rowCount} {g.rowCount === 1 ? 'row' : 'rows'} in the file
                            {g.source?.data.dateOfEvent
                              ? ` · ${g.source.data.type === 'fetal' ? 'due' : 'born'} ${g.source.data.dateOfEvent}`
                              : ''}
                          </div>
                        </div>
                        <select
                          value={targets[g.key] ?? TARGET_SKIP}
                          onChange={(e) => setTargets((prev) => ({ ...prev, [g.key]: e.target.value }))}
                          className="h-10 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-2 text-sm text-stone-800 dark:text-stone-100 sm:w-56"
                          aria-label={`Where to add rows for ${g.label}`}
                        >
                          {profiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              Add to {p.name}
                            </option>
                          ))}
                          {g.source && <option value={TARGET_NEW}>Add as a new child</option>}
                          <option value={TARGET_SKIP}>Skip these rows</option>
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                {/* Totals */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {statChip('New', totals.new, 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300')}
                  {statChip('Conflicts', totals.conflict, 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300')}
                  {statChip('Duplicates dropped', totals.duplicate, 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300')}
                  {statChip(
                    'Cannot use',
                    totals.invalid + totals.skipped,
                    'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300'
                  )}
                </div>

                {/* Per table */}
                <div className="space-y-2">
                  {byTable.map(({ def, rows }) => {
                    const newRows = rows.filter((c) => c.status === 'new');
                    const conflicts = rows.filter((c) => c.status === 'conflict');
                    const dupes = rows.filter((c) => c.status === 'duplicate');
                    const unusable = rows.filter((c) => c.status === 'invalid' || c.status === 'skipped');
                    const picked = rows.filter(isIncluded).length;
                    const open = openTables[def.key] ?? false;
                    const all = showAll[def.key] ?? false;
                    const allNewOn = newRows.length > 0 && newRows.every(isIncluded);
                    return (
                      <div key={def.key} className="rounded-2xl border border-stone-200 dark:border-stone-700">
                        <button
                          type="button"
                          onClick={() => setOpenTables((prev) => ({ ...prev, [def.key]: !open }))}
                          className="w-full flex items-center gap-2 p-3 text-left cursor-pointer"
                          aria-expanded={open}
                        >
                          {open ? (
                            <ChevronDown className="w-4 h-4 text-stone-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
                          )}
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-bold text-stone-900 dark:text-white">{def.label}</span>
                            <span className="block text-[0.6875rem] text-stone-500 dark:text-stone-400">
                              {newRows.length} new · {conflicts.length} {conflicts.length === 1 ? 'conflict' : 'conflicts'} ·{' '}
                              {dupes.length} {dupes.length === 1 ? 'duplicate' : 'duplicates'}
                              {unusable.length > 0 ? ` · ${unusable.length} cannot use` : ''}
                            </span>
                          </span>
                          <span className="text-xs font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                            +{picked}
                          </span>
                        </button>

                        {open && (
                          <div className="px-3 pb-3 space-y-3 border-t border-stone-100 dark:border-stone-800 pt-3">
                            {newRows.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className={sectionLabel}>New</span>
                                  <button
                                    type="button"
                                    onClick={() => setTableNew(newRows, !allNewOn)}
                                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                                  >
                                    {allNewOn ? 'Untick all' : 'Tick all'}
                                  </button>
                                </div>
                                {(all ? newRows : newRows.slice(0, LIST_LIMIT)).map((c) => (
                                  <label key={c.row.uid} className="flex items-start gap-2 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={isIncluded(c)}
                                      onChange={(e) => setRow(c.row.uid, e.target.checked)}
                                      className="mt-0.5 w-4 h-4 accent-emerald-600 shrink-0"
                                    />
                                    {renderRowLine(c)}
                                  </label>
                                ))}
                                {!all && newRows.length > LIST_LIMIT && (
                                  <button
                                    type="button"
                                    onClick={() => setShowAll((prev) => ({ ...prev, [def.key]: true }))}
                                    className="text-xs font-bold text-stone-600 dark:text-stone-300 cursor-pointer"
                                  >
                                    Show all {newRows.length}
                                  </button>
                                )}
                              </div>
                            )}

                            {conflicts.length > 0 && (
                              <div className="space-y-1.5">
                                <span className={sectionLabel}>Conflicts</span>
                                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                                  A saved row has the same {def.identity.join(' and ').replace(/_/g, ' ')} but
                                  different values. The saved row is always kept.
                                  {def.allowAddOnConflict
                                    ? ' Tick a row to add the file’s version as an extra row.'
                                    : ' This log keeps one row per item, so the file’s version is left out.'}
                                </p>
                                {conflicts.map((c) => (
                                  <div
                                    key={c.row.uid}
                                    className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 p-2 space-y-1"
                                  >
                                    <label className={`flex items-start gap-2 ${def.allowAddOnConflict ? 'cursor-pointer' : ''}`}>
                                      {def.allowAddOnConflict && (
                                        <input
                                          type="checkbox"
                                          checked={isIncluded(c)}
                                          onChange={(e) => setRow(c.row.uid, e.target.checked)}
                                          className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                                        />
                                      )}
                                      {renderRowLine(c)}
                                    </label>
                                    <table className="w-full text-[0.6875rem]">
                                      <thead>
                                        <tr className="text-stone-500 dark:text-stone-400 text-left">
                                          <th className="font-semibold pr-2">Field</th>
                                          <th className="font-semibold pr-2">Saved</th>
                                          <th className="font-semibold">In file</th>
                                        </tr>
                                      </thead>
                                      <tbody className="font-mono text-stone-800 dark:text-stone-200">
                                        {(c.differences ?? []).map((f) => (
                                          <tr key={f} className="align-top">
                                            <td className="pr-2 break-all">{f}</td>
                                            <td className="pr-2 break-all">{formatValue(def, f, c.existing?.[f])}</td>
                                            <td className="break-all">{formatValue(def, f, c.row.values[f])}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                ))}
                              </div>
                            )}

                            {dupes.length > 0 && (
                              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                                {dupes.length} {dupes.length === 1 ? 'row is' : 'rows are'} already saved or repeated
                                in the file and will be dropped.
                              </p>
                            )}

                            {unusable.length > 0 && (
                              <div className="space-y-1.5">
                                <span className={sectionLabel}>Cannot use</span>
                                {unusable.slice(0, all ? undefined : 20).map((c) => (
                                  <div key={c.row.uid} className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                                    {renderRowLine(c)}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button type="button" onClick={reset} className={subtleBtn}>
                Choose other files
              </button>
              <button
                type="button"
                onClick={() => setStep('confirm')}
                disabled={selected.length === 0}
                className={primaryBtn}
              >
                Review {selected.length} {selected.length === 1 ? 'row' : 'rows'} to add
              </button>
            </div>
          </div>
        )}

        {/* STEP: confirm */}
        {step === 'confirm' && (
          <div className="mt-4 space-y-4">
            <div className="space-y-2">
              <div className={sectionLabel}>About to add</div>
              <ul className="divide-y divide-stone-100 dark:divide-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700">
                {selectedByTable.map(({ def, count }) => (
                  <li key={def.key} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className="text-stone-800 dark:text-stone-200">{def.label}</span>
                    <span className="font-bold font-mono tabular-nums text-stone-900 dark:text-white">{count}</span>
                  </li>
                ))}
              </ul>
              {newProfilesToCreate.length > 0 && (
                <p className="text-xs text-stone-600 dark:text-stone-300">
                  New child {newProfilesToCreate.length === 1 ? 'profile' : 'profiles'}:{' '}
                  <span className="font-bold">{newProfilesToCreate.map((n) => n.source.name).join(', ')}</span>
                </p>
              )}
              <p className="text-xs text-stone-600 dark:text-stone-300">
                These rows are added as new entries. Nothing already saved is changed or deleted. Conflicting and
                duplicate rows you did not tick are left out. Downloading a backup first is a good idea.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button type="button" onClick={() => setStep('review')} className={subtleBtn}>
                Back
              </button>
              <button type="button" onClick={() => void handleSave()} className={primaryBtn}>
                <Check className="w-4 h-4" />
                Add {selected.length} {selected.length === 1 ? 'row' : 'rows'}
              </button>
            </div>
          </div>
        )}

        {/* STEP: saving */}
        {step === 'saving' && (
          <div className="mt-6 mb-2 flex flex-col items-center gap-2">
            <Loader2 className="w-6 h-6 text-stone-400 animate-spin" />
            <div className="text-sm font-bold text-stone-800 dark:text-stone-200">Adding rows…</div>
            <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
              {progress.done} of {progress.total}
            </div>
          </div>
        )}

        {/* STEP: done */}
        {step === 'done' && result && (
          <div className="mt-4 space-y-3">
            <div
              className={`rounded-2xl p-3 text-sm ${
                result.errors.length === 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="font-bold">
                Added {result.added} {result.added === 1 ? 'row' : 'rows'}
                {result.createdProfiles.length > 0
                  ? ` and ${result.createdProfiles.length} child ${result.createdProfiles.length === 1 ? 'profile' : 'profiles'}`
                  : ''}
                .
              </div>
              <ul className="mt-1 text-xs space-y-0.5">
                {IMPORT_TABLES.filter((t) => result.addedByTable[t.key]).map((t) => (
                  <li key={t.key}>
                    {t.label}: <span className="font-mono tabular-nums">{result.addedByTable[t.key]}</span>
                  </li>
                ))}
              </ul>
            </div>
            {result.errors.length > 0 && (
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                <div className="font-bold">Some rows were not added</div>
                {result.errors.map((e, i) => (
                  <div key={i} className="break-words">
                    {e}
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button type="button" onClick={reset} className={subtleBtn}>
                Import more
              </button>
              <button type="button" onClick={handleClose} className={primaryBtn}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
