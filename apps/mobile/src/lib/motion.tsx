'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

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
 * Exact 1:1 port of qalart-app.html `spawnRipple` (L2401–2423).
 * Mounts once at the app shell root to give every `.aui-ripple` button
 * crisp native ink feedback on pointerdown.
 */
export function useGlobalRipple(containerRef?: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (typeof document === 'undefined' || prefersReducedMotion()) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const btn = target.closest('.aui-ripple') as HTMLElement | null;
      if (!btn || btn.hasAttribute('disabled') || btn.getAttribute('aria-disabled') === 'true') {
        return;
      }
      if ((e as PointerEvent & { __qRippleHandled?: boolean }).__qRippleHandled) return;
      if (containerRef?.current && !containerRef.current.contains(btn)) {
        return;
      }
      (e as PointerEvent & { __qRippleHandled?: boolean }).__qRippleHandled = true;
      const rect = btn.getBoundingClientRect();
      const size = Math.max(Math.max(rect.width, rect.height) * 2.1, 100);
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const cx = x || rect.width / 2;
      const cy = y || rect.height / 2;

      const ink = document.createElement('span');
      ink.className = 'aui-ink';
      ink.style.width = `${size}px`;
      ink.style.height = `${size}px`;
      ink.style.left = `${cx - size / 2}px`;
      ink.style.top = `${cy - size / 2}px`;
      btn.appendChild(ink);

      window.setTimeout(() => {
        ink.remove();
      }, 420);
    };

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [containerRef]);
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
 * Smooth horizontal swipe-to-dismiss gesture for `.q-drawer` (RTL aware).
 * Tracks velocity across pointer moves, keeps the closed transform pinned
 * until `open` turns `true` again (preventing snap-back before unmount),
 * and swallows trailing clicks briefly so releasing over the menu button
 * never re-opens the drawer.
 */
export function useDrawerSwipeDismiss(isRtl: boolean, open: boolean, onClose: () => void) {
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const lastXRef = useRef<number>(0);
  const lastTRef = useRef<number>(0);
  const vxRef = useRef<number>(0);
  const dxRef = useRef(0);
  const activeRef = useRef(false);
  const swallowTimerRef = useRef<number | null>(null);
  const swallowHandlerRef = useRef<((ev: MouseEvent) => void) | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [swipedClosed, setSwipedClosed] = useState(false);
  const [settlingBack, setSettlingBack] = useState(false);

  const clearSwallow = useCallback(() => {
    if (swallowTimerRef.current !== null) {
      window.clearTimeout(swallowTimerRef.current);
      swallowTimerRef.current = null;
    }
    if (swallowHandlerRef.current) {
      document.removeEventListener('click', swallowHandlerRef.current, true);
      swallowHandlerRef.current = null;
    }
  }, []);

  const installClickSwallow = useCallback(
    (ms = 280) => {
      clearSwallow();
      const handler = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      swallowHandlerRef.current = handler;
      document.addEventListener('click', handler, true);
      swallowTimerRef.current = window.setTimeout(() => {
        clearSwallow();
      }, ms);
    },
    [clearSwallow],
  );

  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  useLayoutEffect(() => {
    if (open) {
      setSwipedClosed(false);
      setSettlingBack(false);
      setDragging(false);
      setDragOffset(0);
    }
  }, [open]);

  useEffect(
    () => () => {
      clearSwallow();
      clearSettleTimer();
    },
    [clearSettleTimer, clearSwallow],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (swipedClosed) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearSettleTimer();
      setSettlingBack(false);
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      startXRef.current = e.clientX;
      startYRef.current = e.clientY;
      lastXRef.current = e.clientX;
      lastTRef.current = now;
      vxRef.current = 0;
      dxRef.current = 0;
      activeRef.current = false;
    },
    [clearSettleTimer, swipedClosed],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (startXRef.current === null || startYRef.current === null) return;
      const rawDx = e.clientX - startXRef.current;
      const rawDy = e.clientY - startYRef.current;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!activeRef.current) {
        if (Math.abs(rawDx) < 6 && Math.abs(rawDy) < 6) return;
        const towardsClose = isRtl ? rawDx > 0 : rawDx < 0;
        if (!towardsClose || Math.abs(rawDx) <= Math.abs(rawDy) * 0.85) {
          startXRef.current = null;
          startYRef.current = null;
          return;
        }
        activeRef.current = true;
        setDragging(true);
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore synthetic pointers.
        }
      }
      const clamped = isRtl ? Math.max(0, rawDx) : Math.min(0, rawDx);
      const dt = now - lastTRef.current;
      if (dt >= 4) {
        const instVx = (e.clientX - lastXRef.current) / dt;
        vxRef.current = vxRef.current * 0.4 + instVx * 0.6;
        lastXRef.current = e.clientX;
        lastTRef.current = now;
      }
      dxRef.current = clamped;
      setDragOffset(clamped);
    },
    [isRtl],
  );

  const dismissDrawer = useCallback(() => {
    clearSettleTimer();
    setDragging(false);
    setSettlingBack(false);
    setSwipedClosed(true);
    setDragOffset(0);
    installClickSwallow(280);
    onClose();
  }, [clearSettleTimer, installClickSwallow, onClose]);

  const springBack = useCallback(() => {
    setDragging(false);
    setSettlingBack(true);
    setDragOffset(0);
    clearSettleTimer();
    settleTimerRef.current = window.setTimeout(() => {
      setSettlingBack(false);
      settleTimerRef.current = null;
    }, 240);
  }, [clearSettleTimer]);

  const handleEnd = useCallback(
    (cancelled: boolean, e?: ReactPointerEvent<HTMLElement>) => {
      let wasActive = activeRef.current;
      if (!cancelled && e && startXRef.current !== null && startYRef.current !== null) {
        const rawDx = e.clientX - startXRef.current;
        const rawDy = e.clientY - startYRef.current;
        const towardsClose = isRtl ? rawDx > 0 : rawDx < 0;
        const clamped = isRtl ? Math.max(0, rawDx) : Math.min(0, rawDx);
        if (!wasActive && towardsClose && Math.abs(rawDx) >= 6 && Math.abs(rawDx) > Math.abs(rawDy) * 0.85) {
          wasActive = true;
        }
        if (wasActive && clamped !== dxRef.current) {
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const dt = now - lastTRef.current;
          if (dt >= 4) {
            const instVx = (e.clientX - lastXRef.current) / dt;
            vxRef.current = vxRef.current === 0 ? instVx : vxRef.current * 0.4 + instVx * 0.6;
            lastXRef.current = e.clientX;
            lastTRef.current = now;
          }
          dxRef.current = clamped;
        }
      }
      const dx = dxRef.current;
      const vx = vxRef.current;
      startXRef.current = null;
      startYRef.current = null;
      dxRef.current = 0;
      vxRef.current = 0;
      activeRef.current = false;

      if (!wasActive) return;
      const absDx = Math.abs(dx);
      const towardsCloseVx = isRtl ? vx : -vx;

      if (cancelled) {
        if (absDx > 36 || (absDx > 14 && towardsCloseVx > 0.25)) {
          dismissDrawer();
        } else {
          springBack();
        }
        return;
      }

      if (absDx > 52 || (absDx > 16 && towardsCloseVx > 0.25)) {
        dismissDrawer();
      } else {
        springBack();
      }
    },
    [dismissDrawer, isRtl, springBack],
  );

  const onPointerUp = useCallback((e: ReactPointerEvent<HTMLElement>) => handleEnd(false, e), [handleEnd]);
  const onPointerCancel = useCallback(() => handleEnd(true), [handleEnd]);

  const style: CSSProperties | undefined = swipedClosed
    ? {
        transform: isRtl ? 'translate3d(100%, 0, 0)' : 'translate3d(-100%, 0, 0)',
        transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        pointerEvents: 'none',
        willChange: 'transform',
      }
    : dragging
      ? {
          transform: `translate3d(${dragOffset}px, 0, 0)`,
          transition: 'none',
          willChange: 'transform',
        }
      : settlingBack
        ? {
            transform: 'translate3d(0, 0, 0)',
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'transform',
          }
        : undefined;

  return {
    dragging,
    swipedClosed,
    style,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
  };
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
 * Animated rolling ticket number using `auiSlideNum` (`.aui-pop`) whenever
 * the serving ticket code changes.
 */
