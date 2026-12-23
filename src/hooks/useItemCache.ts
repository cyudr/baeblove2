import { useMemo } from 'react';
import type React from 'react';

/**
 * Keeps the drawn columns of a long chart strip between renders. Tapping a column changes only the
 * column picked before and the one picked now; React skips an element it has already drawn, so the
 * other days (up to 400) cost nothing and the tap answers at once.
 *
 * `deps` must name everything a column is drawn from except its own `state`. Handlers inside a
 * column may only use refs and state setters.
 */
export function useItemCache(deps: React.DependencyList) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cache = useMemo(() => new Map<string, { state: unknown; el: React.ReactNode }>(), deps);
  return (key: string, state: unknown, draw: () => React.ReactNode): React.ReactNode => {
    const hit = cache.get(key);
    if (hit && hit.state === state) return hit.el;
    const el = draw();
    cache.set(key, { state, el });
    return el;
  };
}
