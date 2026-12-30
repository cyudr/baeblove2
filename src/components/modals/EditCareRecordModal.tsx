import { StartAheadHint } from '../common/TimeHints';
import { DATE_AHEAD_ERROR, DIAPER_AHEAD_ERROR, START_AHEAD_ERROR, isAhead } from '../../utils/timeChecks';
import React, { useEffect, useState } from 'react';
import { computeNetWeight } from '../../utils/growthScale';
import { useClothesWeight } from '../../hooks/useClothesWeight';
import { SliderNumberField, feedAmountRange } from '../common/SliderNumberField';
import { Droplets, Scale, X } from 'lucide-react';
import { CaregiverChips } from '../common/CaregiverChips';
import { APP_CONFIG } from '../../appConfig';
import { useApp } from '../../context/AppContext';
import {
  DEFAULT_DIAPER_LOAD,
  detectDefaultFeedingMethod,
  getGrowthRecordDate,
  getRoutineRecordDate,
  normalizeDiaperLoad,
  normalizeFeedingMethod,
  normalizeStoolValue,
  parseDiaperLoadCount,
} from '../../utils/careInterpreter';
import { StoolSelect } from '../common/StoolSelect';
import { holdsStool, StoolTextureChips } from '../common/StoolTextureChips';
import { splitTextureRemark, stoolTextureOf } from '../../utils/stoolTexture';
import { DiaperLoadControl } from '../common/DiaperLoadControl';
import { DiaperTimeField, SavedDiapers } from '../common/LinkedDiaperFields';
import { diaperDateNearFeed, splitFeedDiaper } from '../../lib/diaperLinks';
import { formatDateWords } from '../../utils/formatDate';
import { FeedingMethodSelect } from '../common/FeedingMethodSelect';
import type { GrowthRecord, RoutineRecord } from '../../types';
import { parseMl } from '../../utils/mlAmount';
import { backdropClose } from '../../utils/backdropClose';

const DIAPER_PRESETS = APP_CONFIG.diaper.presets;

interface EditCareRecordModalProps {
  growthRecord: GrowthRecord | null;
  routineRecord: RoutineRecord | null;
  onClose: () => void;
}

