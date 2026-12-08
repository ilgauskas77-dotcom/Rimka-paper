let zoomGuardInstalled = false;
let restoreViewportTimer: number | null = null;

const BASE_VIEWPORT_CONTENT =
  'width=device-width, initial-scale=1.0, maximum-scale=5.0, viewport-fit=cover';
const RESET_VIEWPORT_CONTENT =
  'width=device-width, initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover';

/**
 * Allows native two-finger pinch-zoom on main views (Home, Tools, Smart Mode, etc.),
 * while isolating elements marked with `data-pinch-surface="true"` (Paper Mode / Print Preview)
 * so their internal A4 pinch-zoom handles gestures without distorting the outer toolbar.
 */
export function installViewportZoomGuard(): void {
  if (zoomGuardInstalled || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  zoomGuardInstalled = true;

  const isInsideCustomPinch = (target: EventTarget | null): boolean => {
    return target instanceof Element && Boolean(target.closest('[data-pinch-surface="true"]'));
  };

  const preventGesture = (e: Event) => {
    if (isInsideCustomPinch(e.target)) {
      e.preventDefault();
    }
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (e.touches.length > 1 && isInsideCustomPinch(e.target)) {
      e.preventDefault();
    }
  };

  document.addEventListener('gesturestart', preventGesture, {passive: false});
  document.addEventListener('gesturechange', preventGesture, {passive: false});
  document.addEventListener('gestureend', preventGesture, {passive: false});
  document.addEventListener('touchmove', handleTouchMove, {passive: false});
}

/**
 * Cleanly blurs active form fields, resets scroll positions back to (0, 0),
 * and resets native browser pinch-zoom back to 100% ONLY when currently zoomed
 * (avoiding unnecessary layout mutations or flicker when already at 100%).
 */
export function resetViewportView(options?: {
  blur?: boolean;
  resetInnerScroll?: boolean;
  force?: boolean;
}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const shouldBlur = options?.blur ?? true;
  const shouldResetInner = options?.resetInnerScroll ?? true;

  if (shouldBlur) {
    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement
    ) {
      active.blur();
    }
  }

  const scrollTopAll = () => {
    if (window.scrollX !== 0 || window.scrollY !== 0) {
      window.scrollTo({top: 0, left: 0, behavior: 'instant' as ScrollBehavior});
    }
    if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
    if (document.documentElement.scrollLeft !== 0) document.documentElement.scrollLeft = 0;
    if (document.body.scrollTop !== 0) document.body.scrollTop = 0;
    if (document.body.scrollLeft !== 0) document.body.scrollLeft = 0;

    if (shouldResetInner) {
      document.querySelectorAll<HTMLElement>('.sheet-scroll').forEach((el) => {
        if (el.scrollTop !== 0) el.scrollTop = 0;
        if (el.scrollLeft !== 0) el.scrollLeft = 0;
      });
    }
  };

  scrollTopAll();

  const vv = window.visualViewport;
  if (vv && vv.scale > 1.02) {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (meta) {
      if (restoreViewportTimer !== null) {
        window.clearTimeout(restoreViewportTimer);
        restoreViewportTimer = null;
      }
      meta.setAttribute('content', RESET_VIEWPORT_CONTENT);
      void document.documentElement.offsetHeight;
      requestAnimationFrame(() => {
        scrollTopAll();
      });
      restoreViewportTimer = window.setTimeout(() => {
        meta.setAttribute('content', BASE_VIEWPORT_CONTENT);
        restoreViewportTimer = null;
        scrollTopAll();
      }, 220);
    }
  }
}
