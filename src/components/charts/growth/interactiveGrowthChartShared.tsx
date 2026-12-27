import {
  MetricType,
  getGrowthChartMaxMonths,
} from '../../../data/growthStandards';
import {
  DAYS_PER_MONTH,
} from '../../../utils/ageCalculator';
import { APP_CONFIG } from '../../../appConfig';
import { GrowthSmoothingMethod } from '../../../types';
import {
  interpolateWHOPointFromCurve,
} from '../../../utils/growthSmoothing';

// Moved out of InteractiveGrowthChart.tsx with the code unchanged.

/** Auto, recent windows ending at the latest reading, first year from birth, or all logged data. */
export type GrowthZoomMode = 'auto' | '2w' | '1m' | '3m' | '1y' | 'all';

export const ZOOM_OPTIONS: ReadonlyArray<{ id: GrowthZoomMode; label: string; title: string }> = [
  { id: 'auto', label: 'Auto', title: 'Fit to the logged data' },
  { id: '2w', label: '2W', title: 'Last 2 weeks' },
  { id: '1m', label: '1M', title: 'Last month' },
  { id: '3m', label: '3M', title: 'Last 3 months' },
  { id: '1y', label: '1Y', title: 'Birth to 1 year' },
  { id: 'all', label: 'All', title: 'Birth to the latest reading' },
];

export const RECENT_WINDOW_DAYS: Partial<Record<GrowthZoomMode, number>> = {
  '2w': 14,
  '1m': 30,
  '3m': 91,
};

export const METRIC_TITLES: Record<MetricType, string> = {
  weight: 'Weight for age',
  length: 'Length for age',
  headCircumference: 'Head circumference for age',
};

/** Oldest age the chart may show, in days. Read at use: it follows the active growth standard. */
export const domainMaxDays = () => getGrowthChartMaxMonths(APP_CONFIG.charts.growthDomainMaxMonths) * DAYS_PER_MONTH;

export const interpolateWHOPoint = interpolateWHOPointFromCurve;

/** Browser key: set once the chart's pinch-to-zoom hint has been shown. */
export const GESTURE_HINT_KEY = 'bae_growth_chart_hint_seen_v1';

export interface MovingAveragePoint {
  day: number;
  val: number;
  zScore: number;
  sampleCount: number;
}

export interface WeightProjectionPoint {
  day: number;
  val: number;
  low: number;
  high: number;
  se: number;
  zHat: number;
  seZ: number;
}

export interface WeightProjectionResult {
  startDay: number;
  endDay: number;
  slopeGramsPerDay: number;
  channelZ: number;
  smoothingMethod: GrowthSmoothingMethod;
  smoothingBadgeLabel: string;
  smoothingFullLabel: string;
  windowDays: number;
  windowCount: number;
  /** Days of fitted trend carried into the projection; 0 = off or too few weigh-ins. */
  trendDays: number;
  anchorWeightKg: number;
  movingAveragePoints: MovingAveragePoint[];
  evaluateMovingAverageAtDay: (day: number) => MovingAveragePoint | null;
  points: WeightProjectionPoint[];
  evaluateAtDay: (day: number) => WeightProjectionPoint | null;
}
