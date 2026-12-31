import React from 'react';
import { APP_CONFIG } from '../../../../appConfig';
import { alignColour, markPath } from './alignRhythmLayout';
import { type LaneKind, STOOL_WARNING_RING } from './rhythmShared';

const cfg = APP_CONFIG.charts.alignRhythm;

/** How one mark of the Align chart looks and where it is (px). */
export interface AlignMarkLook {
  dot: boolean;
  cx: number;
  halfW: number;
  y1: number;
  y2: number;
  fill: string;
  stroke?: string;
  /** Stool colour around a diaper with stool: a heavier outline than the plain one. */
  stool?: string;
  /** Pale, red or black stool: a red ring outside the stool colour. */
  warning?: boolean;
  opacity: number;
}

/** One mark in its kind's shape (markPath). */
export const AlignMark: React.FC<{ kind: LaneKind; mark: AlignMarkLook; tipKey?: string }> = ({ kind, mark: m, tipKey }) => {
  const bath = kind === 'bath';
  const outline = bath
    ? cfg.marks.bathOutline
    : kind === 'milk'
      ? Math.min(cfg.milk.lineWidth, m.halfW * 0.7)
      : m.stool
        ? Math.min(cfg.marks.stoolOutline, m.halfW * 0.7)
        : Math.min(1.25, m.halfW * 0.35);
  const ring = outline / 2 + 0.75;
  const path = markPath(kind, m.cx, m.halfW, m.y1, m.y2);
  const stroke = bath ? m.fill : m.stool ?? m.stroke;
  return (
    <>
      {m.warning && (
        <path
          d={markPath(kind, m.cx, m.halfW + ring, m.y1 - ring, m.y2 + ring) ?? undefined}
          fill="none"
          stroke={STOOL_WARNING_RING}
          strokeWidth={Math.min(1.5, m.halfW * 0.4)}
        />
      )}
      {path ? (
        <path
          data-tip-key={tipKey}
          d={path}
          fill={m.fill}
          stroke={stroke}
          strokeWidth={stroke ? outline : undefined}
          strokeLinejoin="round"
          paintOrder={m.stool ? undefined : 'stroke'}
        />
      ) : (
        <rect
          data-tip-key={tipKey}
          x={m.cx - m.halfW}
          y={m.y1}
          width={m.halfW * 2}
          height={m.y2 - m.y1}
          rx={m.dot ? m.halfW : Math.min(3, m.halfW)}
          fill={bath ? undefined : m.fill}
          className={bath ? 'fill-white dark:fill-stone-900' : undefined}
          fillOpacity={bath ? undefined : m.opacity}
          stroke={stroke}
          strokeWidth={stroke ? outline : undefined}
        />
      )}
    </>
  );
};

/** The shape of a kind, for the key under the chart. */
export const AlignMarkSwatch: React.FC<{ kind: LaneKind; colour?: string }> = ({ kind, colour = alignColour(kind) }) => {
  const milk = kind === 'milk';
  const dot = milk || kind === 'diaper' || kind === 'meal' || kind === 'medicine';
  const half = dot ? 4 : 5;
  const tall = kind === 'bath' ? 3.5 : half;
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" className="shrink-0" aria-hidden="true">
      <AlignMark
        kind={kind}
        mark={{ dot, cx: 6, halfW: kind === 'sleep' ? 3.5 : half, y1: 6 - tall, y2: 6 + tall, fill: milk ? cfg.milk.fill : colour, stroke: milk ? colour : undefined, opacity: 1 }}
      />
    </svg>
  );
};
