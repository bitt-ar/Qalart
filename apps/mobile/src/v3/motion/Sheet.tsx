'use client';

import { useOverlayRoot } from './overlayRoot';
import { belongsToOpeningPress, pressClock } from './pressGuard';
import { registerBackHandler, useDelayedPresence } from '@/lib/motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { attachFocusTrap } from './focusTrap';
import { useLeave } from './leave';
import { prefersReducedMotion } from './reducedMotion';
import {
  SPRING_SHEET,
  VelocityTracker,
  animateSpring,
  clamp,
  nowMs,
  rubberBandDelta,
  shouldCommit,
  type SpringAnimationHandle,
} from './spring';
import type { SurfaceKey } from './Stage';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  colorKey?: SurfaceKey;
  colored?: boolean;
  header?: ReactNode;
  title?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * Bottom sheet overlay with NO close X button.
 * - Drag down from anywhere when inner scroll is at top (with seamless scroll-to-drag hand-over).
 * - Upward pull resists with 0.28 rubber band.
 * - Keyboard aware via `window.visualViewport`.
 * - Focus trap, Escape, system back (`registerBackHandler`), scrim tap.
 */
export function Sheet({
  open,
  onClose,
  ariaLabel,
  colorKey,
  colored = false,
  header,
  title,
  footer,
  className = '',
  children,
}: SheetProps) {
  const { mounted, shown } = useDelayedPresence(open, 280);
  const root = useOverlayRoot();
  const ovRef = useRef<HTMLDivElement | null>(null);
  const leave = useLeave<HTMLDivElement>('sheet');
  const attachOv = useCallback(
    (node: HTMLDivElement | null) => {
      ovRef.current = node;
      const off = leave(node);
      return () => {
        off?.();
        ovRef.current = null;
      };
    },
    [leave],
  );
  // What the sheet is about is often cleared as it closes: keep showing the last content.
  const lastRef = useRef({ colorKey, colored, header, title, footer, className, children });
  if (open) lastRef.current = { colorKey, colored, header, title, footer, className, children };
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const yRef = useRef(0);
  const openedAtRef = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const setSheetY = useCallback((y: number) => {
    yRef.current = y;
    const sheet = sheetRef.current;
    const ov = ovRef.current;
    if (sheet) {
      sheet.style.transform = y === 0 ? '' : `translate3d(0, ${y.toFixed(2)}px, 0)`;
    }
    if (ov) {
      const h = sheet?.offsetHeight || 420;
      const ratio = clamp(1 - Math.max(0, y) / Math.max(h, 240), 0, 1);
      ov.style.backgroundColor = `rgba(0, 0, 0, ${(0.58 * ratio).toFixed(3)})`;
    }
  }, []);

  const dismissAnimated = useCallback(
    (velocityPxPerMs = 0) => {
      const sheet = sheetRef.current;
      if (!sheet || prefersReducedMotion()) {
        onCloseRef.current();
        return;
      }
      animRef.current?.stop();
      const target = Math.max(sheet.offsetHeight + 40, 500);
      animRef.current = animateSpring({
        from: yRef.current,
        to: target,
        velocityPerMs: Math.max(0, velocityPxPerMs),
        config: { ...SPRING_SHEET, precision: 2 },
        onUpdate: setSheetY,
        onComplete: () => {
          animRef.current = null;
          onCloseRef.current();
        },
      });
    },
    [setSheetY],
  );

  // Reset inline transform whenever re-opening
  useLayoutEffect(() => {
    if (open) {
      openedAtRef.current = pressClock();
      animRef.current?.stop();
      setSheetY(0);
      if (ovRef.current) ovRef.current.style.backgroundColor = '';
    }
  }, [open, setSheetY]);

  // Focus trap + Escape + system back handler
  useEffect(() => {
    if (!open || !mounted) return;
    const sheet = sheetRef.current;
    const releaseTrap = sheet ? attachFocusTrap(sheet) : undefined;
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

  // Keyboard awareness via visualViewport (smooth bottom offset, never jumps)
  useEffect(() => {
    if (!open || !mounted || typeof window === 'undefined' || !window.visualViewport) {
      return;
    }
    const vv = window.visualViewport;
    const update = () => {
      const ov = ovRef.current;
      if (!ov) return;
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      ov.style.paddingBottom = kb > 40 ? `${Math.round(kb)}px` : '';
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      if (ovRef.current) ovRef.current.style.paddingBottom = '';
    };
  }, [mounted, open]);

  // Unified pointer/scroll-to-drag hand-over
  useEffect(() => {
    if (!open || !mounted) return;
    const sheet = sheetRef.current;
    if (!sheet) return;

    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastClientY = 0;
    let startSheetY = 0;
    let dragging = false;
    let handedOver = false;
    let rafId: number | null = null;
    let pendingY = 0;
    let tracker = new VelocityTracker();
    let scrolling = false;
    let glideId: number | null = null;

    const stopGlide = () => {
      if (glideId !== null) cancelAnimationFrame(glideId);
      glideId = null;
    };

    // The sheet scrolls itself, so it also has to glide after a flick.
    const glide = (startVelocity: number) => {
      let v = startVelocity;
      let last = nowMs();
      const step = () => {
        const t = nowMs();
        const dt = Math.min(40, t - last);
        last = t;
        const before = sheet.scrollTop;
        sheet.scrollTop = before - v * dt;
        v *= Math.pow(0.996, dt);
        const stuck = dt > 0 && Math.abs(v * dt) >= 1 && sheet.scrollTop === before;
        glideId = Math.abs(v) > 0.03 && !stuck ? requestAnimationFrame(step) : null;
      };
      stopGlide();
      glideId = requestAnimationFrame(step);
    };

    const cancelRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [data-no-sheet-drag]')) return;

      // Catch sheet mid-animation!
      stopGlide();
      scrolling = false;
      animRef.current?.stop();
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      lastClientY = e.clientY;
      startSheetY = yRef.current;
      dragging = false;
      handedOver = false;
      tracker = new VelocityTracker();
      tracker.reset(startSheetY, nowMs());
    };

    const onPointerMove = (e: PointerEvent) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const stepDy = e.clientY - lastClientY;
      lastClientY = e.clientY;
      const t = nowMs();

      const atTop = sheet.scrollTop <= 1;
      const scrollable = sheet.scrollHeight > sheet.clientHeight + 2;

      if (!dragging) {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.1) {
          // Horizontal gesture inside sheet — let it win
          pointerId = null;
          return;
        }
        // Hand-over: pulling down while at top starts dragging the sheet immediately
        if (dy > 0 && atTop) {
          dragging = true;
          handedOver = true;
          sheet.style.transition = 'none';
          if (ovRef.current) ovRef.current.style.transition = 'none';
          startSheetY = yRef.current;
          tracker.reset(startSheetY, t);
          try {
            sheet.setPointerCapture?.(e.pointerId);
          } catch {
            // Ignore synthetic pointers.
          }
          if (e.cancelable) e.preventDefault();
        } else if (dy < 0 && !scrollable) {
          // Rubber-band upward pull when content doesn't scroll
          dragging = true;
          sheet.style.transition = 'none';
          if (ovRef.current) ovRef.current.style.transition = 'none';
          startSheetY = yRef.current;
          tracker.reset(startSheetY, t);
          try {
            sheet.setPointerCapture?.(e.pointerId);
          } catch {
            // Ignore synthetic pointers.
          }
          if (e.cancelable) e.preventDefault();
        } else if (scrollable) {
          // Native-like scroll driven inside sheet so touch-action:none never emits pointercancel
          if (e.cancelable) e.preventDefault();
          if (!scrolling) {
            scrolling = true;
            tracker.reset(e.clientY, t);
          } else {
            tracker.add(e.clientY, t);
          }
          sheet.scrollTop = Math.max(0, sheet.scrollTop - stepDy);
          if (stepDy > 0 && sheet.scrollTop <= 1) {
            dragging = true;
            handedOver = true;
            sheet.style.transition = 'none';
            if (ovRef.current) ovRef.current.style.transition = 'none';
            startY = e.clientY;
            startSheetY = yRef.current;
            tracker.reset(startSheetY, t);
          }
          return;
        } else {
          return;
        }
      }

      const deltaFromDrag = e.clientY - startY;
      // If user pushed back up past 0 while content is scrollable, hand back to scroll
      if (handedOver && scrollable && deltaFromDrag < 0 && yRef.current <= 0) {
        dragging = false;
        sheet.style.transition = '';
        if (ovRef.current) ovRef.current.style.transition = '';
        setSheetY(0);
        return;
      }

      if (e.cancelable) e.preventDefault();
      const raw = startSheetY + deltaFromDrag;
      const nextY = raw < 0 ? rubberBandDelta(raw, 0.28) : raw;
      tracker.add(nextY, t);
      pendingY = nextY;
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setSheetY(pendingY);
        });
      }
    };

    const finish = (cancelled: boolean, e?: PointerEvent) => {
      if (pointerId === null) return;
      if (e && e.pointerId !== pointerId) return;
      cancelRaf();
      const wasDragging = dragging;
      const pid = pointerId;
      pointerId = null;
      dragging = false;
      handedOver = false;

      if (!wasDragging) {
        if (scrolling && !cancelled && !prefersReducedMotion()) glide(tracker.getVelocity(nowMs()));
        scrolling = false;
        // A press that interrupted a settle and lifted without dragging must resume settling
        if (Math.abs(yRef.current) > 0.5) {
          sheet.style.transition = 'none';
          if (ovRef.current) ovRef.current.style.transition = 'none';
          animRef.current?.stop();
          animRef.current = animateSpring({
            from: yRef.current,
            to: 0,
            velocityPerMs: 0,
            config: SPRING_SHEET,
            reducedMotion: prefersReducedMotion(),
            onUpdate: setSheetY,
            onComplete: () => {
              animRef.current = null;
              sheet.style.transition = '';
              if (ovRef.current) ovRef.current.style.transition = '';
              setSheetY(0);
            },
          });
        }
        return;
      }
      try {
        sheet.releasePointerCapture?.(pid);
      } catch {
        // Ignore.
      }
      sheet.style.transition = 'none';
      if (ovRef.current) ovRef.current.style.transition = 'none';

      const currentY = pendingY || yRef.current;
      const vy = cancelled ? 0 : tracker.getVelocity(nowMs());
      const h = sheet.offsetHeight || 360;
      const closeThreshold = Math.min(h, 420);

      if (!cancelled && shouldCommit(currentY, closeThreshold, vy, 0.35, 0.5)) {
        dismissAnimated(vy);
      } else {
        animRef.current?.stop();
        animRef.current = animateSpring({
          from: currentY,
          to: 0,
          velocityPerMs: vy,
          config: SPRING_SHEET,
          reducedMotion: prefersReducedMotion(),
          onUpdate: setSheetY,
          onComplete: () => {
            animRef.current = null;
            sheet.style.transition = '';
            if (ovRef.current) ovRef.current.style.transition = '';
            setSheetY(0);
          },
        });
      }
    };

    const onUp = (e: PointerEvent) => finish(false, e);
    const onCancel = (e: PointerEvent) => finish(true, e);

    sheet.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onCancel, { passive: true });

    return () => {
      cancelRaf();
      stopGlide();
      animRef.current?.stop();
      sheet.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [dismissAnimated, mounted, open, setSheetY]);

  if (!mounted) return null;

  const last = lastRef.current;
  const surfaceCls = last.colorKey ? ` k-${last.colorKey}` : '';
  const colorCls = last.colored ? ' col' : '';

  const layer = (
    <div
      ref={attachOv}
      className={`ov v3-ov${shown ? ' is-shown' : ' is-closing'}`}
      style={{ pointerEvents: open ? 'auto' : 'none' }}
      onClickCapture={(e) => {
        if (belongsToOpeningPress(openedAtRef.current, e.detail)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismissAnimated();
      }}
    >
      <div
        ref={sheetRef}
        className={`sheet v3-sheet${colorCls}${surfaceCls}${last.className ? ` ${last.className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
      >
        <i className="grab" aria-hidden="true" />
        {last.header ?? (last.title ? <h2 className="sht">{last.title}</h2> : null)}
        {last.children}
        {last.footer}
      </div>
    </div>
  );

  return root ? createPortal(layer, root) : layer;
}