export function RollingTicketCode({
  code,
  id,
  className = 'aui-num num',
}: {
  code: string;
  id?: string;
  className?: string;
}) {
  return (
    <span key={code} id={id} className={`${className} aui-pop`}>
      {code}
    </span>
  );
}

/**
 * Exact 1:1 React port of qalart-app.html `.swipe-row.q-swipe` (L7456–7476 & L13125–13187).
 * - Swipe towards end (right in LTR / left in RTL): spring back + Call
 * - Swipe towards start (left in LTR / right in RTL): slide out + Remove/Ban
 * - Tap: primary action (e.g. open order)
 * - Long-press (480ms) or right-click: ticket options sheet
 */
export function SwipeQueueRow({
  id,
  callLabel,
  removeLabel,
  isRtl,
  disabled = false,
  onTap,
  onHold,
  onSwipeCall,
  onSwipeRemove,
  children,
}: {
  id: string;
  callLabel: string;
  removeLabel: string;
  isRtl: boolean;
  disabled?: boolean;
  onTap?: () => void;
  onHold?: () => void;
  onSwipeCall?: () => void;
  onSwipeRemove?: () => void;
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const startRef = useRef<{ x: number; y: number; w: number } | null>(null);
  const swipingRef = useRef(false);
  const dxRef = useRef(0);
  const swallowClickRef = useRef(false);
  const holdTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const [dx, setDx] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const [exiting, setExiting] = useState(false);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearHold();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    },
    [clearHold],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) return;

    const w = rowRef.current?.offsetWidth || 320;
    startRef.current = { x: e.clientX, y: e.clientY, w };
    dxRef.current = 0;
    swipingRef.current = false;
    swallowClickRef.current = false;

    if (onHold) {
      clearHold();
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        if (!swipingRef.current) {
          swallowClickRef.current = true;
          try {
            navigator.vibrate?.(20);
          } catch {
            // Ignore vibrate unsupported.
          }
          onHold();
        }
      }, 480);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start) return;
    const rawDx = e.clientX - start.x;
    const rawDy = e.clientY - start.y;

    if (!swipingRef.current) {
      if (Math.abs(rawDx) < 8 && Math.abs(rawDy) < 8) return;
      clearHold();
      if (Math.abs(rawDx) <= Math.abs(rawDy)) {
        startRef.current = null;
        return;
      }
      const wantsCall = isRtl ? rawDx < 0 : rawDx > 0;
      const wantsRemove = isRtl ? rawDx > 0 : rawDx < 0;
      if ((wantsCall && !onSwipeCall) || (wantsRemove && !onSwipeRemove)) {
        startRef.current = null;
        return;
      }
      swipingRef.current = true;
      setSwiping(true);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore synthetic pointers.
      }
    }

    dxRef.current = rawDx;
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        setDx(dxRef.current);
      });
    }
  };

  const finish = (cancelled: boolean) => {
    clearHold();
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const start = startRef.current;
    const wasSwiping = swipingRef.current;
    const currentDx = dxRef.current;
    startRef.current = null;
    swipingRef.current = false;
    dxRef.current = 0;
    setSwiping(false);

    if (!start || !wasSwiping) return;
    swallowClickRef.current = true;
    window.setTimeout(() => {
      swallowClickRef.current = false;
    }, 80);

    const threshold = Math.max(76, start.w * 0.34);
    if (cancelled || Math.abs(currentDx) < threshold) {
      setDx(0);
      return;
    }

    const isCall = isRtl ? currentDx < 0 : currentDx > 0;
    if (isCall && onSwipeCall) {
      setDx(0);
      try {
        navigator.vibrate?.(30);
      } catch {
        // Ignore vibrate unsupported.
      }
      onSwipeCall();
      return;
    }

    if (!isCall && onSwipeRemove) {
      setExiting(true);
      setDx(isRtl ? start.w * 1.05 : -start.w * 1.05);
      window.setTimeout(() => {
        setExiting(false);
        setDx(0);
        onSwipeRemove();
      }, 170);
      return;
    }

    setDx(0);
  };

  const toCall = isRtl ? dx < 0 : dx > 0;

  return (
    <div
      ref={rowRef}
      className={`swipe-row q-swipe${swiping ? ' swiping' : ''}${toCall ? ' to-right' : ''}`}
      data-id={id}
    >
      {onSwipeCall && (
        <span className="swipe-call" aria-hidden="true">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9.5a6 6 0 0 1 12 0c0 4.6 1.8 6.6 2.6 7.5.4.4.1 1-.5 1H4.9c-.6 0-.9-.6-.5-1 .8-.9 2.6-2.9 2.6-7.5Z" />
            <path d="M10.2 20.3a2 2 0 0 0 3.6 0" />
          </svg>
          <span>{callLabel}</span>
        </span>
      )}
      {onSwipeRemove && (
        <span className="swipe-del" aria-hidden="true">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />
          </svg>
          <span>{removeLabel}</span>
        </span>
      )}
      <div
        className="q-swipe-body"
        style={
          dx !== 0 || exiting
            ? {
                transform: `translate3d(${dx}px, 0, 0)`,
                transition: swiping ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
            : undefined
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={() => finish(false)}
        onPointerCancel={() => finish(true)}
        onClick={(e) => {
          if (swallowClickRef.current) {
            swallowClickRef.current = false;
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          onTap?.();
        }}
        onContextMenu={(e) => {
          if (!onHold) return;
          e.preventDefault();
          clearHold();
          onHold();
        }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Global native-feel bottom-sheet & dialog controller (1:1 port + upgrade of
 * qalart-app.html `<script data-module="swipe-close">`).
 *
 * - Drag ANY `.q-sheet:not(.full)` or `.q-dialog` downward to dismiss smoothly.
 *   Works from the grip handle, header, or anywhere on the panel when scrollTop === 0.
 * - Proportionally fades the `.q-scrim` backdrop while dragging.
 * - Velocity + distance threshold: a quick flick or dragging > ~22% (68–96px)
 *   smoothly slides the sheet off-screen before dispatching close; shorter drags
 *   spring smoothly back to rest.
 * - Intercepts backdrop scrim taps (`e.target === scrim`) in capture phase to play
 *   the same smooth slide-down exit animation before unmounting in React.
 * - Ref-counted so mounting in both `QalartApp` and `AppShell` attaches only once.
 * - Under jsdom tests or `prefers-reduced-motion: reduce`, scrim clicks remain
 *   synchronous so unit tests and reduced-motion preferences stay crisp.
 */
let sheetListenersRefCount = 0;
let teardownSheetListeners: (() => void) | null = null;

function isDesktopCenteredSheet(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(min-width: 768px)').matches
  );
}

function clearPanelInlineStyles(scrim: HTMLElement, panel: HTMLElement): void {
  panel.classList.remove('dragging', 'is-closing');
  scrim.classList.remove('is-closing');
  panel.style.transition = '';
  panel.style.transform = '';
  panel.style.opacity = '';
  panel.style.willChange = '';
  // Keep animation suppressed on this mounted instance so clearing inline
  // style after a cancelled drag does NOT replay the entrance keyframe.
  panel.style.animation = 'none';
  scrim.style.transition = '';
  scrim.style.opacity = '';
  scrim.style.pointerEvents = '';
  scrim.style.willChange = '';
  scrim.style.animation = 'none';
}

function attachGlobalSheetListeners(): () => void {
  const dismissingScrims = new WeakSet<HTMLElement>();
  const bypassedScrims = new WeakSet<HTMLElement>();
  let settleTimer: number | null = null;
  let swallowTimer: number | null = null;
  let dragRafId: number | null = null;
  let swallowActive = false;

  const swallowClick = (ev: MouseEvent) => {
    if (!swallowActive) return;
    if (ev.target instanceof HTMLElement && bypassedScrims.has(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
  };

  const activateClickSwallow = (ms = 140) => {
    swallowActive = true;
    if (swallowTimer !== null) window.clearTimeout(swallowTimer);
    swallowTimer = window.setTimeout(() => {
      swallowActive = false;
      swallowTimer = null;
    }, ms);
  };

  const springBack = (scrim: HTMLElement, panel: HTMLElement) => {
    panel.classList.remove('dragging', 'is-closing');
    scrim.classList.remove('is-closing');
    scrim.style.pointerEvents = '';
    panel.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease';
    panel.style.transform = 'translate3d(0, 0, 0)';
    panel.style.opacity = '1';
    scrim.style.transition = 'opacity 200ms ease';
    scrim.style.opacity = '1';
    if (settleTimer !== null) window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      clearPanelInlineStyles(scrim, panel);
      settleTimer = null;
    }, 240);
  };

  const animateDismissScrim = (scrim: HTMLElement, panel: HTMLElement, fromDrag: boolean) => {
    if (dismissingScrims.has(scrim)) return;
    dismissingScrims.add(scrim);

    const instant = isJsdomEnv() || prefersReducedMotion();
    if (instant) {
      bypassedScrims.add(scrim);
      scrim.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      bypassedScrims.delete(scrim);
      dismissingScrims.delete(scrim);
      return;
    }

    const centered = isDesktopCenteredSheet();
    panel.classList.remove('dragging');
    panel.classList.add('is-closing');
    scrim.classList.add('is-closing');
    panel.style.willChange = 'transform';
    scrim.style.willChange = 'opacity';
    panel.style.animation = 'none';
    scrim.style.animation = 'none';
    scrim.style.pointerEvents = 'none';

    if (!fromDrag) {
      // Force starting position before transitioning out on backdrop tap.
      panel.style.transform = 'translate3d(0, 0, 0)';
      scrim.style.opacity = '1';
      void panel.offsetHeight;
    }

    panel.style.transition = centered
      ? 'transform 190ms cubic-bezier(0.32, 0, 0.67, 0), opacity 180ms ease'
      : 'transform 210ms cubic-bezier(0.32, 0, 0.67, 0)';
    panel.style.transform = centered ? 'translate3d(0, 24px, 0) scale(0.96)' : 'translate3d(0, 100%, 0)';
    if (centered) panel.style.opacity = '0';

    scrim.style.transition = 'opacity 190ms ease';
    scrim.style.opacity = '0';

    window.setTimeout(() => {
      bypassedScrims.add(scrim);
      scrim.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      bypassedScrims.delete(scrim);

      // If the component refused to close (e.g. busy===true), spring cleanly back up.
      window.setTimeout(() => {
        dismissingScrims.delete(scrim);
        if (scrim.isConnected && scrim.classList.contains('open')) {
          springBack(scrim, panel);
        }
      }, 60);
    }, 200);
  };

  type DragState = {
    scrim: HTMLElement;
    panel: HTMLElement;
    panelHeight: number;
    startX: number;
    startY: number;
    d: number;
    sampleY: number;
    sampleT: number;
    vy: number;
    onHandle: boolean;
    active: boolean;
  };

  let drag: DragState | null = null;

  const isIgnoredTarget = (target: HTMLElement): boolean =>
    Boolean(
      target.closest(
        'input, textarea, select, option, [contenteditable="true"], .q-sw, .aui-tabs, [data-no-sheet-drag], .swipe-row',
      ),
    );

  const hasScrolledAncestor = (target: HTMLElement, panel: HTMLElement): boolean => {
    let cur: HTMLElement | null = target;
    while (cur && cur !== panel) {
      if (cur.scrollTop > 0) return true;
      cur = cur.parentElement;
    }
    return panel.scrollTop > 0;
  };

  const startDrag = (clientX: number, clientY: number, rawTarget: EventTarget | null) => {
    const target = rawTarget as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return;
    const panel = target.closest('.q-sheet:not(.full), .q-dialog') as HTMLElement | null;
    if (!panel) return;
    const scrim = panel.closest('.q-scrim') as HTMLElement | null;
    if (!scrim || scrim.classList.contains('full') || !scrim.classList.contains('open')) return;
    if (dismissingScrims.has(scrim)) return;
    if (isIgnoredTarget(target)) return;

    const onHandle = Boolean(target.closest('.sheet-grip, .sheet-head'));
    const rect = panel.getBoundingClientRect();
    const nearDialogTop =
      panel.classList.contains('q-dialog') && clientY - rect.top >= 0 && clientY - rect.top <= 34;

    if (!onHandle && !nearDialogTop && hasScrolledAncestor(target, panel)) return;

    drag = {
      scrim,
      panel,
      panelHeight: Math.max(rect.height || 320, 200),
      startX: clientX,
      startY: clientY,
      d: 0,
      sampleY: clientY,
      sampleT: performance.now(),
      vy: 0,
      onHandle: onHandle || nearDialogTop,
      active: false,
    };
  };

  const moveDrag = (clientX: number, clientY: number, e: Event) => {
    if (!drag) return;
    const dx = clientX - drag.startX;
    const dy = clientY - drag.startY;

    if (!drag.active) {
      if (Math.abs(dy) < 7 && Math.abs(dx) < 7) return;
      if (dy <= 0 || dy <= Math.abs(dx)) {
        // User scrolled upward or swiped horizontally — yield immediately.
        drag = null;
        return;
      }
      if (!drag.onHandle && drag.panel.scrollTop > 0) {
        drag = null;
        return;
      }
      drag.active = true;
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
      }
      drag.panel.classList.add('dragging');
      drag.panel.style.willChange = 'transform';
      drag.scrim.style.willChange = 'opacity';
      drag.panel.style.animation = 'none';
      drag.panel.style.transition = 'none';
      drag.scrim.style.animation = 'none';
      drag.scrim.style.transition = 'none';
    }

    if (e.cancelable) e.preventDefault();

    const now = performance.now();
    const dt = now - drag.sampleT;
    if (dt >= 8) {
      const instVy = (clientY - drag.sampleY) / dt;
      drag.vy = drag.vy * 0.4 + instVy * 0.6;
      drag.sampleY = clientY;
      drag.sampleT = now;
    }

    const offset = Math.max(0, dy);
    drag.d = offset;
    const applyDragFrame = () => {
      dragRafId = null;
      if (!drag || !drag.active) return;
      const curOffset = drag.d;
      drag.panel.style.transform = `translate3d(0, ${curOffset}px, 0)`;
      const progress = Math.min(1, curOffset / Math.max(drag.panelHeight, 260));
      drag.scrim.style.opacity = String(Math.max(0.08, 1 - progress * 0.85));
    };

    if (isJsdomEnv()) {
      applyDragFrame();
    } else if (dragRafId === null) {
      dragRafId = window.requestAnimationFrame(applyDragFrame);
    }
  };

  const endDrag = () => {
    if (dragRafId !== null) {
      window.cancelAnimationFrame(dragRafId);
      dragRafId = null;
    }
    if (!drag) return;
    const cur = drag;
    drag = null;
    if (!cur.active) return;
    cur.panel.style.transform = `translate3d(0, ${cur.d}px, 0)`;

    activateClickSwallow(160);

    const distanceThreshold = Math.min(96, Math.max(60, cur.panelHeight * 0.22));
    const shouldDismiss = cur.d > distanceThreshold || (cur.d > 32 && cur.vy > 0.45);

    if (shouldDismiss) {
      animateDismissScrim(cur.scrim, cur.panel, true);
    } else {
      springBack(cur.scrim, cur.panel);
    }
  };

  const onTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0];
    if (e.touches.length === 1 && touch) {
      startDrag(touch.clientX, touch.clientY, e.target);
    }
  };

  const onTouchMove = (e: TouchEvent) => {
    const touch = e.touches[0];
    if (drag && e.touches.length === 1 && touch) {
      moveDrag(touch.clientX, touch.clientY, e);
    }
  };

  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 0) {
      startDrag(e.clientX, e.clientY, e.target);
    }
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!drag) return;
    if ((e.buttons & 1) === 0) {
      endDrag();
      return;
    }
    moveDrag(e.clientX, e.clientY, e);
  };

  const onScrimClickCapture = (e: MouseEvent) => {
    if (isJsdomEnv() || prefersReducedMotion()) return;
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.matches !== 'function') return;
    if (!target.matches('.q-scrim.open:not(.full)')) return;
    if (bypassedScrims.has(target) || dismissingScrims.has(target)) return;
    if (swallowActive) return;

    const panel = target.querySelector('.q-sheet:not(.full), .q-dialog') as HTMLElement | null;
    if (!panel) return;

    e.preventDefault();
    e.stopPropagation();
    animateDismissScrim(target, panel, false);
  };

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', endDrag);
  document.addEventListener('touchcancel', endDrag);
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', endDrag);
  document.addEventListener('click', swallowClick, true);
  document.addEventListener('click', onScrimClickCapture, true);

  return () => {
    if (dragRafId !== null) window.cancelAnimationFrame(dragRafId);
    if (settleTimer !== null) window.clearTimeout(settleTimer);
    if (swallowTimer !== null) window.clearTimeout(swallowTimer);
    document.removeEventListener('touchstart', onTouchStart);
    document.removeEventListener('touchmove', onTouchMove);
    document.removeEventListener('touchend', endDrag);
    document.removeEventListener('touchcancel', endDrag);
    document.removeEventListener('mousedown', onMouseDown);
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', endDrag);
    document.removeEventListener('click', swallowClick, true);
    document.removeEventListener('click', onScrimClickCapture, true);
  };
}

