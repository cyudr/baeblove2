import { useHistoryNeed } from '../../hooks/useHistoryNeed';
import { FullHistoryLoading } from '../common/FullHistoryLoading';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Droplets,
  PenLine,
  Loader2,
  RefreshCw,
  Scale,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../../appConfig';
import { preferenceChanged } from '../../lib/syncedPreferences';
import { useApp } from '../../context/AppContext';
import { EditAuthModal } from './EditAuthModal';
import {
  formatDiaperLoad,
  formatFeedingMethodLabel,
  getGrowthRecordDate,
  getRoutineRecordDate,
  normalizeFeedingMethod,
  normalizeRoutineTimeHHMM,
  normalizeStoolValue,
  parseDiaperLoadCount,
} from '../../utils/careInterpreter';
import type {
  GrowthRecord,
  NewGrowthRecordInput,
  NewRoutineRecordInput,
  RoutineRecord,
} from '../../types';
import { siteAuthHeaders } from '../../lib/siteAuthHeaders';
import {
  DEFAULT_OPTIMIZE_PRESETS,
  NEEDS_INPUT_FIELD_LABELS,
  OPTIMIZE_CUSTOM_MAX_CHARS,
  OPTIMIZE_PRESETS,
  cleanCustomInstruction,
  countCaregiverNames,
  type NeedsInputField,
  type OptimizePresetId,
} from '../../lib/optimizeHistoryPrompt';
import { splitNdjson, type OptimizeRow, type PlannedRow } from '../../lib/optimizeHistoryPlan';
import { backdropClose } from '../../utils/backdropClose';

export type OptimizeScope = 'both' | 'routine' | 'growth';

interface OptimizeHistoryModalProps {
  isOpen: boolean;
  initialScope?: OptimizeScope;
  routineRecords: RoutineRecord[];
  growthRecords: GrowthRecord[];
  onClose: () => void;
}

interface FieldDiff {
  field: string;
  label: string;
  before: string;
  after: string;
}

interface RoutineSuggestion {
  kind: 'routine';
  key: string;
  id: number;
  date: string;
  time: string;
  reason: string;
  selected: boolean;
  updates: NewRoutineRecordInput;
  diffs: FieldDiff[];
}

interface GrowthSuggestion {
  kind: 'growth';
  key: string;
  id: number;
  date: string;
  time: string;
  reason: string;
  selected: boolean;
  updates: NewGrowthRecordInput;
  diffs: FieldDiff[];
}

type OptimizationSuggestion = RoutineSuggestion | GrowthSuggestion;

/** A record Gemini says has an empty field the parent should fill in by hand. */
interface NeedsInputItem {
  key: string;
  kind: 'routine' | 'growth';
  id: number;
  date: string;
  time: string;
  fields: string[];
  reason: string;
}

interface SavedJobChoice {
  presets: OptimizePresetId[];
  custom: string;
  useCustom: boolean;
}

const PRESET_IDS = new Set<string>(OPTIMIZE_PRESETS.map((p) => p.id));

/** Reads the jobs picked last time (on this device, or on another one through the database); falls back to every preset. */
function readSavedJobChoice(): SavedJobChoice {
  const fallback: SavedJobChoice = { presets: [...DEFAULT_OPTIMIZE_PRESETS], custom: '', useCustom: false };
  try {
    const raw = localStorage.getItem(APP_CONFIG.ai.optimizeHistory.storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedJobChoice>;
    const presets = Array.isArray(parsed.presets)
      ? parsed.presets.filter((id): id is OptimizePresetId => typeof id === 'string' && PRESET_IDS.has(id))
      : fallback.presets;
    return {
      presets,
      custom: typeof parsed.custom === 'string' ? parsed.custom.slice(0, OPTIMIZE_CUSTOM_MAX_CHARS) : '',
      useCustom: parsed.useCustom === true,
    };
  } catch {
    return fallback;
  }
}

function writeSavedJobChoice(choice: SavedJobChoice) {
  try {
    localStorage.setItem(APP_CONFIG.ai.optimizeHistory.storageKey, JSON.stringify(choice));
    preferenceChanged('optimize_history');
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
}

function needsInputFieldLabel(field: string): string {
  return NEEDS_INPUT_FIELD_LABELS[field as NeedsInputField] ?? field.replace(/_/g, ' ');
}


/** Stool colour codes; a stored code is never cleared, only a stray count like "x2" may be. */
const STOOL_CODES = new Set<string>(APP_CONFIG.diaper.stoolTypeOptions.map((o) => o.code));

function toNullableCleanText(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const t = val.trim();
  return t.length > 0 ? t : null;
}

function toNullableCleanInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function toNullableCleanFloat(val: unknown, decimals: number): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(n * factor) / factor;
}

function formatDiffVal(val: string | number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined || val === '') return '—';
  return suffix ? `${val}${suffix}` : String(val);
}

