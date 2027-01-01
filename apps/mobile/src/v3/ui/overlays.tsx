'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useOverlayRoot } from '../motion/overlayRoot';
import { triggerHaptic } from '../motion/haptics';
import { useLeave } from '../motion/leave';
import { detectRtl, usePointerDrag } from '../motion/pointer';
import { belongsToOpeningPress, pressClock } from '../motion/pressGuard';
import { prefersReducedMotion } from '../motion/reducedMotion';
import {
  SPRING_PIXELS,
  animateSpring,
  clamp,
  rubberBandDelta,
  type SpringAnimationHandle,
} from '../motion/spring';
import type { SurfaceKey } from '../motion/Stage';
import { usePillDrag } from './controls';
import { Icon, type IconName } from './Icon';

/* ---------------- ToastHost ---------------- */

export interface ToastItem {
  id: string;
  message: ReactNode;
  error?: boolean;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
  testId?: string;
  undoTestId?: string;
  dismissTestId?: string;
  dismissLabel?: string;
}

export interface ToastHostProps {
  toast: ToastItem | null;
  onDismiss: (id: string) => void;
  className?: string;
}

/**
 * Swipeable toast notification (upward or sideways) with a draining undo bar.
 */
export function ToastHost({ toast, onDismiss, className = '' }: ToastHostProps) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const timerRef = useRef<number | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const leaveRef = useLeave<HTMLDivElement>('toast');
  const setEl = useCallback(
    (node: HTMLDivElement | null) => {
      elRef.current = node;
      const leave = leaveRef(node);
      return () => {
        leave?.();
        elRef.current = null;
      };
    },
    [leaveRef],
  );

  const duration = toast?.durationMs ?? (toast?.undoLabel ? 5200 : 2800);

  const toastId = toast?.id;
  useEffect(() => {
    if (toastId === undefined) return;
    timerRef.current = window.setTimeout(() => {
      onDismissRef.current(toastId);
    }, duration);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      animRef.current?.stop();
    };
  }, [duration, toastId, toast?.message]);

  const drag = usePointerDrag({
    axis: 'both',
    slop: 6,
    onPress: () => {
      animRef.current?.stop();
    },
    onMove: (state) => {
      const el = elRef.current;
      if (!el) return;
      if (state.axis === 'x') {
        el.style.transform = `translate3d(${state.dx.toFixed(1)}px, 0, 0)`;
        el.style.opacity = `${clamp(1 - Math.abs(state.dx) / 240, 0.2, 1)}`;
      } else {
        const dy = state.dy > 0 ? rubberBandDelta(state.dy, 0.28) : state.dy;
        el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
        el.style.opacity = `${clamp(1 - Math.max(0, -dy) / 110, 0.2, 1)}`;
      }
    },
    onEnd: (state) => {
      const el = elRef.current;
      if (!el || !toast) return;
      if (!state.started) {
        if (el.style.transform) {
          el.style.transform = '';
          el.style.opacity = '';
        }
        return;
      }
      const dismissX = Math.abs(state.dx) > 90 || Math.abs(state.vx) > 0.5;
      const dismissY = state.dy < -36 || state.vy < -0.45;
      if (!state.cancelled && ((state.axis === 'x' && dismissX) || (state.axis === 'y' && dismissY))) {
        onDismissRef.current(toast.id);
        return;
      }
      animRef.current = animateSpring({
        from: state.axis === 'x' ? state.dx : state.dy,
        to: 0,
        config: SPRING_PIXELS,
        reducedMotion: prefersReducedMotion(),
        onUpdate: (v) => {
          el.style.transform =
            state.axis === 'x'
              ? `translate3d(${v.toFixed(1)}px, 0, 0)`
              : `translate3d(0, ${v.toFixed(1)}px, 0)`;
          el.style.opacity = '1';
        },
        onComplete: () => {
          el.style.transform = '';
          el.style.opacity = '';
        },
      });
    },
  });

  if (!toast) return null;

  return (
    <div
      key={toast.id}
      ref={setEl}
      className={`toast v3-toast${toast.error ? ' er' : ''}${className ? ` ${className}` : ''}`}
      role="status"
      aria-live="polite"
      data-testid={toast.testId}
      onPointerDown={drag.onPointerDown}
      onClickCapture={drag.onClickCapture}
    >
      <i>
        <Icon name={toast.error ? 'warn' : 'check'} />
      </i>
      <span>{toast.message}</span>
      {toast.undoLabel && toast.onUndo ? (
        <button
          type="button"
          data-testid={toast.undoTestId}
          onClick={() => {
            toast.onUndo?.();
            onDismiss(toast.id);
          }}
        >
          {toast.undoLabel}
        </button>
      ) : null}
      {toast.dismissTestId ? (
        <button
          type="button"
          data-testid={toast.dismissTestId}
          aria-label={toast.dismissLabel ?? 'Close'}
          onClick={() => onDismiss(toast.id)}
        >
          <Icon name="x" />
        </button>
      ) : null}
      {toast.undoLabel ? (
        <u
          className="v3-toast-bar"
          aria-hidden="true"
          style={{ animationDuration: `${duration}ms` }}
        />
      ) : null}
    </div>
  );
}