export function useGlobalSheetInteractions(): void {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    sheetListenersRefCount += 1;
    if (sheetListenersRefCount === 1) {
      teardownSheetListeners = attachGlobalSheetListeners();
    }
    return () => {
      sheetListenersRefCount = Math.max(0, sheetListenersRefCount - 1);
      if (sheetListenersRefCount === 0 && teardownSheetListeners) {
        teardownSheetListeners();
        teardownSheetListeners = null;
      }
    };
  }, []);
}

/**
 * Exact 1:1 port of qalart-app.html `auiSyncTabs` (L1410–1500).
 * Auto-injects `.aui-thumb` inside every `.aui-tabs` container and springs it
 * cleanly to the active tab on click, DOM mutation, or resize (LTR + RTL safe).
 */
const globalTabRects = new Map<string, { left: number; width: number }>();

function syncAuiTabsInScope(scope: ParentNode | HTMLElement | Document): void {
  if (typeof document === 'undefined') return;
  const list: HTMLElement[] = [];
  if (scope instanceof HTMLElement && scope.classList.contains('aui-tabs')) {
    list.push(scope);
  }
  const found = scope.querySelectorAll?.('.aui-tabs');
  if (found) {
    found.forEach((node) => {
      if (node instanceof HTMLElement && !list.includes(node)) {
        list.push(node);
      }
    });
  }
  for (const tabs of list) {
    let thumb = tabs.querySelector(':scope > .aui-thumb') as HTMLElement | null;
    if (!thumb) {
      thumb = document.createElement('span');
      thumb.className = 'aui-thumb';
      thumb.setAttribute('aria-hidden', 'true');
      tabs.insertBefore(thumb, tabs.firstChild);
    }
    const active = (tabs.querySelector('.aui-tab.active') ||
      tabs.querySelector('.aui-tab[aria-selected="true"]') ||
      tabs.querySelector('.aui-tab.on')) as HTMLElement | null;
    const key = tabs.id ? tabs.id : '';
    const prev = key ? globalTabRects.get(key) ?? null : null;
    if (!active) {
      thumb.style.width = '0px';
      thumb.style.transform = 'translateX(0px)';
      if (key) globalTabRects.set(key, { left: 0, width: 0 });
      continue;
    }
    const w = active.offsetWidth || 0;
    const x = active.offsetLeft || 0;
    if (w === 0) continue;
    if (prev && (prev.left !== x || prev.width !== w)) {
      thumb.style.transition = 'none';
      thumb.style.width = `${prev.width}px`;
      thumb.style.transform = `translateX(${prev.left}px)`;
      void thumb.offsetWidth;
      thumb.style.transition = '';
    } else if (!prev) {
      thumb.style.transition = 'none';
    }
    thumb.style.width = `${w}px`;
    thumb.style.transform = `translateX(${x}px)`;
    if (key) globalTabRects.set(key, { left: x, width: w });
    if (!prev) {
      void thumb.offsetWidth;
      thumb.style.transition = '';
    }
  }
}