/**
 * Turns one Gemini edit into a reviewed diff. Safety net on top of the prompt: a filled value
 * is never blanked, and filled feed volumes and durations are never overwritten.
 */
function buildRoutineSuggestion(
  rawEdit: Record<string, unknown>,
  byId: Map<number, RoutineRecord>
): RoutineSuggestion | null {
  const id = Number(rawEdit.id);
  const existing = byId.get(id);
  if (!existing) return null;

  const updates: NewRoutineRecordInput = {};
  const diffs: FieldDiff[] = [];

  // time
  const oldTime = normalizeRoutineTimeHHMM(existing.time) || null;
  const newTime = normalizeRoutineTimeHHMM(typeof rawEdit.time === 'string' ? rawEdit.time : null) || null;
  if (newTime !== oldTime && !(oldTime && !newTime)) {
    updates.time = newTime;
    diffs.push({
      field: 'time',
      label: 'Time',
      before: formatDiffVal(oldTime),
      after: formatDiffVal(newTime),
    });
  }

  // emb_mL
  const oldEbm = existing.emb_mL;
  const newEbm = toNullableCleanInt(rawEdit.emb_mL);
  if (newEbm !== oldEbm && oldEbm === null) {
    updates.emb_mL = newEbm;
    diffs.push({
      field: 'emb_mL',
      label: 'EBM (mL)',
      before: formatDiffVal(oldEbm, ' mL'),
      after: formatDiffVal(newEbm, ' mL'),
    });
  }

  // formula_mL
  const oldFormula = existing.formula_mL;
  const newFormula = toNullableCleanInt(rawEdit.formula_mL);
  if (newFormula !== oldFormula && oldFormula === null) {
    updates.formula_mL = newFormula;
    diffs.push({
      field: 'formula_mL',
      label: 'Formula (mL)',
      before: formatDiffVal(oldFormula, ' mL'),
      after: formatDiffVal(newFormula, ' mL'),
    });
  }

  // feed_duration_min
  const oldDur = existing.feed_duration_min;
  const newDur = toNullableCleanInt(rawEdit.feed_duration_min);
  if (newDur !== oldDur && oldDur === null) {
    updates.feed_duration_min = newDur;
    diffs.push({
      field: 'feed_duration_min',
      label: 'Duration',
      before: formatDiffVal(oldDur, ' min'),
      after: formatDiffVal(newDur, ' min'),
    });
  }

  // feeding_method
  const oldMethod = normalizeFeedingMethod(existing.feeding_method) || null;
  const newMethod =
    normalizeFeedingMethod(typeof rawEdit.feeding_method === 'string' ? rawEdit.feeding_method : null) ||
    null;
  if (newMethod !== oldMethod && !(oldMethod && !newMethod)) {
    updates.feeding_method = newMethod;
    diffs.push({
      field: 'feeding_method',
      label: 'Method',
      before: oldMethod ? formatFeedingMethodLabel(oldMethod) : '—',
      after: newMethod ? formatFeedingMethodLabel(newMethod) : '—',
    });
  }

  // diaper
  const oldDiaper = toNullableCleanText(existing.diaper);
  const newDiaper = toNullableCleanText(rawEdit.diaper);
  if (newDiaper !== oldDiaper && !(oldDiaper && !newDiaper)) {
    updates.diaper = newDiaper;
    diffs.push({
      field: 'diaper',
      label: 'Diaper',
      before: formatDiffVal(oldDiaper),
      after: formatDiffVal(newDiaper),
    });
  }

  // diaper load
  const oldLoad = existing['diaper load'];
  const rawLoad = rawEdit.diaper_load;
  const parsedLoad =
    rawLoad !== null && rawLoad !== undefined && rawLoad !== ''
      ? parseDiaperLoadCount(typeof rawLoad === 'number' ? rawLoad : String(rawLoad), 0)
      : null;
  const newLoad = parsedLoad && parsedLoad >= 1 ? parsedLoad : null;
  if (newLoad !== oldLoad && !(oldLoad !== null && newLoad === null)) {
    updates['diaper load'] = newLoad;
    diffs.push({
      field: 'diaper load',
      label: 'Diaper Load',
      before: oldLoad !== null ? formatDiaperLoad(oldLoad) : '—',
      after: newLoad !== null ? formatDiaperLoad(newLoad) : '—',
    });
  }

  // stool
  const oldStool = normalizeStoolValue(existing.stool) || toNullableCleanText(existing.stool);
  const rawStoolStr = toNullableCleanText(rawEdit.stool);
  const newStool = rawStoolStr ? normalizeStoolValue(rawStoolStr) || null : null;
  const oldStoolIsCode = STOOL_CODES.has(oldStool ?? '');
  if (newStool !== oldStool && !(oldStoolIsCode && !newStool)) {
    updates.stool = newStool;
    diffs.push({
      field: 'stool',
      label: 'Stool',
      before: formatDiffVal(oldStool),
      after: formatDiffVal(newStool),
    });
  }

  // name
  const oldName = toNullableCleanText(existing.name);
  const newName = toNullableCleanText(rawEdit.name);
  if (newName !== oldName && !(oldName && !newName)) {
    updates.name = newName;
    diffs.push({
      field: 'name',
      label: 'Caregiver',
      before: formatDiffVal(oldName),
      after: formatDiffVal(newName),
    });
  }

  // remark
  const oldRemark = toNullableCleanText(existing.remark);
  const newRemark = toNullableCleanText(rawEdit.remark);
  if (newRemark !== oldRemark) {
    updates.remark = newRemark;
    diffs.push({
      field: 'remark',
      label: 'Remark',
      before: formatDiffVal(oldRemark),
      after: formatDiffVal(newRemark),
    });
  }

  if (diffs.length === 0) return null;

  return {
    kind: 'routine',
    key: `routine-${id}`,
    id,
    date: getRoutineRecordDate(existing),
    time: oldTime || newTime || '',
    reason: toNullableCleanText(rawEdit.reason) || 'Standardized fields for consistency',
    selected: true,
    updates,
    diffs,
  };
}

