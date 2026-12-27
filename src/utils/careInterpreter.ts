import {
  type DailySpanOption,
  type MilkFormulaConfig,
  type MonthlySpanOption,
  type RoutineChartGranularity,
  type WeeklySpanOption,
} from '../appConfig';

// The code lives in ./care/; re-exported here so existing imports keep working.
export {
  doesNoteMatchProfile,
  doesRecordMatchProfile,
  getGrowthRecordDate,
  mergeProfileGrowthMeasurements,
} from './care/growthRecords';
export {
  type GrowthInterpretation,
  type TempClassification,
  type TempSeverity,
  classifyTemperature,
  interpretGrowthTable,
} from './care/growthInterpretation';
export {
  type BoxPlotStats,
  DEFAULT_DIAPER_LOAD,
  DEFAULT_MILK_FORMULA,
  type DailyFeedEntry,
  type DailyRoutineBucket,
  FEEDING_METHOD_OPTIONS,
  type FeedingMethodValue,
  MIN_MILK_TARGET_AGE_DAYS,
  type ParsedStoolValue,
  type RoutineInterpretation,
  type RoutinePeriodBoxPlotBucket,
  STOOL_TYPE_OPTIONS,
  type StoolTypeCode,
  classifyDiaperValue,
  detectDefaultFeedingMethod,
  extractDiaperLoadFromText,
  formatDiaperLoad,
  formatDiaperLoadText,
  formatFeedingMethodLabel,
  formatStoolWord,
  getAgeDaysOnDate,
  getDiaperBadgeClass,
  getDiaperLoadBadgeClass,
  getFeedingMethodBadgeClass,
  getRoutineRecordDate,
  getStoolBadgeClass,
  isMilkTargetEligibleOnDate,
  isStoolWarning,
  normalizeDiaperLoad,
  normalizeFeedingMethod,
  normalizeRoutineTimeHHMM,
  normalizeStoolValue,
  parseDiaperLoadCount,
  parseStoolValue,
} from './care/routineValues';
export {
  type ClusteredFeedSession,
  buildDailyRoutineBucketMap,
  buildDailyRoutineSeries,
  buildMonthlyRoutineBoxPlots,
  buildWeeklyRoutineBoxPlots,
  clusterFeedSessions,
  getRoutineCareDay,
  computeBoxPlotStats,
  withNursingLatchFeeds,
} from './care/routineBuckets';
export {
  type ResolvedDailyWeight,
  buildDailyWeightResolver,
  interpretRoutineTable,
} from './care/routineInterpretation';
export {
  type FeedAmountInputs,
  type FeedAmountSteps,
  type NextFeedRecommendation,
  type NextFeedTargetGapContext,
  type OutputSignal,
  blendFeedAmount,
  computeNextFeedRecommendation,
  computeOutputSignal,
  explainFeedAmount,
  findTreatFeedStarts,
  formatDurationHm,
  nextFeedTimeText,
  nightRangeStatus,
} from './care/nextFeed';
export {
  type DailyRoutineIntervalBucket,
  type LastDiaperSummary,
  type PeriodRoutineIntervalBucket,
  type RoutineIntervalSummary,
  buildDailyRoutineIntervalSeries,
  buildDailyRoutineIntervalSummary,
  buildMonthlyRoutineIntervalBoxPlots,
  buildWeeklyRoutineIntervalBoxPlots,
  computeLastDiaperSummary,
} from './care/routineIntervals';

export type {
  DailySpanOption,
  MilkFormulaConfig,
  MonthlySpanOption,
  RoutineChartGranularity,
  WeeklySpanOption,
};
