import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { UnitSystem } from '../../../types';
import { UnitConverter } from '../../../data/growthStandards';
import type { PopupCardType } from '../CardDetailPopupModal';

export interface CardDetailFetalSectionsProps {
  chartContent: React.ReactNode;
  data: {
        weightKg?: number;
        smoothedWeightKg?: number;
        smoothingBadgeLabel?: string;
        weightPct?: number;
        weightVelocityLabel?: string;
        weightVelocityDays?: number;
        weightZScore?: string;
        lengthCm?: number;
        lengthPct?: number;
        headCircumferenceCm?: number;
        hcPct?: number;
        completedMilestonesCount?: number;
        totalMilestonesCount?: number;
        currentBabyWeeks?: number;
        currentBabyMonth?: number;
        gestationalWeeks?: number;
        gestationalDays?: number;
        efwGrams?: number;
        fetalBpdMm?: number;
        fetalHcMm?: number;
        fetalAcMm?: number;
        fetalFlMm?: number;
        fetalScanDate?: string;
        fruitEmoji?: string;
        fruitName?: string;
        fruitLength?: string;
        kicksCount?: number;
        milestoneItem?: {
            id: string;
            title: string;
            description: string;
            category: string;
            tips?: string;
            recommendation?: string;
            whenToConsult?: string;
        };
        pointerTitle?: string;
        pointerCategory?: string;
        pointerBadge?: string;
        pointerDesc?: string;
        pointerMetrics?: Array<{
            label: string;
            value: string;
            sub?: string;
        }>;
        pointerEvidence?: string;
        pointerActionSteps?: string[];
        pointerWhenToConsult?: string;
    };
  type: PopupCardType;
  unitSystem: UnitSystem;
}