function buildGrowthSuggestion(
  rawEdit: Record<string, unknown>,
  byId: Map<number, GrowthRecord>
): GrowthSuggestion | null {
  const id = Number(rawEdit.id);
  const existing = byId.get(id);
  if (!existing) return null;

  const updates: NewGrowthRecordInput = {};
  const diffs: FieldDiff[] = [];

  // time
  const oldTime = normalizeRoutineTimeHHMM(existing.time) || null;
  const newTime = normalizeRoutineTimeHHMM(typeof rawEdit.time === 'string' ? rawEdit.time : null) || null;
  if (newTime !== oldTime && !(oldTime && !newTime)) {
    updates.time = newTime;
    diffs.push({
      field: 'time',
      label: 'Time',
      before: formatDiffVal(oldTime),
      after: formatDiffVal(newTime),
    });
  }

  // daily_weight
  const oldWeight = existing.daily_weight;
  const newWeight = toNullableCleanFloat(rawEdit.daily_weight, 3);
  const weightChanged =
    (oldWeight === null) !== (newWeight === null) ||
    (oldWeight !== null && newWeight !== null && Math.abs(oldWeight - newWeight) >= 0.0005);
  if (weightChanged && !(oldWeight !== null && newWeight === null)) {
    updates.daily_weight = newWeight;
    diffs.push({
      field: 'daily_weight',
      label: 'Weight',
      before: formatDiffVal(oldWeight, ' kg'),
      after: formatDiffVal(newWeight, ' kg'),
    });
  }

  // daily_length
  const oldLength = existing.daily_length;
  const newLength = toNullableCleanFloat(rawEdit.daily_length, 1);
  const lengthChanged =
    (oldLength === null) !== (newLength === null) ||
    (oldLength !== null && newLength !== null && Math.abs(oldLength - newLength) >= 0.05);
  if (lengthChanged && !(oldLength !== null && newLength === null)) {
    updates.daily_length = newLength;
    diffs.push({
      field: 'daily_length',
      label: 'Length',
      before: formatDiffVal(oldLength, ' cm'),
      after: formatDiffVal(newLength, ' cm'),
    });
  }

  // temperature
  const oldTemp = existing.temperature;
  const newTemp = toNullableCleanFloat(rawEdit.temperature, 1);
  const tempChanged =
    (oldTemp === null) !== (newTemp === null) ||
    (oldTemp !== null && newTemp !== null && Math.abs(oldTemp - newTemp) >= 0.05);
  if (tempChanged && !(oldTemp !== null && newTemp === null)) {
    updates.temperature = newTemp;
    diffs.push({
      field: 'temperature',
      label: 'Temperature',
      before: formatDiffVal(oldTemp, '°C'),
      after: formatDiffVal(newTemp, '°C'),
    });
  }

  // name
  const oldName = toNullableCleanText(existing.name);
  const newName = toNullableCleanText(rawEdit.name);
  if (newName !== oldName && !(oldName && !newName)) {
    updates.name = newName;
    diffs.push({
      field: 'name',
      label: 'Caregiver',
      before: formatDiffVal(oldName),
      after: formatDiffVal(newName),
    });
  }

  // remark
  const oldRemark = toNullableCleanText(existing.remark);
  const newRemark = toNullableCleanText(rawEdit.remark);
  if (newRemark !== oldRemark) {
    updates.remark = newRemark;
    diffs.push({
      field: 'remark',
      label: 'Remark',
      before: formatDiffVal(oldRemark),
      after: formatDiffVal(newRemark),
    });
  }

  if (diffs.length === 0) return null;

  return {
    kind: 'growth',
    key: `growth-${id}`,
    id,
    date: getGrowthRecordDate(existing),
    time: oldTime || newTime || '',
    reason: toNullableCleanText(rawEdit.reason) || 'Standardized fields for consistency',
    selected: true,
    updates,
    diffs,
  };
}