/** One plain message from a screen that keeps its text in state. */
export function TextToast({ text, onDismiss }: { text: string | null; onDismiss: () => void }) {
  const toast = useMemo<ToastItem | null>(() => (text ? { id: text, message: text } : null), [text]);
  return <ToastHost toast={toast} onDismiss={onDismiss} />;
}

/* ---------------- TabBar ---------------- */

export interface TabBarItem {
  id: string;
  label: string;
  ariaLabel?: string;
  icon: IconName;
}

export interface TabBarProps {
  items: TabBarItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onActiveTap?: (id: string) => void;
  ariaLabel: string;
  actionButton?: ReactNode;
  className?: string;
}

/**
 * Floating bottom tab bar with a sliding/stretching pill and filled active icon.
 */
export function TabBar({
  items,
  activeId,
  onSelect,
  onActiveTap,
  ariaLabel,
  actionButton,
  className = '',
}: TabBarProps) {
  const plRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const prevIdRef = useRef(activeId);
  // Re-runs the pill placement after a drag, also when the tab did not change.
  const [drops, setDrops] = useState(0);

  const syncPill = useCallback(
    (stretch: boolean) => {
      const pill = pillRef.current;
      const btn = tabRefs.current.get(activeId);
      if (!pill) return;
      if (!btn) {
        // The open screen is not one of the tabs (e.g. a guest ticket).
        pill.style.opacity = '0';
        return;
      }
      pill.style.width = `${btn.offsetWidth}px`;
      pill.style.height = `${btn.offsetHeight}px`;
      pill.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)${stretch ? ' scaleX(1.12)' : ''}`;
      pill.style.opacity = '1';
      if (stretch && !prefersReducedMotion()) {
        window.setTimeout(() => {
          if (pillRef.current) {
            pillRef.current.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0) scaleX(1)`;
          }
        }, 120);
      }
    },
    [activeId],
  );

  useLayoutEffect(() => {
    const moved = prevIdRef.current !== activeId;
    prevIdRef.current = activeId;
    syncPill(moved);
  }, [activeId, items.length, syncPill, drops]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !plRef.current) return;
    const ro = new ResizeObserver(() => {
      if (plRef.current?.dataset.drag === undefined) syncPill(false);
    });
    ro.observe(plRef.current);
    return () => ro.disconnect();
  }, [syncPill]);

  const drag = usePillDrag({
    pillRef,
    buttons: () => items.map((item) => tabRefs.current.get(item.id)),
    xBias: 1.3,
    onRelease: (idx) => {
      setDrops((n) => n + 1);
      const item = items[idx];
      if (item && item.id !== activeId) onSelect(item.id);
    },
    onCancel: () => syncPill(false),
  });

  return (
    <nav className={`nb${className ? ` ${className}` : ''}`} aria-label={ariaLabel}>
      <div
        ref={plRef}
        className="pl v3-pl"
        onPointerDown={drag.onPointerDown}
        onClickCapture={drag.onClickCapture}
      >
        <span ref={pillRef} className="v3-tab-pill" aria-hidden="true" />
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              ref={(node) => {
                if (node) tabRefs.current.set(item.id, node);
                else tabRefs.current.delete(item.id);
              }}
              type="button"
              className="t"
              aria-current={active ? 'page' : undefined}
              aria-label={item.ariaLabel}
              onClick={() => {
                if (active) onActiveTap?.(item.id);
                else onSelect(item.id);
              }}
            >
              <Icon name={item.icon} filled={active} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
      {actionButton}
    </nav>
  );
}

