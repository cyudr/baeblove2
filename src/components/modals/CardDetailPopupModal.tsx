import React from 'react';
import {
  X,
  Scale,
  Ruler,
  Brain,
  Sparkles,
  HeartPulse,
  Heart,
  Calendar,
  Apple,
  Footprints,
  Baby,
  Stethoscope,
  Info,
  ShieldCheck,
  CheckCircle2,
  Utensils,
} from 'lucide-react';
import { ChildProfile, UnitSystem } from '../../types';
import { CardDetailOtherSections } from './cardDetail/CardDetailOtherSections';
import { CardDetailFetalAdviceSections } from './cardDetail/CardDetailFetalAdviceSections';
import { CardDetailBabyAdviceSections } from './cardDetail/CardDetailBabyAdviceSections';
import { CardDetailFetalSections } from './cardDetail/CardDetailFetalSections';
import { CardDetailBabySections } from './cardDetail/CardDetailBabySections';

export type PopupCardType =
  | 'baby-weight'
  | 'baby-length'
  | 'baby-head'
  | 'baby-milestones'
  | 'baby-stage'
  | 'baby-rec-nutrition'
  | 'baby-rec-sleep'
  | 'baby-rec-play'
  | 'baby-rec-safety'
  | 'fetal-gestational-age'
  | 'fetal-efw'
  | 'fetal-size'
  | 'fetal-kicks'
  | 'fetal-stage'
  | 'fetal-rec-screening'
  | 'fetal-rec-comfort'
  | 'fetal-rec-nutrition'
  | 'fetal-rec-bonding'
  | 'milestone-detail'
  | 'pointer-detail'
  | 'fetal-heartbeat'
  | 'fontanelle-detail'
  | 'awake-window-detail'
  | 'recipe-suggestions';

interface CardDetailPopupModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: PopupCardType | null;
  profile: ChildProfile;
  unitSystem: UnitSystem;
  chartContent?: React.ReactNode;
  data?: {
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
    pointerMetrics?: Array<{ label: string; value: string; sub?: string }>;
    pointerEvidence?: string;
    pointerActionSteps?: string[];
    pointerWhenToConsult?: string;
  };
}

