import React from 'react';
import type { FormulaModalTab } from '../FormulaSourceModal';
import {
  FORMULA_CATALOG,
} from '../../../data/formulaSources';
import {
  FetalFormulaId,
  GestationalMethodId,
} from '../../../types';
import { Check, Calculator, Sliders, Sparkles } from 'lucide-react';

export interface FormulaPregnancySectionProps {
  activeTab: FormulaModalTab;
  customAc: string;
  customAcFl: string;
  customBpd: string;
  customDays: string;
  customFl: string;
  customHc: string;
  customIntercept: string;
  customName: string;
  formulaSettings: import("../../../types").FormulaSettings;
  gestationalMethod: GestationalMethodId;
  handleSaveCustomFormula: (e: React.FormEvent) => void;
  handleSaveGestationalMethod: () => void;
  handleSelectEfwFormula: (id: FetalFormulaId) => void;
  isPregnancy: boolean;
  sandboxAc: string;
  sandboxBpd: string;
  sandboxFl: string;
  sandboxHc: string;
  setActiveTab: React.Dispatch<React.SetStateAction<FormulaModalTab>>;
  setCustomAc: React.Dispatch<React.SetStateAction<string>>;
  setCustomAcFl: React.Dispatch<React.SetStateAction<string>>;
  setCustomBpd: React.Dispatch<React.SetStateAction<string>>;
  setCustomDays: React.Dispatch<React.SetStateAction<string>>;
  setCustomFl: React.Dispatch<React.SetStateAction<string>>;
  setCustomHc: React.Dispatch<React.SetStateAction<string>>;
  setCustomIntercept: React.Dispatch<React.SetStateAction<string>>;
  setCustomName: React.Dispatch<React.SetStateAction<string>>;
  setGestationalMethod: React.Dispatch<React.SetStateAction<GestationalMethodId>>;
  setSandboxAc: React.Dispatch<React.SetStateAction<string>>;
  setSandboxBpd: React.Dispatch<React.SetStateAction<string>>;
  setSandboxFl: React.Dispatch<React.SetStateAction<string>>;
  setSandboxHc: React.Dispatch<React.SetStateAction<string>>;
  testHadlock3: {
        efwGrams: number;
        formulaUsed: string;
    } | null;
  testHadlock4: {
        efwGrams: number;
        formulaUsed: string;
    } | null;
  testIntergrowth: {
        efwGrams: number;
        formulaUsed: string;
    } | null;
  testShepard: {
        efwGrams: number;
        formulaUsed: string;
    } | null;
}

