import React from 'react';
import type { PopupCardType } from '../CardDetailPopupModal';

export interface CardDetailOtherSectionsProps {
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
}

/** Milestone, pointer, heartbeat, fontanelle and awake window sections of the card detail pop-up, moved out of CardDetailPopupModal.tsx with its code unchanged. */
export const CardDetailOtherSections: React.FC<CardDetailOtherSectionsProps> = ({ chartContent, data, type }) => {
  return (
    <>
          {type === 'milestone-detail' && data.milestoneItem && (
            <>
              <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl p-4 border border-emerald-200/80 dark:border-emerald-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-[0.625rem] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                    CDC Surveillance Standard · {data.milestoneItem.category}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 font-bold">
                    Age-Calibrated
                  </span>
                </div>
                <h4 className="text-base font-bold text-stone-900 dark:text-white mt-1.5">
                  {data.milestoneItem.title}
                </h4>
                <p className="text-xs text-stone-600 dark:text-stone-300 mt-1 leading-relaxed">
                  {data.milestoneItem.description}
                </p>
              </div>

              <div className="space-y-2.5 text-xs">
                {data.milestoneItem.recommendation && (
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                    <span className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                      💡 Pediatric Recommendation & Home Practice
                    </span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                      {data.milestoneItem.recommendation}
                    </p>
                  </div>
                )}

                {data.milestoneItem.tips && (
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                    <span className="font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                      🧸 Engaging Play Idea
                    </span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                      {data.milestoneItem.tips}
                    </p>
                  </div>
                )}

                {data.milestoneItem.whenToConsult && (
                  <div className="p-3.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/30 space-y-1">
                    <span className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                      ⚠️ When to Consult Pediatrician
                    </span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                      {data.milestoneItem.whenToConsult}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ===================== POINTER DETAIL (GENERIC) ===================== */}
          {type === 'pointer-detail' && (
            <>
              <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/80 dark:border-amber-900/40">
                <div className="flex items-center justify-between">
                  <span className="text-[0.625rem] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                    {data.pointerBadge || 'Clinical Evidence Guide'}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 font-bold">
                    Official Guidance
                  </span>
                </div>
                <h4 className="text-base font-bold text-stone-900 dark:text-white mt-1.5">
                  {data.pointerTitle}
                </h4>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-1 leading-relaxed">
                  {data.pointerDesc}
                </p>
              </div>

              {data.pointerMetrics && data.pointerMetrics.length > 0 && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {data.pointerMetrics.map((metric, idx) => (
                    <div
                      key={`${metric.label}-${idx}`}
                      className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/70 dark:border-stone-700/60"
                    >
                      <div className="text-[0.625rem] font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                        {metric.label}
                      </div>
                      <div className="font-bold font-mono tabular-nums text-stone-900 dark:text-white mt-0.5 text-sm">
                        {metric.value}
                      </div>
                      {metric.sub && (
                        <div className="text-[0.625rem] text-stone-500 dark:text-stone-400 mt-0.5">
                          {metric.sub}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <div className="space-y-2.5 text-xs">
                {data.pointerEvidence && (
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                    <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                      🔬 Biological & Clinical Rationale
                    </span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                      {data.pointerEvidence}
                    </p>
                  </div>
                )}

                {data.pointerActionSteps && data.pointerActionSteps.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-2">
                    <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                      📋 Recommended Action Steps
                    </span>
                    <ul className="space-y-1.5 pl-1">
                      {data.pointerActionSteps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-[0.6875rem] text-stone-600 dark:text-stone-400">
                          <span className="w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 flex items-center justify-center text-[0.625rem] font-bold shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {data.pointerWhenToConsult && (
                  <div className="p-3.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/30 space-y-1">
                    <span className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                      ⚠️ When to Consult Care Provider
                    </span>
                    <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                      {data.pointerWhenToConsult}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ===================== FETAL HEARTBEAT ===================== */}
          {type === 'fetal-heartbeat' && (
            <>
              <div className="bg-rose-50/70 dark:bg-rose-950/30 rounded-2xl p-4 border border-rose-200/80 dark:border-rose-900/40">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500 text-white flex items-center justify-center text-lg animate-pulse">
                    ♥
                  </div>
                  <div>
                    <h4 className="font-bold text-rose-950 dark:text-rose-100 text-sm">
                      Fetal Cardiac Physiology & Heart Rate
                    </h4>
                    <span className="text-[0.6875rem] text-rose-800 dark:text-rose-300 font-semibold">
                      Normal Range: 110–160 beats per minute
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2.5 leading-relaxed">
                  The fetal heart beats roughly twice as fast as an adult heart. Its rapid rhythm is essential to perfuse growing organs through the unique fetal circulatory shunt (ductus arteriosus and foramen ovale).
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    📈 Accelerations & Reactivity
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    When baby moves, healthy heart rates temporarily accelerate by 15+ bpm for at least 15 seconds. This is the cornerstone of non-stress tests (NST) in the 3rd trimester.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🩺 Routine Doppler Assessment
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    At every prenatal appointment, your OB/midwife checks the baseline rate and rhythm to confirm placental oxygenation and fetal autonomic tone.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== FONTANELLE DETAIL ===================== */}
          {type === 'fontanelle-detail' && (
            <>
              <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/80 dark:border-amber-900/40">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center text-lg">
                    🧠
                  </div>
                  <div>
                    <h4 className="font-bold text-amber-950 dark:text-amber-100 text-sm">
                      Anterior & Posterior Fontanelles
                    </h4>
                    <span className="text-[0.6875rem] text-amber-800 dark:text-amber-300 font-semibold">
                      Soft Spots & Cranial Expansion
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2.5 leading-relaxed">
                  The anterior (diamond-shaped) fontanelle on top of baby's head allows rapid brain expansion during the first 18 months, typically closing between 9 and 18 months of age.
                </p>
              </div>

              {chartContent && <div className="space-y-3">{chartContent}</div>}

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    ✨ Normal Presentation
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Should feel soft and level with the scalp, with a gentle visible pulse matching baby's heartbeat. Pulsing is completely normal!
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/30 space-y-1">
                  <span className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                    ⚠️ Red Flags to Report
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    A sunken fontanelle may indicate dehydration (insufficient wet diapers). A persistently tense or bulging fontanelle when baby is quiet and upright requires immediate medical evaluation.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== AWAKE WINDOW DETAIL ===================== */}
          {type === 'awake-window-detail' && (
            <>
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 rounded-2xl p-4 border border-indigo-200/80 dark:border-indigo-900/40">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-lg">
                    ⏰
                  </div>
                  <div>
                    <h4 className="font-bold text-indigo-950 dark:text-indigo-100 text-sm">
                      Awake Window Science & Sleep Pressure
                    </h4>
                    <span className="text-[0.6875rem] text-indigo-800 dark:text-indigo-300 font-semibold">
                      Preventing Overtiredness & Cortisol Surges
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2.5 leading-relaxed">
                  An "awake window" is the maximum duration your baby can comfortably stay awake between naps before adenosine sleep pressure triggers stress hormones.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🥱 Early Tired Cues
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Gazing into the distance, turning head away from toys, pinkish eyebrows, or slowing movements. Start the soothing bedtime routine as soon as you see these!
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    ⚡ Late Cues (Overtired)
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Ear tugging, frantic limb movements, back arching, or sudden inconsolable crying. If this occurs, dim the lights and use steady rhythmic rocking to settle the nervous system.
                  </p>
                </div>
              </div>
            </>
          )}
    </>
  );
};