export function useAuiTabsSync(containerRef?: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (typeof document === 'undefined' || isJsdomEnv()) return;
    const getScope = () => containerRef?.current ?? document.body;
    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const scope = getScope();
        if (scope) syncAuiTabsInScope(scope);
      });
    };

    schedule();
    const scope = getScope();
    const isFormInputFocused = () => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return false;
      const tag = active.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || active.isContentEditable;
    };
    const isSheetFormMutation = (m: MutationRecord) => {
      if (!(m.target instanceof HTMLElement)) return false;
      const sheet = m.target.closest('.q-sheet, .q-dialog');
      if (!sheet) return false;
      if (
        m.target.classList.contains('aui-tabs') ||
        m.target.classList.contains('aui-tab') ||
        Boolean(m.target.closest('.aui-tabs'))
      ) {
        return false;
      }
      if (m.type === 'childList') {
        const nodes = [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)];
        return !nodes.some(
          (n) =>
            n instanceof HTMLElement &&
            (n.classList.contains('aui-tabs') ||
              n.classList.contains('aui-tab') ||
              Boolean(n.querySelector('.aui-tabs, .aui-tab'))),
        );
      }
      return true;
    };
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (isSheetFormMutation(m)) continue;
        if (
          m.type === 'childList' &&
          isFormInputFocused() &&
          !(
            m.target instanceof HTMLElement &&
            (m.target.classList.contains('aui-tabs') || Boolean(m.target.closest('.aui-tabs')))
          )
        ) {
          continue;
        }
        if (
          m.type === 'childList' ||
          (m.type === 'attributes' &&
            m.target instanceof HTMLElement &&
            (m.target.classList.contains('aui-tab') || m.target.classList.contains('aui-tabs')))
        ) {
          schedule();
          break;
        }
      }
    });
    if (scope) {
      observer.observe(scope, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'aria-selected'],
      });
    }
    const onResize = () => schedule();
    window.addEventListener('resize', onResize);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [containerRef]);
}