/** Pregnancy formulas section of the formula pop-up, moved out of FormulaSourceModal.tsx with its code unchanged. */
export const FormulaPregnancySection: React.FC<FormulaPregnancySectionProps> = ({
  activeTab,
  customAc,
  customAcFl,
  customBpd,
  customDays,
  customFl,
  customHc,
  customIntercept,
  customName,
  formulaSettings,
  gestationalMethod,
  handleSaveCustomFormula,
  handleSaveGestationalMethod,
  handleSelectEfwFormula,
  isPregnancy,
  sandboxAc,
  sandboxBpd,
  sandboxFl,
  sandboxHc,
  setActiveTab,
  setCustomAc,
  setCustomAcFl,
  setCustomBpd,
  setCustomDays,
  setCustomFl,
  setCustomHc,
  setCustomIntercept,
  setCustomName,
  setGestationalMethod,
  setSandboxAc,
  setSandboxBpd,
  setSandboxFl,
  setSandboxHc,
  testHadlock3,
  testHadlock4,
  testIntergrowth,
  testShepard,
}) => {
  return (
    <>
        {isPregnancy && (
          <>
            {/* Pregnancy Tab Switcher */}
            <div className="flex items-center gap-1.5 mt-4 pb-2 border-b border-stone-100 dark:border-stone-800 overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => setActiveTab('efw')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'efw'
                    ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-stone-800'
                }`}
              >
                Fetal EFW Formulas ({formulaSettings.fetalEfwFormula.toUpperCase()})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('gestational')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === 'gestational'
                    ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-stone-800'
                }`}
              >
                Gestational Age Methods
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('fetal-sandbox')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'fetal-sandbox'
                    ? 'bg-amber-800 dark:bg-amber-700 text-white shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-stone-800'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Fetal EFW Sandbox</span>
              </button>
            </div>

            {/* PREGNANCY TAB 1: FETAL EFW FORMULAS */}
            {activeTab === 'efw' && (
              <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  Ultrasound estimation of fetal weight relies on multivariable regression models. Select your preferred clinical standard or calibrate custom coefficients for your clinic:
                </p>

                <div className="space-y-3">
                  {FORMULA_CATALOG.filter((f) => f.id !== 'custom').map((f) => {
                    const isSelected = formulaSettings.fetalEfwFormula === f.id;
                    return (
                      <div
                        key={f.id}
                        onClick={() => handleSelectEfwFormula(f.id)}
                        className={`p-4 rounded-2xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/30 ring-1 ring-amber-400 dark:ring-amber-600'
                            : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 bg-white dark:bg-stone-800/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-stone-900 dark:text-white">{f.name}</h4>
                              <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">({f.year})</span>
                            </div>
                            <span className="text-xs text-amber-900 dark:text-amber-400 font-medium block mt-0.5">
                              {f.source}
                            </span>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'border-amber-600 bg-amber-600 text-white'
                                : 'border-stone-300 dark:border-stone-600'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                        </div>

                        <div className="mt-2.5 p-2.5 bg-stone-50 dark:bg-stone-800 rounded-xl font-mono text-[0.6875rem] text-stone-800 dark:text-stone-200 border border-stone-200/60 dark:border-stone-700/60 overflow-x-auto">
                          {f.equationDisplay}
                        </div>

                        <p className="text-xs text-stone-600 dark:text-stone-400 mt-2 leading-relaxed">
                          {f.clinicalNotes}
                        </p>

                        <div className="mt-2 pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between text-[0.6875rem] text-stone-500 dark:text-stone-400 gap-1">
                          <span>
                            Requires: <strong>{f.requiredParameters.join(', ')}</strong>
                          </span>
                          <span className="italic">{f.recommendedFor}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Custom Formula Builder */}
                <div className="border border-stone-200 dark:border-stone-800 rounded-2xl p-4 bg-stone-50/50 dark:bg-stone-800/40">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-stone-900 dark:text-white">
                        Configure Custom Formula Coefficients
                      </h4>
                    </div>
                    <span className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                      Log10 Polynomial Model
                    </span>
                  </div>

                  <form onSubmit={handleSaveCustomFormula} className="space-y-3">
                    <div>
                      <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                        Formula Name / Clinic Protocol
                      </label>
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>
                        <label className="block text-[0.625rem] text-stone-500 dark:text-stone-400 mb-0.5">
                          Base Intercept (a)
                        </label>
                        <input
                          type="number" inputMode="decimal"
                          step="0.0001"
                          value={customIntercept}
                          onChange={(e) => setCustomIntercept(e.target.value)}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[0.625rem] text-stone-500 dark:text-stone-400 mb-0.5">
                          AC Coeff (b)
                        </label>
                        <input
                          type="number" inputMode="decimal"
                          step="0.0001"
                          value={customAc}
                          onChange={(e) => setCustomAc(e.target.value)}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[0.625rem] text-stone-500 dark:text-stone-400 mb-0.5">
                          FL Coeff (c)
                        </label>
                        <input
                          type="number" inputMode="decimal"
                          step="0.0001"
                          value={customFl}
                          onChange={(e) => setCustomFl(e.target.value)}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[0.625rem] text-stone-500 dark:text-stone-400 mb-0.5">
                          HC Coeff (d)
                        </label>
                        <input
                          type="number" inputMode="decimal"
                          step="0.0001"
                          value={customHc}
                          onChange={(e) => setCustomHc(e.target.value)}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[0.625rem] text-stone-500 dark:text-stone-400 mb-0.5">
                          BPD Coeff (e)
                        </label>
                        <input
                          type="number" inputMode="decimal"
                          step="0.0001"
                          value={customBpd}
                          onChange={(e) => setCustomBpd(e.target.value)}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg font-mono"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[0.625rem] text-stone-500 dark:text-stone-400 mb-0.5">
                          AC · FL Interaction (f)
                        </label>
                        <input
                          type="number" inputMode="decimal"
                          step="0.00001"
                          value={customAcFl}
                          onChange={(e) => setCustomAcFl(e.target.value)}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg font-mono"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-800 hover:bg-amber-900 dark:bg-amber-700 dark:hover:bg-amber-600 rounded-xl transition-colors shadow-xs cursor-pointer"
                      >
                        Activate Custom Formula
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* PREGNANCY TAB 2: GESTATIONAL AGE METHODS */}
            {activeTab === 'gestational' && (
              <div className="mt-4 space-y-4">
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  Standard clinical calculations establish estimated due dates and gestational age based on specific biological assumptions regarding follicular phases:
                </p>

                <div className="space-y-3">
                  {/* Naegele's rule */}
                  <div
                    onClick={() => setGestationalMethod('naegele')}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                      gestationalMethod === 'naegele'
                        ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/30 ring-1 ring-amber-400 dark:ring-amber-600'
                        : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-800/40 hover:border-stone-300 dark:hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-stone-900 dark:text-white">
                        Naegele’s Rule (Standard 280 Days)
                      </h4>
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          gestationalMethod === 'naegele'
                            ? 'border-amber-600 bg-amber-600 text-white'
                            : 'border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {gestationalMethod === 'naegele' && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </div>
                    <div className="mt-1.5 font-mono text-[0.6875rem] text-stone-700 dark:text-stone-300 bg-stone-50 dark:bg-stone-800 p-2 rounded-xl border border-stone-200/60 dark:border-stone-700/60">
                      Gestational Age = Days since LMP = (Due Date − 280 Days)
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5">
                      The universal standard used by ACOG assuming a standard 28-day cycle with ovulation on Day 14 (40 weeks total).
                    </p>
                  </div>

                  {/* Mittendorf-Williams */}
                  <div
                    onClick={() => setGestationalMethod('mittendorf')}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                      gestationalMethod === 'mittendorf'
                        ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/30 ring-1 ring-amber-400 dark:ring-amber-600'
                        : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-800/40 hover:border-stone-300 dark:hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-stone-900 dark:text-white">
                        Mittendorf-Williams Rule (288 Days)
                      </h4>
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          gestationalMethod === 'mittendorf'
                            ? 'border-amber-600 bg-amber-600 text-white'
                            : 'border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {gestationalMethod === 'mittendorf' && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </div>
                    <div className="mt-1.5 font-mono text-[0.6875rem] text-stone-700 dark:text-stone-300 bg-stone-50 dark:bg-stone-800 p-2 rounded-xl border border-stone-200/60 dark:border-stone-700/60">
                      Primigravida Duration = LMP + 288 Days (41 weeks + 1 day)
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5">
                      Published in Obstetrics &amp; Gynecology (1990). Demonstrates that healthy first-time mothers naturally average 8 days longer than Naegele&apos;s model.
                    </p>
                  </div>

                  {/* Custom Days */}
                  <div
                    onClick={() => setGestationalMethod('customDays')}
                    className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                      gestationalMethod === 'customDays'
                        ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/30 ring-1 ring-amber-400 dark:ring-amber-600'
                        : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-800/40 hover:border-stone-300 dark:hover:border-stone-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-stone-900 dark:text-white">
                        Custom Cycle Length / IVF Calibrated Days
                      </h4>
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                          gestationalMethod === 'customDays'
                            ? 'border-amber-600 bg-amber-600 text-white'
                            : 'border-stone-300 dark:border-stone-600'
                        }`}
                      >
                        {gestationalMethod === 'customDays' && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                      Adjust duration for longer/shorter menstrual cycles (e.g. 35-day cycle: 287 days) or exact IVF 5-day blastocyst embryo transfer (266 days from retrieval).
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Total Pregnancy Days:
                      </label>
                      <input
                        type="number" inputMode="decimal"
                        min="250"
                        max="310"
                        value={customDays}
                        onChange={(e) => setCustomDays(e.target.value)}
                        className="w-24 px-2 py-1 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-lg font-mono"
                      />
                      <span className="text-xs text-stone-500 dark:text-stone-400">
                        days ({((parseInt(customDays, 10) || 280) / 7).toFixed(1)} weeks)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleSaveGestationalMethod}
                    className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white dark:text-stone-900 rounded-xl transition-colors shadow-xs cursor-pointer"
                  >
                    Save Gestational Method
                  </button>
                </div>
              </div>
            )}

            {/* PREGNANCY TAB 3: FETAL EFW SANDBOX */}
            {activeTab === 'fetal-sandbox' && (
              <div className="mt-4 space-y-4">
                <div className="p-3 bg-amber-50/60 dark:bg-amber-950/30 rounded-xl border border-amber-200/60 dark:border-amber-900/40 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2">
                  <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Live Fetal EFW Sandbox:</strong> Enter test ultrasound millimeter biometrics to compare how different fetal clinical models compute estimated fetal weight simultaneously.
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      BPD (mm)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      value={sandboxBpd}
                      onChange={(e) => setSandboxBpd(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      HC (mm)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      value={sandboxHc}
                      onChange={(e) => setSandboxHc(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      AC (mm)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      value={sandboxAc}
                      onChange={(e) => setSandboxAc(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[0.6875rem] font-semibold text-stone-700 dark:text-stone-300 mb-1">
                      FL (mm)
                    </label>
                    <input
                      type="number" inputMode="decimal"
                      value={sandboxFl}
                      onChange={(e) => setSandboxFl(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white rounded-xl font-mono"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-stone-700">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-stone-50 dark:bg-stone-800 border-b border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 font-semibold text-[0.6875rem]">
                        <th className="py-2.5 px-3">Formula Standard</th>
                        <th className="py-2.5 px-3">Estimated Weight</th>
                        <th className="py-2.5 px-3">Imperial Equivalent</th>
                        <th className="py-2.5 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800 font-mono text-xs">
                      <tr
                        className={
                          formulaSettings.fetalEfwFormula === 'hadlock4'
                            ? 'bg-amber-50/40 dark:bg-amber-950/20 font-bold'
                            : ''
                        }
                      >
                        <td className="py-2 px-3 font-sans text-stone-800 dark:text-stone-200">
                          Hadlock 4-Parameter (1985)
                        </td>
                        <td className="py-2 px-3 text-stone-900 dark:text-white">
                          {testHadlock4 ? `${testHadlock4.efwGrams} g` : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-600 dark:text-stone-400">
                          {testHadlock4 ? `${(testHadlock4.efwGrams * 0.035274).toFixed(1)} oz` : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-sans text-[0.6875rem] text-amber-800 dark:text-amber-400">
                          {formulaSettings.fetalEfwFormula === 'hadlock4' ? 'Active' : ''}
                        </td>
                      </tr>
                      <tr
                        className={
                          formulaSettings.fetalEfwFormula === 'hadlock3'
                            ? 'bg-amber-50/40 dark:bg-amber-950/20 font-bold'
                            : ''
                        }
                      >
                        <td className="py-2 px-3 font-sans text-stone-800 dark:text-stone-200">
                          Hadlock 3-Parameter (1984)
                        </td>
                        <td className="py-2 px-3 text-stone-900 dark:text-white">
                          {testHadlock3 ? `${testHadlock3.efwGrams} g` : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-600 dark:text-stone-400">
                          {testHadlock3 ? `${(testHadlock3.efwGrams * 0.035274).toFixed(1)} oz` : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-sans text-[0.6875rem] text-amber-800 dark:text-amber-400">
                          {formulaSettings.fetalEfwFormula === 'hadlock3' ? 'Active' : ''}
                        </td>
                      </tr>
                      <tr
                        className={
                          formulaSettings.fetalEfwFormula === 'shepard'
                            ? 'bg-amber-50/40 dark:bg-amber-950/20 font-bold'
                            : ''
                        }
                      >
                        <td className="py-2 px-3 font-sans text-stone-800 dark:text-stone-200">
                          Shepard &amp; Warsof (1982)
                        </td>
                        <td className="py-2 px-3 text-stone-900 dark:text-white">
                          {testShepard ? `${testShepard.efwGrams} g` : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-600 dark:text-stone-400">
                          {testShepard ? `${(testShepard.efwGrams * 0.035274).toFixed(1)} oz` : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-sans text-[0.6875rem] text-amber-800 dark:text-amber-400">
                          {formulaSettings.fetalEfwFormula === 'shepard' ? 'Active' : ''}
                        </td>
                      </tr>
                      <tr
                        className={
                          formulaSettings.fetalEfwFormula === 'intergrowth21'
                            ? 'bg-amber-50/40 dark:bg-amber-950/20 font-bold'
                            : ''
                        }
                      >
                        <td className="py-2 px-3 font-sans text-stone-800 dark:text-stone-200">
                          INTERGROWTH-21st (2014)
                        </td>
                        <td className="py-2 px-3 text-stone-900 dark:text-white">
                          {testIntergrowth ? `${testIntergrowth.efwGrams} g` : '—'}
                        </td>
                        <td className="py-2 px-3 text-stone-600 dark:text-stone-400">
                          {testIntergrowth
                            ? `${(testIntergrowth.efwGrams * 0.035274).toFixed(1)} oz`
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-sans text-[0.6875rem] text-amber-800 dark:text-amber-400">
                          {formulaSettings.fetalEfwFormula === 'intergrowth21' ? 'Active' : ''}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
    </>
  );
};
