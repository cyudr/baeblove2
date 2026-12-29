import { useEffect, useRef } from 'react';
import { startQuickLog } from '../components/common/QuickLogButton';
import { LOG_LINKS, takeLogLink } from '../lib/logLinks';
import type { QuickLogKind } from '../lib/quickLogIntent';
import { refreshSharedState } from '../lib/sharedState';

/** A timer running on another phone is fetched first, so a link does not start a second one. */
const TIMER_WAIT_MS = 3000;

/** Opens the form of a `/?log=feed` address (long press on the app icon, or a saved link) once. */
export function useLogLink(ready: boolean, navigate: (tab: string) => void): void {
  const link = useRef<QuickLogKind | null | undefined>(undefined);
  if (link.current === undefined) link.current = takeLogLink();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => {
    const kind = link.current;
    if (!ready || !kind) return;
    link.current = null;
    const open = () => startQuickLog(kind, navigateRef.current);
    if (!LOG_LINKS[kind]?.timer) return open();
    void Promise.race([refreshSharedState(), new Promise((r) => window.setTimeout(r, TIMER_WAIT_MS))]).then(open);
  }, [ready]);
}