/* ---------------- PlusMenu ---------------- */

export interface PlusMenuAction {
  id: string;
  label: string;
  icon: IconName;
  colorKey: SurfaceKey;
  onSelect: () => void;
}

export interface PlusMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: PlusMenuAction[];
  buttonAriaLabel: string;
  menuAriaLabel: string;
  closeAriaLabel: string;
  buttonIcon?: IconName;
  dataTour?: string;
  hapticsEnabled?: boolean;
}

/**
 * Floating `+` button that rotates 45deg into a close mark, raises staggered
 * quick actions, and supports press-slide-release directly from the button.
 */
export function PlusMenu({
  open,
  onOpenChange,
  actions,
  buttonAriaLabel,
  menuAriaLabel,
  closeAriaLabel,
  buttonIcon = 'plus',
  dataTour,
  hapticsEnabled = true,
}: PlusMenuProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const slidingRef = useRef(false);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hoverIdxRef = useRef<number | null>(null);
  const openedAtRef = useRef(0);
  const menuRoot = useOverlayRoot();
  const menuLeaveRef = useLeave<HTMLDivElement>('menu', true);

  useEffect(() => {
    if (!open) {
      setHoverIdx(null);
      hoverIdxRef.current = null;
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenChange, open]);

  const hitTest = (x: number, y: number): number | null => {
    for (let i = 0; i < actions.length; i += 1) {
      const el = itemRefs.current[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        return i;
      }
    }
    return null;
  };

  const menuLayer = open ? (
    <div
      ref={menuLeaveRef}
      className="ov v3-ov v3-arc-ov is-shown"
      onClickCapture={(e) => {
        if (openedAtRef.current > 0 && belongsToOpeningPress(openedAtRef.current, e.detail)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <div className="arc v3-arc" role="menu" aria-label={menuAriaLabel}>
        {actions.map((action, j) => (
          <button
            key={action.id}
            ref={(node) => {
              itemRefs.current[j] = node;
            }}
            type="button"
            role="menuitem"
            className={`k-${action.colorKey}${hoverIdx === j ? ' is-hot' : ''}`}
            style={{ '--j': j } as React.CSSProperties}
            onClick={() => {
              triggerHaptic('commit', hapticsEnabled);
              onOpenChange(false);
              action.onSelect();
            }}
          >
            <Icon name={action.icon} />
            <b>{action.label}</b>
          </button>
        ))}
        <button
          type="button"
          className="ax"
          role="presentation"
          aria-label={closeAriaLabel}
          onClick={() => onOpenChange(false)}
        >
          <Icon name="x" />
        </button>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        className={`add v3-add${open ? ' is-open' : ''}`}
        data-tour={dataTour}
        aria-label={open ? closeAriaLabel : buttonAriaLabel}
        aria-expanded={open}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if (!open) {
            slidingRef.current = true;
            openedAtRef.current = pressClock();
            const startX = e.clientX;
            const startY = e.clientY;
            const rect = e.currentTarget.getBoundingClientRect();
            const cleanup = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              window.removeEventListener('pointercancel', onCancel);
            };
            onOpenChange(true);
            const onMove = (mv: PointerEvent) => {
              if (!slidingRef.current) return;
              if (Math.hypot(mv.clientX - startX, mv.clientY - startY) <= 24) return;
              const overButton =
                mv.clientX >= rect.left &&
                mv.clientX <= rect.right &&
                mv.clientY >= rect.top &&
                mv.clientY <= rect.bottom;
              const hit = overButton ? null : hitTest(mv.clientX, mv.clientY);
              if (hit !== hoverIdxRef.current) {
                hoverIdxRef.current = hit;
                setHoverIdx(hit);
                if (hit !== null) triggerHaptic('tick', hapticsEnabled);
              }
            };
            const onUp = () => {
              cleanup();
              slidingRef.current = false;
              const chosen = hoverIdxRef.current;
              hoverIdxRef.current = null;
              setHoverIdx(null);
              if (chosen !== null && actions[chosen]) {
                triggerHaptic('commit', hapticsEnabled);
                onOpenChange(false);
                actions[chosen]!.onSelect();
              }
            };
            const onCancel = () => {
              cleanup();
              slidingRef.current = false;
              hoverIdxRef.current = null;
              setHoverIdx(null);
            };
            window.addEventListener('pointermove', onMove, { passive: true });
            window.addEventListener('pointerup', onUp, { passive: true });
            window.addEventListener('pointercancel', onCancel, { passive: true });
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenChange(true);
        }}
        onClick={(e) => {
          // The press that opened the menu also ends in a click: it must not close it again.
          if (openedAtRef.current > 0 && belongsToOpeningPress(openedAtRef.current, e.detail)) return;
          onOpenChange(!open);
        }}
      >
        <Icon name={buttonIcon} />
      </button>

      {menuLayer && (menuRoot ? createPortal(menuLayer, menuRoot) : menuLayer)}
    </>
  );
}

/* ---------------- PullRefresh ---------------- */

/** The list being pulled can sit inside the wrapper or around it. */
function pullScroller(wrap: HTMLElement | null): HTMLElement | null {
  return wrap?.querySelector<HTMLElement>('.scroll') ?? wrap?.closest<HTMLElement>('.scroll') ?? null;
}

/**
 * Exact 8-arm geometry from `docs/app-redesign/logos/13-final/motion.svg`.
 * Arm 8 is the brand-orange tail that shoots out on refresh success.
 */
const LOGO_ARMS = [
  'M244.0 361.0L244.0 363.0',
  'M161.3 326.7L154.5 333.5',
  'M127.0 244.0L109.8 244.0',
  'M161.3 161.3L143.7 143.7',
  'M244.0 127.0L244.0 94.6',
  'M326.7 161.3L355.0 133.0',
  'M361.0 244.0L408.6 244.0',
  'M326.7 326.7L401.0 401.0',
] as const;

export interface PullRefreshMarkProps {
  /** 0..1 pull progress controlling how many arms light up. */
  progress: number;
  refreshing?: boolean;
  success?: boolean;
  size?: number;
  className?: string;
}

export function PullRefreshMark({
  progress,
  refreshing = false,
  success = false,
  size = 44,
  className = '',
}: PullRefreshMarkProps) {
  const p = clamp(progress, 0, 1);
  return (
    <svg
      className={`v3-pr-mark${refreshing ? ' is-spin' : ''}${success ? ' is-done' : ''}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-hidden="true"
    >
      <g className="v3-pr-arms">
        {LOGO_ARMS.map((d, i) => {
          const isTail = i === 7;
          const armThreshold = i / 8;
          const lit = refreshing || success ? 1 : clamp((p - armThreshold) * 6, 0.18, 1);
          return (
            <path
              key={d}
              d={d}
              fill="none"
              stroke={isTail && (p >= 0.85 || refreshing || success) ? '#FF5A26' : 'currentColor'}
              strokeWidth={58}
              strokeLinecap="round"
              style={{
                opacity: lit,
                ...(isTail
                  ? {
                      strokeDasharray: '105 999',
                      strokeDashoffset: success ? 0 : refreshing ? 36 : 53 * (1 - p * 0.5),
                    }
                  : null),
              }}
            />
          );
        })}
      </g>
    </svg>
  );
}

export interface PullRefreshProps {
  onRefresh: () => void | Promise<unknown>;
  ariaLabel: string;
  thresholdPx?: number;
  hapticsEnabled?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Pull-to-refresh wrapper using the Qalart 8-arm logo mark.
 */
export function PullRefresh({
  onRefresh,
  ariaLabel,
  thresholdPx = 76,
  hapticsEnabled = true,
  className = '',
  children,
}: PullRefreshProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [pullPx, setPullPx] = useState(0);
  const [state, setState] = useState<'idle' | 'pulling' | 'loading' | 'done'>('idle');
  const crossedRef = useRef(false);

  const runRefresh = useCallback(async () => {
    setState('loading');
    setPullPx(thresholdPx * 0.85);
    triggerHaptic('commit', hapticsEnabled);
    try {
      await onRefresh();
    } finally {
      setState('done');
      window.setTimeout(() => {
        setState('idle');
        setPullPx(0);
        crossedRef.current = false;
      }, 460);
    }
  }, [hapticsEnabled, onRefresh, thresholdPx]);

  const drag = usePointerDrag({
    axis: 'y',
    slop: 8,
    enabled: state === 'idle' || state === 'pulling',
    shouldStart: () => {
      return (pullScroller(wrapRef.current)?.scrollTop ?? 0) <= 1;
    },
    onMove: (s) => {
      if (s.dy <= 0) {
        setPullPx(0);
        return;
      }
      const next = Math.min(s.dy * 0.52, thresholdPx * 1.35);
      setState('pulling');
      setPullPx(next);
      if (next >= thresholdPx && !crossedRef.current) {
        crossedRef.current = true;
        triggerHaptic('tick', hapticsEnabled);
      } else if (next < thresholdPx && crossedRef.current) {
        crossedRef.current = false;
      }
    },
    onEnd: (s) => {
      if (!s.started || s.cancelled) {
        setState('idle');
        setPullPx(0);
        crossedRef.current = false;
        return;
      }
      const dist = Math.min(Math.max(0, s.dy * 0.52), thresholdPx * 1.35);
      if (dist >= thresholdPx) {
        void runRefresh();
      } else {
        setState('idle');
        setPullPx(0);
        crossedRef.current = false;
      }
    },
  });

  // Without this the browser claims a downward touch at the top of the list as a
  // scroll and cancels the pull.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let start: { x: number; y: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const touch = e.touches.length === 1 ? e.touches[0] : undefined;
      start = touch && (pullScroller(wrap)?.scrollTop ?? 0) <= 1 ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!start || !touch) return;
      const dy = touch.clientY - start.y;
      if (dy > 0 && dy > Math.abs(touch.clientX - start.x)) {
        if (e.cancelable) e.preventDefault();
      } else if (dy < 0) {
        start = null;
      }
    };
    wrap.addEventListener('touchstart', onTouchStart, { passive: true });
    wrap.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      wrap.removeEventListener('touchstart', onTouchStart);
      wrap.removeEventListener('touchmove', onTouchMove);
    };
  }, []);

  const progress = clamp(pullPx / thresholdPx, 0, 1);

  return (
    <div
      ref={wrapRef}
      className={`v3-pr-wrap${className ? ` ${className}` : ''}`}
      data-rtl={detectRtl(wrapRef.current) ? '1' : undefined}
      onPointerDown={drag.onPointerDown}
    >
      <div
        className={`v3-pr-head${state !== 'idle' ? ' is-visible' : ''}`}
        role="status"
        aria-label={ariaLabel}
        style={{
          transform: `translate3d(0, ${(pullPx - 56).toFixed(1)}px, 0)`,
          opacity: state === 'idle' ? 0 : clamp(progress * 1.3, 0.15, 1),
        }}
      >
        <PullRefreshMark
          progress={progress}
          refreshing={state === 'loading'}
          success={state === 'done'}
        />
      </div>
      <div
        ref={contentRef}
        className="v3-pr-body"
        style={{
          transform: pullPx > 0 ? `translate3d(0, ${pullPx.toFixed(1)}px, 0)` : '',
          transition: state === 'pulling' ? 'none' : 'transform 260ms cubic-bezier(.2,.9,.25,1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