/**
 * Exact 1:1 port of qalart-app.html `script_11` `decorate()` (safe DOM APIs, zero innerHTML).
 * Adds 7 gently drifting botanical/bean/sparkle/ring/ribbon shapes behind entry & empty screens.
 */
const DECOR_SVG_NS = 'http://www.w3.org/2000/svg';
const DECOR_COLORS = [
  'var(--t236B43,#236B43)',
  'var(--t639E7C,#639E7C)',
  '#E5A23C',
  '#D9744A',
  '#F4CE5C',
] as const;
const DECOR_SPOTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [8, 7, 0, 20],
  [84, 11, 2, 16],
  [90, 42, 0, 15],
  [5, 47, 1, 14],
  [12, 82, 2, 12],
  [80, 79, 3, 16],
  [62, 5, 4, 18],
];
const DECOR_SHAPES: ReadonlyArray<
  ReadonlyArray<{ tag: 'path' | 'ellipse' | 'circle'; attrs: Readonly<Record<string, string>> }>
> = [
  [
    { tag: 'path', attrs: { d: 'M3 21C3 9 11 3 21 3c0 10-6 18-18 18Z', fill: 'currentColor' } },
    { tag: 'path', attrs: { d: 'M5 19 16 8', stroke: '#fff', 'stroke-width': '1.4', opacity: '.6' } },
  ],
  [
    {
      tag: 'ellipse',
      attrs: { cx: '12', cy: '12', rx: '7', ry: '10', fill: 'currentColor', transform: 'rotate(35 12 12)' },
    },
    {
      tag: 'path',
      attrs: { d: 'M7 18c5-3 3-9 10-12', fill: 'none', stroke: '#fff', 'stroke-width': '1.6', opacity: '.7' },
    },
  ],
  [
    {
      tag: 'path',
      attrs: { d: 'M12 1q1.6 9.4 11 11q-9.4 1.6-11 11q-1.6-9.4-11-11q9.4-1.6 11-11Z', fill: 'currentColor' },
    },
  ],
  [
    {
      tag: 'circle',
      attrs: { cx: '12', cy: '12', r: '7', fill: 'none', stroke: 'currentColor', 'stroke-width': '3.5' },
    },
  ],
  [
    {
      tag: 'path',
      attrs: { d: 'M3 15q4-9 9-3t9-3', fill: 'none', stroke: 'currentColor', 'stroke-width': '3.5', 'stroke-linecap': 'round' },
    },
  ],
];

