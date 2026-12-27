import { normalizeSongLabels } from '../lib/songLabels';
import React from 'react';
import {
  ChildProfile,
  GrowthRecord,
  NewGrowthRecordInput,
  RoutineRecord,
  NewRoutineRecordInput,
  NoteRecord,
  NewNoteRecordInput,
  SongRecord,
  NewSongRecordInput,
  SongSaveResult,
  SongPlayerSettings,
  AlarmPreferences,
  AlarmRecord,
  NewAlarmRecordInput,
  MilkFormulaTableRecord,
  NewMilkFormulaTableRecordInput,
  GrowthFormulaConfig,
} from '../types';
import { APP_CONFIG, type MilkFormulaConfig, type ScoopPrepRow } from '../appConfig';
import {
  insertGrowthRecord,
  insertGrowthRecordsBulk,
  updateGrowthRecord,
  deleteGrowthRecord,
  insertRoutineRecord,
  insertRoutineRecordsBulk,
  updateRoutineRecord,
  deleteRoutineRecord,
  insertNoteRecord,
  updateNoteRecord,
  deleteNoteRecord,
  insertSongRecord,
  updateSongRecord,
  deleteSongRecord,
  insertAlarmRecord,
  updateAlarmRecord,
  deleteAlarmRecord,
  deleteAlarmRecordsByIds,
  insertMilkFormulaRecord,
  insertMilkFormulaRecordsBulk,
  updateMilkFormulaRecord,
  deleteMilkFormulaRecordsByIds,
  upsertAppConfigAlarmSettingsRecord,
  upsertAppConfigGrowthFormulaRecord,
} from '../lib/careTablesStorage';
import { buildFeedSizeNote } from '../utils/feedSizeLimits';
import {
  DEFAULT_GROWTH_FORMULA_CONFIG,
  sanitizeGrowthFormulaConfig,
} from '../utils/growthSmoothing';
import { parseSongUrl } from '../utils/songUrlParser';
import {
  isAlarmEligibleForAutoCleanup,
  sanitizeAlarmPreferences,
} from '../utils/alarmTrigger';
import {
  upsertEntry,
  getProfileNumericId,
  toSettingRow,
} from '../lib/entriesStorage';

export interface UseCareTableActionsInput {
  activeAlarms: AlarmRecord[];
  activeGrowthFormulaConfig: GrowthFormulaConfig;
  activeProfile: ChildProfile;
  activeSongs: SongRecord[];
  alarmPreferences: AlarmPreferences;
  latestAlarmSettingsRow: MilkFormulaTableRecord | null;
  latestAnyGrowthConfigRow: MilkFormulaTableRecord | null;
  latestDedicatedGrowthConfigRow: MilkFormulaTableRecord | null;
  latestFormulaConfigRow: MilkFormulaTableRecord | null;
  profileFormulaConfigRows: MilkFormulaTableRecord[];
  profileScoopPrepRecords: MilkFormulaTableRecord[];
  refreshCareTables: () => Promise<void>;
  setAlarmRecords: React.Dispatch<React.SetStateAction<AlarmRecord[]>>;
  setAppConfigAlarmColumnsMissing: React.Dispatch<React.SetStateAction<boolean>>;
  setGrowthRecords: React.Dispatch<React.SetStateAction<GrowthRecord[]>>;
  setIsSongPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setLocalAlarmPreferences: React.Dispatch<React.SetStateAction<AlarmPreferences>>;
  setMilkFormulaRecords: React.Dispatch<React.SetStateAction<MilkFormulaTableRecord[]>>;
  setNoteRecords: React.Dispatch<React.SetStateAction<NoteRecord[]>>;
  setRoutineRecords: React.Dispatch<React.SetStateAction<RoutineRecord[]>>;
  setSongRecords: React.Dispatch<React.SetStateAction<SongRecord[]>>;
  songPlayerSettings: SongPlayerSettings;
  updateSongPlayerSettings: (updates: Partial<SongPlayerSettings>) => void;
}

