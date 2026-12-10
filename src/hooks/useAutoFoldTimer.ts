import { useCallback, useEffect, useRef } from 'react';
import { APP_CONFIG } from '../appConfig';

/**
 * Automatically folds an expanded log card after `timeoutMinutes` (default 15 min)
 * of inactivity inside the card. Checks both on an interval and on `visibilitychange`
 * so backgrounded tabs also fold cleanly once the 15-minute window has elapsed.
 */
export function useAutoFoldTimer(
  isExpanded: boolean,
  onFold: () => void,
  timeoutMinutes: number = APP_CONFIG.ui.logFormAutoFoldMinutes
): { resetAutoFoldTimer: () => void } {
  const onFoldRef = useRef(onFold);
  onFoldRef.current = onFold;

  const durationMs = Math.max(1, timeoutMinutes) * 60_000;
  const deadlineRef = useRef<number>(0);

  const resetAutoFoldTimer = useCallback(() => {
    deadlineRef.current = Date.now() + durationMs;
  }, [durationMs]);

  useEffect(() => {
    if (!isExpanded) {
      deadlineRef.current = 0;
      return;
    }

    deadlineRef.current = Date.now() + durationMs;

    const checkAndFold = () => {
      if (deadlineRef.current > 0 && Date.now() >= deadlineRef.current) {
        deadlineRef.current = 0;
        onFoldRef.current();
      }
    };

    const intervalId = window.setInterval(checkAndFold, 10_000);
    document.addEventListener('visibilitychange', checkAndFold);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', checkAndFold);
    };
  }, [isExpanded, durationMs]);

  return { resetAutoFoldTimer };
}
