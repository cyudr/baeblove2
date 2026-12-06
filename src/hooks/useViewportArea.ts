import { useState, useEffect } from 'react';
import { APP_CONFIG } from '../appConfig';

export type DeviceType = 'mobile' | 'tablet' | 'laptop' | 'desktop' | 'ultrawide';

export interface ViewportArea {
  width: number;
  height: number;
  device: DeviceType;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isCompact: boolean;
  aspectRatio: number;
  orientation: 'portrait' | 'landscape';
  scaleFactor: number;
}

function computeViewportArea(w: number, h: number): ViewportArea {
  const vp = APP_CONFIG.ui.viewport;
  const isMobile = w < vp.mobileMaxPx;
  const isTablet = w >= vp.mobileMaxPx && w < vp.tabletMaxPx;
  const isDesktop = w >= vp.tabletMaxPx;
  const isCompact = w < vp.compactMaxWidthPx || h < vp.compactMaxHeightPx;
  const device: DeviceType =
    w < vp.compactMaxWidthPx
      ? 'mobile'
      : w < vp.tabletMaxPx
      ? 'tablet'
      : w < vp.laptopMaxPx
      ? 'laptop'
      : w < vp.desktopMaxPx
      ? 'desktop'
      : 'ultrawide';

  const scaleFactor = Math.min(
    vp.maxScaleFactor,
    Math.max(vp.minScaleFactor, w / vp.scaleReferenceWidthPx)
  );

  return {
    width: w,
    height: h,
    device,
    isMobile,
    isTablet,
    isDesktop,
    isCompact,
    aspectRatio: w / Math.max(h, 1),
    orientation: w >= h ? 'landscape' : 'portrait',
    scaleFactor,
  };
}

/**
 * Detects the current viewing area, screen dimensions, and orientation.
 * Dynamically computes a responsive scale factor and sets CSS variables
 * for fluid scaling and scroll boundary calculations.
 */
export function useViewportArea(): ViewportArea {
  const [viewport, setViewport] = useState<ViewportArea>(() => {
    if (typeof window === 'undefined') {
      return {
        width: APP_CONFIG.ui.viewport.ssrFallbackWidth,
        height: APP_CONFIG.ui.viewport.ssrFallbackHeight,
        device: 'desktop',
        isMobile: false,
        isTablet: false,
        isDesktop: true,
        isCompact: false,
        aspectRatio:
          APP_CONFIG.ui.viewport.ssrFallbackWidth / APP_CONFIG.ui.viewport.ssrFallbackHeight,
        orientation: 'landscape',
        scaleFactor: 1,
      };
    }

    return computeViewportArea(window.innerWidth, window.innerHeight);
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId: number;

    const updateDimensions = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const w = window.visualViewport ? window.visualViewport.width : window.innerWidth;
        const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        const next = computeViewportArea(w, h);

        // Inject dynamic CSS variables on document root
        document.documentElement.style.setProperty('--viewport-w', `${w}px`);
        document.documentElement.style.setProperty('--viewport-h', `${h}px`);
        document.documentElement.style.setProperty('--scale-factor', `${next.scaleFactor}`);

        setViewport(next);
      });
    };

    updateDimensions();

    window.addEventListener('resize', updateDimensions, { passive: true });
    window.addEventListener('orientationchange', updateDimensions, { passive: true });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateDimensions);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateDimensions);
      window.removeEventListener('orientationchange', updateDimensions);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', updateDimensions);
      }
    };
  }, []);

  return viewport;
}
