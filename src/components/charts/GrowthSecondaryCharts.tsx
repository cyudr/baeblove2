import React from 'react';
import {
  getActiveGrowthStandard,
} from '../../data/growthStandards';
import { useApp } from '../../context/AppContext';
import type {
  BabyMeasurement,
  ChildProfile,
  FetalMeasurement,
  GrowthRecord,
  UnitSystem,
} from '../../types';
import { MiniBmiCard } from './growth/MiniBmiCard';
import { MiniTemperatureCard } from './growth/MiniTemperatureCard';
import { MiniWhoMetricCard } from './growth/MiniWhoMetricCard';

// The charts live in ./growth/; re-exported here so existing imports keep working.
export { MiniWhoMetricCard } from './growth/MiniWhoMetricCard';
export { MiniBmiCard } from './growth/MiniBmiCard';
export { MiniTemperatureCard } from './growth/MiniTemperatureCard';

interface GrowthSecondaryChartsProps {
  profile: ChildProfile | undefined;
  babyMeasurements: BabyMeasurement[];
  pediatricMeasurements?: BabyMeasurement[];
  fetalMeasurements: FetalMeasurement[];
  growthRecords: GrowthRecord[];
  allGrowthRecords?: GrowthRecord[];
  unitSystem: UnitSystem;
  onOpenLogModal?: () => void;
}

export const GrowthSecondaryCharts: React.FC<GrowthSecondaryChartsProps> = ({
  profile,
  babyMeasurements,
  pediatricMeasurements,
  fetalMeasurements,
  growthRecords,
  allGrowthRecords,
  unitSystem,
  onOpenLogModal,
}) => {
  const { theme } = useApp();
  const isDark = theme === 'dark';
  const isFetal = profile?.type === 'fetal';

  const effectivePediatric = pediatricMeasurements ?? babyMeasurements;
  const effectiveAllGrowth = allGrowthRecords ?? growthRecords;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4 w-full min-w-0">
      {/* 1. Temperature */}
      <MiniTemperatureCard growthRecords={growthRecords} isDark={isDark} />

      {/* 2. Length */}
      <MiniWhoMetricCard
        title="Length"
        subtitle={isFetal ? 'Ultrasound CRL / Femur Length' : `Height / Length vs ${getActiveGrowthStandard().short} 3–97th`}
        metric="length"
        accent="teal"
        profile={profile}
        measurements={babyMeasurements}
        fetalMeasurements={fetalMeasurements}
        unitSystem={unitSystem}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />

      {/* 3. BMI */}
      <MiniBmiCard
        profile={profile}
        pediatricMeasurements={effectivePediatric}
        allGrowthRecords={effectiveAllGrowth}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />

      {/* 4. Cranial */}
      <MiniWhoMetricCard
        title="Cranial"
        subtitle={
          isFetal ? 'Ultrasound Head Circumference (HC)' : `Head Circumference vs ${getActiveGrowthStandard().short} 3–97th`
        }
        metric="headCircumference"
        accent="violet"
        profile={profile}
        measurements={babyMeasurements}
        fetalMeasurements={fetalMeasurements}
        unitSystem={unitSystem}
        isDark={isDark}
        onOpenLogModal={onOpenLogModal}
      />
    </div>
  );
};
