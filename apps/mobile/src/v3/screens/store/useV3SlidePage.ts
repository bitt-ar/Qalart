'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { registerBackHandler } from '@/lib/motion';
import {
  SPRING_SHEET,
  animateSpring,
  detectRtl,
  enterPage,
  isInsideHorizontalScroller,
  leaveBehind,
  prefersReducedMotion,
  rtlSign,
  shouldCommit,
  startToEndDelta,
  usePointerDrag,
  type SpringAnimationHandle,
} from '@/v3/motion';

function readTranslateX(el: HTMLElement): number {
  if (typeof getComputedStyle !== 'function') return 0;
  const raw = getComputedStyle(el).transform;
  if (!raw || raw === 'none') return 0;
  const m = raw.match(/^matrix(3d)?\((.+)\)$/);
  if (!m || !m[2]) return 0;
  const parts = m[2].split(',').map((v) => parseFloat(v));
  const x = m[1] ? parts[12] : parts[4];
  return typeof x === 'number' && Number.isFinite(x) ? x : 0;
}

export interface V3SlidePageOptions {
  closing?: boolean;
  onClose: () => void;
  /** Dirty editor: dragging back returns to rest and calls onClose so a sheet can ask. */
  dirty?: boolean;
  disabled?: boolean;
  /** The page has no other owner for the system back button. */
  systemBack?: boolean;
}

export function useV3SlidePage({ closing = false, onClose, dirty = false, disabled = false, systemBack = false }: V3SlidePageOptions) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const offsetRef = useRef(0);
  const widthRef = useRef(390);
  const rtlRef = useRef(false);
  const closedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const dirtyRef = useRef(dirty);
  onCloseRef.current = onClose;
  dirtyRef.current = dirty;
  const closingRef = useRef(closing);
  closingRef.current = closing;
  const snapBackRef = useRef<() => void>(() => undefined);

  const stopAnim = useCallback(() => {
    animRef.current?.stop();
    animRef.current = null;
  }, []);

  const applyOffset = useCallback((offset: number) => {
    offsetRef.current = offset;
    const el = hostRef.current;
    if (!el) return;
    el.style.transform = offset === 0 ? '' : `translate3d(${offset.toFixed(2)}px, 0, 0)`;
  }, []);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    rtlRef.current = detectRtl(el);
    widthRef.current = el.getBoundingClientRect().width || 390;
    if (typeof el.animate !== 'function') return;
    if (prefersReducedMotion()) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
      return;
    }
    enterPage(el);
    return () => {
      stopAnim();
      // Closed by its owner (saved, deleted, ...): it slides away all the same.
      leaveBehind(el, 'page');
    };
  }, [stopAnim]);

  /** The owner may keep the page open after all (still uploading, asks first): bring it back. */
  const comeBackIfKept = useCallback(() => {
    window.setTimeout(() => {
      if (!hostRef.current || closingRef.current || !closedRef.current) return;
      closedRef.current = false;
      snapBackRef.current();
    }, 400);
  }, []);

  const finishClose = useCallback(
    (velocity = 0) => {
      if (closedRef.current) return;
      const el = hostRef.current;
      if (!el) {
        closedRef.current = true;
        onCloseRef.current();
        return;
      }
      stopAnim();
      closedRef.current = true;
      if (typeof el.animate !== 'function' || prefersReducedMotion()) {
        if (typeof el.animate === 'function') {
          el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out' });
        }
        onCloseRef.current();
        comeBackIfKept();
        return;
      }
      const target = widthRef.current * rtlSign(rtlRef.current);
      animRef.current = animateSpring({
        from: offsetRef.current,
        to: target,
        velocityPerMs: velocity,
        config: { ...SPRING_SHEET, precision: 2 },
        onUpdate: applyOffset,
        onComplete: () => {
          animRef.current = null;
          onCloseRef.current();
          comeBackIfKept();
        },
      });
    },
    [applyOffset, comeBackIfKept, stopAnim],
  );

  const snapBack = useCallback(
    (velocity = 0) => {
      stopAnim();
      if (!hostRef.current || typeof hostRef.current.animate !== 'function') {
        applyOffset(0);
        return;
      }
      animRef.current = animateSpring({
        from: offsetRef.current,
        to: 0,
        velocityPerMs: velocity,
        config: SPRING_SHEET,
        reducedMotion: prefersReducedMotion(),
        onUpdate: applyOffset,
        onComplete: () => {
          animRef.current = null;
          applyOffset(0);
        },
      });
    },
    [applyOffset, stopAnim],
  );
  snapBackRef.current = snapBack;

  useLayoutEffect(() => {
    if (!closing || closedRef.current) return;
    closedRef.current = true;
    stopAnim();
    const el = hostRef.current;
    if (!el) return;
    const from = readTranslateX(el);
    el.getAnimations?.().forEach((a) => a.cancel());
    if (typeof el.animate !== 'function') return;
    if (prefersReducedMotion()) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out', fill: 'forwards' });
      return;
    }
    const rtl = detectRtl(el);
    const target = (el.getBoundingClientRect().width || 390) * rtlSign(rtl);
    el.animate(
      [
        { transform: `translate3d(${from.toFixed(2)}px, 0, 0)` },
        { transform: `translate3d(${target}px, 0, 0)` },
      ],
      { duration: 260, easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)', fill: 'forwards' },
    );
  }, [closing, stopAnim]);

  const drag = usePointerDrag({
    axis: 'x',
    slop: 8,
    xBias: 1.25,
    enabled: !disabled && !closing,
    shouldStart: (e) => {
      const host = hostRef.current;
      if (!host) return false;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [data-no-back], .smp, .cls, .lbg')) return false;
      if (isInsideHorizontalScroller(target, host)) return false;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0) return false;
      const rtl = detectRtl(host);
      const localX = rtl ? rect.right - e.clientX : e.clientX - rect.left;
      return localX >= 0 && localX <= rect.width * 0.45;
    },
    onPress: (e) => {
      stopAnim();
      const host = hostRef.current;
      if (!host) return;
      const live = readTranslateX(host);
      host.getAnimations?.().forEach((a) => a.cancel());
      rtlRef.current = detectRtl(host);
      widthRef.current = host.getBoundingClientRect().width || 390;
      offsetRef.current = live;
      void e;
    },
    onMove: (state) => {
      const logical = startToEndDelta(state.dx, rtlRef.current);
      applyOffset(logical > 0 ? state.dx : 0);
    },
    onEnd: (state) => {
      if (!state.started) {
        if (Math.abs(offsetRef.current) > 0.5) snapBack(0);
        return;
      }
      const dist = Math.max(0, startToEndDelta(offsetRef.current, rtlRef.current));
      const vel = startToEndDelta(state.vx, rtlRef.current);
      if (!state.cancelled && shouldCommit(dist, widthRef.current, vel, 0.35, 0.5)) {
        if (dirtyRef.current) {
          snapBack(state.vx);
          onCloseRef.current();
          return;
        }
        finishClose(state.vx);
        return;
      }
      snapBack(state.vx);
    },
  });

  const dismiss = useCallback(() => {
    finishClose(0);
  }, [finishClose]);

  useEffect(() => {
    if (!systemBack) return undefined;
    return registerBackHandler(() => {
      dismiss();
      return true;
    });
  }, [dismiss, systemBack]);

  return {
    ref: hostRef,
    dismiss,
    handlers: {
      onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
        e.stopPropagation();
        drag.onPointerDown(e);
      },
      onClickCapture: drag.onClickCapture,
    },
  };
}
