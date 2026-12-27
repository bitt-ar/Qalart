'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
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
 */
export function useDrawerSwipeDismiss(isRtl: boolean, onClose: () => void) {
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const dxRef = useRef(0);
  const activeRef = useRef(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    dxRef.current = 0;
    activeRef.current = false;
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (startXRef.current === null || startYRef.current === null) return;
      const rawDx = e.clientX - startXRef.current;
      const rawDy = e.clientY - startYRef.current;
      if (!activeRef.current) {
        if (Math.abs(rawDx) < 8 && Math.abs(rawDy) < 8) return;
        const towardsClose = isRtl ? rawDx > 0 : rawDx < 0;
        if (!towardsClose || Math.abs(rawDx) <= Math.abs(rawDy)) {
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
      dxRef.current = clamped;
      setDragOffset(clamped);
    },
    [isRtl],
  );

  const finish = useCallback(() => {
    const wasActive = activeRef.current;
    const dx = dxRef.current;
    startXRef.current = null;
    startYRef.current = null;
    dxRef.current = 0;
    activeRef.current = false;
    setDragging(false);
    setDragOffset(0);
    if (wasActive && Math.abs(dx) > 72) {
      onClose();
    }
  }, [onClose]);

  const style: CSSProperties | undefined = dragging
    ? { transform: `translate3d(${dragOffset}px, 0, 0)`, transition: 'none', willChange: 'transform' }
    : undefined;

  return {
    dragging,
    style,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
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
 * Smooth screen entrance wrapper. Applies `.is-entering` so both the view
 * and any nested `.aui-stagger` cards animate cleanly on navigation.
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
  return (
    <div
      key={stageKey}
      className={`q-stage is-entering q-stage-${direction}${className ? ` ${className}` : ''}`}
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
          <span>{callLabel}</span>
        </span>
      )}
      {onSwipeRemove && (
        <span className="swipe-del" aria-hidden="true">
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
