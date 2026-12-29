import { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import type { NextFeedRecommendation } from '../utils/care/nextFeed';
import { isNextDueStale } from '../utils/nextDue';
import { careDayOf } from './dayTimes';
import { courseStatus, isCourseDueAt, isCourseOnDay } from './medicineCourses';

/**
 * The number on the app icon: one for a feed that is due, one for each daily medicine not logged
 * yet. Only an installed app has it, and only while this phone has worked it out: when the app is
 * closed, the service worker puts a 1 there when a reminder arrives (public/sw.js).
 */
let feed: { dueMs: number; records: unknown } | null = null;
const listeners = new Set<() => void>();

/** When a suggested feed counts as due. In the night range that is when the range ends. */
export const nextFeedDueMs = (next: NextFeedRecommendation | null): number | null =>
  next ? next.nightRange?.toMs ?? next.recommendedTimestampMs : null;

/** Overview and Routine say when the next feed is due, and from which records they worked it out. */
export function useReportNextFeed(dueMs: number | null, records: unknown): void {
  useEffect(() => {
    feed = dueMs === null ? null : { dueMs, records };
    listeners.forEach((l) => l());
  }, [dueMs, records]);
}

/** A feed due from records that have changed since is not counted: it may have been logged. */
export const isFeedDue = (next: typeof feed, records: unknown, now: number): boolean =>
  next !== null && next.records === records && next.dueMs <= now && !isNextDueStale(next.dueMs, now);

function show(count: number): void {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  // Refused where notifications are not allowed (iPhone): the icon then stays plain.
  if (count > 0) nav.setAppBadge?.(count).catch(() => undefined);
  else nav.clearAppBadge?.().catch(() => undefined);
}

/** Keeps the number up to date while the app is open. Mounted once, in App.tsx. */
export function useAppBadge(): void {
  const { routineRecords, health, activeMedicineCourses, isCareTablesLoading, activeProfile } = useApp();
  const isBaby = activeProfile?.type === 'baby';
  useEffect(() => {
    if (!('setAppBadge' in navigator) || isCareTablesLoading) return;
    const update = () => {
      const now = Date.now();
      const medicines = activeMedicineCourses.filter(
        (c) => isCourseOnDay(c, careDayOf(now)) && isCourseDueAt(c, courseStatus(c, health.activeRecords, now), now)
      ).length;
      show(isBaby ? medicines + (isFeedDue(feed, routineRecords, now) ? 1 : 0) : 0);
    };
    update();
    listeners.add(update);
    document.addEventListener('visibilitychange', update);
    const id = window.setInterval(update, 60_000);
    return () => {
      listeners.delete(update);
      document.removeEventListener('visibilitychange', update);
      window.clearInterval(id);
    };
  }, [routineRecords, health.activeRecords, activeMedicineCourses, isCareTablesLoading, isBaby]);
}
