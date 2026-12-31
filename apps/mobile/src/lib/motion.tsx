'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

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

/**
 * Triggers a smooth circular reveal wave (`fxWave`) when switching theme palette
 * or toggling dark mode, anchored near the interaction point.
 */
export function triggerThemeWave(color?: string, origin?: { x: number; y: number }): void {
  if (typeof document === 'undefined' || isJsdomEnv() || prefersReducedMotion()) return;
  const host = document.querySelector('.q-root') as HTMLElement | null;
  if (!host) return;

  const wave = document.createElement('div');
  wave.className = 'q-theme-wave';
  wave.setAttribute('aria-hidden', 'true');
  if (origin) {
    wave.style.setProperty('--fx-x', `${Math.round(origin.x)}px`);
    wave.style.setProperty('--fx-y', `${Math.round(origin.y)}px`);
  }
  if (color) {
    wave.style.setProperty('--fx-color', color);
  }
  host.appendChild(wave);
  window.setTimeout(() => wave.remove(), 520);
}

/**
 * Smooth full-page sheet exit helper. Slides `.q-sheet.full` out cleanly
 * before unmounting; closes synchronously in reduced-motion or jsdom tests.
 */
export function closeFullSheet(scrim: HTMLElement | null, close: () => void): void {
  if (!scrim || prefersReducedMotion() || isJsdomEnv()) {
    close();
    return;
  }
  scrim.classList.add('is-closing');
  scrim.querySelector('.q-sheet.full')?.classList.add('is-closing');
  window.setTimeout(close, 230);
}

/**
 * Smooth sub-screen exit helper (e.g. Settings Back). Plays `.q-screen-exit`
 * before popping back so the transition glides instead of snapping.
 */
export function closeSubScreen(screenEl: HTMLElement | null, onBack: () => void): void {
  if (!screenEl || prefersReducedMotion() || isJsdomEnv()) {
    onBack();
    return;
  }
  if (screenEl.classList.contains('q-screen-exit')) return;
  screenEl.classList.add('q-screen-exit');
  window.setTimeout(() => {
    onBack();
    screenEl.classList.remove('q-screen-exit');
  }, 190);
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
 * Smooth screen entrance wrapper. Re-triggers `.is-entering` via `useLayoutEffect`
 * without remounting the DOM tree (avoiding unnecessary tab reloads/flickers).
 */
export function ScreenStage({
  stageKey,
  direction = 'tab',
  className = '',
  children,
}: {
  stageKey: string;
  direction?: 'tab' | 'forward' | 'back';
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || isJsdomEnv()) return;
    el.classList.remove('q-stage-tab', 'q-stage-forward', 'q-stage-back', 'is-entering');
    void el.offsetWidth;
    el.classList.add(`q-stage-${direction}`, 'is-entering');
    const timer = window.setTimeout(() => el.classList.remove('is-entering'), 520);
    return () => window.clearTimeout(timer);
  }, [stageKey, direction]);

  return (
    <div
      ref={ref}
      data-stage={stageKey}
      className={`q-stage q-stage-${direction}${className ? ` ${className}` : ''}`}
    >
      {children}
    </div>
  );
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

