import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { APP_CONFIG } from '../../appConfig';
import { calculatePercentile, UnitConverter } from '../../data/growthStandards';
import { calculateGestationalAge } from '../../data/fetalStandards';
import { calculateDynamicEFW } from '../../data/formulaSources';
import {
  X,
  Calendar,
  Sparkles,
  Stethoscope,
  BookOpen,
  AlarmClock,
  Volume2,
} from 'lucide-react';
import { computeExactAgeFromBirth, WEEKS_PER_MONTH } from '../../utils/ageCalculator';
import {
  formatDateYYYYMMDD,
  normalizeAlarmCategory,
  normalizeAlarmSound,
  normalizeRepeatRule,
  playAlarmChime,
  resolveAlarmVolumePct,
  unlockAlarmAudio,
} from '../../utils/alarmTrigger';
import type {
  AlarmCategoryType,
  AlarmRepeatRule,
  AlarmSoundPreset,
  BabyMeasurement,
  FetalMeasurement,
} from '../../types';

interface LogMeasurementModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenFormulaModal?: () => void;
  editingBabyMeasurement?: BabyMeasurement | null;
  editingFetalMeasurement?: FetalMeasurement | null;
}

export const LogMeasurementModal: React.FC<LogMeasurementModalProps> = ({
  isOpen,
  onClose,
  onOpenFormulaModal,
  editingBabyMeasurement = null,
  editingFetalMeasurement = null,
}) => {
  const {
    activeProfile,
    unitSystem,
    formulaSettings,
    alarmPreferences,
    addBabyMeasurement,
    updateBabyMeasurement,
    addFetalMeasurement,
    updateFetalMeasurement,
    addGrowthRecord,
    addAlarmRecord,
  } = useApp();

  const todayStr = new Date().toISOString().split('T')[0];
  const [visitMode, setVisitMode] = useState<'current' | 'upcoming'>('current');
  const [date, setDate] = useState(todayStr);

  // Upcoming Paediatric Checkup Alarm fields (mapped to `public.alarms`)
  const [upcomingDate, setUpcomingDate] = useState<string>(() => {
    const dt = new Date();
    dt.setDate(dt.getDate() + 1);
    return formatDateYYYYMMDD(dt);
  });
  const [upcomingTime, setUpcomingTime] = useState<string>('09:00');
  const [upcomingLabel, setUpcomingLabel] = useState<string>('Paediatric Checkup');
  const [upcomingCategory, setUpcomingCategory] = useState<AlarmCategoryType>('checkup');
  const [upcomingSound, setUpcomingSound] = useState<AlarmSoundPreset>(
    alarmPreferences.defaultSound
  );
  const [upcomingVolume, setUpcomingVolume] = useState<number>(
    resolveAlarmVolumePct(alarmPreferences.defaultVolumePct, APP_CONFIG.alarms.defaultVolume)
  );
  const [upcomingRepeat, setUpcomingRepeat] = useState<AlarmRepeatRule>('once');
  const [upcomingSnooze, setUpcomingSnooze] = useState<number>(
    alarmPreferences.defaultSnoozeMinutes
  );

  // Baby fields - both Months and Weeks supported
  const [ageMonths, setAgeMonths] = useState<number>(0);
  const [ageWeeks, setAgeWeeks] = useState<number>(0);
  const [weightInput, setWeightInput] = useState<string>(''); // kg or lbs
  const [weightOzInput, setWeightOzInput] = useState<string>('0'); // for imperial oz
  const [lengthInput, setLengthInput] = useState<string>(''); // cm or inches
  const [hcInput, setHcInput] = useState<string>(''); // cm or inches
  const [temperatureInput, setTemperatureInput] = useState<string>(''); // °C
  const [loggedByInput, setLoggedByInput] = useState<string>('');
  const [pediatricianVisit, setPediatricianVisit] = useState(true);
  const [notes, setNotes] = useState('');

  // Fetal fields
  const [gestationalWeeks, setGestationalWeeks] = useState<number>(20);
  const [gestationalDays, setGestationalDays] = useState<number>(0);
  const [efwInput, setEfwInput] = useState<string>(''); // grams or oz
  const [crlInput, setCrlInput] = useState<string>(''); // mm
  const [bpdInput, setBpdInput] = useState<string>(''); // mm
  const [hcUltrasoundInput, setHcUltrasoundInput] = useState<string>(''); // mm
  const [acInput, setAcInput] = useState<string>(''); // mm
  const [flInput, setFlInput] = useState<string>(''); // mm
  const [fundalHeightInput, setFundalHeightInput] = useState<string>(''); // cm
  const [maternalWeightInput, setMaternalWeightInput] = useState<string>(''); // kg or lbs
  const [scanLocation, setScanLocation] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Hydrate fields when opening modal for editing vs creating new record
  useEffect(() => {
    if (!isOpen || !activeProfile) return;
    setSaveError(null);
    setIsSaving(false);
    setVisitMode('current');

    if (editingBabyMeasurement) {
      setDate(editingBabyMeasurement.date);
      setAgeMonths(editingBabyMeasurement.ageInMonths);
      setAgeWeeks(
        editingBabyMeasurement.ageInWeeks ?? Math.round(editingBabyMeasurement.ageInMonths * 4.345 * 10) / 10
      );
      if (editingBabyMeasurement.weightKg !== undefined) {
        if (unitSystem === 'metric') {
          setWeightInput(editingBabyMeasurement.weightKg.toString());
          setWeightOzInput('0');
        } else {
          const totalLbs = editingBabyMeasurement.weightKg * 2.20462;
          const wholeLbs = Math.floor(totalLbs);
          const oz = Math.round((totalLbs - wholeLbs) * 16 * 10) / 10;
          setWeightInput(wholeLbs.toString());
          setWeightOzInput(oz.toString());
        }
      } else {
        setWeightInput('');
        setWeightOzInput('0');
      }
      setLengthInput(
        editingBabyMeasurement.lengthCm !== undefined
          ? unitSystem === 'metric'
            ? editingBabyMeasurement.lengthCm.toString()
            : (Math.round((editingBabyMeasurement.lengthCm / 2.54) * 10) / 10).toString()
          : ''
      );
      setHcInput(
        editingBabyMeasurement.headCircumferenceCm !== undefined
          ? unitSystem === 'metric'
            ? editingBabyMeasurement.headCircumferenceCm.toString()
            : (Math.round((editingBabyMeasurement.headCircumferenceCm / 2.54) * 10) / 10).toString()
          : ''
      );
      setTemperatureInput('');
      setLoggedByInput(editingBabyMeasurement.loggedBy || '');
      setPediatricianVisit(Boolean(editingBabyMeasurement.pediatricianVisit));
      setNotes(editingBabyMeasurement.notes || '');
      return;
    }

    if (editingFetalMeasurement) {
      setDate(editingFetalMeasurement.date);
      setGestationalWeeks(editingFetalMeasurement.gestationalWeeks);
      setGestationalDays(editingFetalMeasurement.gestationalDays);
      setEfwInput(
        editingFetalMeasurement.efwGrams !== undefined
          ? unitSystem === 'metric'
            ? editingFetalMeasurement.efwGrams.toString()
            : Math.round(editingFetalMeasurement.efwGrams * 0.035274).toString()
          : ''
      );
      setCrlInput(editingFetalMeasurement.crlMm !== undefined ? editingFetalMeasurement.crlMm.toString() : '');
      setBpdInput(editingFetalMeasurement.bpdMm !== undefined ? editingFetalMeasurement.bpdMm.toString() : '');
      setHcUltrasoundInput(editingFetalMeasurement.hcMm !== undefined ? editingFetalMeasurement.hcMm.toString() : '');
      setAcInput(editingFetalMeasurement.acMm !== undefined ? editingFetalMeasurement.acMm.toString() : '');
      setFlInput(editingFetalMeasurement.flMm !== undefined ? editingFetalMeasurement.flMm.toString() : '');
      setFundalHeightInput(
        editingFetalMeasurement.fundalHeightCm !== undefined
          ? editingFetalMeasurement.fundalHeightCm.toString()
          : ''
      );
      setMaternalWeightInput(
        editingFetalMeasurement.maternalWeightKg !== undefined
          ? unitSystem === 'metric'
            ? editingFetalMeasurement.maternalWeightKg.toString()
            : (Math.round(editingFetalMeasurement.maternalWeightKg * 2.20462 * 10) / 10).toString()
          : ''
      );
      setScanLocation(editingFetalMeasurement.scanLocation || '');
      setLoggedByInput(editingFetalMeasurement.loggedBy || '');
      setNotes(editingFetalMeasurement.notes || '');
      return;
    }

    // Reset to fresh defaults when adding a new record
    setDate(new Date().toISOString().split('T')[0]);
    const tomorrowDt = new Date();
    tomorrowDt.setDate(tomorrowDt.getDate() + 1);
    setUpcomingDate(formatDateYYYYMMDD(tomorrowDt));
    setUpcomingTime('09:00');
    setUpcomingLabel('Paediatric Checkup');
    setUpcomingCategory('checkup');
    setUpcomingSound(alarmPreferences.defaultSound);
    setUpcomingVolume(
      resolveAlarmVolumePct(alarmPreferences.defaultVolumePct, APP_CONFIG.alarms.defaultVolume)
    );
    setUpcomingRepeat('once');
    setUpcomingSnooze(alarmPreferences.defaultSnoozeMinutes);
    setWeightInput('');
    setWeightOzInput('0');
    setLengthInput('');
    setHcInput('');
    setTemperatureInput('');
    setLoggedByInput('');
    setPediatricianVisit(true);
    setEfwInput('');
    setCrlInput('');
    setBpdInput('');
    setHcUltrasoundInput('');
    setAcInput('');
    setFlInput('');
    setFundalHeightInput('');
    setMaternalWeightInput('');
    setScanLocation('');
    setNotes('');
  }, [
    isOpen,
    editingBabyMeasurement,
    editingFetalMeasurement,
    activeProfile?.id,
    unitSystem,
    alarmPreferences.defaultSound,
    alarmPreferences.defaultVolumePct,
    alarmPreferences.defaultSnoozeMinutes,
  ]);

  // Auto-calculate age in months and weeks or gestational age based on date (for new records)
  useEffect(() => {
    if (!activeProfile || editingBabyMeasurement || editingFetalMeasurement) return;
    if (activeProfile.type === 'baby') {
      const exact = computeExactAgeFromBirth(activeProfile.dateOfEvent, date);
      if (exact) {
        setAgeMonths(Math.round(exact.exactMonths * 100) / 100);
        setAgeWeeks(Math.round(exact.exactWeeks * 100) / 100);
      }
    } else {
      const ga = calculateGestationalAge(activeProfile.dateOfEvent);
      setGestationalWeeks(ga.weeks);
      setGestationalDays(ga.days);
    }
  }, [activeProfile, date, editingBabyMeasurement, editingFetalMeasurement]);

  if (!isOpen || !activeProfile) return null;

  const handleMonthsChange = (val: number) => {
    setAgeMonths(val);
    setAgeWeeks(Math.round(val * WEEKS_PER_MONTH * 100) / 100);
  };

  const handleWeeksChange = (val: number) => {
    setAgeWeeks(val);
    setAgeMonths(Math.round((val / WEEKS_PER_MONTH) * 100) / 100);
  };

  // Live percentile preview for baby
  const currentWeightKg =
    unitSystem === 'metric'
      ? parseFloat(weightInput) || 0
      : (parseFloat(weightInput) || 0) / 2.20462 + (parseFloat(weightOzInput) || 0) / (2.20462 * 16);

  const weightPercentilePreview =
    activeProfile.type === 'baby' && currentWeightKg > 0
      ? calculatePercentile(currentWeightKg, ageMonths, 'weight', activeProfile.gender)
      : null;

  // Dynamic EFW calculation based on active formula source
  const autoEfwFromActiveFormula = () => {
    const bpd = parseFloat(bpdInput) || undefined;
    const hc = parseFloat(hcUltrasoundInput) || undefined;
    const ac = parseFloat(acInput) || undefined;
    const fl = parseFloat(flInput) || undefined;

    const result = calculateDynamicEFW(
      { bpdMm: bpd, hcMm: hc, acMm: ac, flMm: fl },
      formulaSettings
    );

    if (result) {
      if (unitSystem === 'metric') {
        setEfwInput(result.efwGrams.toString());
      } else {
        const oz = Math.round(result.efwGrams * 0.035274);
        setEfwInput(oz.toString());
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setSaveError(null);
    setIsSaving(true);

    try {
      if (activeProfile.type === 'baby' && !editingBabyMeasurement && visitMode === 'upcoming') {
        if (!upcomingDate) {
          setSaveError('Please select a date for the upcoming visit.');
          return;
        }
        if (!upcomingTime) {
          setSaveError('Please select a reminder time for the upcoming visit.');
          return;
        }
        unlockAlarmAudio();
        const alarmRes = await addAlarmRecord({
          profile_id: activeProfile.id,
          alarm_date: upcomingDate,
          alarm_time: upcomingTime,
          alarm_label: upcomingLabel.trim() || 'Paediatric Checkup',
          alarm_sound: upcomingSound,
          alarmVolume: Math.max(0, Math.min(100, Math.round(upcomingVolume))),
          status: 'active',
          repeat_rule: upcomingRepeat,
          category: upcomingCategory,
          snooze_minutes: upcomingSnooze,
          name: loggedByInput.trim() || APP_CONFIG.alarms.defaultLoggedBy,
          remark: notes.trim() || null,
        });
        if (alarmRes.error) {
          setSaveError(alarmRes.error);
          return;
        }
        onClose();
        return;
      }

      if (activeProfile.type === 'baby') {
        let weightKg: number | undefined;
        if (weightInput) {
          if (unitSystem === 'metric') {
            weightKg = parseFloat(weightInput);
          } else {
            const lbs = parseFloat(weightInput) || 0;
            const oz = parseFloat(weightOzInput) || 0;
            weightKg = UnitConverter.lbsToKg(lbs + oz / 16);
          }
        }

        let lengthCm: number | undefined;
        if (lengthInput) {
          lengthCm = unitSystem === 'metric' ? parseFloat(lengthInput) : UnitConverter.inchesToCm(parseFloat(lengthInput));
        }

        let headCircumferenceCm: number | undefined;
        if (hcInput) {
          headCircumferenceCm = unitSystem === 'metric' ? parseFloat(hcInput) : UnitConverter.inchesToCm(parseFloat(hcInput));
        }

        const measurementPayload = {
          date,
          ageInMonths: ageMonths,
          ageInWeeks: ageWeeks,
          weightKg,
          lengthCm,
          headCircumferenceCm,
          pediatricianVisit,
          notes: notes.trim() || undefined,
          loggedBy: loggedByInput.trim() || undefined,
        };

        const entryRes = editingBabyMeasurement
          ? await updateBabyMeasurement(editingBabyMeasurement.id, measurementPayload)
          : await addBabyMeasurement(measurementPayload);

        if (entryRes.error) {
          setSaveError(entryRes.error);
          return;
        }

        const parsedTemp = temperatureInput.trim() ? parseFloat(temperatureInput) : null;
        if (!editingBabyMeasurement && (weightKg !== undefined || lengthCm !== undefined || parsedTemp !== null)) {
          const growthRes = await addGrowthRecord({
            profile_id: activeProfile.id,
            date,
            daily_weight: weightKg ?? null,
            daily_length: lengthCm ?? null,
            temperature: parsedTemp,
            remark: notes.trim() || null,
            name: loggedByInput.trim() || null,
          });
          if (growthRes.error) {
            setSaveError(growthRes.error);
            return;
          }
        }
      } else {
        let efwGrams: number | undefined;
        if (efwInput) {
          efwGrams = unitSystem === 'metric' ? parseFloat(efwInput) : UnitConverter.ozToGrams(parseFloat(efwInput));
        }

        let maternalWeightKg: number | undefined;
        if (maternalWeightInput) {
          maternalWeightKg =
            unitSystem === 'metric'
              ? parseFloat(maternalWeightInput)
              : UnitConverter.lbsToKg(parseFloat(maternalWeightInput));
        }

        const fetalPayload = {
          date,
          gestationalWeeks,
          gestationalDays,
          efwGrams,
          crlMm: crlInput ? parseFloat(crlInput) : undefined,
          bpdMm: bpdInput ? parseFloat(bpdInput) : undefined,
          hcMm: hcUltrasoundInput ? parseFloat(hcUltrasoundInput) : undefined,
          acMm: acInput ? parseFloat(acInput) : undefined,
          flMm: flInput ? parseFloat(flInput) : undefined,
          fundalHeightCm: fundalHeightInput ? parseFloat(fundalHeightInput) : undefined,
          maternalWeightKg,
          notes: notes.trim() || undefined,
          scanLocation: scanLocation.trim() || undefined,
          loggedBy: loggedByInput.trim() || undefined,
        };

        const fetalRes = editingFetalMeasurement
          ? await updateFetalMeasurement(editingFetalMeasurement.id, fetalPayload)
          : await addFetalMeasurement(fetalPayload);

        if (fetalRes.error) {
          setSaveError(fetalRes.error);
          return;
        }
      }

      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const isEditing = Boolean(editingBabyMeasurement || editingFetalMeasurement);
  const isUpcomingVisitMode = !isEditing && activeProfile.type === 'baby' && visitMode === 'upcoming';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 relative my-8 transition-colors">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-white">
              {isEditing
                ? activeProfile.type === 'baby'
                  ? 'Edit Paediatric Measurement'
                  : 'Edit Ultrasound Record'
                : activeProfile.type === 'baby'
                  ? isUpcomingVisitMode
                    ? 'Schedule Upcoming Paediatric Checkup'
                    : 'Log Paediatric Checkup'
                  : 'Log Ultrasound & Biometrics'}
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {isUpcomingVisitMode ? (
                <>
                  Scheduling an alarm reminder for{' '}
                  <span className="font-semibold text-stone-700 dark:text-stone-200">{activeProfile.name}</span>
                </>
              ) : (
                <>
                  Recording measurements for{' '}
                  <span className="font-semibold text-stone-700 dark:text-stone-200">{activeProfile.name}</span>
                </>
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Visit vs Upcoming Visit Toggle (new baby entries only) */}
        {!isEditing && activeProfile.type === 'baby' && (
          <div className="mt-4 grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-stone-100 dark:bg-stone-800 border border-stone-200/80 dark:border-stone-700/80">
            <button
              type="button"
              onClick={() => {
                setVisitMode('current');
                setSaveError(null);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                visitMode === 'current'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              <Stethoscope className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Current Visit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setVisitMode('upcoming');
                setSaveError(null);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                visitMode === 'upcoming'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              <AlarmClock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Upcoming Visit (Alarm)</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {isUpcomingVisitMode ? (
            <>
              {/* Upcoming Visit Alarm Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Appointment / Reminder Title
                  </label>
                  <input
                    type="text"
                    required
                    value={upcomingLabel}
                    onChange={(e) => setUpcomingLabel(e.target.value)}
                    placeholder="e.g. 2-Month Paediatric Checkup"
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Alarm Category
                  </label>
                  <select
                    value={upcomingCategory}
                    onChange={(e) => setUpcomingCategory(normalizeAlarmCategory(e.target.value))}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                  >
                    {APP_CONFIG.alarms.categoryOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      Visit Date
                    </span>
                  </label>
                  <input
                    type="date"
                    required
                    value={upcomingDate}
                    onChange={(e) => setUpcomingDate(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Reminder Time
                  </label>
                  <input
                    type="time"
                    required
                    value={upcomingTime}
                    onChange={(e) => setUpcomingTime(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm font-mono bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Alarm Sound
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={upcomingSound}
                      onChange={(e) => {
                        const next = normalizeAlarmSound(e.target.value);
                        setUpcomingSound(next);
                        unlockAlarmAudio();
                        playAlarmChime(next, upcomingVolume);
                      }}
                      className="flex-1 min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                    >
                      {APP_CONFIG.alarms.soundOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        unlockAlarmAudio();
                        playAlarmChime(upcomingSound, upcomingVolume);
                      }}
                      title="Preview alarm sound"
                      className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-sky-600 dark:text-sky-400 hover:bg-stone-100 dark:hover:bg-stone-700 transition-colors cursor-pointer shrink-0"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                      Alarm Volume
                    </label>
                    <span className="text-xs font-mono font-bold text-sky-700 dark:text-sky-300">
                      {upcomingVolume}%
                    </span>
                  </div>
                  <div className="pt-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={upcomingVolume}
                      onChange={(e) => setUpcomingVolume(Number(e.target.value))}
                      onMouseUp={() => playAlarmChime(upcomingSound, upcomingVolume)}
                      onTouchEnd={() => playAlarmChime(upcomingSound, upcomingVolume)}
                      className="w-full accent-sky-600 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Repeat
                  </label>
                  <select
                    value={upcomingRepeat}
                    onChange={(e) => setUpcomingRepeat(normalizeRepeatRule(e.target.value))}
                    className="w-full min-w-0 px-2.5 py-2 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                  >
                    {APP_CONFIG.alarms.repeatRuleOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Snooze
                  </label>
                  <select
                    value={upcomingSnooze}
                    onChange={(e) => setUpcomingSnooze(Number(e.target.value) || 5)}
                    className="w-full min-w-0 px-2.5 py-2 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                  >
                    {APP_CONFIG.alarms.snoozePresetsMinutes.map((mins) => (
                      <option key={mins} value={mins}>
                        {mins} min
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Caregiver
                  </label>
                  <input
                    type="text"
                    placeholder={APP_CONFIG.alarms.defaultLoggedBy}
                    value={loggedByInput}
                    onChange={(e) => setLoggedByInput(e.target.value)}
                    className="w-full min-w-0 px-2.5 py-2 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-sky-500"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Row 1: Date & Caregiver */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Date of Visit / Scan
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Caregiver (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Mom, Dad, Caregiver"
                    value={loggedByInput}
                    onChange={(e) => setLoggedByInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>
              </div>

              {/* BABY SPECIFIC FIELDS */}
              {activeProfile.type === 'baby' && (
                <>
              {/* Row 2: Age (Weeks) & Age (Months) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Age (Weeks)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={ageWeeks}
                    onChange={(e) => handleWeeksChange(parseFloat(e.target.value) || 0)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Age (Months)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={ageMonths}
                    onChange={(e) => handleMonthsChange(parseFloat(e.target.value) || 0)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
              </div>

              {/* Row 3: Weight & Length / Height */}
              <div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Weight ({unitSystem === 'metric' ? 'kg' : 'lb & oz'})
                    </label>
                    {unitSystem === 'metric' ? (
                      <input
                        type="number"
                        step="0.001"
                        placeholder="e.g. 7.255"
                        value={weightInput}
                        onChange={(e) => setWeightInput(e.target.value)}
                        className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                      />
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="relative min-w-0">
                          <input
                            type="number"
                            step="1"
                            placeholder="lbs"
                            value={weightInput}
                            onChange={(e) => setWeightInput(e.target.value)}
                            className="w-full min-w-0 px-2.5 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                          />
                          <span className="absolute right-2 top-2.5 text-[11px] text-stone-400">lbs</span>
                        </div>
                        <div className="relative min-w-0">
                          <input
                            type="number"
                            step="0.1"
                            max="15.9"
                            placeholder="oz"
                            value={weightOzInput}
                            onChange={(e) => setWeightOzInput(e.target.value)}
                            className="w-full min-w-0 px-2.5 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                          />
                          <span className="absolute right-2 top-2.5 text-[11px] text-stone-400">oz</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Length / Height ({unitSystem === 'metric' ? 'cm' : 'inches'})
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      placeholder={unitSystem === 'metric' ? 'e.g. 65.5' : 'e.g. 25.8'}
                      value={lengthInput}
                      onChange={(e) => setLengthInput(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                    />
                  </div>
                </div>

                {/* Instant Percentile Badge */}
                {weightPercentilePreview && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-800 dark:text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Approx. <strong>{weightPercentilePreview.percentile}th percentile</strong> (WHO median:{' '}
                      {UnitConverter.formatWeight(weightPercentilePreview.p50, unitSystem)})
                    </span>
                  </div>
                )}
              </div>

              {/* Row 4: Head Circumference & Body Temperature */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Head Circumference ({unitSystem === 'metric' ? 'cm' : 'inches'})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder={unitSystem === 'metric' ? 'e.g. 42.0' : 'e.g. 16.5'}
                    value={hcInput}
                    onChange={(e) => setHcInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Temperature (°C, optional)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="30"
                    max="45"
                    placeholder="e.g. 36.8"
                    value={temperatureInput}
                    onChange={(e) => setTemperatureInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>
              </div>

              {/* Checkup flag */}
              <label className="flex items-center gap-2 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={pediatricianVisit}
                  onChange={(e) => setPediatricianVisit(e.target.checked)}
                  className="rounded text-emerald-700 focus:ring-emerald-600"
                />
                <span className="text-xs text-stone-700 dark:text-stone-300">Official Pediatrician Well-Child Checkup</span>
              </label>
            </>
          )}

          {/* FETAL ULTRASOUND FIELDS */}
          {activeProfile.type === 'fetal' && (
            <div className="space-y-3.5">
              {/* Row 2: Gestational Weeks & Days */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">Weeks</label>
                  <input
                    type="number"
                    min="4"
                    max="43"
                    value={gestationalWeeks}
                    onChange={(e) => setGestationalWeeks(parseInt(e.target.value) || 0)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">Days</label>
                  <input
                    type="number"
                    min="0"
                    max="6"
                    value={gestationalDays}
                    onChange={(e) => setGestationalDays(parseInt(e.target.value) || 0)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
              </div>

              {/* Formula Source Banner */}
              <div className="p-2.5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/40 rounded-xl flex items-center justify-between text-xs text-amber-950 dark:text-amber-200">
                <div className="flex items-center gap-1.5 break-words">
                  <BookOpen className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="break-words">Active Formula: <strong>{formulaSettings.fetalEfwFormula.toUpperCase()}</strong></span>
                </div>
                {onOpenFormulaModal && (
                  <button
                    type="button"
                    onClick={onOpenFormulaModal}
                    className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:text-amber-950 dark:hover:text-amber-100 underline shrink-0"
                  >
                    Change Source →
                  </button>
                )}
              </div>

              {/* Row 3: BPD & HC */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">BPD (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Head diam."
                    value={bpdInput}
                    onChange={(e) => setBpdInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">HC (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Head circ."
                    value={hcUltrasoundInput}
                    onChange={(e) => setHcUltrasoundInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
              </div>

              {/* Row 4: AC & FL */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">AC (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Abdomen"
                    value={acInput}
                    onChange={(e) => setAcInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">FL (mm)</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Femur"
                    value={flInput}
                    onChange={(e) => setFlInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400 font-mono"
                  />
                </div>
              </div>

              {/* Dynamic auto-calc button */}
              {(acInput && flInput) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={autoEfwFromActiveFormula}
                    className="text-xs text-amber-800 dark:text-amber-400 hover:text-amber-900 font-medium underline flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Calculate EFW with {formulaSettings.fetalEfwFormula.toUpperCase()}
                  </button>
                </div>
              )}

              {/* Row 5: Fetal Weight & Fundal Height */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Fetal Weight ({unitSystem === 'metric' ? 'g' : 'oz'})
                  </label>
                  <input
                    type="number"
                    placeholder={unitSystem === 'metric' ? 'e.g. 350' : 'e.g. 12'}
                    value={efwInput}
                    onChange={(e) => setEfwInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Fundal Height (cm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    placeholder="e.g. 24"
                    value={fundalHeightInput}
                    onChange={(e) => setFundalHeightInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>
              </div>

              {/* Row 6: Mother's Weight & Scan Clinic */}
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Mother's Weight ({unitSystem === 'metric' ? 'kg' : 'lbs'})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder={unitSystem === 'metric' ? 'e.g. 64.5' : 'e.g. 142'}
                    value={maternalWeightInput}
                    onChange={(e) => setMaternalWeightInput(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Scan Clinic / Facility
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. St. Jude Ultrasound Center"
                    value={scanLocation}
                    onChange={(e) => setScanLocation(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
                  />
                </div>
              </div>
            </div>
          )}
            </>
          )}

          {/* Notes (own full-width row at the end) */}
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              {isUpcomingVisitMode ? 'Clinic & Reminder Notes (optional)' : 'Visit Notes & Observations'}
            </label>
            <textarea
              rows={2}
              placeholder={
                isUpcomingVisitMode
                  ? 'e.g. Clinic address, bring health booklet, questions for paediatrician...'
                  : 'e.g. Doctor mentioned baby is meeting milestones well; feeding solids smoothly...'
              }
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-stone-400"
            ></textarea>
          </div>

          {saveError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-700 dark:text-rose-300">
              {saveError}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSaving
                ? 'Saving...'
                : isUpcomingVisitMode
                  ? 'Schedule Alarm'
                  : 'Save Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
