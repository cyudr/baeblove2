import { perFeedTargetFor } from '../../utils/feedSizeLimits';
import React, { useEffect, useState } from 'react';
import { computeDailyMilkRange } from '../../utils/milkTargets';
import { useApp } from '../../context/AppContext';
import {
  calculateDynamicEFW,
} from '../../data/formulaSources';
import {
  calculatePercentile,
  getActiveGrowthStandard,
  getInterpolatedWHOPoint,
} from '../../data/growthStandards';
import { APP_CONFIG } from '../../appConfig';
import { MIN_MILK_TARGET_AGE_DAYS } from '../../utils/careInterpreter';
import { DAYS_PER_MONTH } from '../../utils/ageCalculator';
import {
  DEFAULT_GROWTH_FORMULA_CONFIG,
} from '../../utils/growthSmoothing';
import { sanitizeTrendDays } from '../../utils/weightTrend';
import {
  FetalFormulaId,
  GestationalMethodId,
  CustomFormulaConfig,
  GrowthSmoothingMethod,
} from '../../types';
import { X, BookOpen } from 'lucide-react';
import { FormulaBabySection } from './formulaSource/FormulaBabySection';
import { FormulaPregnancySection } from './formulaSource/FormulaPregnancySection';
import { backdropClose } from '../../utils/backdropClose';

interface FormulaSourceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type PregnancyFormulaTab = 'efw' | 'gestational' | 'fetal-sandbox';
type BabyFormulaTab = 'who' | 'pediatric-formulas' | 'baby-sandbox';
export type FormulaModalTab = PregnancyFormulaTab | BabyFormulaTab;

