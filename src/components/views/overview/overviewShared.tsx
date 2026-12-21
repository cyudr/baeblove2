import { lazyView } from '../../../utils/lazyView';


// Moved out of GrowthDashboardView.tsx with the code unchanged.

// The charts only show inside the detail pop-ups, so their (large) files are loaded when a
// pop-up first needs one, not with the first screen. lazyView also fetches them quietly once
// the app is idle, so they open at once and work without a connection.
export const InteractiveGrowthChart = lazyView(() => import('../../charts/InteractiveGrowthChart').then((m) => m.InteractiveGrowthChart));
export const FetalBiometricsChart = lazyView(() => import('../../charts/FetalBiometricsChart').then((m) => m.FetalBiometricsChart));
export const MiniWhoMetricCard = lazyView(() => import('../../charts/GrowthSecondaryCharts').then((m) => m.MiniWhoMetricCard));
export const MiniBmiCard = lazyView(() => import('../../charts/GrowthSecondaryCharts').then((m) => m.MiniBmiCard));
export const MiniTemperatureCard = lazyView(() => import('../../charts/GrowthSecondaryCharts').then((m) => m.MiniTemperatureCard));
export const FeedingVolumeTrendChart = lazyView(() => import('../../charts/RoutineTrendCharts').then((m) => m.FeedingVolumeTrendChart));
export const DiaperOutputTrendChart = lazyView(() => import('../../charts/RoutineTrendCharts').then((m) => m.DiaperOutputTrendChart));
export const RoutineIntervalTrendChart = lazyView(() => import('../../charts/RoutineTrendCharts').then((m) => m.RoutineIntervalTrendChart));

export const chartLoading = (
  <div role="status" className="py-10 text-center text-xs text-stone-500 dark:text-stone-400">
    Loading chart…
  </div>
);

export function formatHoursHm(hours: number): string {
  const totalMin = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

export function formatCountdownMin(minutes: number): string {
  const absMin = Math.max(0, Math.round(Math.abs(minutes)));
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
}

export type OverviewPopupChartKind =
  | 'baby-weight'
  | 'baby-length'
  | 'baby-head'
  | 'baby-bmi-temp'
  | 'fetal-biometrics'
  | 'routine-milk'
  | 'routine-next-feed'
  | 'routine-diaper'
  | 'routine-7d-rhythm'
  | null;
