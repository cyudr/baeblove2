import React from 'react';
import {
  Utensils,
} from 'lucide-react';
import {
  FETAL_MATERNAL_RECIPES,
} from '../../../data/recipeData';
import type { PopupCardType } from '../CardDetailPopupModal';

export interface CardDetailFetalAdviceSectionsProps {
  type: PopupCardType;
}

/** Pregnancy advice sections of the card detail pop-up, moved out of CardDetailPopupModal.tsx with its code unchanged. */
export const CardDetailFetalAdviceSections: React.FC<CardDetailFetalAdviceSectionsProps> = ({ type }) => {
  return (
    <>
          {type === 'fetal-rec-screening' && (
            <>
              <div className="bg-rose-50/70 dark:bg-rose-950/30 rounded-2xl p-4 border border-rose-200/80 dark:border-rose-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🩺</span>
                  <div>
                    <h4 className="font-bold text-rose-950 dark:text-rose-100 text-sm">
                      Clinical Screenings & Tests Checklist
                    </h4>
                    <span className="text-[0.6875rem] text-rose-800 dark:text-rose-300 font-semibold uppercase">
                      ACOG Prenatal Protocols
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Key prenatal screenings identify and manage maternal health factors to safeguard both parent and baby.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🧪 1. 1-Hour Glucose Screening (Weeks 24–28)
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Evaluates gestational diabetes risk. Normal standard threshold is &lt; 140 mg/dL (or &lt; 130 mg/dL depending on clinic standards).
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    💉 2. Tdap Vaccine & Rh Antibody Check
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Given between weeks 27 and 36 to pass whooping cough antibodies to baby. Rh-negative mothers receive RhoGAM injection at week 28.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🧫 3. Group B Strep Culture (Weeks 36–37)
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Routine vagino-rectal swab. If positive, simple prophylactic IV antibiotics are given during labor to safeguard newborn airways.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== FETAL REC: COMFORT ===================== */}
          {type === 'fetal-rec-comfort' && (
            <>
              <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/80 dark:border-amber-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🛌</span>
                  <div>
                    <h4 className="font-bold text-amber-950 dark:text-amber-100 text-sm">
                      Maternal Comfort & Left-Side Sleep
                    </h4>
                    <span className="text-[0.6875rem] text-amber-800 dark:text-amber-300 font-semibold uppercase">
                      Anatomical Rest Protocol
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Supportive physical positioning relieves pressure on major blood vessels and eases pelvic strain.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🌙 1. Left Lateral Sleeping Position
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Sleeping on your left side prevents the heavy uterus from compressing the inferior vena cava, ensuring maximum blood flow to the placenta and kidneys.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🧘 2. Pelvic Tilts & Wedge Pillows
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Place a wedge pillow under your bump and a pillow between your knees to keep your pelvis aligned and relieve sciatica and lower back ache.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🧦 3. Leg Cramps & Swelling Management
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Elevate feet in the evenings, wear gentle compression socks if standing, and maintain magnesium-rich snacks (pumpkin seeds, almonds) to reduce nocturnal calf cramps.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== FETAL REC: NUTRITION ===================== */}
          {type === 'fetal-rec-nutrition' && (
            <>
              <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl p-4 border border-emerald-200/80 dark:border-emerald-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🥗</span>
                  <div>
                    <h4 className="font-bold text-emerald-950 dark:text-emerald-100 text-sm">
                      Maternal Nutrition & Brain DHA Intake
                    </h4>
                    <span className="text-[0.6875rem] text-emerald-800 dark:text-emerald-300 font-semibold uppercase">
                      Third Trimester Adiposity
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  During late pregnancy, baby gains ~200 grams weekly and builds trillions of neural brain synapses.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🧠 1. 300 mg Omega-3 DHA Daily
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Essential fatty acid needed for the rapid myelin sheath insulation of fetal brain neurons and retinal photoreceptors (low-mercury salmon, walnuts, algal oil).
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🥩 2. Iron + Vitamin C Combination
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    27 mg elemental iron daily supports surging maternal blood volume. Pair spinach, lentils, or lean meats with citrus or bell peppers to double non-heme iron absorption.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    💧 3. Hydration & Electrolytes (2.5–3 Liters)
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Maintains amniotic fluid turnover (baby cycles amniotic fluid every 3 hours) and prevents dehydration-triggered Braxton Hicks contractions.
                  </p>
                </div>
              </div>

              {/* Recipe Suggestions Block for Pregnancy */}
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Utensils className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-bold text-stone-900 dark:text-white uppercase tracking-wider">
                      Maternal-Fetal Nourishment Recipes
                    </span>
                  </div>
                  <span className="text-[0.625rem] font-semibold text-emerald-800 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/80 px-2 py-0.5 rounded-full">
                    Brain DHA & Iron
                  </span>
                </div>

                <div className="space-y-3">
                  {FETAL_MATERNAL_RECIPES.map((recipe) => (
                    <div
                      key={recipe.id}
                      className="p-3.5 rounded-2xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">{recipe.emoji}</span>
                          <div>
                            <h5 className="text-xs font-black text-stone-900 dark:text-white">
                              {recipe.title}
                            </h5>
                            <span className="text-[0.625rem] text-emerald-800 dark:text-emerald-400 font-semibold">
                              {recipe.stageBracket}
                            </span>
                          </div>
                        </div>
                        <span className="text-[0.625rem] text-stone-500 font-mono shrink-0">
                          ⏱️ {recipe.prepTime}
                        </span>
                      </div>

                      <div className="text-[0.6875rem] space-y-1.5 pt-1">
                        <div>
                          <span className="font-bold text-stone-700 dark:text-stone-300">Ingredients: </span>
                          <span className="text-stone-600 dark:text-stone-400">
                            {recipe.ingredients.join(', ')}
                          </span>
                        </div>
                        <div>
                          <span className="font-bold text-stone-700 dark:text-stone-300">Method: </span>
                          <span className="text-stone-600 dark:text-stone-400">
                            {recipe.instructions.join(' ')}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-white/80 dark:bg-stone-800/80 border border-emerald-100 dark:border-emerald-900/40 text-[0.625rem]">
                          <span className="font-bold text-emerald-900 dark:text-emerald-300">Nutritional Benefit: </span>
                          <span className="text-stone-600 dark:text-stone-300">{recipe.clinicalBenefit}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ===================== FETAL REC: BONDING ===================== */}
          {type === 'fetal-rec-bonding' && (
            <>
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 rounded-2xl p-4 border border-indigo-200/80 dark:border-indigo-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">📖</span>
                  <div>
                    <h4 className="font-bold text-indigo-950 dark:text-indigo-100 text-sm">
                      Fetal Voice Recognition & Bonding
                    </h4>
                    <span className="text-[0.6875rem] text-indigo-800 dark:text-indigo-300 font-semibold uppercase">
                      Auditory Cortex Awakening
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Fetal auditory bones are fully ossified. Baby listens continuously to the maternal heartbeat and voices.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🗣️ 1. Reading Bedtime Stories Aloud
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Research shows newborns recognize rhythmic stories read repeatedly during the third trimester. Have both parents take turns reading bedtime books to the bump.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🦶 2. Interactive Gentle Tapping
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    When you feel a kick, gently press your hand on that spot or tap twice. Babies often respond by rolling or nudging back against your hand.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    📝 3. Preparing a Family Birth Vision
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Discuss preferences for labor comfort, skin-to-skin golden hour, delayed cord clamping, and partner roles in the delivery suite.
                  </p>
                </div>
              </div>
            </>
          )}
    </>
  );
};
