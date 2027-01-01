import {
  fetchAlarmRecords,
  fetchGrowthRecords,
  fetchMilkFormulaRecords,
  fetchNoteRecords,
  fetchNursingRecords,
  fetchRoutineRecords,
  fetchSongRecords,
} from '../lib/careTablesStorage';
import { APP_CONFIG } from '../appConfig';
import type {
  AlarmRecord,
  GrowthRecord,
  MilkFormulaTableRecord,
  NoteRecord,
  NursingRecord,
  RoutineRecord,
  SongRecord,
} from '../types';

const T = APP_CONFIG.storage.tables;

export interface MainTablesTarget {
  historyRequestedRef: { readonly current: string | null };
  setAlarmRecords: (rows: AlarmRecord[]) => void;
  setGrowthRecords: (rows: GrowthRecord[]) => void;
  setMainTablesFailedFrom: (value: { from: string }) => void;
  setMainTablesLoadedFrom: (value: string) => void;
  setMilkFormulaRecords: (rows: MilkFormulaTableRecord[]) => void;
  setNoteRecords: (rows: NoteRecord[]) => void;
  setNursingRecords: (rows: NursingRecord[]) => void;
  setRoutineRecords: (rows: RoutineRecord[]) => void;
  setSongRecords: (rows: SongRecord[]) => void;
}

let runs = 0;
/** Per table, the newest run whose answer is on screen: a late answer of an older run is ignored. */
const shownRun = new Map<string, number>();

/**
 * Reads the main tables. Each one is shown as soon as it is in, so a slow or lost table does not
 * hold back the others. `only` = just these tables (the ones that did not come in the last time).
 */
export async function loadMainTables(
  to: MainTablesTarget,
  only?: ReadonlySet<string>,
  isMounted: () => boolean = () => true
): Promise<void> {
  const run = (runs += 1);
  const since = to.historyRequestedRef.current;
  // A wider history request may have started meanwhile; its answer must not be replaced.
  const isCurrent = () => since === to.historyRequestedRef.current;

  const load = async <R>(table: string, read: () => Promise<R[] | null>, show: (rows: R[]) => void, windowed = false) => {
    const rows = await read();
    if (rows === null) return false;
    if (isMounted() && (!windowed || isCurrent()) && run >= (shownRun.get(table) ?? 0)) {
      shownRun.set(table, run);
      show(rows);
    }
    return true;
  };
  const wanted = (...tables: string[]) => !only || tables.some((t) => only.has(t));

  // Routine and nursing are always read together: both must be in to count as loaded.
  const history = async () => {
    const [routineIn, nursingIn] = await Promise.all([
      load(T.routine, () => fetchRoutineRecords(since), to.setRoutineRecords, true),
      load(T.nursing, () => fetchNursingRecords(since), to.setNursingRecords, true),
    ]);
    if (!isMounted() || !isCurrent()) return;
    if (routineIn && nursingIn) to.setMainTablesLoadedFrom(since ?? 'all');
    else to.setMainTablesFailedFrom({ from: since ?? 'all' });
  };

  await Promise.all([
    wanted(T.growth) && load(T.growth, fetchGrowthRecords, to.setGrowthRecords),
    wanted(T.routine, T.nursing) && history(),
    wanted(T.notes) && load(T.notes, fetchNoteRecords, to.setNoteRecords),
    wanted(T.songs) && load(T.songs, fetchSongRecords, to.setSongRecords),
    wanted(T.alarms) && load(T.alarms, fetchAlarmRecords, to.setAlarmRecords),
    // Its table may go by another name in the database.
    wanted(T.milkFormula, ...APP_CONFIG.storage.milkFormulaTableFallbacks) &&
      load(T.milkFormula, fetchMilkFormulaRecords, to.setMilkFormulaRecords),
  ]);
}
