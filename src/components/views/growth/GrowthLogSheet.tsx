import { StartAheadHint } from '../../common/TimeHints';
import React from 'react';
import { GrowthLogToggle } from './GrowthLogToggle';
import { APP_CONFIG } from '../../../appConfig';
import type { GrowthRecord } from '../../../types';
import {
  Plus,
  Check,
  X,
  RotateCcw,
  Lock,
  ChevronDown,
  AlertTriangle,
} from 'lucide-react';
import { CaregiverChips } from '../../common/CaregiverChips';
import { SliderNumberField } from '../../common/SliderNumberField';
import { LinkedDiaperFields, type LinkedDiaperDraft } from '../../common/LinkedDiaperFields';
import { StepperNumberField } from '../../common/StepperNumberField';
import {
  GrowthSheetFrame,
  tempBadgeClasses,
} from './growthTabShared';

export interface GrowthLogSheetProps {
  activeProfile: import("../../../types").ChildProfile | undefined;
  closeDailySheet: () => void;
  onNavigateTab?: (tab: string) => void;
  clothes: {
        input: string;
        setInput: React.Dispatch<React.SetStateAction<string>>;
        unit: import("../../../hooks/useClothesWeight").ClothesUnit;
        kgText: string;
        toggleUnit: () => void;
        setFromKg: (kg: number | null) => void;
        toUnit: (kg: number | null) => number | null;
        step: number;
    };
  dailyLength: string;
  dateCollision: {
        level: 'duplicate' | 'conflict';
        existing: GrowthRecord;
        summary: string;
    } | null;
  diaper: LinkedDiaperDraft;
  editingGrowthId: number | null;
  growthDate: string;
  growthError: string | null;
  growthRemark: string;
  growthTime: string;
  handleRetrieveLastGrowth: () => void;
  handleSaveGrowth: (e: React.FormEvent) => Promise<void>;
  isBaby: boolean;
  isLogCardExpanded: boolean;
  isSavingGrowth: boolean;
  lastClothesKg: number | null;
  lastDaily: {
        weight: number | null;
        length: number | null;
        temp: number | null;
    };
  latestGrowthRecord: GrowthRecord;
  liveTempPreview: import("../../../utils/careInterpreter").TempClassification | null;
  logFormRef: React.RefObject<HTMLFormElement | null>;
  loggedBy: string;
  netWeight: number | null;
  rawWeight: string;
  requestEditGrowth: (row: GrowthRecord) => void;
  resetGrowthAutoFold: () => void;
  resetGrowthForm: (preserveLogger?: boolean) => void;
  retrieveNotice: string | null;
  scaleError: string | null;
  setDiaper: React.Dispatch<React.SetStateAction<LinkedDiaperDraft>>;
  setDailyLength: React.Dispatch<React.SetStateAction<string>>;
  setGrowthDate: React.Dispatch<React.SetStateAction<string>>;
  setGrowthRemark: React.Dispatch<React.SetStateAction<string>>;
  setGrowthTime: React.Dispatch<React.SetStateAction<string>>;
  setIsLogCardExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  setLoggedBy: React.Dispatch<React.SetStateAction<string>>;
  setRawWeight: React.Dispatch<React.SetStateAction<string>>;
  setRetrieveNotice: React.Dispatch<React.SetStateAction<string | null>>;
  setShowLengthField: React.Dispatch<React.SetStateAction<boolean>>;
  setShowTempField: React.Dispatch<React.SetStateAction<boolean>>;
  setTemperature: React.Dispatch<React.SetStateAction<string>>;
  showLengthField: boolean;
  showTempField: boolean;
  temperature: string;
}