export const OptimizeHistoryModal: React.FC<OptimizeHistoryModalProps> = ({
  isOpen,
  initialScope = 'both',
  routineRecords,
  growthRecords,
  onClose,
}) => {
  const { editRoutineRecord, editGrowthRecord, isEditUnlocked } = useApp();

  const [scope, setScope] = useState<OptimizeScope>(initialScope);
  const [rowLimit, setRowLimit] = useState<'60' | '120' | 'all'>('60');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<string | null>(null);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<OptimizationSuggestion[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [applySuccessMsg, setApplySuccessMsg] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [needsInput, setNeedsInput] = useState<NeedsInputItem[]>([]);
  const [planInfo, setPlanInfo] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [jobChoice, setJobChoice] = useState<SavedJobChoice>(readSavedJobChoice);

  useEffect(() => {
    writeSavedJobChoice(jobChoice);
  }, [jobChoice]);

  const customText = jobChoice.useCustom ? cleanCustomInstruction(jobChoice.custom) : '';
  const hasJob = jobChoice.presets.length > 0 || customText.length > 0;

  const togglePreset = (id: OptimizePresetId) =>
    setJobChoice((prev) => ({
      ...prev,
      presets: prev.presets.includes(id) ? prev.presets.filter((p) => p !== id) : [...prev.presets, id],
    }));

  useEffect(() => {
    if (!isOpen) return;
    setScope(initialScope);
    setHasAnalyzed(false);
    setSummary(null);
    setSuggestions([]);
    setNeedsInput([]);
    setErrorMsg(null);
    setApplySuccessMsg(null);
    setAnalysisProgress(null);
  }, [isOpen, initialScope]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isApplying && !isAuthModalOpen) {
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isAnalyzing, isApplying, isAuthModalOpen, onClose]);

  const targetRoutine = useMemo(() => {
    if (scope === 'growth') return [];
    if (rowLimit === 'all') return routineRecords;
    return routineRecords.slice(0, Number(rowLimit));
  }, [scope, rowLimit, routineRecords]);

  const targetGrowth = useMemo(() => {
    if (scope === 'routine') return [];
    if (rowLimit === 'all') return growthRecords;
    return growthRecords.slice(0, Number(rowLimit));
  }, [scope, rowLimit, growthRecords]);

  const selectedCount = useMemo(
    () => suggestions.filter((s) => s.selected).length,
    [suggestions]
  );

  const stopAnalysis = () => abortRef.current?.abort();
  const closeAndStop = () => {
    abortRef.current?.abort();
    onClose();
  };

  useEffect(() => () => abortRef.current?.abort(), []);

  /**
   * Two-step run on the server (`api/optimize-history.ts`): Gemini plans which rows need which
   * job, then works only on those, and each batch's result streams in as soon as it is ready.
   * Every streamed edit still goes through the safety net below before it is shown.
   */
  const runAnalysis = useCallback(async () => {
    if (targetRoutine.length === 0 && targetGrowth.length === 0) {
      setErrorMsg('No routine or growth records available in the selected scope.');
      return;
    }
    if (!hasJob) {
      setErrorMsg('Pick at least one job or write your own instruction.');
      return;
    }

    setIsAnalyzing(true);
    setHasAnalyzed(false);
    setErrorMsg(null);
    setApplySuccessMsg(null);
    setSummary(null);
    setPlanInfo(null);
    setSuggestions([]);
    setNeedsInput([]);

    const routineById = new Map(targetRoutine.map((r) => [r.id, r]));
    const growthById = new Map(targetGrowth.map((g) => [g.id, g]));

    const compactRoutine: OptimizeRow[] = targetRoutine.map((r) => ({
      id: r.id,
      date: getRoutineRecordDate(r),
      time: normalizeRoutineTimeHHMM(r.time) || null,
      emb_mL: r.emb_mL,
      formula_mL: r.formula_mL,
      feed_duration_min: r.feed_duration_min,
      feeding_method: r.feeding_method,
      diaper: r.diaper,
      diaper_load: r['diaper load'],
      stool: r.stool,
      name: r.name,
      remark: r.remark,
    }));
    const compactGrowth: OptimizeRow[] = targetGrowth.map((g) => ({
      id: g.id,
      date: getGrowthRecordDate(g),
      time: normalizeRoutineTimeHHMM(g.time) || null,
      daily_weight: g.daily_weight,
      daily_length: g.daily_length,
      temperature: g.temperature,
      name: g.name,
      remark: g.remark,
    }));

    // Every batch sees the caregiver spellings of the whole selection, not only its own rows.
    const caregiverCounts = countCaregiverNames([
      ...targetRoutine.map((r) => r.name),
      ...targetGrowth.map((g) => g.name),
    ]);

    const collected = new Map<string, OptimizationSuggestion>();
    const gaps = new Map<string, NeedsInputItem>();
    const summaries: string[] = [];
    let batchesDone = 0;
    let firstBatchError: string | null = null;
    let planned: number | null = null;

    const byNewest = (a: { date: string; time: string }, b: { date: string; time: string }) =>
      `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`);

    const addGap = (gap: Record<string, unknown>) => {
      const kind = gap.table === 'growth' ? 'growth' : gap.table === 'routine' ? 'routine' : null;
      const id = Number(gap.id);
      if (!kind) return;
      const routineRow = kind === 'routine' ? routineById.get(id) : undefined;
      const growthRow = kind === 'growth' ? growthById.get(id) : undefined;
      const row = routineRow ?? growthRow;
      if (!row) return;
      const fields = Array.isArray(gap.fields)
        ? Array.from(new Set(gap.fields.filter((f): f is string => typeof f === 'string' && f.trim() !== '')))
        : [];
      const key = `${kind}-${id}`;
      const prev = gaps.get(key);
      gaps.set(key, {
        key,
        kind,
        id,
        date: routineRow ? getRoutineRecordDate(routineRow) : getGrowthRecordDate(growthRow!),
        time: normalizeRoutineTimeHHMM(row.time) || '',
        fields: prev ? Array.from(new Set([...prev.fields, ...fields])) : fields,
        reason: toNullableCleanText(gap.reason) || prev?.reason || 'Some details are missing',
      });
    };

    const publish = () => {
      setSuggestions((prev) => {
        // Keep the parent's ticks on edits that were already shown.
        const ticked = new Map(prev.map((p) => [p.key, p.selected]));
        return Array.from(collected.values())
          .map((s) => (ticked.has(s.key) ? { ...s, selected: ticked.get(s.key)! } : s))
          .sort(byNewest);
      });
      setNeedsInput(Array.from(gaps.values()).sort(byNewest));
      setHasAnalyzed(true);
    };

    const controller = new AbortController();
    abortRef.current = controller;
    let plan: PlannedRow[] | undefined;

    try {
      for (let round = 0; round < APP_CONFIG.ai.optimizeHistory.maxRounds; round += 1) {
        setAnalysisProgress(round === 0 ? 'Step 1 of 2: Gemini is planning which records need work...' : 'Continuing with the rest...');

        // A follow-up round only carries the rows that are still waiting.
        const waiting = plan ? new Set(plan.map((p) => `${p.table}-${p.id}`)) : null;
        const response = await fetch(APP_CONFIG.ai.optimizeHistory.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await siteAuthHeaders()) },
          signal: controller.signal,
          body: JSON.stringify({
            presets: jobChoice.presets,
            custom: customText || undefined,
            routine: waiting ? compactRoutine.filter((r) => waiting.has(`routine-${r.id}`)) : compactRoutine,
            growth: waiting ? compactGrowth.filter((g) => waiting.has(`growth-${g.id}`)) : compactGrowth,
            caregiverCounts,
            plan,
          }),
        });
        if (!response.ok || !response.body) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || `Gemini request failed (${response.status}).`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let remaining: PlannedRow[] | null = null;
        let roundBatches = 0;

        for (;;) {
          const { value, done } = await reader.read();
          if (value) buffer += decoder.decode(value, { stream: true });
          if (done) buffer += '\n';
          const { events, rest } = splitNdjson(buffer);
          buffer = rest;
          let changed = false;
          for (const ev of events) {
            if (ev.type === 'status') {
              setAnalysisProgress(ev.message);
            } else if (ev.type === 'plan') {
              planned = ev.planned;
              setPlanInfo(
                ev.planned === 0
                  ? `Gemini checked ${ev.total} records and found nothing to do.`
                  : `Gemini picked ${ev.planned} of ${ev.total} records to work on, in ${ev.batches} batch${ev.batches === 1 ? '' : 'es'}.`
              );
              setAnalysisProgress(
                ev.batches > 0 ? `Step 2 of 2: working on ${ev.planned} records...` : 'Finishing...'
              );
            } else if (ev.type === 'batch') {
              roundBatches += 1;
              batchesDone += 1;
              if (ev.summary?.trim()) summaries.push(ev.summary.trim());
              for (const edit of ev.routineEdits) {
                const suggestion = buildRoutineSuggestion(edit, routineById);
                if (suggestion) collected.set(suggestion.key, suggestion);
              }
              for (const edit of ev.growthEdits) {
                const suggestion = buildGrowthSuggestion(edit, growthById);
                if (suggestion) collected.set(suggestion.key, suggestion);
              }
              for (const gap of ev.needsInput) addGap(gap);
              changed = true;
              setAnalysisProgress(`Step 2 of 2: ${batchesDone} batch${batchesDone === 1 ? '' : 'es'} done, results below...`);
            } else if (ev.type === 'batchError') {
              roundBatches += 1;
              firstBatchError ??= ev.message;
            } else if (ev.type === 'remaining') {
              remaining = ev.plan;
            } else if (ev.type === 'error') {
              throw new Error(ev.message);
            }
          }
          if (changed) publish();
          if (done) break;
        }

        if (!remaining || remaining.length === 0) break;
        if (roundBatches === 0) {
          firstBatchError ??= 'Gemini ran out of time before finishing. Run it again for the rest.';
          break;
        }
        plan = remaining;
      }

      const editCount = collected.size;
      const gapCount = gaps.size;
      setSummary(
        summaries.length === 1
          ? summaries[0]
          : editCount > 0 || gapCount > 0
            ? `Found ${editCount} record${editCount === 1 ? '' : 's'} to tidy and ${gapCount} with missing details.`
            : planned === 0
              ? 'All checked records already look complete and consistent.'
              : 'No changes needed in the records Gemini looked at.'
      );
      if (firstBatchError) {
        setErrorMsg(`Some records could not be checked: ${firstBatchError}`);
      }
      publish();
    } catch (err) {
      if (controller.signal.aborted) {
        setSummary('Stopped. Showing what Gemini found so far.');
        publish();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze records with Gemini.');
        if (collected.size > 0 || gaps.size > 0) publish();
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setIsAnalyzing(false);
      setAnalysisProgress(null);
    }
  }, [targetRoutine, targetGrowth, hasJob, jobChoice.presets, customText]);

  const applySelectedEdits = async () => {
    const toApply = suggestions.filter((s) => s.selected);
    if (toApply.length === 0) return;

    setIsApplying(true);
    setErrorMsg(null);
    setApplySuccessMsg(null);

    let updatedRoutine = 0;
    let updatedGrowth = 0;
    const failedKeys = new Set<string>();
    const errors: string[] = [];

    for (const item of toApply) {
      if (item.kind === 'routine') {
        const res = await editRoutineRecord(item.id, item.updates);
        if (res.error) {
          failedKeys.add(item.key);
          errors.push(`Routine #${item.id}: ${res.error}`);
        } else {
          updatedRoutine += 1;
        }
      } else {
        const res = await editGrowthRecord(item.id, item.updates);
        if (res.error) {
          failedKeys.add(item.key);
          errors.push(`Growth #${item.id}: ${res.error}`);
        } else {
          updatedGrowth += 1;
        }
      }
    }

    setSuggestions((prev) =>
      prev.filter((item) => !item.selected || failedKeys.has(item.key))
    );

    if (errors.length > 0) {
      setErrorMsg(errors.slice(0, 3).join(' | '));
    }

    const totalUpdated = updatedRoutine + updatedGrowth;
    if (totalUpdated > 0) {
      const parts: string[] = [];
      if (updatedRoutine > 0) parts.push(`${updatedRoutine} routine`);
      if (updatedGrowth > 0) parts.push(`${updatedGrowth} growth`);
      setApplySuccessMsg(`Updated ${parts.join(' and ')} record${totalUpdated === 1 ? '' : 's'} in Supabase.`);
    }

    setIsApplying(false);
  };

  // Duplicates and clean-ups are judged against the whole history, not only the recent months.
  const fullHistory = useHistoryNeed(isOpen ? 'all' : null);
  if (!isOpen) return null;
  if (!fullHistory.ready) return <FullHistoryLoading onClose={onClose} />;

  return (
    <>
      <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-3 sm:p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs" {...backdropClose(() => !isAnalyzing && !isApplying && closeAndStop())}>
        <div className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-3xl w-full shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col">
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Wand2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-stone-900 dark:text-white break-words">
                  Optimise History with Gemini
                </h3>
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  Moves notes into the right fields, fixes units and finds missing details.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeAndStop}
              disabled={isApplying}
              className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Controls */}
          <div className="px-5 sm:px-6 py-3.5 bg-stone-50/80 dark:bg-stone-800/40 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 bg-stone-200/70 dark:bg-stone-800 rounded-xl border border-stone-200/80 dark:border-stone-700">
                {(
                  [
                    { id: 'both', label: `All (${routineRecords.length + growthRecords.length})` },
                    { id: 'routine', label: `Routine (${routineRecords.length})` },
                    { id: 'growth', label: `Growth (${growthRecords.length})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isAnalyzing || isApplying}
                    onClick={() => setScope(opt.id)}
                    className={`px-2.5 py-1 text-[0.6875rem] font-semibold rounded-lg transition-colors cursor-pointer ${
                      scope === opt.id
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-2xs font-bold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                aria-label="Number of recent records to analyze"
                value={rowLimit}
                disabled={isAnalyzing || isApplying}
                onChange={(e) => setRowLimit(e.target.value as '60' | '120' | 'all')}
                className="px-2.5 py-1.5 text-[0.6875rem] font-semibold bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 rounded-xl focus:outline-hidden cursor-pointer"
              >
                <option value="60">Latest 60 per table</option>
                <option value="120">Latest 120 per table</option>
                <option value="all">All visible records</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => (isAnalyzing ? stopAnalysis() : void runAnalysis())}
              disabled={isApplying || (!isAnalyzing && (!hasJob || (targetRoutine.length === 0 && targetGrowth.length === 0)))}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                isAnalyzing
                  ? 'text-stone-700 dark:text-stone-200 bg-stone-200 hover:bg-stone-300 dark:bg-stone-700 dark:hover:bg-stone-600'
                  : 'text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-stone-950'
              }`}
            >
              {isAnalyzing ? (
                <Square className="w-3.5 h-3.5" />
              ) : hasAnalyzed ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isAnalyzing
                  ? 'Stop'
                  : hasAnalyzed
                    ? 'Re-run Audit'
                    : `Scan ${targetRoutine.length + targetGrowth.length} Records`}
              </span>
            </button>
          </div>

          {/* Body */}
          <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1">
            {/* Jobs: presets plus the parent's own instruction */}
            <div className="space-y-2 pb-4 border-b border-stone-100 dark:border-stone-800">
              <div className="text-[0.6875rem] font-bold text-stone-500 dark:text-stone-400">What should Gemini do?</div>
              <div className="flex flex-wrap gap-1.5">
                {OPTIMIZE_PRESETS.map((preset) => {
                  const on = jobChoice.presets.includes(preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={on}
                      title={preset.hint}
                      disabled={isAnalyzing || isApplying}
                      onClick={() => togglePreset(preset.id)}
                      className={`h-8 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                        on
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {on && <Check className="w-3.5 h-3.5 shrink-0" />}
                      {preset.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={jobChoice.useCustom}
                  disabled={isAnalyzing || isApplying}
                  onClick={() => setJobChoice((prev) => ({ ...prev, useCustom: !prev.useCustom }))}
                  className={`h-8 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                    jobChoice.useCustom
                      ? 'bg-violet-50 dark:bg-violet-950/50 border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-200'
                      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400'
                  }`}
                >
                  <PenLine className="w-3.5 h-3.5 shrink-0" />
                  Your own instruction
                </button>
              </div>
              {!hasJob && (
                <p className="text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400">
                  Pick at least one job or write your own instruction.
                </p>
              )}
              {jobChoice.useCustom && (
                <div className="space-y-1">
                  <textarea
                    aria-label="Your own instruction for Gemini"
                    value={jobChoice.custom}
                    maxLength={OPTIMIZE_CUSTOM_MAX_CHARS}
                    disabled={isAnalyzing || isApplying}
                    onChange={(e) => setJobChoice((prev) => ({ ...prev, custom: e.target.value }))}
                    rows={2}
                    placeholder='For example: "Only check feeds from the last week" or "Also list records with no caregiver"'
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 rounded-xl focus:outline-hidden focus:border-violet-400 resize-y"
                  />
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                    Wins over the jobs above. Gemini still never invents or overwrites a value, and you review every change.
                  </p>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {applySuccessMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{applySuccessMsg}</span>
              </div>
            )}

            {isAnalyzing && !hasAnalyzed && (
              <div className="py-12 text-center space-y-2.5">
                <Loader2 className="w-7 h-7 animate-spin text-emerald-600 dark:text-emerald-400 mx-auto" />
                <div className="text-xs font-bold text-stone-800 dark:text-stone-200">
                  {analysisProgress || 'Analyzing records with Gemini...'}
                </div>
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                  {planInfo || 'Gemini plans first, then works only on the records that need it. Results appear as they arrive.'}
                </p>
              </div>
            )}

            {isAnalyzing && hasAnalyzed && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="min-w-0">
                  <span className="font-bold">{analysisProgress || 'Working...'}</span>
                  {planInfo ? <span className="block text-[0.6875rem] opacity-80">{planInfo}</span> : null}
                </span>
              </div>
            )}

            {!isAnalyzing && !hasAnalyzed && (
              <div className="py-10 px-4 text-center space-y-3 border border-dashed border-stone-200 dark:border-stone-800 rounded-2xl">
                <Sparkles className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <div className="space-y-1 max-w-md mx-auto">
                  <h4 className="text-sm font-bold text-stone-900 dark:text-white">
                    Review before anything changes
                  </h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                    Gemini checks the selected records for the jobs you picked above. Nothing is saved until you tick and apply each change; missing details are only listed for you to fill in.
                  </p>
                </div>
              </div>
            )}

            {hasAnalyzed && (
              <>
                {!isAnalyzing && planInfo && (
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">{planInfo}</p>
                )}
                {summary && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/70 text-xs text-stone-700 dark:text-stone-300">
                    <span className="font-bold text-stone-900 dark:text-white">Gemini Summary: </span>
                    {summary}
                  </div>
                )}

                {needsInput.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
                      <ClipboardList className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Missing details to fill in ({needsInput.length})</span>
                    </div>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      Gemini could not find these values in the records. Open the record in Records to fill them in.
                    </p>
                    <div className="space-y-1.5">
                      {needsInput.map((gap) => (
                        <div
                          key={gap.key}
                          className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 px-3.5 py-2.5 space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
                            {gap.kind === 'routine' ? (
                              <Droplets className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <Scale className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            )}
                            <span>
                              {gap.kind === 'routine' ? 'Routine' : 'Growth'} #{gap.id}
                            </span>
                            <span className="font-mono text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                              · {gap.date}
                              {gap.time ? ` ${gap.time}` : ''}
                            </span>
                          </div>
                          <p className="text-[0.6875rem] text-stone-600 dark:text-stone-300">{gap.reason}</p>
                          {gap.fields.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {gap.fields.map((f) => (
                                <span
                                  key={f}
                                  className="px-2 py-0.5 rounded-lg bg-white dark:bg-stone-900 border border-amber-200 dark:border-amber-900/70 text-[0.6875rem] font-semibold text-amber-800 dark:text-amber-300"
                                >
                                  {needsInputFieldLabel(f)}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {suggestions.length === 0 && (needsInput.length > 0 || isAnalyzing) ? null : suggestions.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                    <div className="text-xs font-bold text-stone-800 dark:text-stone-200">
                      No edits needed
                    </div>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      Your scanned records are already clean and consistent.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-stone-800 dark:text-stone-200">
                        Suggested Edits ({selectedCount} of {suggestions.length} selected)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSuggestions((prev) => prev.map((s) => ({ ...s, selected: true })))
                          }
                          className="text-[0.6875rem] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Select All
                        </button>
                        <span className="text-stone-300 dark:text-stone-700">·</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSuggestions((prev) => prev.map((s) => ({ ...s, selected: false })))
                          }
                          className="text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400 hover:underline cursor-pointer"
                        >
                          Deselect All
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {suggestions.map((item) => (
                        <label
                          key={item.key}
                          className={`block rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                            item.selected
                              ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/80'
                              : 'bg-stone-50/70 dark:bg-stone-800/30 border-stone-200/70 dark:border-stone-800 opacity-70'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) =>
                                setSuggestions((prev) =>
                                  prev.map((s) =>
                                    s.key === item.key ? { ...s, selected: e.target.checked } : s
                                  )
                                )
                              }
                              className="mt-0.5 accent-emerald-600 cursor-pointer"
                            />
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-white">
                                  {item.kind === 'routine' ? (
                                    <Droplets className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  ) : (
                                    <Scale className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  )}
                                  <span>
                                    {item.kind === 'routine' ? 'Routine' : 'Growth'} #{item.id}
                                  </span>
                                  <span className="font-mono text-[0.6875rem] font-semibold text-stone-500 dark:text-stone-400">
                                    · {item.date}
                                    {item.time ? ` ${item.time}` : ''}
                                  </span>
                                </div>
                              </div>

                              <p className="text-[0.6875rem] text-stone-600 dark:text-stone-300">
                                {item.reason}
                              </p>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                                {item.diffs.map((diff) => (
                                  <div
                                    key={diff.field}
                                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-700/70 text-[0.6875rem] flex items-center gap-1.5 min-w-0"
                                  >
                                    <span className="font-semibold text-stone-500 dark:text-stone-400 shrink-0">
                                      {diff.label}:
                                    </span>
                                    <span className="text-stone-500 dark:text-stone-400 line-through break-words">
                                      {diff.before}
                                    </span>
                                    <ArrowRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <span className="font-bold text-emerald-800 dark:text-emerald-300 break-words">
                                      {diff.after}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0 bg-stone-50/50 dark:bg-stone-900">
            <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
              Edits save directly to Supabase after confirmation.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeAndStop}
                disabled={isApplying}
                className="px-3.5 py-2 text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Close
              </button>
              {suggestions.length > 0 && (
                <button
                  type="button"
                  disabled={selectedCount === 0 || isApplying || isAnalyzing}
                  onClick={() => {
                    if (isEditUnlocked) {
                      void applySelectedEdits();
                    } else {
                      setIsAuthModalOpen(true);
                    }
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isApplying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isApplying
                      ? 'Applying...'
                      : `Apply Selected (${selectedCount})`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <EditAuthModal
        isOpen={isAuthModalOpen}
        title="Confirm Optimisations"
        description={`Check the box below to apply ${selectedCount} suggested edit${selectedCount === 1 ? '' : 's'} to Supabase.`}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthenticated={() => {
          setIsAuthModalOpen(false);
          void applySelectedEdits();
        }}
      />
    </>
  );
};