function applyAmbientDecorInScope(scope: HTMLElement): void {
  const selector = '.guest-welcome, .guest-tour, .empty-state, .guest-login, .login-screen';
  scope.querySelectorAll('.fx-decor').forEach((decor) => {
    const parent = decor.parentElement;
    if (!parent || !parent.matches(selector)) {
      parent?.classList.remove('fx-host');
      decor.remove();
    }
  });
  const hosts = scope.querySelectorAll(selector);
  hosts.forEach((node) => {
    const h = node as HTMLElement;
    if (h.querySelector(':scope > .fx-decor')) return;
    h.classList.add('fx-host');
    const decor = document.createElement('div');
    decor.className = 'fx-decor';
    decor.setAttribute('aria-hidden', 'true');
    DECOR_SPOTS.forEach(([left, top, shapeIdx, size], i) => {
      const svg = document.createElementNS(DECOR_SVG_NS, 'svg');
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.style.left = `${left}%`;
      svg.style.top = `${top}%`;
      svg.style.color = DECOR_COLORS[(i + 1) % DECOR_COLORS.length]!;
      svg.style.opacity = '0.5';
      svg.style.animationDelay = `${-i * 1.1}s`;
      const spec = DECOR_SHAPES[shapeIdx % DECOR_SHAPES.length]!;
      for (const part of spec) {
        const el = document.createElementNS(DECOR_SVG_NS, part.tag);
        for (const [k, v] of Object.entries(part.attrs)) {
          el.setAttribute(k, v);
        }
        svg.appendChild(el);
      }
      decor.appendChild(svg);
    });
    h.insertBefore(decor, h.firstChild);
  });
}

