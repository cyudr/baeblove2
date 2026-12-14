import { APP_CONFIG } from '../appConfig';

/**
 * Automatic, app-wide scaling for the current device and browser display area.
 *
 * Detects the device class (phone / tablet / laptop / desktop / wide), orientation and
 * input type, and publishes them on <html> as data attributes:
 *   data-device="phone|tablet|laptop|desktop|wide", data-orientation, data-input="touch|mouse"
 * It also sets `--bae-device-scale`, which AppContext multiplies into the root font size.
 * Because Tailwind type, spacing and container widths are all rem-based, one number
 * scales the whole UI. Keep sizes in rem (Tailwind scale or `[…rem]`), not px, so they follow.
 *
 * Only plain DOM work here (no React state), so resizing never re-renders the app tree.
 */

export type DeviceClass = 'phone' | 'tablet' | 'laptop' | 'desktop' | 'wide';

let currentScale = 1;

export function getDeviceScale(): number {
  return currentScale;
}

export function computeDeviceScale(width: number, height: number): number {
  const cfg = APP_CONFIG.ui.viewport.deviceScale;
  const anchors = cfg.anchors;
  let scale = anchors[anchors.length - 1].scale;
  if (width <= anchors[0].widthPx) {
    scale = anchors[0].scale;
  } else {
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1];
      const b = anchors[i];
      if (width <= b.widthPx) {
        const t = (width - a.widthPx) / (b.widthPx - a.widthPx);
        scale = a.scale + (b.scale - a.scale) * t;
        break;
      }
    }
  }
  if (width > height && height < cfg.shortLandscapeMaxHeightPx) {
    scale = Math.min(scale, cfg.shortLandscapeScale);
  }
  return Math.round(scale * 1000) / 1000;
}

export function classifyDevice(width: number, height: number, touch: boolean): DeviceClass {
  const vp = APP_CONFIG.ui.viewport;
  // A phone held sideways is still a phone: judge by its short side when touch-first.
  const shortSide = Math.min(width, height);
  if (touch && shortSide < vp.compactMaxWidthPx) return 'phone';
  if (width < vp.compactMaxWidthPx) return 'phone';
  if (width < vp.tabletMaxPx || (touch && width < vp.laptopMaxPx)) return 'tablet';
  if (width < vp.laptopMaxPx) return 'laptop';
  if (width < vp.desktopMaxPx) return 'desktop';
  return 'wide';
}

function isTouchFirst(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : 'ontouchstart' in window;
}

function apply(): void {
  // Layout viewport, not visualViewport: pinch-zoom must not rescale the app.
  const w = window.innerWidth || document.documentElement.clientWidth;
  const h = window.innerHeight || document.documentElement.clientHeight;
  if (!w || !h) return;
  const touch = isTouchFirst();
  const root = document.documentElement;
  const scale = computeDeviceScale(w, h);

  root.dataset.device = classifyDevice(w, h, touch);
  root.dataset.orientation = w >= h ? 'landscape' : 'portrait';
  root.dataset.input = touch ? 'touch' : 'mouse';

  if (Math.abs(scale - currentScale) >= APP_CONFIG.ui.viewport.deviceScale.minChange || !root.style.getPropertyValue('--bae-device-scale')) {
    currentScale = scale;
    root.style.setProperty('--bae-device-scale', String(scale));
  }
}

let installed = false;

/** Call once, before the first render (main.tsx). Safe to call again. */
export function installDeviceScale(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  apply();
  let raf = 0;
  const schedule = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(apply);
  };
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('orientationchange', schedule, { passive: true });
  if (typeof window.matchMedia === 'function') {
    window.matchMedia('(pointer: coarse)').addEventListener?.('change', schedule);
  }
}
