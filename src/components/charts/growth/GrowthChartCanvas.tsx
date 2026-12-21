import React from 'react';
import {
  MetricType,
  WHODataPoint,
} from '../../../data/growthStandards';
import {
  formatCompactNumber,
} from '../../../utils/chartZoom';
import {
  AgeAxisUnit,
  ageUnitToDays,
  formatAgeAxisTick,
  getAgeAxisLabel,
} from '../../../utils/ageCalculator';

export interface GrowthChartCanvasProps {
  chartContainerRef: React.RefObject<HTMLDivElement | null>;
  curve: (WHODataPoint & {
        day: number;
    })[];
  effectiveUnit: AgeAxisUnit;
  handleSvgMouseMove: (e: React.MouseEvent<SVGSVGElement>) => void;
  handleSvgTouch: (e: React.TouchEvent<SVGSVGElement>) => void;
  height: number;
  hoveredPoint: {
        id: string;
        exactDays: number;
        ageLabel: string;
        value: number;
        percentile: number;
        zScore: number;
        date: string;
        notes?: string;
        loggedBy?: string;
        x: number;
        y: number;
    } | null;
  innerHighKey: import("../../../data/growthStandards").GrowthBandKey;
  innerLowKey: import("../../../data/growthStandards").GrowthBandKey;
  isDark: boolean;
  isInPlotY: (svgY: number) => boolean;
  makeAreaBand: (keyLow: keyof WHODataPoint, keyHigh: keyof WHODataPoint) => string;
  makePath: (key: keyof WHODataPoint) => string;
  metric: MetricType;
  padding: {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
  projectionPaths: {
        centerPath: string;
        upperPath: string;
        lowerPath: string;
        seZonePath: string;
        movingAveragePath: string;
        hasMovingAverageLine: boolean;
        anchorX: number;
        anchorY: number;
        endX: number;
        endY: number;
        endVal: number;
    } | null;
  scaleX: (day: number) => number;
  scaleY: (metricVal: number) => number;
  scaleYDisplay: (displayVal: number) => number;
  scrubberState: {
        days: number;
        svgX: number;
        p3: number;
        p15: number;
        p50: number;
        p85: number;
        p97: number;
        nearestMeasurement?: {
            id: string;
            exactDays: number;
            ageLabel: string;
            val: number;
            percentile: number;
            zScore: number;
            date: string;
            notes?: string;
            loggedBy?: string;
            x: number;
            y: number;
        };
        projected?: {
            val: number;
            low: number;
            high: number;
            se: number;
            percentile: number;
            date: string | null;
        };
        movingAverage?: {
            val: number;
            percentile: number;
            zScore: number;
            sampleCount: number;
        };
    } | null;
  setHoveredPoint: React.Dispatch<React.SetStateAction<{
        id: string;
        exactDays: number;
        ageLabel: string;
        value: number;
        percentile: number;
        zScore: number;
        date: string;
        notes?: string;
        loggedBy?: string;
        x: number;
        y: number;
    } | null>>;
  showBands: boolean;
  svgRef: React.RefObject<SVGSVGElement | null>;
  validMeasurements: {
        id: string;
        profileId: string;
        date: string;
        ageInDays?: number;
        ageInMonths: number;
        ageInWeeks?: number;
        weightKg?: number;
        lengthCm?: number;
        headCircumferenceCm?: number;
        pediatricianVisit?: boolean;
        notes?: string;
        loggedBy?: string;
        exactDays: number;
        exactMonths: number;
        ageLabel: string;
        val: number;
        percentile: number;
        zScore: number;
        x: number;
        y: number;
    }[];
  width: number;
  xSpanDays: number;
  xTickSpec: {
        ticks: number[];
        step: number;
        decimals: number;
    };
  yScale: import("../../../utils/chartZoom").NiceAxisScale;
  yUnitSuffix: string;
}

/** The drawing (SVG) of the main growth chart, moved out of InteractiveGrowthChart.tsx with the code unchanged. */
export const GrowthChartCanvas: React.FC<GrowthChartCanvasProps> = ({
  chartContainerRef,
  curve,
  effectiveUnit,
  handleSvgMouseMove,
  handleSvgTouch,
  height,
  hoveredPoint,
  innerHighKey,
  innerLowKey,
  isDark,
  isInPlotY,
  makeAreaBand,
  makePath,
  metric,
  padding,
  projectionPaths,
  scaleX,
  scaleY,
  scaleYDisplay,
  scrubberState,
  setHoveredPoint,
  showBands,
  svgRef,
  validMeasurements,
  width,
  xSpanDays,
  xTickSpec,
  yScale,
  yUnitSuffix,
}) => {
  return (
    <>
      <div ref={chartContainerRef} className="relative mt-3 w-full min-w-0 overflow-hidden select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block cursor-crosshair touch-pan-y"
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => {
            setHoveredPoint(null);
          }}
          onTouchStart={handleSvgTouch}
          onTouchMove={handleSvgTouch}
        >
          <defs>
            {/* Soft gradient for 15th-85th percentile band */}
            <linearGradient id="bandInnerGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isDark ? '#064e3b' : '#dcfce7'} stopOpacity={isDark ? '0.55' : '0.75'} />
              <stop offset="100%" stopColor={isDark ? '#064e3b' : '#dcfce7'} stopOpacity={isDark ? '0.22' : '0.35'} />
            </linearGradient>
            {/* Softer outer gradient for 3rd-97th */}
            <linearGradient id="bandOuterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isDark ? '#292524' : '#f4f4f5'} stopOpacity={isDark ? '0.75' : '0.8'} />
              <stop offset="100%" stopColor={isDark ? '#292524' : '#f4f4f5'} stopOpacity={isDark ? '0.35' : '0.4'} />
            </linearGradient>
            {/* Soft gradient for ±1 SE weight projection standard error zone */}
            <linearGradient id="projSeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={isDark ? '#818cf8' : '#6366f1'} stopOpacity={isDark ? '0.26' : '0.22'} />
              <stop offset="100%" stopColor={isDark ? '#818cf8' : '#6366f1'} stopOpacity={isDark ? '0.12' : '0.10'} />
            </linearGradient>
            <clipPath id="whoPlotAreaClip">
              <rect
                x={padding.left}
                y={padding.top}
                width={width - padding.left - padding.right}
                height={height - padding.top - padding.bottom}
              />
            </clipPath>
          </defs>

          {/* Exact Y-axis Grid Lines & Ticks (1:1 aligned in display unit) */}
          {yScale.ticks.map((tickVal, i) => {
            const y = scaleYDisplay(tickVal);
            return (
              <g key={`y-${i}`}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                  stroke={isDark ? '#292524' : '#e7e5e4'}
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <line
                  x1={padding.left - 4}
                  y1={y}
                  x2={padding.left}
                  y2={y}
                  stroke={isDark ? '#57534e' : '#a8a29e'}
                  strokeWidth="1"
                />
                <text
                  x={padding.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="text-[0.625rem] fill-stone-500 dark:fill-stone-400 font-mono"
                >
                  {tickVal.toFixed(yScale.decimals)} {yUnitSuffix}
                </text>
              </g>
            );
          })}

          {/* Exact X-axis Grid Lines & Ticks (1:1 aligned to Days / Weeks / Months / Years) */}
          {xTickSpec.ticks.map((tickVal) => {
            const tickDay = ageUnitToDays(tickVal, effectiveUnit);
            const x = scaleX(tickDay);
            return (
              <g key={`x-${tickVal}`}>
                <line
                  x1={x}
                  y1={padding.top}
                  x2={x}
                  y2={height - padding.bottom}
                  stroke={isDark ? '#292524' : '#f5f5f4'}
                  strokeWidth="1"
                />
                <line
                  x1={x}
                  y1={height - padding.bottom}
                  x2={x}
                  y2={height - padding.bottom + 4}
                  stroke={isDark ? '#57534e' : '#a8a29e'}
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={height - padding.bottom + 18}
                  textAnchor="middle"
                  className="text-[0.625rem] fill-stone-500 dark:fill-stone-400 font-mono"
                >
                  {formatAgeAxisTick(tickVal, effectiveUnit, xTickSpec.decimals)}
                </text>
              </g>
            );
          })}

          {/* Crisp X and Y axis baseline rules */}
          <line
            x1={padding.left}
            y1={padding.top}
            x2={padding.left}
            y2={height - padding.bottom}
            stroke={isDark ? '#44403c' : '#d6d3d1'}
            strokeWidth="1"
          />
          <line
            x1={padding.left}
            y1={height - padding.bottom}
            x2={width - padding.right}
            y2={height - padding.bottom}
            stroke={isDark ? '#44403c' : '#d6d3d1'}
            strokeWidth="1"
          />

          {/* Percentile Bands (3rd-97th and the standard's inner band: WHO 15th-85th, Singapore 10th-90th) */}
          {showBands && curve.length > 0 && (
            <>
              <g clipPath="url(#whoPlotAreaClip)">
                <path
                  d={makeAreaBand('p3', 'p97')}
                  fill="url(#bandOuterGrad)"
                  opacity="0.8"
                />
                <path
                  d={makeAreaBand(innerLowKey, innerHighKey)}
                  fill="url(#bandInnerGrad)"
                />
                <path
                  d={makePath('p97')}
                  fill="none"
                  stroke={isDark ? '#78716c' : '#a8a29e'}
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <path
                  d={makePath(innerHighKey)}
                  fill="none"
                  stroke={isDark ? '#059669' : '#86efac'}
                  strokeWidth="1"
                />
                <path
                  d={makePath('p50')}
                  fill="none"
                  stroke={isDark ? '#34d399' : '#15803d'}
                  strokeWidth="2"
                />
                <path
                  d={makePath(innerLowKey)}
                  fill="none"
                  stroke={isDark ? '#059669' : '#86efac'}
                  strokeWidth="1"
                />
                <path
                  d={makePath('p3')}
                  fill="none"
                  stroke={isDark ? '#78716c' : '#a8a29e'}
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
              </g>

              {/* End of curve labels (97th, 50th, 3rd); hidden when a vertical pinch moves the curve out of view */}
              {isInPlotY(scaleY(curve[curve.length - 1].p97)) && (
                <text
                  x={width - padding.right + 4}
                  y={scaleY(curve[curve.length - 1].p97) + 3}
                  className="text-[0.5625rem] fill-stone-400 dark:fill-stone-400 font-sans font-medium"
                >
                  97th
                </text>
              )}
              {isInPlotY(scaleY(curve[curve.length - 1].p50)) && (
                <text
                  x={width - padding.right + 4}
                  y={scaleY(curve[curve.length - 1].p50) + 3}
                  className="text-[0.5625rem] fill-emerald-800 dark:fill-emerald-400 font-sans font-semibold"
                >
                  50th
                </text>
              )}
              {isInPlotY(scaleY(curve[curve.length - 1].p3)) && (
                <text
                  x={width - padding.right + 4}
                  y={scaleY(curve[curve.length - 1].p3) + 3}
                  className="text-[0.5625rem] fill-stone-400 dark:fill-stone-400 font-sans font-medium"
                >
                  3rd
                </text>
              )}
            </>
          )}

          {/* Weight Projection Line & ±1 SE Standard Error Zone */}
          {projectionPaths && (
            <g clipPath="url(#whoPlotAreaClip)" className="pointer-events-none">
              <path d={projectionPaths.seZonePath} fill="url(#projSeGrad)" />
              <path
                d={projectionPaths.upperPath}
                fill="none"
                stroke={isDark ? '#818cf8' : '#6366f1'}
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity="0.65"
              />
              <path
                d={projectionPaths.lowerPath}
                fill="none"
                stroke={isDark ? '#818cf8' : '#6366f1'}
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity="0.65"
              />
              <path
                d={projectionPaths.centerPath}
                fill="none"
                stroke={isDark ? '#818cf8' : '#4f46e5'}
                strokeWidth="2"
                strokeDasharray="6 4"
                strokeLinecap="round"
              />
              <circle
                cx={projectionPaths.endX}
                cy={projectionPaths.endY}
                r="2.4"
                fill={isDark ? '#1c1917' : '#ffffff'}
                stroke={isDark ? '#818cf8' : '#4f46e5'}
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* 14-Day Moving Average Curve & Projection Anchor Point */}
          {projectionPaths && projectionPaths.hasMovingAverageLine && (
            <g clipPath="url(#whoPlotAreaClip)" className="pointer-events-none">
              <path
                d={projectionPaths.movingAveragePath}
                fill="none"
                stroke={isDark ? '#fbbf24' : '#d97706'}
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.92"
              />
              {/* Subtle halo + anchor dot showing where 14d MA launches the Cole projection */}
              <circle
                cx={projectionPaths.anchorX}
                cy={projectionPaths.anchorY}
                r="4.5"
                fill={isDark ? '#fbbf24' : '#d97706'}
                opacity="0.22"
              />
              <circle
                cx={projectionPaths.anchorX}
                cy={projectionPaths.anchorY}
                r="2.6"
                fill={isDark ? '#fbbf24' : '#d97706'}
                stroke={isDark ? '#1c1917' : '#ffffff'}
                strokeWidth="1.25"
              />
            </g>
          )}

          {/* Hover Point Precision Crosshair Guides to X and Y axes */}
          {hoveredPoint && (
            <g className="pointer-events-none">
              <line
                x1={padding.left}
                y1={hoveredPoint.y}
                x2={hoveredPoint.x}
                y2={hoveredPoint.y}
                stroke={isDark ? '#2dd4bf' : '#0f766e'}
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.7"
              />
              <line
                x1={hoveredPoint.x}
                y1={hoveredPoint.y}
                x2={hoveredPoint.x}
                y2={height - padding.bottom}
                stroke={isDark ? '#2dd4bf' : '#0f766e'}
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.7"
              />
            </g>
          )}

          {/* User Data Points */}
          {validMeasurements.map((m) => {
            const isHovered = hoveredPoint?.id === m.id;
            return (
              <g
                key={m.id}
                className="cursor-pointer"
                onMouseEnter={() =>
                  setHoveredPoint({
                    id: m.id,
                    exactDays: m.exactDays,
                    ageLabel: m.ageLabel,
                    value: m.val,
                    percentile: m.percentile,
                    zScore: m.zScore,
                    date: m.date,
                    notes: m.notes,
                    loggedBy: m.loggedBy,
                    x: m.x,
                    y: m.y,
                  })
                }
                onMouseLeave={() => setHoveredPoint(null)}
                onClick={() =>
                  setHoveredPoint({
                    id: m.id,
                    exactDays: m.exactDays,
                    ageLabel: m.ageLabel,
                    value: m.val,
                    percentile: m.percentile,
                    zScore: m.zScore,
                    date: m.date,
                    notes: m.notes,
                    loggedBy: m.loggedBy,
                    x: m.x,
                    y: m.y,
                  })
                }
              >
                {/* Invisible comfortable hit target */}
                <circle cx={m.x} cy={m.y} r={9} fill="transparent" />
                {/* Raw logged value: "x" marker, no outline (pediatrician-visit weights in black) */}
                <path
                  d={(() => {
                    // Daily weight logs get the smallest x; pediatrician visits and other metrics a bit larger
                    const isDailyWeight = metric === 'weight' && !m.pediatricianVisit;
                    const h = isDailyWeight ? (isHovered ? 2.4 : 1.5) : isHovered ? 3 : 2.1;
                    return `M ${m.x - h} ${m.y - h} L ${m.x + h} ${m.y + h} M ${m.x - h} ${m.y + h} L ${m.x + h} ${m.y - h}`;
                  })()}
                  fill="none"
                  stroke={
                    metric === 'weight' && m.pediatricianVisit
                      ? isDark
                        ? '#f5f5f4'
                        : '#000000'
                      : isDark
                      ? '#2dd4bf'
                      : '#0f766e'
                  }
                  strokeWidth={
                    metric === 'weight' && !m.pediatricianVisit
                      ? isHovered ? 1.5 : 1.1
                      : isHovered ? 1.7 : 1.3
                  }
                  strokeOpacity={metric === 'weight' && !m.pediatricianVisit ? 0.6 : 1}
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {/* Real-time Vertical Guideline when scrubbing (details shown in top strip) */}
          {scrubberState && !hoveredPoint && (
            <g className="pointer-events-none">
              <line
                x1={scrubberState.svgX}
                y1={padding.top}
                x2={scrubberState.svgX}
                y2={height - padding.bottom}
                stroke="#10b981"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              {scrubberState.movingAverage && (
                <circle
                  cx={scrubberState.svgX}
                  cy={scaleY(scrubberState.movingAverage.val)}
                  r="3.2"
                  fill={isDark ? '#fbbf24' : '#d97706'}
                  stroke={isDark ? '#1c1917' : '#ffffff'}
                  strokeWidth="1.25"
                />
              )}
              {scrubberState.projected && (
                <circle
                  cx={scrubberState.svgX}
                  cy={scaleY(scrubberState.projected.val)}
                  r="3.2"
                  fill={isDark ? '#818cf8' : '#4f46e5'}
                  stroke={isDark ? '#1c1917' : '#ffffff'}
                  strokeWidth="1.25"
                />
              )}
            </g>
          )}

          {/* Axis Label */}
          <text
            x={(padding.left + width - padding.right) / 2}
            y={height - 10}
            textAnchor="middle"
            className="text-[0.6875rem] fill-stone-500 dark:fill-stone-400 font-sans font-medium"
          >
            {getAgeAxisLabel(effectiveUnit)}
            {effectiveUnit !== 'days' && xSpanDays <= 35
              ? ` · ${formatCompactNumber(xSpanDays, 0)}d span`
              : ''}
          </text>
        </svg>
      </div>
    </>
  );
};
