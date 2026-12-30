'use client';

import { registerBackHandler, useDelayedPresence } from '@/lib/motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { attachFocusTrap } from './focusTrap';
import { detectRtl, usePointerDrag } from './pointer';
import { prefersReducedMotion } from './reducedMotion';
import {
  SPRING_SHEET,
  animateSpring,
  clamp,
  rubberBandDelta,
  shouldCommit,
  startToEndDelta,
  type SpringAnimationHandle,
} from './spring';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  className?: string;
  children: ReactNode;
}

/**
 * Start-side drawer with RTL mirroring, scrim tracking, drag-to-close from anywhere,
 * focus trap, Escape, and `registerBackHandler`.
 */
export function Drawer({
  open,
  onClose,
  ariaLabel,
  className = '',
  children,
}: DrawerProps) {
  const { mounted, shown } = useDelayedPresence(open, 280);
  const ovRef = useRef<HTMLDivElement | null>(null);
  const drwRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const xRef = useRef(0);
  const startXRef = useRef(0);
  const widthRef = useRef(320);
  const isRtlRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const setDrawerX = useCallback((x: number) => {
    xRef.current = x;
    const drw = drwRef.current;
    const ov = ovRef.current;
    const isRtl = isRtlRef.current;
    if (drw) {
      drw.style.transform = x === 0 ? '' : `translate3d(${x.toFixed(2)}px, 0, 0)`;
    }
    if (ov) {
      const w = widthRef.current || 320;
      const closedAmt = clamp(-startToEndDelta(x, isRtl) / w, 0, 1);
      ov.style.backgroundColor = `rgba(0, 0, 0, ${(0.58 * (1 - closedAmt)).toFixed(3)})`;
    }
  }, []);

  const dismissAnimated = useCallback(
    (velocityPxPerMs = 0) => {
      const drw = drwRef.current;
      if (!drw || prefersReducedMotion()) {
        onCloseRef.current();
        return;
      }
      isRtlRef.current = detectRtl(drw);
      const w = drw.offsetWidth || widthRef.current;
      const target = isRtlRef.current ? w + 24 : -(w + 24);
      animRef.current?.stop();
      animRef.current = animateSpring({
        from: xRef.current,
        to: target,
        velocityPerMs: velocityPxPerMs,
        config: { ...SPRING_SHEET, precision: 2 },
        onUpdate: setDrawerX,
        onComplete: () => {
          animRef.current = null;
          onCloseRef.current();
        },
      });
    },
    [setDrawerX],
  );

  useLayoutEffect(() => {
    if (open) {
      animRef.current?.stop();
      if (drwRef.current) {
        isRtlRef.current = detectRtl(drwRef.current);
        widthRef.current = drwRef.current.offsetWidth || 320;
      }
      setDrawerX(0);
      if (ovRef.current) ovRef.current.style.backgroundColor = '';
    }
  }, [open, setDrawerX]);

  useEffect(() => {
    if (!open || !mounted) return;
    const drw = drwRef.current;
    const releaseTrap = drw ? attachFocusTrap(drw) : undefined;
    const unregBack = registerBackHandler(() => {
      dismissAnimated();
      return true;
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        dismissAnimated();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      releaseTrap?.();
      unregBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dismissAnimated, mounted, open]);

  const drag = usePointerDrag({
    axis: 'x',
    slop: 6,
    onPress: () => {
      animRef.current?.stop();
      const drw = drwRef.current;
      if (drw) {
        isRtlRef.current = detectRtl(drw);
        widthRef.current = drw.offsetWidth || 320;
        drw.style.transition = 'none';
      }
      if (ovRef.current) ovRef.current.style.transition = 'none';
      startXRef.current = xRef.current;
    },
    onMove: (state) => {
      const raw = startXRef.current + state.dx;
      const logical = startToEndDelta(raw, isRtlRef.current);
      // Pulling towards start closes; pulling further towards end resists
      const nextX = logical > 0 ? rubberBandDelta(raw, 0.28) : raw;
      setDrawerX(nextX);
    },
    onEnd: (state) => {
      if (!state.started) {
        if (Math.abs(xRef.current) > 0.5) {
          animRef.current?.stop();
          animRef.current = animateSpring({
            from: xRef.current,
            to: 0,
            velocityPerMs: 0,
            config: SPRING_SHEET,
            reducedMotion: prefersReducedMotion(),
            onUpdate: setDrawerX,
            onComplete: () => {
              animRef.current = null;
              if (drwRef.current) drwRef.current.style.transition = '';
              if (ovRef.current) ovRef.current.style.transition = '';
              setDrawerX(0);
            },
          });
        }
        return;
      }
      const isRtl = isRtlRef.current;
      const closeDist = Math.max(0, -startToEndDelta(xRef.current, isRtl));
      const closeVel = -startToEndDelta(state.vx, isRtl);

      if (!state.cancelled && shouldCommit(closeDist, widthRef.current, closeVel, 0.35, 0.5)) {
        dismissAnimated(state.vx);
      } else {
        animRef.current?.stop();
        animRef.current = animateSpring({
          from: xRef.current,
          to: 0,
          velocityPerMs: state.vx,
          config: SPRING_SHEET,
          reducedMotion: prefersReducedMotion(),
          onUpdate: setDrawerX,
          onComplete: () => {
            animRef.current = null;
            if (drwRef.current) drwRef.current.style.transition = '';
            if (ovRef.current) ovRef.current.style.transition = '';
            setDrawerX(0);
          },
        });
      }
    },
  });

  if (!mounted) return null;

  return (
    <div
      ref={ovRef}
      className={`ov v3-ov${shown ? ' is-shown' : ' is-closing'}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismissAnimated();
      }}
    >
      <div
        ref={drwRef}
        className={`drw v3-drw${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        onPointerDown={drag.onPointerDown}
        onClickCapture={drag.onClickCapture}
      >
        {children}
      </div>
    </div>
  );
}

export interface DrawerEdgeTriggerProps {
  onOpen: () => void;
  enabled?: boolean;
  widthPx?: number;
}

/**
 * Invisible start-edge strip allowing drag-to-open for the Drawer on root screens.
 */
export function DrawerEdgeTrigger({
  onOpen,
  enabled = true,
  widthPx = 22,
}: DrawerEdgeTriggerProps) {
  const isRtlRef = useRef(false);
  const stripRef = useRef<HTMLDivElement | null>(null);

  const drag = usePointerDrag({
    axis: 'x',
    slop: 6,
    enabled,
    onPress: () => {
      isRtlRef.current = detectRtl(stripRef.current);
    },
    onEnd: (state) => {
      if (!state.started || state.cancelled) return;
      const dist = startToEndDelta(state.dx, isRtlRef.current);
      const vel = startToEndDelta(state.vx, isRtlRef.current);
      if (shouldCommit(dist, 180, vel, 0.25, 0.4)) {
        onOpen();
      }
    },
  });

  if (!enabled) return null;

  return (
    <div
      ref={stripRef}
      className="v3-drawer-edge"
      style={{ width: `${widthPx}px` }}
      aria-hidden="true"
      onPointerDown={drag.onPointerDown}
    />
  );
}
