import { lazy, type ComponentType } from 'react';

const RELOADED_KEY = 'bae_chunk_reload_v1';
const loaders: Array<() => Promise<unknown>> = [];

/**
 * A screen that is downloaded only when first opened, so the app starts with a smaller file.
 * If its file is gone because a new version was deployed meanwhile, reload once to get the
 * new version. If that does not help, the tab's "Something went wrong" card shows.
 */
export function lazyView<P>(load: () => Promise<ComponentType<P>>) {
  loaders.push(load);
  return lazy(async () => {
    try {
      const Component = await load();
      sessionStorage.removeItem(RELOADED_KEY);
      return { default: Component as ComponentType<any> };
    } catch (err) {
      if (navigator.onLine !== false && !sessionStorage.getItem(RELOADED_KEY)) {
        sessionStorage.setItem(RELOADED_KEY, '1');
        window.location.reload();
        return new Promise<never>(() => undefined);
      }
      throw err;
    }
  }) as unknown as ComponentType<P>;
}

/**
 * Fetch every lazy screen quietly once the first screen is up, so all tabs open instantly
 * and the service worker has them saved for use without a connection.
 */
export function preloadLazyViews(): void {
  const run = () => loaders.forEach((load) => void load().catch(() => undefined));
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  if (idle) idle(run, { timeout: 5000 });
  else setTimeout(run, 2500);
}
