import React from 'react';
import {
  Utensils,
} from 'lucide-react';
import {
  BABY_RECIPES,
} from '../../../data/recipeData';
import type { PopupCardType } from '../CardDetailPopupModal';

export interface CardDetailBabyAdviceSectionsProps {
  type: PopupCardType;
}

/** Baby advice sections of the card detail pop-up, moved out of CardDetailPopupModal.tsx with its code unchanged. */
export const CardDetailBabyAdviceSections: React.FC<CardDetailBabyAdviceSectionsProps> = ({ type }) => {
  return (
    <>
          {type === 'baby-rec-nutrition' && (
            <>
              <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl p-4 border border-emerald-200/80 dark:border-emerald-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🥑</span>
                  <div>
                    <h4 className="font-bold text-emerald-950 dark:text-emerald-100 text-sm">
                      Infant Nutrition & Allergen Progression Plan
                    </h4>
                    <span className="text-[0.6875rem] text-emerald-800 dark:text-emerald-300 font-semibold uppercase">
                      WHO & AAP Guidelines
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Solid food introduction complements rather than replaces breastmilk or formula through the first 12 months.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🥩 1. Iron & Zinc Priority
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Infant natural iron reserves deplete around 6 months. Prioritize iron-fortified oatmeal, pureed beef, lentils, and egg yolks alongside Vitamin C (papaya, steamed berries).
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🥜 2. Early Allergen Introduction (LEAP Protocol)
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Introduce smooth peanut butter (thinned with breastmilk) and cooked eggs one by one in the morning, observing for 2 hours. Early introduction significantly reduces allergy risk.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🥤 3. Open Cup & Water Sips
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Offer 1–2 ounces of water in a small open cup or straw cup during meals. Avoid honey before age 1 (infant botulism risk) and limit added sodium/sugars.
                  </p>
                </div>
              </div>

              {/* Recipe Suggestions Block for Babies */}
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Utensils className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-bold text-stone-900 dark:text-white uppercase tracking-wider">
                      Pediatrician-Approved Recipe Suggestions
                    </span>
                  </div>
                  <span className="text-[0.625rem] font-semibold text-emerald-800 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/80 px-2 py-0.5 rounded-full">
                    Stage-by-Stage
                  </span>
                </div>

                <div className="space-y-3">
                  {BABY_RECIPES.map((recipe) => (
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
                              {recipe.stageBracket} · {recipe.texture}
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

          {/* ===================== BABY REC: SLEEP ===================== */}
          {type === 'baby-rec-sleep' && (
            <>
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 rounded-2xl p-4 border border-indigo-200/80 dark:border-indigo-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">😴</span>
                  <div>
                    <h4 className="font-bold text-indigo-950 dark:text-indigo-100 text-sm">
                      Sleep Architecture & Wake Windows
                    </h4>
                    <span className="text-[0.6875rem] text-indigo-800 dark:text-indigo-300 font-semibold uppercase">
                      Age-Calibrated Timetable
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Preventing overtiredness is the foundation of calm daytime naps and consolidated nighttime sleep.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    ⏱️ 1. Optimal Awake Windows
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[0.625rem] mt-1">
                    <div className="p-1.5 bg-white dark:bg-stone-700 rounded-lg">
                      <div className="text-stone-400">0–3 Mo</div>
                      <div className="font-bold text-stone-800 dark:text-stone-200">60–90 min</div>
                    </div>
                    <div className="p-1.5 bg-white dark:bg-stone-700 rounded-lg">
                      <div className="text-stone-400">4–7 Mo</div>
                      <div className="font-bold text-stone-800 dark:text-stone-200">1.75–2.5 hr</div>
                    </div>
                    <div className="p-1.5 bg-indigo-100 dark:bg-indigo-900/60 rounded-lg">
                      <div className="text-indigo-700 dark:text-indigo-300 font-bold">8–12 Mo</div>
                      <div className="font-bold text-indigo-950 dark:text-indigo-100">2.75–3.5 hr</div>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🌙 2. Predictable 4-Step Bedtime Routine
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Warm bath → diaper and cozy sleep sack → gentle board book with cuddle → dim room with white noise machine set below 60 dB.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🛡️ 3. AAP Safe Sleep Environment
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Always place baby on their back on a firm, flat mattress in a bare crib or bassinet. Never use positioners, pillows, or loose blankets.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== BABY REC: PLAY ===================== */}
          {type === 'baby-rec-play' && (
            <>
              <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl p-4 border border-amber-200/80 dark:border-amber-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🧸</span>
                  <div>
                    <h4 className="font-bold text-amber-950 dark:text-amber-100 text-sm">
                      Developmental & Sensory Play Exercises
                    </h4>
                    <span className="text-[0.6875rem] text-amber-800 dark:text-amber-300 font-semibold uppercase">
                      Motor & Cognitive Fuel
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  Interactive parent-child play stimulates neural synaptogenesis and gross-motor strength.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🧩 1. Object Permanence & Peek-a-Boo
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Hide a favorite rattle partially under a lightweight blanket. Celebrate excitedly when baby pulls the cloth away to find it!
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🪇 2. Container & Stacking Play
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Babies love putting plastic balls into bowls, emptying laundry baskets, and knocking down towers of soft wooden blocks.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🗣️ 3. Reciprocal "Serve & Return" Babbling
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    When baby makes a sound like "ba-ba", look them right in the eyes, pause, repeat "Ba-ba! Yes, that's your ball!", and wait for their response.
                  </p>
                </div>
              </div>
            </>
          )}

          {/* ===================== BABY REC: SAFETY ===================== */}
          {type === 'baby-rec-safety' && (
            <>
              <div className="bg-rose-50/70 dark:bg-rose-950/30 rounded-2xl p-4 border border-rose-200/80 dark:border-rose-900/40">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">🛡️</span>
                  <div>
                    <h4 className="font-bold text-rose-950 dark:text-rose-100 text-sm">
                      Home Babyproofing & Pediatric Health
                    </h4>
                    <span className="text-[0.6875rem] text-rose-800 dark:text-rose-300 font-semibold uppercase">
                      Clinical Safety Protocol
                    </span>
                  </div>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 mt-2 leading-relaxed">
                  As mobility increases with crawling, pulling up, and cruising, preventative home safety is essential.
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    ⚓ 1. Anchor All Heavy Furniture & TVs
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Babies use drawer handles as climbing ladders. Anchor all dressers, bookshelves, and televisions firmly into wall studs with anti-tip straps.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🚪 2. Stair Gates & Window Cords
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Install hardware-mounted safety gates at the top and bottom of staircases. Cut or tie all window blind cords out of reach.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200/60 dark:border-stone-700/60 space-y-1">
                  <span className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                    🩺 3. Well-Child Immunization Schedule
                  </span>
                  <p className="text-[0.6875rem] text-stone-600 dark:text-stone-400 leading-relaxed">
                    Keep appointments for 9-month and 12-month checkups. Routine vaccines safeguard against measles, mumps, rubella, varicella, and pneumococcal disease.
                  </p>
                </div>
              </div>
            </>
          )}
    </>
  );
};