export const CardDetailPopupModal: React.FC<CardDetailPopupModalProps> = ({
  isOpen,
  onClose,
  type,
  profile,
  unitSystem,
  chartContent,
  data = {},
}) => {
  if (!isOpen || !type) return null;

  const isBaby = profile.type === 'baby';
  const hasChart = Boolean(chartContent);

  return (
    <div
      className="fixed inset-0 z-50 bae-overlay flex items-center justify-center p-3 sm:p-4 bg-stone-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className={`bae-panel relative w-full ${
          hasChart ? 'max-w-4xl' : 'max-w-lg'
        } bg-white dark:bg-stone-900 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden flex flex-col transition-all`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with profile-based tint */}
        <div
          className={`p-4 sm:p-5 flex items-center justify-between border-b ${
            isBaby
              ? 'bg-linear-to-r from-emerald-500/10 via-teal-500/10 to-transparent border-emerald-100 dark:border-stone-800'
              : 'bg-linear-to-r from-rose-500/10 via-amber-500/10 to-transparent border-rose-100 dark:border-stone-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center text-white shadow-xs ${
                isBaby ? 'bg-emerald-700 dark:bg-emerald-600' : 'bg-rose-700 dark:bg-rose-600'
              }`}
            >
              {type === 'baby-weight' && <Scale className="w-4 h-4" />}
              {type === 'baby-length' && <Ruler className="w-4 h-4" />}
              {type === 'baby-head' && <Brain className="w-4 h-4" />}
              {type === 'baby-milestones' && <Sparkles className="w-4 h-4" />}
              {type === 'baby-stage' && <Baby className="w-4 h-4" />}
              {type === 'baby-rec-nutrition' && <Apple className="w-4 h-4" />}
              {type === 'baby-rec-sleep' && <Sparkles className="w-4 h-4" />}
              {type === 'baby-rec-play' && <Baby className="w-4 h-4" />}
              {type === 'baby-rec-safety' && <ShieldCheck className="w-4 h-4" />}
              {type === 'fetal-gestational-age' && <Calendar className="w-4 h-4" />}
              {type === 'fetal-efw' && <Scale className="w-4 h-4" />}
              {type === 'fetal-size' && <Apple className="w-4 h-4" />}
              {type === 'fetal-kicks' && <HeartPulse className="w-4 h-4" />}
              {type === 'fetal-stage' && <Footprints className="w-4 h-4" />}
              {type === 'fetal-rec-screening' && <Stethoscope className="w-4 h-4" />}
              {type === 'fetal-rec-comfort' && <Heart className="w-4 h-4" />}
              {type === 'fetal-rec-nutrition' && <Apple className="w-4 h-4" />}
              {type === 'fetal-rec-bonding' && <HeartPulse className="w-4 h-4" />}
              {type === 'milestone-detail' && <CheckCircle2 className="w-4 h-4" />}
              {type === 'pointer-detail' && <Info className="w-4 h-4" />}
              {type === 'fetal-heartbeat' && <HeartPulse className="w-4 h-4 text-rose-300 animate-pulse" />}
              {type === 'fontanelle-detail' && <Brain className="w-4 h-4" />}
              {type === 'awake-window-detail' && <Sparkles className="w-4 h-4" />}
              {type === 'recipe-suggestions' && <Utensils className="w-4 h-4 text-emerald-600" />}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                {type === 'baby-weight' && 'Weight & Gain'}
                {type === 'baby-length' && 'Length & Skeletal Stature'}
                {type === 'baby-head' && 'Head Circumference & Brain Growth'}
                {type === 'baby-milestones' && 'CDC Developmental Milestones'}
                {type === 'baby-stage' && `Week ${data.currentBabyWeeks || 1} Growth & Leaps`}
                {type === 'baby-rec-nutrition' && 'Infant Nutrition & Feeding Plan'}
                {type === 'baby-rec-sleep' && 'Sleep Architecture & Wake Windows'}
                {type === 'baby-rec-play' && 'Developmental & Sensory Play Guide'}
                {type === 'baby-rec-safety' && 'Pediatric Care & Safety Protocols'}
                {type === 'fetal-gestational-age' && `Gestational Week ${data.gestationalWeeks || 28}`}
                {type === 'fetal-efw' && 'Estimated Fetal Weight (Hadlock)'}
                {type === 'fetal-size' && 'Botanical Size & Anatomy'}
                {type === 'fetal-kicks' && 'ACOG Fetal Kick Count Protocol'}
                {type === 'fetal-stage' && `Week ${data.gestationalWeeks || 28} Womb Wonder`}
                {type === 'fetal-rec-screening' && 'Clinical Screenings & Tests Checklist'}
                {type === 'fetal-rec-comfort' && 'Maternal Comfort & Side Sleeping'}
                {type === 'fetal-rec-nutrition' && 'Maternal Nutrition & Brain DHA'}
                {type === 'fetal-rec-bonding' && 'Fetal Bonding & Movement Rhythm'}
                {type === 'milestone-detail' && (data.milestoneItem?.title || 'Developmental Milestone Detail')}
                {type === 'pointer-detail' && (data.pointerTitle || 'Clinical Detail & Guidance')}
                {type === 'fetal-heartbeat' && 'Fetal Cardiac Rhythm & Physiology'}
                {type === 'fontanelle-detail' && 'Cranial Sutures & Fontanelle Assessment'}
                {type === 'awake-window-detail' && 'Age-Appropriate Awake Windows & Sleep'}
                {type === 'recipe-suggestions' &&
                  (isBaby
                    ? 'Pediatric Recipe & Meal Suggestions'
                    : 'Maternal-Fetal Nourishment Recipes')}
              </h3>
              <p className="text-[0.6875rem] text-stone-500 dark:text-stone-400">
                {profile.name} · {data.pointerCategory || 'Evidence-based pediatric & clinical guidance'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close"
            className="bae-close w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* ===================== BABY WEIGHT ===================== */}
          <CardDetailBabySections
            chartContent={chartContent}
            data={data}
            type={type}
            unitSystem={unitSystem}
          />

          {/* ===================== FETAL GESTATIONAL AGE ===================== */}
          <CardDetailFetalSections
            chartContent={chartContent}
            data={data}
            type={type}
            unitSystem={unitSystem}
          />

          {/* ===================== BABY REC: NUTRITION ===================== */}
          <CardDetailBabyAdviceSections
            type={type}
          />

          {/* ===================== FETAL REC: SCREENING ===================== */}
          <CardDetailFetalAdviceSections
            type={type}
          />

          {/* ===================== MILESTONE DETAIL ===================== */}
          <CardDetailOtherSections
            chartContent={chartContent}
            data={data}
            type={type}
          />

        </div>

        {/* Footer */}
        <div className="p-3 bg-stone-50 dark:bg-stone-800/50 border-t border-stone-200 dark:border-stone-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-xs font-semibold shadow-xs transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
