'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { triggerHaptic } from './haptics';
import { canMove, copyOf } from './leave';
import { detectRtl, usePointerDrag } from './pointer';
import { prefersReducedMotion } from './reducedMotion';
import {
  SPRING_PIXELS,
  animateSpring,
  clamp,
  lerp,
  nowMs,
  rubberBand,
  startToEndDelta,
  type SpringAnimationHandle,
} from './spring';
import type { SurfaceKey } from './Stage';

export interface SwipeRowProps {
  colorKey?: SurfaceKey;
  callLabel?: string;
  removeLabel?: string;
  callIcon?: ReactNode;
  removeIcon?: ReactNode;
  onCall?: () => void;
  onRemove?: () => void | Promise<unknown>;
  onTap?: () => void;
  onHold?: () => void;
  threshold?: number;
  disabled?: boolean;
  hapticsEnabled?: boolean;
  flipKey?: string;
  className?: string;
  children: ReactNode;
}

/** How long after a call the row may still leave because of it (the server answers late). */
const CALL_LEAVE_MS = 3000;

/** A picture of a removed row: it carries on the way it was swiped, then closes up. */
function flyOff(row: HTMLElement, x: number): void {
  const host = row.parentElement?.closest<HTMLElement>('.v3');
  if (!host || !canMove()) return;
  const box = row.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return;
  const frame = host.getBoundingClientRect();
  const { copy, settle } = copyOf(row);
  Object.assign(copy.style, {
    position: 'absolute',
    left: `${box.left - frame.left}px`,
    top: `${box.top - frame.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    zIndex: '5',
  });
  host.appendChild(copy);
  settle();
  const swiped = Math.abs(x) >= 1;
  if (swiped) copy.querySelector<HTMLElement>('.swi')?.animate(
    [
      { transform: `translate3d(${x}px, 0, 0)` },
      { transform: `translate3d(${Math.sign(x) * (box.width + 40)}px, 0, 0)` },
    ],
    { duration: 180, easing: 'ease-in', fill: 'forwards' },
  );
  const gone = () => copy.remove();
  const close = copy.animate(
    [
      { height: `${box.height}px`, opacity: 1 },
      { height: '0px', opacity: 0 },
    ],
    { duration: 180, delay: swiped ? 150 : 0, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'forwards' },
  );
  void close.finished.then(gone, gone);
  window.setTimeout(gone, 700);
}

export function SwipeRow({
  colorKey = 'a',
  callLabel,
  removeLabel,
  callIcon,
  removeIcon,
  onCall,
  onRemove,
  onTap,
  onHold,
  threshold = 96,
  disabled = false,
  hapticsEnabled = true,
  flipKey,
  className = '',
  children,
}: SwipeRowProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const callBgRef = useRef<HTMLSpanElement | null>(null);
  const remBgRef = useRef<HTMLSpanElement | null>(null);
  const xRef = useRef(0);
  const startOffsetRef = useRef(0);
  const widthRef = useRef(360);
  const isRtlRef = useRef(false);
  const crossedRef = useRef(false);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const heldRef = useRef(false);
  const collapseTimerRef = useRef<number | null>(null);
  const [collapsing, setCollapsing] = useState(false);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const applyX = useCallback(
    (x: number) => {
      xRef.current = x;
      const body = bodyRef.current;
      const row = rowRef.current;
      const isRtl = isRtlRef.current;
      if (body) {
        body.style.transform = x === 0 ? '' : `translate3d(${x.toFixed(2)}px, 0, 0)`;
      }
      const logical = startToEndDelta(x, isRtl);
      const abs = Math.abs(x);
      const ratio = clamp(abs / threshold, 0, 1);
      const popScale = ratio >= 1 ? 1.25 : lerp(0.92, 1.05, ratio);

      if (row) {
        if (logical > 4) row.dataset.to = 'call';
        else if (logical < -4) row.dataset.to = 'rem';
        else delete row.dataset.to;
      }

      if (callBgRef.current) {
        callBgRef.current.style.opacity = logical > 0 ? `${clamp(ratio * 1.15, 0.25, 1)}` : '0';
        const icon = callBgRef.current.querySelector<HTMLElement>('.i');
        if (icon) icon.style.transform = `scale(${logical > 0 ? popScale : 1})`;
      }
      if (remBgRef.current) {
        remBgRef.current.style.opacity = logical < 0 ? `${clamp(ratio * 1.15, 0.25, 1)}` : '0';
        const icon = remBgRef.current.querySelector<HTMLElement>('.i');
        if (icon) icon.style.transform = `scale(${logical < 0 ? popScale : 1})`;
      }
    },
    [threshold],
  );

  const calledAtRef = useRef(-Infinity);
  const springBack = useCallback(
    (velocityPxPerMs = 0) => {
      animRef.current?.stop();
      animRef.current = animateSpring({
        from: xRef.current,
        to: 0,
        velocityPerMs: velocityPxPerMs,
        config: SPRING_PIXELS,
        reducedMotion: prefersReducedMotion(),
        onUpdate: applyX,
        onComplete: () => {
          animRef.current = null;
          applyX(0);
          if (bodyRef.current) bodyRef.current.style.transition = '';
          crossedRef.current = false;
        },
      });
    },
    [applyX],
  );

  const mountedRef = useRef(true);
  const unfold = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    const row = rowRef.current;
    if (row) {
      row.style.maxHeight = '';
      row.style.opacity = '';
      row.style.transition = '';
    }
    if (bodyRef.current) {
      bodyRef.current.style.transition = '';
    }
    setCollapsing(false);
    crossedRef.current = false;
    applyX(0);
  }, [applyX]);

  const commitRemove = useCallback(
    (dir: 1 | -1, velocityPxPerMs: number) => {
      animRef.current?.stop();
      const targetX = dir * (widthRef.current + 40);
      triggerHaptic('commit', hapticsEnabled);

      const triggerCallback = () => {
        if (!onRemove) return;
        const result = onRemove();
        if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
          Promise.resolve(result).then(
            () => {
              // If the parent refused silently or left the row mounted, unfold after a tick
              collapseTimerRef.current = window.setTimeout(() => {
                if (mountedRef.current && rowRef.current?.isConnected) {
                  unfold();
                }
              }, 350);
            },
            () => {
              if (!mountedRef.current) return;
              triggerHaptic('warn', hapticsEnabled);
              unfold();
            },
          );
        } else {
          // If row stays mounted (e.g. undo/refusal) unfold cleanly
          collapseTimerRef.current = window.setTimeout(() => {
            if (mountedRef.current && rowRef.current?.isConnected) {
              unfold();
            }
          }, 500);
        }
      };

      const finishCollapse = () => {
        const row = rowRef.current;
        if (!row || prefersReducedMotion()) {
          triggerCallback();
          return;
        }
        const h = row.getBoundingClientRect().height;
        row.style.maxHeight = `${h}px`;
        row.style.transition = 'max-height 200ms cubic-bezier(.2,.9,.25,1), opacity 180ms ease';
        setCollapsing(true);
        window.requestAnimationFrame(() => {
          row.style.maxHeight = '0px';
          row.style.opacity = '0';
        });
        collapseTimerRef.current = window.setTimeout(() => {
          collapseTimerRef.current = null;
          triggerCallback();
        }, 210);
      };

      animRef.current = animateSpring({
        from: xRef.current,
        to: targetX,
        velocityPerMs: velocityPxPerMs,
        config: { stiffness: 460, damping: 42, mass: 1, precision: 2 },
        reducedMotion: prefersReducedMotion(),
        onUpdate: applyX,
        onComplete: () => {
          animRef.current = null;
          finishCollapse();
        },
      });
    },
    [applyX, hapticsEnabled, onRemove, unfold],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearHold();
      animRef.current?.stop();
      if (collapseTimerRef.current !== null) window.clearTimeout(collapseTimerRef.current);
    };
  }, [clearHold]);

  // A called ticket leaves the list at once or when the server has answered.
  useLayoutEffect(() => {
    const row = rowRef.current;
    return () => {
      if (row && nowMs() - calledAtRef.current < CALL_LEAVE_MS) flyOff(row, xRef.current);
    };
  }, []);

  const drag = usePointerDrag({
    axis: 'x',
    slop: 8,
    xBias: 1.3,
    enabled: !disabled && !collapsing,
    onPress: () => {
      animRef.current?.stop();
      const row = rowRef.current;
      if (row) {
        const w = row.getBoundingClientRect().width;
        if (w > 0) widthRef.current = w;
        isRtlRef.current = detectRtl(row);
      }
      startOffsetRef.current = xRef.current;
      heldRef.current = false;
      if (onHold) {
        clearHold();
        holdTimerRef.current = window.setTimeout(() => {
          holdTimerRef.current = null;
          heldRef.current = true;
          triggerHaptic('tick', hapticsEnabled);
          onHold();
        }, 480);
      }
    },
    onStart: () => {
      clearHold();
      if (bodyRef.current) bodyRef.current.style.transition = 'none';
    },
    onMove: (state) => {
      const raw = startOffsetRef.current + state.dx;
      const isRtl = isRtlRef.current;
      const logical = startToEndDelta(raw, isRtl);

      // Disallow dragging into missing action (rubber-band instead)
      let bounded = raw;
      if (logical > 0 && !onCall) {
        bounded = raw * 0.2;
      } else if (logical < 0 && !onRemove) {
        bounded = raw * 0.2;
      } else {
        bounded = rubberBand(raw, -130, 130, 0.28);
      }

      const crossed = Math.abs(bounded) >= threshold;
      if (crossed && !crossedRef.current) {
        const canAct = logical > 0 ? Boolean(onCall) : Boolean(onRemove);
        if (canAct) {
          crossedRef.current = true;
          triggerHaptic('tick', hapticsEnabled);
        }
      } else if (!crossed && crossedRef.current) {
        crossedRef.current = false;
      }

      applyX(bounded);
    },
    onEnd: (state) => {
      clearHold();
      if (!state.started) {
        if (Math.abs(xRef.current) > 0.5) springBack(0);
        return;
      }
      const x = xRef.current;
      const isRtl = isRtlRef.current;
      const logical = startToEndDelta(x, isRtl);
      const logicalV = startToEndDelta(state.vx, isRtl);
      const absX = Math.abs(x);

      if (state.cancelled) {
        springBack(0);
        return;
      }

      const wantsCall = logical > 0 && Boolean(onCall);
      const wantsRemove = logical < 0 && Boolean(onRemove);

      const committed =
        absX >= threshold ||
        (wantsCall && logicalV >= 0.5 && absX >= 18) ||
        (wantsRemove && logicalV <= -0.5 && absX >= 18);

      if (wantsCall && committed) {
        triggerHaptic('commit', hapticsEnabled);
        calledAtRef.current = nowMs();
        springBack(state.vx);
        onCall?.();
        return;
      }

      if (wantsRemove && committed) {
        const dir: 1 | -1 = x >= 0 ? 1 : -1;
        commitRemove(dir, state.vx);
        return;
      }

      springBack(state.vx);
    },
  });

  return (
    <div
      ref={rowRef}
      className={`swr k-${colorKey}${collapsing ? ' is-collapsing' : ''}${className ? ` ${className}` : ''}`}
      data-swr=""
      data-flip={flipKey}
    >
      {onCall && (
        <span ref={callBgRef} className="swb c" aria-hidden="true">
          {callIcon}
          {callLabel}
        </span>
      )}
      {onRemove && (
        <span ref={remBgRef} className="swb r" aria-hidden="true">
          {removeLabel}
          {removeIcon}
        </span>
      )}
      <div
        ref={bodyRef}
        className="swi"
        role={onTap ? 'button' : undefined}
        tabIndex={onTap && !disabled ? 0 : undefined}
        onPointerDown={drag.onPointerDown}
        onPointerUp={clearHold}
        onPointerCancel={clearHold}
        onClickCapture={(e) => {
          if (heldRef.current) {
            heldRef.current = false;
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          drag.onClickCapture(e);
        }}
        onClick={() => {
          if (!disabled && !collapsing) onTap?.();
        }}
        onKeyDown={(e) => {
          if (disabled || collapsing) return;
          if (onTap && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onTap();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
