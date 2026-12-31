'use client';

import {
  useEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isJsdomEnv(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.userAgent === 'string' &&
    /jsdom/i.test(navigator.userAgent)
  );
}

/**
 * Keeps an overlay mounted briefly after closing so CSS enter/exit transitions
 * play cleanly (e.g. `.q-drawer-scrim`, `.q-scrim`, `.arc-menu`).
 * Under jsdom tests or reduced-motion, switches immediately to stay snappy.
 */
export function useDelayedPresence(
  open: boolean,
  exitMs = 260,
): { mounted: boolean; shown: boolean } {
  const instant = isJsdomEnv() || prefersReducedMotion();
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open && instant);
  const timerRef = useRef<number | null>(null);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (raf1Ref.current !== null) {
      window.cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      window.cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }

    if (instant) {
      setMounted(open);
      setShown(open);
      return;
    }

    if (open) {
      setMounted(true);
      raf1Ref.current = window.requestAnimationFrame(() => {
        raf2Ref.current = window.requestAnimationFrame(() => {
          setShown(true);
        });
      });
    } else {
      setShown(false);
      timerRef.current = window.setTimeout(() => {
        setMounted(false);
        timerRef.current = null;
      }, exitMs);
    }

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (raf1Ref.current !== null) {
        window.cancelAnimationFrame(raf1Ref.current);
        raf1Ref.current = null;
      }
      if (raf2Ref.current !== null) {
        window.cancelAnimationFrame(raf2Ref.current);
        raf2Ref.current = null;
      }
    };
  }, [exitMs, instant, open]);

  return { mounted, shown };
}

const backHandlers: Array<() => boolean> = [];

/**
 * Register a LIFO hardware-back handler (e.g. for nested dialogs, sheets, or
 * inline sub-pages inside a screen). Returns an unsubscribe function.
 */
export function registerBackHandler(fn: () => boolean): () => void {
  backHandlers.push(fn);
  return () => {
    const idx = backHandlers.lastIndexOf(fn);
    if (idx !== -1) backHandlers.splice(idx, 1);
  };
}

/**
 * Applies a theme change as one soft fade from the old picture of the screen to the new one, so the
 * phone recolours once instead of on every frame. Older WebViews use the colour blend in v3.css.
 */
export function fadeTheme(update: () => void): void {
  const root = document.documentElement;
  if (
    typeof document.startViewTransition !== 'function' ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    update();
    return;
  }
  root.classList.add('v3-fade');
  const fade = document.startViewTransition(() => flushSync(update));
  currentFade = fade;
  fade.ready.catch(() => undefined);
  void fade.finished
    .catch(() => undefined)
    .then(() => {
      if (currentFade === fade) root.classList.remove('v3-fade');
    });
}
let currentFade: ViewTransition | null = null;

/** Registers once while enabled, so a re-render never moves a page above the sheet that lies over it. */
export function useBackHandler(enabled: boolean, fn: () => void): void {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!enabled) return undefined;
    return registerBackHandler(() => {
      fnRef.current();
      return true;
    });
  }, [enabled]);
}

/**
 * The second tap of a double tap often lands on a button that has just appeared under the finger.
 * It is dropped when it hits another button at the same spot; tapping the same button twice still counts.
 */
export function installDoubleTapGuard(): () => void {
  let last: { t: number; x: number; y: number; el: Element } | null = null;
  const onClick = (e: globalThis.MouseEvent) => {
    // Clicks without a finger position (keyboard, assistive tools) are never doubles.
    if (e.detail === 0 || (e.clientX === 0 && e.clientY === 0) || !(e.target instanceof Element)) return;
    const el = e.target.closest('button, a, label, [role="button"]');
    if (!el) return;
    const now = performance.now();
    if (
      last &&
      last.el !== el &&
      now - last.t < 400 &&
      Math.hypot(e.clientX - last.x, e.clientY - last.y) < 24
    ) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    last = { t: now, x: e.clientX, y: e.clientY, el };
  };
  window.addEventListener('click', onClick, true);
  return () => window.removeEventListener('click', onClick, true);
}