export function useAmbientDecor(containerRef?: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (typeof document === 'undefined' || isJsdomEnv()) return;
    const scope = containerRef?.current ?? document.body;
    let rafId: number | null = null;
    const schedule = () => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      ) {
        return;
      }
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const curActive = document.activeElement;
        if (
          curActive instanceof HTMLElement &&
          (curActive.tagName === 'INPUT' ||
            curActive.tagName === 'TEXTAREA' ||
            curActive.isContentEditable)
        ) {
          return;
        }
        applyAmbientDecorInScope(scope);
      });
    };
    applyAmbientDecorInScope(scope);
    const observer = new MutationObserver(() => {
      schedule();
    });
    observer.observe(scope, { childList: true, subtree: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [containerRef]);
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

/**
 * Exact 1:1 React port of qalart-app.html `QMenu` dropdown menu (`script_09`).
 * Frosted glass surface, gliding highlight pill `.qm-hl`, staggered `.qm-item`,
 * stroke-drawing checkmark `.qm-ck`, smart edge/vertical flipping, keyboard nav.
 */
export interface QMenuItem {
  id?: string;
  label?: string;
  icon?: ReactNode;
  count?: number;
  checked?: boolean;
  danger?: boolean;
  sep?: boolean;
  onPick?: () => void;
}

export function QDropdownMenu({
  anchorEl,
  items,
  onClose,
}: {
  anchorEl: HTMLElement | null;
  items: ReadonlyArray<QMenuItem>;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hlRef = useRef<HTMLSpanElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [ready, setReady] = useState(false);
  const [posStyle, setPosStyle] = useState<CSSProperties>({ visibility: 'hidden' });

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  const dismiss = useCallback(() => {
    if (isJsdomEnv() || prefersReducedMotion()) {
      clearCloseTimer();
      setClosing(false);
      setReady(false);
      onClose();
      return;
    }
    if (closing) return;
    clearCloseTimer();
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setClosing(false);
      setReady(false);
      onClose();
    }, 150);
  }, [clearCloseTimer, closing, onClose]);

  useLayoutEffect(() => {
    clearCloseTimer();
    setClosing(false);
    setReady(false);
    const menu = menuRef.current;
    if (!anchorEl || !menu) return;
    const ar = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(vw - 16, Math.max(190, ar.width));
    const rightSide = ar.left + ar.width / 2 > vw / 2;
    const left = Math.max(8, Math.min(vw - width - 8, rightSide ? ar.right - width : ar.left));
    const need = menu.scrollHeight || 220;
    const below = vh - ar.bottom - 14;
    const above = ar.top - 14;
    const up = need > below && above > below;
    const maxHeight = Math.max(120, Math.min(need, up ? above : below, 320));
    const top = up ? ar.top - 6 - Math.min(need, maxHeight) : ar.bottom + 6;
    setPosStyle({
      width,
      left,
      top,
      maxHeight,
      transformOrigin: `${rightSide ? 'right' : 'left'} ${up ? 'bottom' : 'top'}`,
      visibility: 'visible',
    });
    const raf = window.requestAnimationFrame(() => setReady(true));
    return () => window.cancelAnimationFrame(raf);
  }, [anchorEl, clearCloseTimer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        dismiss();
        return;
      }
      const menu = menuRef.current;
      if (!menu) return;
      const btns = Array.from(menu.querySelectorAll<HTMLButtonElement>('.qm-item'));
      if (btns.length === 0) return;
      const curIdx = btns.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = curIdx < 0 ? (delta > 0 ? 0 : btns.length - 1) : (curIdx + delta + btns.length) % btns.length;
        btns[nextIdx]?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [dismiss]);

  const highlight = (btn: HTMLElement | null) => {
    const hl = hlRef.current;
    if (!hl) return;
    if (!btn) {
      hl.style.opacity = '0';
      return;
    }
    if (hl.style.opacity !== '1') {
      hl.style.transition = 'none';
      hl.style.top = `${btn.offsetTop}px`;
      hl.style.height = `${btn.offsetHeight}px`;
      void hl.offsetHeight;
      hl.style.transition = '';
    }
    hl.style.top = `${btn.offsetTop}px`;
    hl.style.height = `${btn.offsetHeight}px`;
    hl.style.opacity = '1';
  };

  if (!anchorEl || typeof document === 'undefined') return null;

  let itemIdx = 0;
  return createPortal(
    <>
      <div
        className="qm-back"
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
      />
      <div
        ref={menuRef}
        className={`qm${ready && !closing ? ' in' : ''}${closing ? ' out' : ''}`}
        role="menu"
        style={posStyle}
        onPointerLeave={() => highlight(null)}
        onClick={(e) => e.stopPropagation()}
      >
        <span ref={hlRef} className="qm-hl" aria-hidden="true" />
        {items.map((it, idx) => {
          if (it.sep) {
            return <div key={`sep-${idx}`} className="qm-sep" />;
          }
          const delayMs = 30 + 22 * itemIdx++;
          return (
            <button
              key={it.id ?? `${it.label ?? 'item'}-${idx}`}
              type="button"
              role={it.checked !== undefined ? 'menuitemradio' : 'menuitem'}
              aria-checked={it.checked !== undefined ? it.checked : undefined}
              className={`qm-item${it.danger ? ' danger' : ''}`}
              style={{ animationDelay: `${delayMs}ms` }}
              onPointerEnter={(e) => highlight(e.currentTarget)}
              onPointerDown={(e) => highlight(e.currentTarget)}
              onFocus={(e) => highlight(e.currentTarget)}
              onClick={(e) => {
                e.stopPropagation();
                dismiss();
                it.onPick?.();
              }}
            >
              {it.icon}
              <span className="qm-lbl">{it.label}</span>
              {it.count !== undefined && it.count > 0 && (
                <span className="qm-n num">{it.count}</span>
              )}
              {it.checked !== undefined &&
                (it.checked ? (
                  <svg
                    className="qm-ck"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12.5 10 17.5 19 7" />
                  </svg>
                ) : (
                  <span className="qm-ck" aria-hidden="true" />
                ))}
            </button>
          );
        })}
      </div>
    </>,
    document.querySelector('.q-root') || document.body,
  );
}