export const EditCareRecordModal: React.FC<EditCareRecordModalProps> = ({
  growthRecord,
  routineRecord,
  onClose,
}) => {
  const { editGrowthRecord, editRoutineRecord, addRoutineRecord } = useApp();

  // Shared fields
  const [date, setDate] = useState('');
  const [loggedBy, setLoggedBy] = useState('');
  const [remark, setRemark] = useState('');

  // Growth fields
  // Scale reading and clothes; the saved weight is raw − clothes (Dec 2026).
  const [rawWeight, setRawWeight] = useState('');
  // Clothes typed in grams by default (kg on request); clothesWeight is always kg text.
  const clothes = useClothesWeight();
  const clothesWeight = clothes.kgText;
  const { netWeight, scaleError } = computeNetWeight(rawWeight, clothesWeight);
  const [dailyLength, setDailyLength] = useState('');
  const [temperature, setTemperature] = useState('');

  // Routine fields
  const [time, setTime] = useState('');
  const [ebmMl, setEbmMl] = useState('');
  const [formulaMl, setFormulaMl] = useState('');
  const [feedDurationMin, setFeedDurationMin] = useState('');
  const [feedingMethod, setFeedingMethod] = useState('');
  const [methodTouched, setMethodTouched] = useState(false);
  const [diaper, setDiaper] = useState('');
  const [diaperLoad, setDiaperLoad] = useState(DEFAULT_DIAPER_LOAD);
  const [stool, setStool] = useState('');
  const [stoolTexture, setStoolTexture] = useState('');
  /** The diaper's own time when it is saved with a feed; empty = the feed's time. */
  const [diaperTime, setDiaperTime] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setIsSaving(false);

    if (growthRecord) {
      setDate(getGrowthRecordDate(growthRecord));
      setTime(growthRecord.time ? growthRecord.time.slice(0, 5) : '');
      setLoggedBy(growthRecord.name ?? '');
      const raw = growthRecord.raw_weight ?? growthRecord.daily_weight;
      setRawWeight(raw !== null ? String(raw) : '');
      clothes.setFromKg(
        growthRecord.raw_weight !== null && growthRecord.clothes_weight !== null
          ? growthRecord.clothes_weight
          : null
      );
      setDailyLength(growthRecord.daily_length !== null ? String(growthRecord.daily_length) : '');
      setTemperature(growthRecord.temperature !== null ? String(growthRecord.temperature) : '');
      setRemark(growthRecord.remark ?? '');
    } else if (routineRecord) {
      setDate(getRoutineRecordDate(routineRecord));
      setTime(routineRecord.time ? routineRecord.time.slice(0, 5) : '');
      setLoggedBy(routineRecord.name ?? '');
      setEbmMl(routineRecord.emb_mL !== null ? String(routineRecord.emb_mL) : '');
      setFormulaMl(
        routineRecord.formula_mL !== null ? String(routineRecord.formula_mL) : ''
      );
      setFeedDurationMin(
        routineRecord.feed_duration_min !== null
          ? String(routineRecord.feed_duration_min)
          : ''
      );
      const existingMethod = normalizeFeedingMethod(routineRecord.feeding_method);
      setFeedingMethod(
        existingMethod ||
          detectDefaultFeedingMethod({
            ebmMl: routineRecord.emb_mL,
            formulaMl: routineRecord.formula_mL,
            feedDurationMin: routineRecord.feed_duration_min,
          })
      );
      setMethodTouched(Boolean(existingMethod));
      setDiaper(routineRecord.diaper ?? '');
      setDiaperLoad(normalizeDiaperLoad(routineRecord['diaper load'], DEFAULT_DIAPER_LOAD));
      setStool(normalizeStoolValue(routineRecord.stool));
      setStoolTexture(stoolTextureOf(routineRecord));
      setDiaperTime('');
      setRemark(splitTextureRemark(routineRecord.remark).rest);
    }
  }, [growthRecord, routineRecord]);

  useEffect(() => {
    if (!routineRecord || methodTouched) return;
    setFeedingMethod(
      detectDefaultFeedingMethod({
        ebmMl,
        formulaMl,
        feedDurationMin,
      })
    );
  }, [routineRecord, ebmMl, formulaMl, feedDurationMin, methodTouched]);

  if (!growthRecord && !routineRecord) return null;

  const isGrowth = Boolean(growthRecord);
  const showDiaperTime =
    (parseMl(ebmMl) ?? 0) > 0 || (parseMl(formulaMl) ?? 0) > 0 || (parseInt(feedDurationMin, 10) || 0) > 0;
  const diaperDate = diaperTime && date && time ? diaperDateNearFeed(diaperTime, date, time) : date;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg(null);
    if (isAhead(date, time)) {
      setErrorMsg(time ? START_AHEAD_ERROR : DATE_AHEAD_ERROR);
      return;
    }
    setIsSaving(true);

    try {
      if (growthRecord) {
        if (scaleError) {
          setErrorMsg(scaleError);
          return;
        }
        const parsedWeight = netWeight;
        const parsedRaw = rawWeight.trim() !== '' ? parseFloat(rawWeight) : null;
        const parsedClothes = clothesWeight.trim() !== '' ? parseFloat(clothesWeight) : null;
        const parsedLength = dailyLength.trim() !== '' ? parseFloat(dailyLength) : null;
        const parsedTemp = temperature.trim() !== '' ? parseFloat(temperature) : null;

        if (
          parsedWeight === null &&
          parsedLength === null &&
          parsedTemp === null &&
          !remark.trim()
        ) {
          setErrorMsg('Enter at least one measurement (weight, length, temperature, or remark).');
          return;
        }

        const res = await editGrowthRecord(growthRecord.id, {
          date: date || null,
          time: time || null,
          daily_weight: parsedWeight,
          raw_weight: parsedRaw,
          clothes_weight: parsedRaw !== null ? (parsedClothes ?? 0) : null,
          daily_length: parsedLength,
          temperature: parsedTemp,
          name: loggedBy.trim() || null,
          remark: remark.trim() || null,
        });

        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        onClose();
      } else if (routineRecord) {
        const parsedEbm = parseMl(ebmMl);
        const parsedFormula = parseMl(formulaMl);
        const parsedDuration = feedDurationMin.trim() !== '' ? parseInt(feedDurationMin, 10) : null;
        const cleanMethod = methodTouched
          ? normalizeFeedingMethod(feedingMethod) || null
          : detectDefaultFeedingMethod({
              ebmMl: parsedEbm,
              formulaMl: parsedFormula,
              feedDurationMin: parsedDuration,
            }) || null;
        const cleanStool = normalizeStoolValue(stool) || null;
        const loadCount = parseDiaperLoadCount(diaperLoad, 1);
        const loadChanged = loadCount !== 1;
        const hasDiaperContext = Boolean(diaper.trim() || cleanStool || loadChanged);

        if (
          parsedEbm === null &&
          parsedFormula === null &&
          parsedDuration === null &&
          !cleanMethod &&
          !diaper.trim() &&
          !cleanStool &&
          !loadChanged &&
          !remark.trim()
        ) {
          setErrorMsg(
            'Enter at least one routine value (EBM, Formula, duration, method, diaper, stool, or remark).'
          );
          return;
        }

        const payload = {
          date: date || null,
          time: time || null,
          emb_mL: parsedEbm,
          formula_mL: parsedFormula,
          feed_duration_min: parsedDuration,
          feeding_method: cleanMethod,
          diaper: diaper.trim() || null,
          'diaper load': hasDiaperContext ? loadCount : null,
          stool: cleanStool,
          stool_texture: (holdsStool(diaper, stool) && stoolTexture) || null,
          name: loggedBy.trim() || null,
          remark: remark.trim() || null,
        };
        // A diaper with its own time becomes its own row, saved first so it is never lost.
        const split = splitFeedDiaper(payload, showDiaperTime ? diaperTime : '');
        if (split.diaper && isAhead(split.diaper.date ?? '', split.diaper.time ?? '')) {
          setErrorMsg(DIAPER_AHEAD_ERROR);
          return;
        }
        if (split.diaper) {
          const saved = await addRoutineRecord({
            ...split.diaper,
            profile_id: routineRecord.profile_id,
            linked_table: 'routine',
            linked_id: routineRecord.id,
          });
          if (!saved.record) {
            setErrorMsg(saved.error ?? 'Could not save the diaper.');
            return;
          }
          setDiaper('');
          setDiaperLoad(DEFAULT_DIAPER_LOAD);
          setStool('');
          setStoolTexture('');
          setDiaperTime('');
        }

        const res = await editRoutineRecord(routineRecord.id, split.main);

        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs" {...backdropClose(onClose)}>
      <div className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 relative">
        <div className="flex items-center justify-between pb-3.5 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                isGrowth
                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                  : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isGrowth ? <Scale className="w-4 h-4" /> : <Droplets className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-white">
                {isGrowth
                  ? 'Edit measure'
                  : 'Edit entry'}
              </h3>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                Changes save directly to Supabase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="bae-close p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <StartAheadHint
            date={date}
            time={time}
            onStart={(d, t) => {
              setDate(d);
              setTime(t);
            }}
          />
          {isGrowth ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Time
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Caregiver
                  </label>
                  <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Raw weight, scale (kg)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    step="0.001"
                    min="0"
                    value={rawWeight}
                    onChange={(e) => setRawWeight(e.target.value)}
                    placeholder="e.g. 6.605"
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="edit-clothes-weight"
                      className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300"
                    >
                      Clothes weight ({clothes.unit})
                    </label>
                    <button
                      type="button"
                      onClick={clothes.toggleUnit}
                      className="text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                    >
                      Use {clothes.unit === 'g' ? 'kg' : 'g'}
                    </button>
                  </div>
                  <input
                    id="edit-clothes-weight"
                    type="number" inputMode="decimal"
                    step={clothes.unit === 'g' ? '1' : '0.001'}
                    min="0"
                    value={clothes.input}
                    onChange={(e) => clothes.setInput(e.target.value)}
                    placeholder={clothes.unit === 'g' ? 'e.g. 150' : 'e.g. 0.150'}
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                  />
                </div>
                <p
                  className={`sm:col-span-2 -mt-1 text-[0.6875rem] ${
                    scaleError ? 'text-rose-600 dark:text-rose-400' : 'text-stone-500 dark:text-stone-400'
                  }`}
                  aria-live="polite"
                >
                  {scaleError
                    ? scaleError
                    : netWeight !== null
                    ? `Weight saved: ${netWeight.toFixed(3)} kg (raw − clothes)`
                    : 'Weight saved = raw weight − clothes weight. Leave clothes empty if weighed bare.'}
                </p>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Daily Length (cm)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    step="0.1"
                    min="0"
                    value={dailyLength}
                    onChange={(e) => setDailyLength(e.target.value)}
                    placeholder="e.g. 62.5"
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Temperature (°C)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    step="0.1"
                    min="30"
                    max="45"
                    value={temperature}
                    onChange={(e) => setTemperature(e.target.value)}
                    placeholder="e.g. 36.8"
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Time
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Caregiver
                  </label>
                  <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
                </div>
              </div>

              <div className="space-y-2.5">
                <SliderNumberField
                  label="EBM"
                  unit="mL"
                  value={ebmMl}
                  onChange={setEbmMl}
                  range={feedAmountRange()}
                  labelClassName="text-emerald-700 dark:text-emerald-400"
                  accentClassName="accent-emerald-600"
                  emptyIsZero
                />
                <SliderNumberField
                  label="Formula"
                  unit="mL"
                  value={formulaMl}
                  onChange={setFormulaMl}
                  range={feedAmountRange()}
                  labelClassName="text-amber-700 dark:text-amber-400"
                  accentClassName="accent-amber-600"
                  emptyIsZero
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Feed Duration (min)
                  </label>
                  <input
                    type="number" inputMode="decimal"
                    min="0"
                    step="1"
                    value={feedDurationMin}
                    onChange={(e) => setFeedDurationMin(e.target.value)}
                    placeholder="e.g. 20"
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Method
                  </label>
                  <FeedingMethodSelect
                    value={feedingMethod}
                    onChange={(val) => {
                      setFeedingMethod(val);
                      setMethodTouched(true);
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Stool
                  </label>
                  <StoolSelect value={stool} onChange={setStool} />
                </div>
                <div>
                  <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    Diaper Load
                  </label>
                  <DiaperLoadControl value={diaperLoad} onChange={setDiaperLoad} />
                </div>
                {showDiaperTime && (
                  <DiaperTimeField
                    value={diaperTime}
                    defaultTime={time}
                    onChange={setDiaperTime}
                    hint={diaperDate !== date ? `On ${formatDateWords(diaperDate)}` : undefined}
                  />
                )}
              </div>
              {holdsStool(diaper, stool) && <StoolTextureChips value={stoolTexture} onChange={setStoolTexture} />}
              <SavedDiapers of={routineRecord ? { table: 'routine', id: routineRecord.id } : null} noun="feed" />

              <div>
                <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  Diaper
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DIAPER_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDiaper(diaper === preset ? '' : preset)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                        diaper === preset
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <input
                    type="text"
                    value={diaper}
                    onChange={(e) => setDiaper(e.target.value)}
                    placeholder="Custom..."
                    className="flex-1 min-w-[6.875rem] px-3 py-1.5 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Remark
            </label>
            <input
              type="text"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="Optional notes..."
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full h-12 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isSaving ? 'Saving…' : 'Save'}
          </button>
        </form>
      </div>
    </div>
  );
};