/** Measure form (weight, length, temperature, diaper) of the Growth screen, moved out of GrowthTabView.tsx. */
export const GrowthLogSheet: React.FC<GrowthLogSheetProps> = ({
  activeProfile,
  closeDailySheet,
  onNavigateTab,
  clothes,
  dailyLength,
  dateCollision,
  diaper,
  editingGrowthId,
  growthDate,
  growthError,
  growthRemark,
  growthTime,
  handleRetrieveLastGrowth,
  handleSaveGrowth,
  isBaby,
  isLogCardExpanded,
  isSavingGrowth,
  lastClothesKg,
  lastDaily,
  latestGrowthRecord,
  liveTempPreview,
  logFormRef,
  loggedBy,
  netWeight,
  rawWeight,
  requestEditGrowth,
  resetGrowthAutoFold,
  resetGrowthForm,
  retrieveNotice,
  scaleError,
  setDailyLength,
  setDiaper,
  setGrowthDate,
  setGrowthRemark,
  setGrowthTime,
  setIsLogCardExpanded,
  setLoggedBy,
  setRawWeight,
  setRetrieveNotice,
  setShowLengthField,
  setShowTempField,
  setTemperature,
  showLengthField,
  showTempField,
  temperature,
}) => {
  return (
    <>
      {(!isBaby || isLogCardExpanded) && (
      <GrowthSheetFrame sheet={isBaby} onClose={closeDailySheet}>
      <form
        ref={logFormRef}
        onSubmit={handleSaveGrowth}
        onClick={isBaby ? (e) => e.stopPropagation() : undefined}
        onInput={resetGrowthAutoFold}
        onFocusCapture={resetGrowthAutoFold}
        onPointerDownCapture={resetGrowthAutoFold}
        className={
          isBaby
            ? 'bae-panel w-full sm:max-w-lg bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3.5'
            : 'scroll-mt-20 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-xs overflow-hidden transition-colors'
        }
      >
        {isBaby && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {editingGrowthId !== null ? 'Edit measure' : 'Log measure'}
              </h3>
              <button
                type="button"
                onClick={closeDailySheet}
                aria-label="Close"
                className="bae-close w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {editingGrowthId === null && (
              <GrowthLogToggle current="growth" onLeave={closeDailySheet} onNavigateTab={onNavigateTab} />
            )}
          </>
        )}
        {!isBaby && (
        <button
          type="button"
          onClick={() => setIsLogCardExpanded((prev) => !prev)}
          aria-expanded={isLogCardExpanded}
          title={
            isLogCardExpanded
              ? `Fold card (auto-folds after ${APP_CONFIG.ui.logFormAutoFoldMinutes} min)`
              : 'Expand card'
          }
          className={`w-full p-5 md:p-6 flex items-center justify-between gap-3 text-left hover:bg-stone-50/70 dark:hover:bg-stone-800/40 transition-colors cursor-pointer ${
            isLogCardExpanded ? 'border-b border-stone-100 dark:border-stone-800' : ''
          }`}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h3 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
              <Plus className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                {editingGrowthId !== null
                  ? `Edit Growth Entry #${editingGrowthId}`
                  : 'Log Daily Growth & Vitals'}
              </span>
            </h3>
            {activeProfile && (
              <span className="text-[0.6875rem] font-semibold px-2 py-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                Profile: {activeProfile.name}
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-stone-400 shrink-0">
            <span className="hidden sm:inline">{isLogCardExpanded ? 'Fold' : 'Expand'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isLogCardExpanded ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
        )}

        {isLogCardExpanded && (
          <div className={isBaby ? 'space-y-4' : 'p-5 md:p-6 space-y-4'}>
            {/* Baby sheet: Edit last sits under the log tiles, like Routine; closing the sheet ends an edit */}
            {!isBaby && (latestGrowthRecord || editingGrowthId !== null) && (
              <div className="flex flex-wrap items-center gap-2">
                {latestGrowthRecord && (
                  <>
                    <button
                      type="button"
                      onClick={handleRetrieveLastGrowth}
                      className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                      title="Copy values from the latest growth entry into a new log"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retrieve Last</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => requestEditGrowth(latestGrowthRecord)}
                      className="px-2.5 py-1.5 text-[0.6875rem] font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900 border border-amber-200 dark:border-amber-800 rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                      title="Confirm to edit the latest growth entry"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Edit Last</span>
                    </button>
                  </>
                )}
                {editingGrowthId !== null && (
                  <button
                    type="button"
                    onClick={() => resetGrowthForm(false)}
                    className="px-2 py-1.5 text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel edit</span>
                  </button>
                )}
              </div>
            )}

        {retrieveNotice && (
          <div className="px-3 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>{retrieveNotice}</span>
            <button
              type="button"
              onClick={() => setRetrieveNotice(null)}
              aria-label="Dismiss"
              className="bae-close -my-3 -mr-3 text-amber-700 dark:text-amber-300 hover:opacity-80 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Date
            </label>
            <input
              type="date"
              value={growthDate}
              onChange={(e) => setGrowthDate(e.target.value)}
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Time
            </label>
            <input
              type="time"
              value={growthTime}
              onChange={(e) => setGrowthTime(e.target.value)}
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <div className="col-span-full empty:hidden">
            <StartAheadHint
              date={growthDate}
              time={growthTime}
              onStart={(d, t) => {
                setGrowthDate(d);
                setGrowthTime(t);
              }}
            />
          </div>

          <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-6">
            <div className="block text-[0.6875rem] font-semibold text-stone-600 dark:text-stone-300 mb-1">
              Caregiver
            </div>
            <CaregiverChips value={loggedBy} onChange={setLoggedBy} />
          </div>

          {/* Weight: raw slider + one-row clothes stepper; the saved weight shows on that row (Dec 2026). */}
          <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-3 space-y-2">
            <SliderNumberField
              label="Raw weight"
              unit="kg"
              value={rawWeight}
              onChange={setRawWeight}
              range={{
                ...APP_CONFIG.growthLogSliders.daily.weightKg,
                centre: lastDaily.weight !== null ? lastDaily.weight + (lastClothesKg ?? 0) : null,
              }}
              accentClassName="accent-amber-600"
            />
            <StepperNumberField
              label="Clothes"
              unit={clothes.unit}
              value={clothes.input}
              onChange={clothes.setInput}
              step={clothes.step}
              start={clothes.toUnit(lastClothesKg)}
              onUnitToggle={clothes.toggleUnit}
              otherUnit={clothes.unit === 'g' ? 'kg' : 'g'}
              trailing={
                netWeight !== null && !scaleError ? (
                  <span
                    className="text-[0.6875rem] text-stone-500 dark:text-stone-400 whitespace-nowrap"
                    aria-label={`Weight saved ${netWeight.toFixed(3)} kg`}
                  >
                    ={' '}
                    <span className="font-bold font-mono text-stone-900 dark:text-white">{netWeight.toFixed(3)}</span>{' '}
                    kg
                  </span>
                ) : null
              }
            />
            {scaleError && (
              <p className="text-[0.6875rem] text-rose-600 dark:text-rose-400" aria-live="polite">
                {scaleError}
              </p>
            )}
          </div>

          {(showLengthField || dailyLength.trim() !== '') && (
            <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-3">
              <SliderNumberField
                label="Length"
                unit="cm"
                value={dailyLength}
                onChange={setDailyLength}
                range={{ ...APP_CONFIG.growthLogSliders.metric.lengthCm, centre: lastDaily.length }}
                accentClassName="accent-amber-600"
              />
            </div>
          )}

          {(showTempField || temperature.trim() !== '') && (
            <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-3">
              <SliderNumberField
                label="Temperature"
                unit="°C"
                value={temperature}
                onChange={setTemperature}
                range={{ ...APP_CONFIG.growthLogSliders.temperatureC, centre: lastDaily.temp }}
                accentClassName="accent-amber-600"
                labelExtra={
                  liveTempPreview ? (
                    <span
                      className={`text-[0.625rem] font-bold px-1.5 py-0.5 rounded-full border ${tempBadgeClasses(
                        liveTempPreview.severity
                      )}`}
                    >
                      {liveTempPreview.label}
                    </span>
                  ) : null
                }
              />
            </div>
          )}

          {!(showLengthField || dailyLength.trim() !== '') || !(showTempField || temperature.trim() !== '') ? (
            <div className="min-w-0 col-span-2 sm:col-span-3 lg:col-span-6 flex flex-wrap gap-2">
              {!(showLengthField || dailyLength.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => setShowLengthField(true)}
                  className="min-h-8 px-3 rounded-full border border-dashed border-stone-300 dark:border-stone-600 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Length
                </button>
              )}
              {!(showTempField || temperature.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => setShowTempField(true)}
                  className="min-h-8 px-3 rounded-full border border-dashed border-stone-300 dark:border-stone-600 text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Temperature
                </button>
              )}
            </div>
          ) : null}
        </div>

        {liveTempPreview && liveTempPreview.severity === 'fever' && isBaby && (
          <div
            className={`px-3 py-2.5 rounded-xl border text-xs leading-relaxed ${
              liveTempPreview.urgent
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-900/70 text-rose-900 dark:text-rose-200 font-semibold'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
            }`}
          >
            {liveTempPreview.guidance}{' '}
            <a
              href={APP_CONFIG.clinical.temperatureC.urgentSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 font-normal"
            >
              {APP_CONFIG.clinical.temperatureC.urgentSourceLabel}
            </a>
          </div>
        )}

        {dateCollision && (
          <div
            className={`px-3 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              dateCollision.level === 'duplicate'
                ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200'
                : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="font-bold">
                  {dateCollision.level === 'duplicate'
                    ? 'Already logged at this date and time: '
                    : 'Another entry at this date and time: '}
                </span>
                <span className="break-words">{dateCollision.summary}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => requestEditGrowth(dateCollision.existing)}
              className="px-2.5 py-1 text-[0.6875rem] font-bold bg-white dark:bg-stone-900 border border-current/25 rounded-lg hover:opacity-85 transition-opacity cursor-pointer shrink-0"
            >
              Edit existing
            </button>
          </div>
        )}

        {isBaby && (
          <LinkedDiaperFields
            draft={diaper}
            onChange={setDiaper}
            defaultTime={growthTime}
            editing={editingGrowthId !== null ? { table: 'growth', id: editingGrowthId } : null}
            noun="measure"
          />
        )}

        <div className="flex flex-col gap-2.5">
          <div className="flex-1 min-w-0">
            <input
              type="text"
              value={growthRemark}
              onChange={(e) => setGrowthRemark(e.target.value)}
              aria-label="Remark"
              placeholder="Remark (optional), for example before feed"
              className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl focus:outline-hidden focus:border-amber-500"
            />
          </div>

          <button
            type="submit"
            disabled={isSavingGrowth}
            className="w-full h-12 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {editingGrowthId !== null ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{isSavingGrowth ? 'Saving…' : 'Save'}</span>
          </button>
        </div>

            {growthError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{growthError}</p>
            )}
          </div>
        )}
      </form>
      </GrowthSheetFrame>
      )}
    </>
  );
};