export const FormulaSourceModal: React.FC<FormulaSourceModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    activeProfile,
    formulaSettings,
    updateFormulaSettings,
    unitSystem,
    activeMilkFormulaConfig,
    activeGrowthFormulaConfig,
    saveGrowthFormulaConfig,
    resetGrowthFormulaConfigToDefaults,
  } = useApp();

  const isPregnancy = activeProfile?.type === 'fetal';
  const isBaby = activeProfile?.type === 'baby';
  const growthStd = getActiveGrowthStandard();
  const [innerLowKey, innerHighKey] = growthStd.innerBand;
  const bandRange = (pt: { p50: number; p10?: number; p15: number; p85: number; p90?: number }) => ({
    low: pt[innerLowKey] ?? pt.p15,
    high: pt[innerHighKey] ?? pt.p85,
  });

  const [activeTab, setActiveTab] = useState<FormulaModalTab>(
    isPregnancy ? 'efw' : 'who'
  );

  // Sync tab strictly to the active profile type whenever modal opens or profile switches
  useEffect(() => {
    if (!isOpen) return;
    if (isPregnancy) {
      setActiveTab((prev) =>
        prev === 'efw' || prev === 'gestational' || prev === 'fetal-sandbox' ? prev : 'efw'
      );
    } else if (isBaby) {
      setActiveTab((prev) =>
        prev === 'who' || prev === 'pediatric-formulas' || prev === 'baby-sandbox' ? prev : 'who'
      );
    }
  }, [isOpen, isPregnancy, isBaby]);

  // Custom fetal EFW formula inputs (Pregnancy profile only)
  const [customName, setCustomName] = useState(formulaSettings.customFormula.name);
  const [customIntercept, setCustomIntercept] = useState(
    formulaSettings.customFormula.baseIntercept.toString()
  );
  const [customAc, setCustomAc] = useState(formulaSettings.customFormula.acCoeff.toString());
  const [customFl, setCustomFl] = useState(formulaSettings.customFormula.flCoeff.toString());
  const [customHc, setCustomHc] = useState(formulaSettings.customFormula.hcCoeff.toString());
  const [customBpd, setCustomBpd] = useState(formulaSettings.customFormula.bpdCoeff.toString());
  const [customAcFl, setCustomAcFl] = useState(
    formulaSettings.customFormula.acFlInteractionCoeff.toString()
  );

  // Gestational settings (Pregnancy profile only)
  const [gestationalMethod, setGestationalMethod] = useState<GestationalMethodId>(
    formulaSettings.gestationalMethod
  );
  const [customDays, setCustomDays] = useState(formulaSettings.customGestationalDays.toString());

  // Fetal sandbox inputs (Pregnancy profile only)
  const [sandboxBpd, setSandboxBpd] = useState('72');
  const [sandboxHc, setSandboxHc] = useState('265');
  const [sandboxAc, setSandboxAc] = useState('245');
  const [sandboxFl, setSandboxFl] = useState('54');

  // Baby/Toddler WHO & Feeding sandbox inputs (Baby profile only)
  const [babySandboxAgeMonths, setBabySandboxAgeMonths] = useState('3');
  const [babySandboxGender, setBabySandboxGender] = useState<'boy' | 'girl'>(
    activeProfile?.gender === 'girl' ? 'girl' : 'boy'
  );
  const [babySandboxWeightKg, setBabySandboxWeightKg] = useState('6.2');
  const [babySandboxLengthCm, setBabySandboxLengthCm] = useState('61.0');
  const [babySandboxHcCm, setBabySandboxHcCm] = useState('40.5');

  // Growth smoothing & velocity config inputs (`public."appConfig"` columns: growthSmooth, growthDays, velocityDays)
  const [growthSmoothInput, setGrowthSmoothInput] = useState<GrowthSmoothingMethod>(
    activeGrowthFormulaConfig.growthSmooth
  );
  const [growthDaysInput, setGrowthDaysInput] = useState<string>(
    String(activeGrowthFormulaConfig.growthDays)
  );
  const [velocityDaysInput, setVelocityDaysInput] = useState<string>(
    String(activeGrowthFormulaConfig.velocityDays)
  );
  const savedTrendDays = sanitizeTrendDays(formulaSettings.projectionTrendDays);
  const [trendDaysInput, setTrendDaysInput] = useState<number>(savedTrendDays);
  const [isSavingGrowthFormula, setIsSavingGrowthFormula] = useState(false);
  const [growthFormulaFeedback, setGrowthFormulaFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (isBaby && activeProfile) {
      setBabySandboxGender(activeProfile.gender === 'girl' ? 'girl' : 'boy');
    }
  }, [isBaby, activeProfile]);

  useEffect(() => {
    if (!isOpen) return;
    setGrowthSmoothInput(activeGrowthFormulaConfig.growthSmooth);
    setGrowthDaysInput(String(activeGrowthFormulaConfig.growthDays));
    setVelocityDaysInput(String(activeGrowthFormulaConfig.velocityDays));
    setTrendDaysInput(savedTrendDays);
    setGrowthFormulaFeedback(null);
  }, [
    isOpen,
    savedTrendDays,
    activeGrowthFormulaConfig.growthSmooth,
    activeGrowthFormulaConfig.growthDays,
    activeGrowthFormulaConfig.velocityDays,
  ]);

  if (!isOpen) return null;

  const handleSaveGrowthFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrowthFormulaFeedback(null);
    const parsedGrowthDays = Math.max(
      APP_CONFIG.clinical.weightProjection.minWindowDays,
      Math.min(
        APP_CONFIG.clinical.weightProjection.maxWindowDays,
        Math.round(Number(growthDaysInput) || DEFAULT_GROWTH_FORMULA_CONFIG.growthDays)
      )
    );
    const parsedVelocityDays = Math.max(
      APP_CONFIG.clinical.weightProjection.minWindowDays,
      Math.min(
        APP_CONFIG.clinical.weightProjection.maxWindowDays,
        Math.round(Number(velocityDaysInput) || DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays)
      )
    );
    setGrowthDaysInput(String(parsedGrowthDays));
    setVelocityDaysInput(String(parsedVelocityDays));

    if (trendDaysInput !== savedTrendDays) updateFormulaSettings({ projectionTrendDays: trendDaysInput });

    setIsSavingGrowthFormula(true);
    try {
      const res = await saveGrowthFormulaConfig({
        growthSmooth: growthSmoothInput,
        growthDays: parsedGrowthDays,
        velocityDays: parsedVelocityDays,
      });
      if (res.error) {
        setGrowthFormulaFeedback({ type: 'error', message: res.error });
      } else {
        setGrowthFormulaFeedback({
          type: 'success',
          message: 'Saved growth smoothing, weight gain and projection settings.',
        });
      }
    } finally {
      setIsSavingGrowthFormula(false);
    }
  };

  const handleResetGrowthFormula = async () => {
    setGrowthFormulaFeedback(null);
    const defaultTrendDays = sanitizeTrendDays(undefined);
    setTrendDaysInput(defaultTrendDays);
    if (savedTrendDays !== defaultTrendDays) updateFormulaSettings({ projectionTrendDays: defaultTrendDays });
    setIsSavingGrowthFormula(true);
    try {
      const res = await resetGrowthFormulaConfigToDefaults();
      if (res.error) {
        setGrowthFormulaFeedback({ type: 'error', message: res.error });
      } else {
        setGrowthSmoothInput(DEFAULT_GROWTH_FORMULA_CONFIG.growthSmooth);
        setGrowthDaysInput(String(DEFAULT_GROWTH_FORMULA_CONFIG.growthDays));
        setVelocityDaysInput(String(DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays));
        setGrowthFormulaFeedback({
          type: 'success',
          message: `Restored defaults (${DEFAULT_GROWTH_FORMULA_CONFIG.growthDays}-day LOESS, ${DEFAULT_GROWTH_FORMULA_CONFIG.velocityDays}-day weight gain).`,
        });
      }
    } finally {
      setIsSavingGrowthFormula(false);
    }
  };

  const handleSelectEfwFormula = (id: FetalFormulaId) => {
    updateFormulaSettings({ fetalEfwFormula: id });
  };

  const handleSaveCustomFormula = (e: React.FormEvent) => {
    e.preventDefault();
    const newConfig: CustomFormulaConfig = {
      name: customName.trim() || 'Custom Formula',
      equationDescription: 'User-calibrated biometric regression model',
      baseIntercept: parseFloat(customIntercept) || 1.35,
      acCoeff: parseFloat(customAc) || 0.042,
      flCoeff: parseFloat(customFl) || 0.174,
      hcCoeff: parseFloat(customHc) || 0.006,
      bpdCoeff: parseFloat(customBpd) || 0.0006,
      acFlInteractionCoeff: parseFloat(customAcFl) || -0.0038,
    };
    updateFormulaSettings({
      fetalEfwFormula: 'custom',
      customFormula: newConfig,
    });
  };

  const handleSaveGestationalMethod = () => {
    updateFormulaSettings({
      gestationalMethod,
      customGestationalDays: parseInt(customDays, 10) || 280,
    });
  };

  // Fetal sandbox computations (used only in Pregnancy profile)
  const bpdNum = parseFloat(sandboxBpd) || undefined;
  const hcNum = parseFloat(sandboxHc) || undefined;
  const acNum = parseFloat(sandboxAc) || undefined;
  const flNum = parseFloat(sandboxFl) || undefined;

  const testHadlock4 = isPregnancy
    ? calculateDynamicEFW(
        { bpdMm: bpdNum, hcMm: hcNum, acMm: acNum, flMm: flNum },
        { ...formulaSettings, fetalEfwFormula: 'hadlock4' }
      )
    : null;

  const testHadlock3 = isPregnancy
    ? calculateDynamicEFW(
        { bpdMm: bpdNum, hcMm: hcNum, acMm: acNum, flMm: flNum },
        { ...formulaSettings, fetalEfwFormula: 'hadlock3' }
      )
    : null;

  const testShepard = isPregnancy
    ? calculateDynamicEFW(
        { bpdMm: bpdNum, hcMm: hcNum, acMm: acNum, flMm: flNum },
        { ...formulaSettings, fetalEfwFormula: 'shepard' }
      )
    : null;

  const testIntergrowth = isPregnancy
    ? calculateDynamicEFW(
        { bpdMm: bpdNum, hcMm: hcNum, acMm: acNum, flMm: flNum },
        { ...formulaSettings, fetalEfwFormula: 'intergrowth21' }
      )
    : null;

  // Baby/Toddler WHO & Milk Target sandbox computations (used only in Baby profile)
  const parsedBabyAge = Math.min(60, Math.max(0, parseFloat(babySandboxAgeMonths) || 0));
  const parsedBabyWeight = parseFloat(babySandboxWeightKg);
  const parsedBabyLength = parseFloat(babySandboxLengthCm);
  const parsedBabyHc = parseFloat(babySandboxHcCm);

  const babyWeightPoint = isBaby
    ? getInterpolatedWHOPoint(parsedBabyAge, 'weight', babySandboxGender)
    : null;
  const babyLengthPoint = isBaby
    ? getInterpolatedWHOPoint(parsedBabyAge, 'length', babySandboxGender)
    : null;
  const babyHcPoint = isBaby
    ? getInterpolatedWHOPoint(parsedBabyAge, 'headCircumference', babySandboxGender)
    : null;

  const babyWeightResult =
    isBaby && Number.isFinite(parsedBabyWeight) && parsedBabyWeight > 0
      ? calculatePercentile(parsedBabyWeight, parsedBabyAge, 'weight', babySandboxGender)
      : null;
  const babyLengthResult =
    isBaby && Number.isFinite(parsedBabyLength) && parsedBabyLength > 0
      ? calculatePercentile(parsedBabyLength, parsedBabyAge, 'length', babySandboxGender)
      : null;
  const babyHcResult =
    isBaby && Number.isFinite(parsedBabyHc) && parsedBabyHc > 0
      ? calculatePercentile(parsedBabyHc, parsedBabyAge, 'headCircumference', babySandboxGender)
      : null;

  const babySandboxAgeDays = parsedBabyAge * DAYS_PER_MONTH;
  const isSandboxMilkTargetEligible = babySandboxAgeDays >= MIN_MILK_TARGET_AGE_DAYS;

  // Same rules as the Routine tab (daily cap, toddler range): src/utils/milkTargets.ts.
  const sandboxMilkRange =
    isBaby && isSandboxMilkTargetEligible
      ? computeDailyMilkRange({
          weightKg: parsedBabyWeight,
          ageDays: Number.isFinite(babySandboxAgeDays) ? babySandboxAgeDays : null,
          minRateMlPerKg: activeMilkFormulaConfig.minMlPerKg,
          maxRateMlPerKg: activeMilkFormulaConfig.maxMlPerKg,
          targetPct: activeMilkFormulaConfig.targetRangePct,
        })
      : null;
  const milkMinMl = sandboxMilkRange ? sandboxMilkRange.minMl : null;
  const milkMaxMl = sandboxMilkRange ? sandboxMilkRange.maxMl : null;
  const milkTargetMl = sandboxMilkRange ? sandboxMilkRange.targetMl : null;
  const milkPerFeed = perFeedTargetFor(
    { targetMl: milkTargetMl, minMl: milkMinMl, maxMl: milkMaxMl },
    activeMilkFormulaConfig.feedsPerDay,
    activeMilkFormulaConfig
  );

  return (
    <div className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs" {...backdropClose(onClose)}>
      <div className="bae-panel bg-white dark:bg-stone-900 rounded-3xl max-w-3xl w-full p-6 md:p-8 shadow-2xl border border-stone-200 dark:border-stone-800 relative transition-colors">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                isPregnancy
                  ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-stone-900 dark:text-white">
                {isPregnancy
                  ? 'Fetal Development Formulas & Clinical Sources'
                  : isBaby
                    ? 'Infant & Toddler Growth Formulas & Sources'
                    : 'Clinical Data Formulas & Scientific Sources'}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {isPregnancy
                  ? 'Ultrasound biometric regressions, gestational dating methods, and peer-reviewed prenatal citations.'
                  : isBaby
                    ? 'WHO 2006 child growth standards, feeding volume targets, and pediatric clinical formulas.'
                    : 'Select a pregnancy or baby/toddler profile to inspect its corresponding clinical formulas.'}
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

        {/* Empty state if no active profile is selected */}
        {!activeProfile && (
          <div className="mt-6 p-6 rounded-2xl border border-dashed border-stone-200 dark:border-stone-700 text-center space-y-2">
            <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
              No active profile selected
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Add or select a <strong>Pregnancy</strong> profile to view fetal biometric &amp; gestational formulas, or a <strong>Baby / Toddler</strong> profile to view WHO LMS growth &amp; infant feeding formulas.
            </p>
          </div>
        )}

        {/* ================================================================ */}
        {/* PREGNANCY PROFILE ONLY: FETAL DEVELOPMENT FORMULAS               */}
        {/* ================================================================ */}
        <FormulaPregnancySection
          activeTab={activeTab}
          customAc={customAc}
          customAcFl={customAcFl}
          customBpd={customBpd}
          customDays={customDays}
          customFl={customFl}
          customHc={customHc}
          customIntercept={customIntercept}
          customName={customName}
          formulaSettings={formulaSettings}
          gestationalMethod={gestationalMethod}
          handleSaveCustomFormula={handleSaveCustomFormula}
          handleSaveGestationalMethod={handleSaveGestationalMethod}
          handleSelectEfwFormula={handleSelectEfwFormula}
          isPregnancy={isPregnancy}
          sandboxAc={sandboxAc}
          sandboxBpd={sandboxBpd}
          sandboxFl={sandboxFl}
          sandboxHc={sandboxHc}
          setActiveTab={setActiveTab}
          setCustomAc={setCustomAc}
          setCustomAcFl={setCustomAcFl}
          setCustomBpd={setCustomBpd}
          setCustomDays={setCustomDays}
          setCustomFl={setCustomFl}
          setCustomHc={setCustomHc}
          setCustomIntercept={setCustomIntercept}
          setCustomName={setCustomName}
          setGestationalMethod={setGestationalMethod}
          setSandboxAc={setSandboxAc}
          setSandboxBpd={setSandboxBpd}
          setSandboxFl={setSandboxFl}
          setSandboxHc={setSandboxHc}
          testHadlock3={testHadlock3}
          testHadlock4={testHadlock4}
          testIntergrowth={testIntergrowth}
          testShepard={testShepard}
        />

        {/* ================================================================ */}
        {/* BABY / TODDLER PROFILE ONLY: INFANT, BABY & TODDLER FORMULAS     */}
        {/* ================================================================ */}
        <FormulaBabySection
          activeGrowthFormulaConfig={activeGrowthFormulaConfig}
          activeMilkFormulaConfig={activeMilkFormulaConfig}
          activeTab={activeTab}
          babyHcPoint={babyHcPoint}
          babyHcResult={babyHcResult}
          babyLengthPoint={babyLengthPoint}
          babyLengthResult={babyLengthResult}
          babySandboxAgeMonths={babySandboxAgeMonths}
          babySandboxGender={babySandboxGender}
          babySandboxHcCm={babySandboxHcCm}
          babySandboxLengthCm={babySandboxLengthCm}
          babySandboxWeightKg={babySandboxWeightKg}
          babyWeightPoint={babyWeightPoint}
          babyWeightResult={babyWeightResult}
          bandRange={bandRange}
          growthDaysInput={growthDaysInput}
          growthFormulaFeedback={growthFormulaFeedback}
          growthSmoothInput={growthSmoothInput}
          growthStd={growthStd}
          handleResetGrowthFormula={handleResetGrowthFormula}
          handleSaveGrowthFormula={handleSaveGrowthFormula}
          isBaby={isBaby}
          isSandboxMilkTargetEligible={isSandboxMilkTargetEligible}
          isSavingGrowthFormula={isSavingGrowthFormula}
          milkMaxMl={milkMaxMl}
          milkMinMl={milkMinMl}
          milkPerFeed={milkPerFeed}
          milkTargetMl={milkTargetMl}
          setActiveTab={setActiveTab}
          setBabySandboxAgeMonths={setBabySandboxAgeMonths}
          setBabySandboxGender={setBabySandboxGender}
          setBabySandboxHcCm={setBabySandboxHcCm}
          setBabySandboxLengthCm={setBabySandboxLengthCm}
          setBabySandboxWeightKg={setBabySandboxWeightKg}
          setGrowthDaysInput={setGrowthDaysInput}
          setGrowthSmoothInput={setGrowthSmoothInput}
          setVelocityDaysInput={setVelocityDaysInput}
          unitSystem={unitSystem}
          updateFormulaSettings={updateFormulaSettings}
          velocityDaysInput={velocityDaysInput}
          trendDaysInput={trendDaysInput}
          setTrendDaysInput={setTrendDaysInput}
          savedTrendDays={savedTrendDays}
        />

        {/* Footer */}
        <div className="flex items-center justify-between pt-4 mt-4 border-t border-stone-100 dark:border-stone-800 text-xs">
          <span className="text-stone-500 dark:text-stone-400">
            {isPregnancy ? (
              <>
                Active: <strong>{formulaSettings.fetalEfwFormula.toUpperCase()}</strong> ·{' '}
                {formulaSettings.gestationalMethod}
              </>
            ) : isBaby ? (
              <>
                Active: <strong>{growthStd.name}</strong> ·{' '}
                {activeProfile?.gender === 'girl' ? 'Girls' : 'Boys'} Standard
              </>
            ) : (
              'Select a profile to view clinical standards'
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors shadow-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