/**
 * Dispatch hardware-back to registered handlers in LIFO order.
 * Returns true as soon as one handler consumes the back event.
 */
export function dispatchBackHandler(): boolean {
  for (let i = backHandlers.length - 1; i >= 0; i -= 1) {
    try {
      if (backHandlers[i]?.()) return true;
    } catch {
      // Never block outer back handlers if a nested listener throws.
    }
  }
  return false;
}

/**
 * Exact 1:1 port of qalart-app.html `script_13` drag-scroll for mouse users
 * on horizontal chip/tab rows.
 */
export function useDragScroll(containerRef?: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (typeof document === 'undefined' || isJsdomEnv()) return;
    const scope = containerRef?.current ?? document.body;
    let state: {
      box: HTMLElement;
      x: number;
      y: number;
      left: number;
      on: boolean;
      scale: number;
    } | null = null;
    let swallow = false;

    const findSideways = (start: HTMLElement | null): HTMLElement | null => {
      let cur = start;
      while (cur && cur !== document.body) {
        if (
          cur.scrollWidth > cur.clientWidth + 1 &&
          /auto|scroll/.test(window.getComputedStyle(cur).overflowX)
        ) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    };

    const onDown = (e: PointerEvent) => {
      state = null;
      swallow = false;
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('input, textarea, select')) return;
      const box = findSideways(target);
      if (!box) return;
      state = {
        box,
        x: e.clientX,
        y: e.clientY,
        left: box.scrollLeft,
        on: false,
        scale: box.offsetWidth ? box.getBoundingClientRect().width / box.offsetWidth : 1,
      };
    };

    const onMove = (e: PointerEvent) => {
      if (!state) return;
      if ((e.buttons & 1) === 0) {
        onStop();
        return;
      }
      if (state.box.classList.contains('sorting')) {
        state = null;
        return;
      }
      const dx = e.clientX - state.x;
      if (!state.on) {
        if (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(e.clientY - state.y)) return;
        state.on = true;
        state.box.classList.add('dragging-row');
      }
      e.preventDefault();
      state.box.scrollLeft = state.left - dx / state.scale;
    };

    const onStop = () => {
      if (!state) return;
      if (state.on) {
        state.box.classList.remove('dragging-row');
        swallow = true;
        window.setTimeout(() => {
          swallow = false;
        }, 50);
      }
      state = null;
    };

    const onClick = (e: MouseEvent) => {
      if (swallow) {
        swallow = false;
        e.preventDefault();
        e.stopPropagation();
      }
    };

    scope.addEventListener('pointerdown', onDown as EventListener, true);
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerup', onStop, true);
    document.addEventListener('pointercancel', onStop, true);
    scope.addEventListener('click', onClick as EventListener, true);
    return () => {
      scope.removeEventListener('pointerdown', onDown as EventListener, true);
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerup', onStop, true);
      document.removeEventListener('pointercancel', onStop, true);
      scope.removeEventListener('click', onClick as EventListener, true);
    };
  }, [containerRef]);
}

/**
 * Exact 1:1 port of qalart-app.html `.call-clock` elapsed call timer (`m:ss`).
 */
export const NO_SHOW_LATE_MS = 120_000;

export function formatCallClock(sinceMs: number, nowMs = Date.now()): string {
  const sec = Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function QCallClock({ sinceMs }: { sinceMs: number }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    let timerId: number | null = null;
    let active = true;
    const scheduleTick = () => {
      const elapsed = Date.now() - sinceMs;
      const delay = elapsed >= 0 ? Math.max(250, 1000 - (elapsed % 1000)) : 1000;
      timerId = window.setTimeout(() => {
        if (!active) return;
        setNowMs(Date.now());
        scheduleTick();
      }, delay);
    };
    scheduleTick();
    return () => {
      active = false;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [sinceMs]);
  return (
    <em className="call-clock num" data-since={sinceMs}>
      {formatCallClock(sinceMs, nowMs)}
    </em>
  );
}