/** Add, edit and delete actions for the care tables (growth, routine, notes, songs, alarms, milk formula). Moved out of AppProvider with the code unchanged; AppProvider calls this hook at the same place. */
export function useCareTableActions({
  activeAlarms,
  activeGrowthFormulaConfig,
  activeProfile,
  activeSongs,
  alarmPreferences,
  latestAlarmSettingsRow,
  latestAnyGrowthConfigRow,
  latestDedicatedGrowthConfigRow,
  latestFormulaConfigRow,
  profileFormulaConfigRows,
  profileScoopPrepRecords,
  refreshCareTables,
  setAlarmRecords,
  setAppConfigAlarmColumnsMissing,
  setGrowthRecords,
  setIsSongPlaying,
  setLocalAlarmPreferences,
  setMilkFormulaRecords,
  setNoteRecords,
  setRoutineRecords,
  setSongRecords,
  songPlayerSettings,
  updateSongPlayerSettings,
}: UseCareTableActionsInput) {
  const addGrowthRecord = async (
    input: NewGrowthRecordInput
  ): Promise<{ record: GrowthRecord | null; error?: string }> => {
    const resolvedInput: NewGrowthRecordInput = {
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    };
    const result = await insertGrowthRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setGrowthRecords((prev) => {
        const exists = prev.some((r) => r.id === created.id);
        const next = exists ? prev.map((r) => (r.id === created.id ? created : r)) : [created, ...prev];
        return next.sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
    }
    return result;
  };

  const addGrowthRecordsBulk = async (
    inputs: NewGrowthRecordInput[]
  ): Promise<{ records: GrowthRecord[]; error?: string }> => {
    const resolvedInputs: NewGrowthRecordInput[] = inputs.map((input) => ({
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    }));
    const result = await insertGrowthRecordsBulk(resolvedInputs);
    if (result.records.length > 0) {
      setGrowthRecords((prev) => {
        const byId = new Map<number, GrowthRecord>();
        for (const r of prev) byId.set(r.id, r);
        for (const r of result.records) byId.set(r.id, r);
        return Array.from(byId.values()).sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
      void refreshCareTables();
    }
    return result;
  };

  const editGrowthRecord = async (
    id: number,
    updates: NewGrowthRecordInput
  ): Promise<{ record: GrowthRecord | null; error?: string }> => {
    const result = await updateGrowthRecord(id, updates);
    const sortGrowth = (list: GrowthRecord[]) =>
      [...list].sort((a, b) => {
        const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
        const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
        return bKey.localeCompare(aKey);
      });

    if (result.record) {
      const updated = result.record;
      setGrowthRecords((prev) => sortGrowth(prev.map((r) => (r.id === id ? updated : r))));
    } else if (!result.error) {
      setGrowthRecords((prev) =>
        sortGrowth(
          prev.map((r) =>
            r.id === id
              ? {
                  ...r,
                  profile_id: 'profile_id' in updates ? (updates.profile_id ?? null) : r.profile_id,
                  date: 'date' in updates ? (updates.date ?? null) : r.date,
                  time: 'time' in updates ? (updates.time ?? null) : r.time,
                  daily_weight: 'daily_weight' in updates ? (updates.daily_weight ?? null) : r.daily_weight,
                  raw_weight: 'raw_weight' in updates ? (updates.raw_weight ?? null) : r.raw_weight,
                  clothes_weight: 'clothes_weight' in updates ? (updates.clothes_weight ?? null) : r.clothes_weight,
                  daily_length: 'daily_length' in updates ? (updates.daily_length ?? null) : r.daily_length,
                  temperature: 'temperature' in updates ? (updates.temperature ?? null) : r.temperature,
                  remark: 'remark' in updates ? (updates.remark ?? null) : r.remark,
                  name: 'name' in updates ? (updates.name ?? null) : r.name,
                }
              : r
          )
        )
      );
    }
    return result;
  };

  const removeGrowthRecord = async (id: number): Promise<{ error?: string }> => {
    setGrowthRecords((prev) => prev.filter((r) => r.id !== id));
    return deleteGrowthRecord(id);
  };

  const addRoutineRecord = async (
    input: NewRoutineRecordInput
  ): Promise<{ record: RoutineRecord | null; error?: string }> => {
    const resolvedInput: NewRoutineRecordInput = {
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    };
    const result = await insertRoutineRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setRoutineRecords((prev) => {
        const exists = prev.some((r) => r.id === created.id);
        const next = exists ? prev.map((r) => (r.id === created.id ? created : r)) : [created, ...prev];
        return next.sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
    }
    return result;
  };

  const addRoutineRecordsBulk = async (
    inputs: NewRoutineRecordInput[]
  ): Promise<{ records: RoutineRecord[]; error?: string }> => {
    const resolvedInputs: NewRoutineRecordInput[] = inputs.map((input) => ({
      ...input,
      profile_id: input.profile_id !== undefined ? input.profile_id : activeProfile?.id || null,
    }));
    const result = await insertRoutineRecordsBulk(resolvedInputs);
    if (result.records.length > 0) {
      setRoutineRecords((prev) => {
        const byId = new Map<number, RoutineRecord>();
        for (const r of prev) byId.set(r.id, r);
        for (const r of result.records) byId.set(r.id, r);
        return Array.from(byId.values()).sort((a, b) => {
          const aKey = `${a.date ?? a.created_at.slice(0, 10)}T${a.time ?? a.created_at.slice(11, 19)}`;
          const bKey = `${b.date ?? b.created_at.slice(0, 10)}T${b.time ?? b.created_at.slice(11, 19)}`;
          return bKey.localeCompare(aKey);
        });
      });
      void refreshCareTables();
    }
    return result;
  };

  const editRoutineRecord = async (
    id: number,
    updates: NewRoutineRecordInput
  ): Promise<{ record: RoutineRecord | null; error?: string }> => {
    const result = await updateRoutineRecord(id, updates);
    if (result.record) {
      const updated = result.record;
      setRoutineRecords((prev) => prev.map((r) => (r.id === id ? updated : r)));
    } else if (!result.error) {
      setRoutineRecords((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                profile_id: 'profile_id' in updates ? (updates.profile_id ?? null) : r.profile_id,
                date: 'date' in updates ? (updates.date ?? null) : r.date,
                time: 'time' in updates ? (updates.time ?? null) : r.time,
                emb_mL: 'emb_mL' in updates ? (updates.emb_mL ?? null) : r.emb_mL,
                formula_mL:
                  'formula_mL' in updates ? (updates.formula_mL ?? null) : r.formula_mL,
                diaper: 'diaper' in updates ? (updates.diaper ?? null) : r.diaper,
                'diaper load':
                  'diaper load' in updates ? (updates['diaper load'] ?? null) : r['diaper load'],
                stool: 'stool' in updates ? (updates.stool ?? null) : r.stool,
                stool_texture: 'stool_texture' in updates ? (updates.stool_texture ?? null) : r.stool_texture,
                name: 'name' in updates ? (updates.name ?? null) : r.name,
                remark: 'remark' in updates ? (updates.remark ?? null) : r.remark,
                feed_duration_min:
                  'feed_duration_min' in updates
                    ? (updates.feed_duration_min ?? null)
                    : r.feed_duration_min,
                feeding_method:
                  'feeding_method' in updates
                    ? (updates.feeding_method ?? null)
                    : r.feeding_method,
              }
            : r
        )
      );
    }
    return result;
  };

  const removeRoutineRecord = async (id: number): Promise<{ error?: string }> => {
    setRoutineRecords((prev) => prev.filter((r) => r.id !== id));
    return deleteRoutineRecord(id);
  };

  const addNoteRecord = async (
    input: NewNoteRecordInput
  ): Promise<{ record: NoteRecord | null; error?: string }> => {
    const resolvedInput: NewNoteRecordInput = {
      ...input,
      profile_id:
        input.profile_id !== undefined
          ? input.profile_id
          : activeProfile
            ? getProfileNumericId(activeProfile.id)
            : null,
    };
    const result = await insertNoteRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setNoteRecords((prev) => {
        const exists = prev.some((n) => n.id === created.id);
        const next = exists ? prev.map((n) => (n.id === created.id ? created : n)) : [created, ...prev];
        return next.sort((a, b) => b.created_at.localeCompare(a.created_at));
      });
    }
    return result;
  };

  const editNoteRecord = async (
    id: number,
    updates: NewNoteRecordInput
  ): Promise<{ record: NoteRecord | null; error?: string }> => {
    const result = await updateNoteRecord(id, updates);
    if (result.record) {
      const updated = result.record;
      setNoteRecords((prev) => prev.map((n) => (n.id === id ? updated : n)));
    } else if (!result.error) {
      setNoteRecords((prev) =>
        prev.map((n) =>
          n.id === id
              ? {
                  ...n,
                  name: 'name' in updates ? (updates.name ?? null) : n.name,
                  notes: 'notes' in updates ? (updates.notes ?? null) : n.notes,
                  remark: 'remark' in updates ? (updates.remark ?? null) : n.remark,
                  profile_id: 'profile_id' in updates ? (updates.profile_id ?? null) : n.profile_id,
                }
            : n
        )
      );
    }
    return result;
  };

  const removeNoteRecord = async (id: number): Promise<{ error?: string }> => {
    setNoteRecords((prev) => prev.filter((n) => n.id !== id));
    return deleteNoteRecord(id);
  };

  const addSongRecord = async (
    input: NewSongRecordInput
  ): Promise<SongSaveResult> => {
    if (activeSongs.length >= APP_CONFIG.songs.maxSongs) {
      return {
        record: null,
        error: `You can store up to ${APP_CONFIG.songs.maxSongs} songs. Remove a song before adding another.`,
      };
    }
    const cleanName = (input.songName ?? '').trim();
    if (!cleanName) {
      return { record: null, error: 'Please enter a song name.' };
    }
    const parsedUrl = parseSongUrl(input.songURL);
    if (!parsedUrl.isValid) {
      return { record: null, error: parsedUrl.error || 'Please enter a valid song URL.' };
    }

    const resolvedVolume =
      input.volume !== undefined && input.volume !== null && Number.isFinite(Number(input.volume))
        ? Math.max(0, Math.min(100, Math.round(Number(input.volume))))
        : APP_CONFIG.songs.defaultPlayerSettings.volume;

    const resolvedInput: NewSongRecordInput = {
      ...input,
      songName: cleanName,
      songURL: parsedUrl.normalizedUrl,
      name: (input.name ?? '').trim() || APP_CONFIG.songs.defaultLoggedBy,
      volume: resolvedVolume,
      profile_id:
        input.profile_id !== undefined
          ? input.profile_id
          : activeProfile
            ? getProfileNumericId(activeProfile.id)
            : null,
    };

    const result = await insertSongRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setSongRecords((prev) => {
        const exists = prev.some((s) => s.id === created.id);
        const next = exists
          ? prev.map((s) => (s.id === created.id ? created : s))
          : [...prev, created];
        return next.sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
      if (songPlayerSettings.selectedSongId === null) {
        updateSongPlayerSettings({
          selectedSongId: created.id,
          ...(created.volume !== null && created.volume !== undefined
            ? { volume: created.volume }
            : {}),
        });
      }
    }
    return result;
  };

  const editSongRecord = async (
    id: number,
    updates: NewSongRecordInput
  ): Promise<SongSaveResult> => {
    const resolvedUpdates: NewSongRecordInput = { ...updates };
    if ('songName' in updates) {
      const cleanName = (updates.songName ?? '').trim();
      if (!cleanName) return { record: null, error: 'Song name cannot be empty.' };
      resolvedUpdates.songName = cleanName;
    }
    if ('songURL' in updates) {
      const parsedUrl = parseSongUrl(updates.songURL);
      if (!parsedUrl.isValid) {
        return { record: null, error: parsedUrl.error || 'Please enter a valid song URL.' };
      }
      resolvedUpdates.songURL = parsedUrl.normalizedUrl;
    }
    if ('volume' in updates) {
      resolvedUpdates.volume =
        updates.volume !== null && updates.volume !== undefined && Number.isFinite(Number(updates.volume))
          ? Math.max(0, Math.min(100, Math.round(Number(updates.volume))))
          : APP_CONFIG.songs.defaultPlayerSettings.volume;
    }

    const result = await updateSongRecord(id, resolvedUpdates);
    if (result.record) {
      const updated = result.record;
      setSongRecords((prev) => prev.map((s) => (s.id === id ? updated : s)));
    } else if (!result.error) {
      setSongRecords((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                name: 'name' in resolvedUpdates ? (resolvedUpdates.name ?? null) : s.name,
                songName:
                  'songName' in resolvedUpdates ? (resolvedUpdates.songName ?? null) : s.songName,
                songURL:
                  'songURL' in resolvedUpdates ? (resolvedUpdates.songURL ?? null) : s.songURL,
                remark:
                  'remark' in resolvedUpdates ? (resolvedUpdates.remark ?? null) : s.remark,
                volume:
                  'volume' in resolvedUpdates ? (resolvedUpdates.volume ?? null) : s.volume,
                labels:
                  'labels' in resolvedUpdates && !result.warning
                    ? normalizeSongLabels(resolvedUpdates.labels)
                    : s.labels,
              }
            : s
        )
      );
    }
    return result;
  };

  const removeSongRecord = async (id: number): Promise<{ error?: string }> => {
    setSongRecords((prev) => prev.filter((s) => s.id !== id));
    if (songPlayerSettings.selectedSongId === id) {
      setIsSongPlaying(false);
      updateSongPlayerSettings({ selectedSongId: null });
    }
    return deleteSongRecord(id);
  };

  const addAlarmRecord = async (
    input: NewAlarmRecordInput
  ): Promise<{ record: AlarmRecord | null; error?: string }> => {
    const cleanTime = (input.alarm_time ?? '').trim();
    if (!cleanTime) {
      return { record: null, error: 'Please select an alarm time.' };
    }
    const cleanLabel = (input.alarm_label ?? '').trim();
    if (!cleanLabel) {
      return { record: null, error: 'Please enter an alarm label.' };
    }

    const resolvedInput: NewAlarmRecordInput = {
      ...input,
      alarm_time: cleanTime,
      alarm_label: cleanLabel,
      alarm_sound: (input.alarm_sound ?? '').trim() || alarmPreferences.defaultSound,
      alarmVolume:
        input.alarmVolume !== undefined && input.alarmVolume !== null && Number.isFinite(Number(input.alarmVolume))
          ? Math.max(0, Math.min(100, Math.round(Number(input.alarmVolume))))
          : (alarmPreferences.defaultVolumePct ?? APP_CONFIG.alarms.defaultVolume),
      status: (input.status ?? '').trim() || APP_CONFIG.alarms.defaultStatus,
      alarm_date: input.alarm_date !== undefined ? input.alarm_date : null,
      repeat_rule: (input.repeat_rule ?? '').trim() || APP_CONFIG.alarms.defaultRepeatRule,
      category: (input.category ?? '').trim() || APP_CONFIG.alarms.defaultCategory,
      snooze_minutes:
        input.snooze_minutes !== undefined && input.snooze_minutes !== null
          ? input.snooze_minutes
          : alarmPreferences.defaultSnoozeMinutes,
      last_triggered_at: input.last_triggered_at !== undefined ? input.last_triggered_at : null,
      name: (input.name ?? '').trim() || APP_CONFIG.alarms.defaultLoggedBy,
      profile_id:
        input.profile_id !== undefined
          ? input.profile_id
          : activeProfile
            ? getProfileNumericId(activeProfile.id)
            : null,
    };

    const result = await insertAlarmRecord(resolvedInput);
    if (result.record) {
      const created = result.record;
      setAlarmRecords((prev) => {
        const exists = prev.some((a) => a.id === created.id);
        const next = exists
          ? prev.map((a) => (a.id === created.id ? created : a))
          : [...prev, created];
        return next.sort((a, b) =>
          `${a.alarm_date ?? '9999-99-99'}T${a.alarm_time ?? '99:99'}`.localeCompare(
            `${b.alarm_date ?? '9999-99-99'}T${b.alarm_time ?? '99:99'}`
          )
        );
      });
    }
    return result;
  };

  const editAlarmRecord = async (
    id: number,
    updates: NewAlarmRecordInput
  ): Promise<{ record: AlarmRecord | null; error?: string }> => {
    const resolvedUpdates: NewAlarmRecordInput = { ...updates };
    if ('alarm_label' in updates) {
      const cleanLabel = (updates.alarm_label ?? '').trim();
      if (!cleanLabel) return { record: null, error: 'Alarm label cannot be empty.' };
      resolvedUpdates.alarm_label = cleanLabel;
    }

    const result = await updateAlarmRecord(id, resolvedUpdates);
    if (result.record) {
      const updated = result.record;
      setAlarmRecords((prev) =>
        prev
          .map((a) => (a.id === id ? updated : a))
          .sort((a, b) =>
            `${a.alarm_date ?? '9999-99-99'}T${a.alarm_time ?? '99:99'}`.localeCompare(
              `${b.alarm_date ?? '9999-99-99'}T${b.alarm_time ?? '99:99'}`
            )
          )
      );
    } else if (!result.error) {
      setAlarmRecords((prev) =>
        prev
          .map((a) =>
            a.id === id
              ? {
                  ...a,
                  name: 'name' in resolvedUpdates ? (resolvedUpdates.name ?? null) : a.name,
                  remark: 'remark' in resolvedUpdates ? (resolvedUpdates.remark ?? null) : a.remark,
                  alarm_time:
                    'alarm_time' in resolvedUpdates
                      ? (resolvedUpdates.alarm_time?.slice(0, 5) ?? null)
                      : a.alarm_time,
                  alarm_label:
                    'alarm_label' in resolvedUpdates
                      ? (resolvedUpdates.alarm_label ?? null)
                      : a.alarm_label,
                  alarm_sound:
                    'alarm_sound' in resolvedUpdates
                      ? (resolvedUpdates.alarm_sound ?? null)
                      : a.alarm_sound,
                  alarmVolume:
                    'alarmVolume' in resolvedUpdates
                      ? (resolvedUpdates.alarmVolume ?? null)
                      : a.alarmVolume,
                  status: 'status' in resolvedUpdates ? (resolvedUpdates.status ?? null) : a.status,
                  alarm_date:
                    'alarm_date' in resolvedUpdates
                      ? (resolvedUpdates.alarm_date ?? null)
                      : a.alarm_date,
                  repeat_rule:
                    'repeat_rule' in resolvedUpdates
                      ? (resolvedUpdates.repeat_rule ?? null)
                      : a.repeat_rule,
                  category:
                    'category' in resolvedUpdates ? (resolvedUpdates.category ?? null) : a.category,
                  snooze_minutes:
                    'snooze_minutes' in resolvedUpdates
                      ? (resolvedUpdates.snooze_minutes ?? null)
                      : a.snooze_minutes,
                  last_triggered_at:
                    'last_triggered_at' in resolvedUpdates
                      ? (resolvedUpdates.last_triggered_at ?? null)
                      : a.last_triggered_at,
                }
              : a
          )
          .sort((a, b) =>
            `${a.alarm_date ?? '9999-99-99'}T${a.alarm_time ?? '99:99'}`.localeCompare(
              `${b.alarm_date ?? '9999-99-99'}T${b.alarm_time ?? '99:99'}`
            )
          )
      );
    }
    return result;
  };

  const removeAlarmRecord = async (id: number): Promise<{ error?: string }> => {
    setAlarmRecords((prev) => prev.filter((a) => a.id !== id));
    return deleteAlarmRecord(id);
  };

  const cleanupExpiredAlarms = async (): Promise<{ removedCount: number; error?: string }> => {
    const nowMs = Date.now();
    const expiredIds = activeAlarms
      .filter((a) => isAlarmEligibleForAutoCleanup(a, alarmPreferences, nowMs))
      .map((a) => a.id);

    if (expiredIds.length === 0) return { removedCount: 0 };

    const idSet = new Set(expiredIds);
    setAlarmRecords((prev) => prev.filter((a) => !idSet.has(a.id)));
    const res = await deleteAlarmRecordsByIds(expiredIds);
    return { removedCount: expiredIds.length, error: res.error };
  };

  const saveAlarmPreferences = async (
    updates: Partial<AlarmPreferences>,
    loggedBy?: string
  ): Promise<{ savedToAppConfig: boolean; columnsMissing?: boolean; error?: string }> => {
    const next = sanitizeAlarmPreferences({ ...alarmPreferences, ...updates });
    setLocalAlarmPreferences(next);
    void upsertEntry(toSettingRow('alarm_preferences', next, activeProfile?.name, loggedBy));

    const res = await upsertAppConfigAlarmSettingsRecord(latestAlarmSettingsRow?.id ?? null, {
      name: (loggedBy ?? '').trim() || APP_CONFIG.alarms.defaultLoggedBy,
      profile_id: activeProfile ? getProfileNumericId(activeProfile.id) : null,
      remark: 'alarm_settings',
      default_alarm_sound: next.defaultSound,
      default_alarm_volume: next.defaultVolumePct,
      default_snooze_minutes: next.defaultSnoozeMinutes,
      quiet_hours_enabled: next.quietHoursEnabled,
      quiet_hours_start: next.quietHoursStart,
      quiet_hours_end: next.quietHoursEnd,
      quiet_hours_mode: next.quietHoursMode,
      auto_cleanup_enabled: next.autoCleanupEnabled,
      auto_cleanup_hours: next.autoCleanupHours,
    });

    if (res.columnsMissing) {
      setAppConfigAlarmColumnsMissing(true);
      return { savedToAppConfig: false, columnsMissing: true };
    }
    if (res.error) {
      return { savedToAppConfig: false, error: res.error };
    }
    if (res.record) {
      setAppConfigAlarmColumnsMissing(false);
      const saved = res.record;
      setMilkFormulaRecords((prev) => {
        const exists = prev.some((r) => r.id === saved.id);
        return exists
          ? prev.map((r) => (r.id === saved.id ? saved : r))
          : [...prev, saved];
      });
    }
    return { savedToAppConfig: true };
  };

  const resetAlarmPreferences = async (): Promise<{ error?: string }> => {
    const res = await saveAlarmPreferences(APP_CONFIG.alarms.defaultPreferences);
    return res.error ? { error: res.error } : {};
  };

  const saveMilkFormulaConfig = async (
    config: MilkFormulaConfig,
    loggedBy?: string
  ): Promise<{ error?: string; roundedForInt2?: boolean }> => {
    const cleanMin =
      Number.isFinite(config.minMlPerKg) && config.minMlPerKg > 0
        ? config.minMlPerKg
        : APP_CONFIG.feeding.defaultMilkFormula.minMlPerKg;
    const cleanMax =
      Number.isFinite(config.maxMlPerKg) && config.maxMlPerKg > 0
        ? config.maxMlPerKg
        : APP_CONFIG.feeding.defaultMilkFormula.maxMlPerKg;
    const cleanFeeds =
      Number.isFinite(config.feedsPerDay) && config.feedsPerDay > 0
        ? Math.min(24, config.feedsPerDay)
        : APP_CONFIG.feeding.defaultMilkFormula.feedsPerDay;
    const cleanTargetPct = Number.isFinite(config.targetRangePct)
      ? Math.min(100, Math.max(0, config.targetRangePct))
      : APP_CONFIG.feeding.defaultMilkFormula.targetRangePct;

    const payload: NewMilkFormulaTableRecordInput = {
      name: (loggedBy ?? '').trim() || APP_CONFIG.breastfeeding.defaultLoggedBy,
      profile_id: activeProfile ? getProfileNumericId(activeProfile.id) : null,
      remark: 'milk_formula_config',
      minMlPerKg: cleanMin,
      maxMlPerKg: cleanMax,
      feedsPerDay: cleanFeeds,
      targetRangePct: cleanTargetPct,
      waterMl: null,
      scoops: null,
      powderG: null,
      resultantMl: null,
      prepNote: buildFeedSizeNote(config),
      caloriesKcal: null,
    };

    if (latestFormulaConfigRow) {
      const result = await updateMilkFormulaRecord(latestFormulaConfigRow.id, payload);
      if (result.error) {
        return { error: result.error };
      }
      if (result.record) {
        const saved = result.record;
        setMilkFormulaRecords((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
      }
      return { roundedForInt2: result.roundedForInt2 };
    }

    const result = await insertMilkFormulaRecord(payload);
    if (result.error || !result.record) {
      return { error: result.error || 'Unable to save milk formula config.' };
    }
    const created = result.record;
    setMilkFormulaRecords((prev) => {
      const exists = prev.some((r) => r.id === created.id);
      const next = exists
        ? prev.map((r) => (r.id === created.id ? created : r))
        : [...prev, created];
      return next.sort((a, b) => a.created_at.localeCompare(b.created_at));
    });
    return { roundedForInt2: result.roundedForInt2 };
  };

  const resetMilkFormulaConfigToDefaults = async (): Promise<{ error?: string }> => {
    const idsToDelete = profileFormulaConfigRows.map((r) => r.id);
    if (idsToDelete.length === 0) return {};
    const res = await deleteMilkFormulaRecordsByIds(idsToDelete);
    if (res.error) return res;
    const idSet = new Set(idsToDelete);
    setMilkFormulaRecords((prev) => prev.filter((r) => !idSet.has(r.id)));
    return {};
  };

  const saveGrowthFormulaConfig = async (
    updates: Partial<GrowthFormulaConfig>,
    loggedBy?: string
  ): Promise<{ error?: string; columnsMissing?: boolean }> => {
    const next = sanitizeGrowthFormulaConfig({
      ...activeGrowthFormulaConfig,
      ...updates,
    });

    // If a dedicated `growth_formula_config` row exists, update it.
    // Else if the user already populated growth columns on an existing row (e.g. milk_formula_config),
    // update ONLY those 3 columns on that row so we preserve its remark & milk columns.
    // Otherwise insert a new dedicated `growth_formula_config` row.
    const targetRow = latestDedicatedGrowthConfigRow ?? latestAnyGrowthConfigRow;
    const preserveExistingRowMeta = Boolean(
      targetRow && targetRow.remark !== 'growth_formula_config'
    );

    const res = await upsertAppConfigGrowthFormulaRecord(
      targetRow?.id ?? null,
      {
        name: (loggedBy ?? '').trim() || APP_CONFIG.breastfeeding.defaultLoggedBy,
        profile_id: activeProfile ? getProfileNumericId(activeProfile.id) : null,
        growthSmooth: next.growthSmooth,
        growthDays: next.growthDays,
        velocityDays: next.velocityDays,
      },
      { preserveExistingRowMeta }
    );

    if (res.columnsMissing) {
      return {
        columnsMissing: true,
        error:
          'Columns growthSmooth, growthDays, or velocityDays were not found in public."appConfig".',
      };
    }
    if (res.error) {
      return { error: res.error };
    }
    if (res.record) {
      const saved = res.record;
      setMilkFormulaRecords((prev) => {
        const exists = prev.some((r) => r.id === saved.id);
        const updated = exists
          ? prev.map((r) => (r.id === saved.id ? saved : r))
          : [...prev, saved];
        return updated.sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
    }
    return {};
  };

  const resetGrowthFormulaConfigToDefaults = async (): Promise<{ error?: string }> => {
    const res = await saveGrowthFormulaConfig(DEFAULT_GROWTH_FORMULA_CONFIG);
    return res.error ? { error: res.error } : {};
  };

  const saveScoopPrepRows = async (
    rows: ScoopPrepRow[],
    loggedBy?: string
  ): Promise<{ error?: string; roundedForInt2?: boolean }> => {
    const validRows = rows.filter(
      (r) =>
        Number.isFinite(r.waterMl) &&
        r.waterMl > 0 &&
        Number.isFinite(r.scoops) &&
        r.scoops > 0 &&
        Number.isFinite(r.resultantMl) &&
        r.resultantMl > 0
    );
    if (validRows.length === 0) {
      return { error: 'Add at least one valid scoop preparation row (water, scoops, and resultant volume > 0).' };
    }

    const profileNumericId = activeProfile ? getProfileNumericId(activeProfile.id) : null;
    const author = (loggedBy ?? '').trim() || APP_CONFIG.breastfeeding.defaultLoggedBy;
    const inputs: NewMilkFormulaTableRecordInput[] = validRows.map((row) => ({
      name: author,
      profile_id: profileNumericId,
      remark: 'scoop_prep_row',
      minMlPerKg: null,
      maxMlPerKg: null,
      feedsPerDay: null,
      targetRangePct: null,
      waterMl: row.waterMl,
      scoops: row.scoops,
      powderG: Number.isFinite(row.powderG) ? row.powderG : 0,
      resultantMl: row.resultantMl,
      prepNote: row.note?.trim() || null,
      caloriesKcal: Number.isFinite(row.caloriesKcal) ? row.caloriesKcal : 0,
    }));

    const oldIds = profileScoopPrepRecords.map((r) => r.id);
    const insertRes = await insertMilkFormulaRecordsBulk(inputs);
    if (insertRes.error || insertRes.records.length === 0) {
      return { error: insertRes.error || 'Unable to save scoop preparation rows.' };
    }

    if (oldIds.length > 0) {
      const delRes = await deleteMilkFormulaRecordsByIds(oldIds);
      if (delRes.error) {
        console.warn('Inserted new scoop prep rows, but failed to clean up previous rows:', delRes.error);
      }
    }

    const oldIdSet = new Set(oldIds);
    setMilkFormulaRecords((prev) => {
      const remaining = prev.filter((r) => !oldIdSet.has(r.id));
      const byId = new Map<number, MilkFormulaTableRecord>();
      for (const r of remaining) byId.set(r.id, r);
      for (const r of insertRes.records) byId.set(r.id, r);
      return Array.from(byId.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
    });

    return { roundedForInt2: insertRes.roundedForInt2 };
  };

  const resetScoopPrepRowsToDefaults = async (): Promise<{ error?: string }> => {
    const idsToDelete = profileScoopPrepRecords.map((r) => r.id);
    if (idsToDelete.length === 0) return {};
    const res = await deleteMilkFormulaRecordsByIds(idsToDelete);
    if (res.error) return res;
    const idSet = new Set(idsToDelete);
    setMilkFormulaRecords((prev) => prev.filter((r) => !idSet.has(r.id)));
    return {};
  };


  return {
    addAlarmRecord,
    addGrowthRecord,
    addGrowthRecordsBulk,
    addNoteRecord,
    addRoutineRecord,
    addRoutineRecordsBulk,
    addSongRecord,
    cleanupExpiredAlarms,
    editAlarmRecord,
    editGrowthRecord,
    editNoteRecord,
    editRoutineRecord,
    editSongRecord,
    removeAlarmRecord,
    removeGrowthRecord,
    removeNoteRecord,
    removeRoutineRecord,
    removeSongRecord,
    resetAlarmPreferences,
    resetGrowthFormulaConfigToDefaults,
    resetMilkFormulaConfigToDefaults,
    resetScoopPrepRowsToDefaults,
    saveAlarmPreferences,
    saveGrowthFormulaConfig,
    saveMilkFormulaConfig,
    saveScoopPrepRows,
  };
}