/** Pregnancy sections of the card detail pop-up (age, weight, size, kicks, stage), moved out of CardDetailPopupModal.tsx with its code unchanged. */
export const CardDetailFetalSections: React.FC<CardDetailFetalSectionsProps> = ({ chartContent, data, type, unitSystem }) => {
  return (
    <>
          {type === 'fetal-gestational-age' && (
            <>
              <div className="bg-amber-50/60 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/70 dark:border-amber-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                    Gestational Progress
                  </span>
                  <span className="text-[0.6875rem] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                    Trimester 3
                  </span>
                </div>
                <div className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  Week {data.gestationalWeeks || 28}, Day {data.gestationalDays || 0}
                </div>

                {/* Trimester visual progress */}
                <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[0.625rem] font-semibold">
                  <div className="py-1 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                    Tri 1 (Weeks 1-13) ✓
                  </div>
                  <div className="py-1 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                    Tri 2 (Weeks 14-26) ✓
                  </div>
                  <div className="py-1 rounded-md bg-amber-500 text-white font-bold shadow-xs">
                    Tri 3 (Active)
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60 text-xs space-y-1">
                <div className="font-semibold text-stone-900 dark:text-white flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Lung Surfactant Milestone
                </div>
                <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-relaxed">
                  Type II cells in the fetal lungs begin producing surfactant to keep air sacs inflated; viability exceeds 95% with specialized neonatal care.
                </p>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Week 28 Clinical Recommendations
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-start gap-2">
                    <span className="text-base">🩺</span>
                    <div>
                      <span className="font-semibold text-rose-950 dark:text-rose-200">
                        1-Hour Glucose Challenge & Tdap
                      </span>
                      <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">
                        Routine screening for gestational diabetes and Tdap vaccine to pass whooping cough antibodies to baby.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ===================== FETAL EFW ===================== */}
          {type === 'fetal-efw' && (
            <>
              <div className="bg-emerald-50/60 dark:bg-emerald-950/30 rounded-2xl p-4 border border-emerald-200/70 dark:border-emerald-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                    Estimated Fetal Weight (EFW)
                  </span>
                  <span className="text-[0.6875rem] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    Hadlock 4 Formula
                  </span>
                </div>
                <div className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  {data.efwGrams ? UnitConverter.formatFetalWeight(data.efwGrams, unitSystem) : '1,040 g'}
                </div>
                <p className="text-[0.6875rem] text-emerald-800 dark:text-emerald-300 mt-1">
                  Plotted at the 50th percentile for 28 weeks (+/- 10% ultrasound standard error).
                </p>
              </div>

              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60 text-xs">
                <div className="font-semibold text-stone-900 dark:text-white mb-1.5">
                  Ultrasound Biometrics Parameters{data.fetalScanDate ? ` (${data.fetalScanDate})` : ''}:
                </div>
                <div className="grid grid-cols-2 gap-2 text-[0.6875rem] text-stone-600 dark:text-stone-300">
                  <div><strong>BPD:</strong> {data.fetalBpdMm ? `${data.fetalBpdMm} mm` : '—'} (Biparietal Diameter)</div>
                  <div><strong>HC:</strong> {data.fetalHcMm ? `${data.fetalHcMm} mm` : '—'} (Head Circumference)</div>
                  <div><strong>AC:</strong> {data.fetalAcMm ? `${data.fetalAcMm} mm` : '—'} (Abdominal Circ.)</div>
                  <div><strong>FL:</strong> {data.fetalFlMm ? `${data.fetalFlMm} mm` : '—'} (Femur Length)</div>
                </div>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Nutritional Recommendation
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                  <div className="font-semibold text-emerald-950 dark:text-emerald-200">
                    🥗 Fetal Adiposity & Brain DHA
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5 leading-relaxed">
                    Baby gains ~180g to 220g per week from now on. Focus on dietary protein (eggs, lentils, chicken) and 300mg Omega-3 DHA for brain myelin sheath development.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== FETAL SIZE ===================== */}
          {type === 'fetal-size' && (
            <>
              <div className="bg-rose-50/60 dark:bg-rose-950/30 rounded-2xl p-4 border border-rose-200/70 dark:border-rose-900/40 text-center">
                <div className="text-4xl mb-1">{data.fruitEmoji || '🍆'}</div>
                <h4 className="text-lg font-bold text-stone-900 dark:text-white">
                  Size of an {data.fruitName || 'Eggplant'}
                </h4>
                <p className="text-xs text-rose-800 dark:text-rose-300 mt-1 font-medium">
                  Length: {data.fruitLength || '~37.6 cm (14.8 in)'} · Weight: {data.efwGrams ? UnitConverter.formatFetalWeight(data.efwGrams, unitSystem) : '~1,040 g'}
                </p>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Sensory Awakening This Week
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                    <span className="font-semibold text-stone-900 dark:text-white">👁️ Blinking Eyes</span>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">Opens eyes and turns toward bright light</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                    <span className="font-semibold text-stone-900 dark:text-white">👂 Hearing Voices</span>
                    <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 mt-0.5">Recognizes parent voice pitch and rhythm</p>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ===================== FETAL KICKS ===================== */}
          {type === 'fetal-kicks' && (
            <>
              <div className="bg-rose-50/60 dark:bg-rose-950/30 rounded-2xl p-4 border border-rose-200/70 dark:border-rose-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-rose-900 dark:text-rose-300">
                    ACOG Count-to-10 Protocol
                  </span>
                  <span className="text-[0.6875rem] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                    Fetal Well-Being
                  </span>
                </div>
                <div className="text-2xl font-bold text-stone-900 dark:text-white mt-1">
                  Target: 10 Movements in 2 Hours
                </div>
                <p className="text-[0.6875rem] text-rose-800 dark:text-rose-300 mt-1">
                  Most babies achieve 10 distinct kicks/swishes in 15 to 30 minutes during active evening hours.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Best Kick Counting Protocol
                </div>
                <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-xs space-y-1">
                  <div className="font-semibold text-stone-900 dark:text-white">
                    🛌 Left Lateral Recumbent Position
                  </div>
                  <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400 leading-relaxed">
                    Lie comfortably on your left side after dinner. This maximizes blood flow from the inferior vena cava directly to the placenta.
                  </p>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1">
                  <div className="font-semibold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-700" />
                    When to Call Labor & Delivery
                  </div>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    If fewer than 10 kicks occur within 2 hours of quiet monitoring, or if there is a dramatic deviation from their habitual rhythm, contact triage immediately.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== FETAL STAGE WONDER ===================== */}
          {type === 'fetal-stage' && (
            <>
              <div className="bg-linear-to-r from-amber-500/15 via-rose-500/10 to-indigo-500/10 dark:from-amber-950/40 dark:via-rose-950/25 dark:to-indigo-950/30 rounded-2xl p-4 border border-amber-200/80 dark:border-amber-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🍆</span>
                  <div>
                    <h4 className="font-bold text-stone-900 dark:text-white text-sm">
                      Week {data.gestationalWeeks || 28} · The Third Trimester Gateway
                    </h4>
                    <span className="text-[0.6875rem] text-amber-800 dark:text-amber-300 font-medium">
                      Brain Waves & REM Sleep
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Brain surface develops characteristic grooves and ridges (sulci and gyri), preparing memory and sensory recognition systems.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                  Four Pillars for Week 28
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
                    <span className="font-semibold text-rose-950 dark:text-rose-200">🩺 Clinical</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">Glucose challenge & Tdap shot</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
                    <span className="font-semibold text-amber-950 dark:text-amber-200">🤰 Comfort</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">Wedge pillow for side sleeping</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    <span className="font-semibold text-emerald-950 dark:text-emerald-200">🥗 Nutrition</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">Iron + Vitamin C for absorption</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                    <span className="font-semibold text-indigo-950 dark:text-indigo-200">👶 Bonding</span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 mt-0.5">Read evening stories aloud</p>
                  </div>
                </div>
              </div>
            </>
          )}
    </>
  );
};
