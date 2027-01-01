import React, { useId } from 'react';
import { DATA_KINDS } from '../../../../lib/dataKinds';
import type { FeedMark } from '../../../../utils/timelineScale';
import type { DayData } from './dayRhythmData';

const BREASTFEED = DATA_KINDS.latch.chart;
/** A short breastfeed inside a longer feed still shows. */
const MIN_PART_W = 3;

/**
 * One feed on a day timeline (Rhythms Day, daily report). Breastfeeds are violet, as on the Milk
 * intake bar (owner, Dec 29 2026). When a breastfeed and measured milk count as the same feed, the
 * mark stays one and its breastfeeding minutes are violet; a dot too small for that gets a violet outline.
 */
export const DayFeedMark: React.FC<{
  feed: DayData['feeds'][number];
  mark: FeedMark;
  /** Radius when drawn as a dot. */
  r: number;
  cy: number;
  x: (min: number) => number;
  tipKey?: string;
  /** Colour of measured milk; the milk colour when left out. */
  milkFill?: string;
}> = ({ feed, mark, r, cy, x, tipKey, milkFill = DATA_KINDS.milk.chart }) => {
  const clipId = useId();
  const mixed = feed.breastfed && feed.ml > 0;
  const fill = feed.breastfed && !mixed ? BREASTFEED : milkFill;
  if (mark.kind === 'dot') {
    return <circle data-tip-key={tipKey} cx={mark.cx} cy={cy} r={r} fill={fill} stroke={mixed ? BREASTFEED : 'none'} strokeWidth={mixed ? 2 : 0} />;
  }
  const pill = { x: mark.x, y: cy - mark.height / 2, width: mark.width, height: mark.height, rx: mark.height / 2 };
  if (!mixed) return <rect data-tip-key={tipKey} {...pill} fill={fill} />;
  return (
    <g data-tip-key={tipKey}>
      <clipPath id={clipId}>
        <rect {...pill} />
      </clipPath>
      <rect {...pill} fill={fill} />
      {feed.logs
        .filter((log) => log.latch)
        .map((log) => {
          const width = Math.max(MIN_PART_W, x(log.min + log.durationMin) - x(log.min));
          const left = Math.min(x(log.min), mark.x + mark.width - width);
          return <rect key={log.id} x={left} y={pill.y} width={width} height={pill.height} fill={BREASTFEED} clipPath={`url(#${clipId})`} />;
        })}
    </g>
  );
};
