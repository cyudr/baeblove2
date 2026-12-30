/** Invented records for the screen checks. Never put real records in this repository. */
export const NOW = '2026-03-01T11:25:00+08:00';
const PROFILE = 5001;
const day = (back) => new Date(Date.UTC(2026, 2, 1 - back)).toISOString().slice(0, 10);

let id = 1;
const entry = (type, key, data, rowId = id++) => ({
  id: rowId,
  created_at: '2026-01-02T00:00:00Z',
  profile_id: 'p1',
  payload: { ...data, __entry_key: `${type}:${key}`, __entry_type: type, data },
});

export function testData() {
  const routine = [];
  const nursing = [];
  const growth = [];
  const sleep = [];
  const stash = [];
  for (let d = 0; d < 21; d += 1) {
    for (const [i, time] of ['02:30', '06:30', '10:30', '14:30', '18:30', '22:00'].entries()) {
      if (d === 0 && time > '11:00') continue;
      routine.push({
        id: id++, profile_id: PROFILE, date: day(d), time: `${time}:00`, name: i % 2 ? 'Mum' : 'Dad',
        formula_mL: 120, emb_mL: 0, feeding_method: 'bottle', diaper: i % 2 ? 'wet' : 'wet + dirty', created_at: `${day(d)}T00:00:00Z`,
      });
    }
    growth.push({ id: id++, profile_id: PROFILE, date: day(d), time: '08:00:00', daily_weight: 5.4 - d * 0.03, name: 'Mum', created_at: `${day(d)}T00:00:00Z` });
    if (d > 0) {
      sleep.push({ id: id++, profile_id: PROFILE, date: day(d), time: '22:30:00', end_date: day(d - 1), end_time: '02:20:00', duration_min: 230, sleep_type: 'night', name: 'Mum', created_at: `${day(d)}T00:00:00Z` });
      const pumpId = id++;
      nursing.push({
        id: pumpId, profile_id: PROFILE, date: day(d), time: '09:00:00', name: 'Mum', sessionType: 'expression', method: 'pump', side: 'both',
        durationMin: 20, volumeMl: 10 + (d % 3), storageLocation: 'fridge', stashItemId: `s${d}`, created_at: `${day(d)}T00:00:00Z`,
      });
      stash.push(entry('milk_stash_item', `s${d}`, {
        id: `s${d}`, profileId: 'p1', expressedDate: day(d), expressedTime: '09:00', initialVolumeMl: 10 + (d % 3), remainingVolumeMl: 10 + (d % 3),
        containerCount: 1, containerType: 'bottle', location: 'fridge', status: 'available', sourceSessionId: String(pumpId), loggedBy: 'Mum',
      }));
    }
  }
  return {
    entries: [
      entry('profile', 'p1', { id: 'p1', name: 'Robin', type: 'baby', gender: 'girl', dateOfEvent: '2026-01-01', birthWeightKg: 3.3, avatarColor: 'bg-emerald-600', avatarIcon: 'auto' }, PROFILE),
      ...stash,
    ],
    routine, nursing, growth, sleep,
  };
}
