'use client';

import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  DRAG_SLOP_PX,
  VelocityTracker,
  nowMs,
  resolveAxisLock,
} from './spring';

export type DragAxis = 'x' | 'y' | 'both';

export interface DragState {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  axis: 'x' | 'y';
  started: boolean;
  cancelled: boolean;
}

export interface PointerDragOptions {
  axis: DragAxis;
  slop?: number;
  xBias?: number;
  enabled?: boolean;
  /** Return false to ignore this pointerdown before tracking begins. */
  shouldStart?: (e: ReactPointerEvent<HTMLElement>) => boolean;
  /** Called once slop is crossed and axis lock succeeds. */
  onStart?: (state: DragState, e: PointerEvent) => void;
  /** Batched inside a single requestAnimationFrame. */
  onMove?: (state: DragState) => void;
  /** Called synchronously on pointerup or pointercancel if drag started. */
  onEnd?: (state: DragState) => void;
  /** Called on pointerdown even before slop (useful for stopping active springs). */
  onPress?: (e: ReactPointerEvent<HTMLElement>) => void;
}

export function isInsideHorizontalScroller(
  target: EventTarget | null,
  boundary?: HTMLElement | null,
): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== boundary) {
    if (
      el.dataset.hscroll !== undefined ||
      el.classList.contains('car') ||
      el.classList.contains('dots') ||
      el.classList.contains('qcs') ||
      el.classList.contains('tbs') ||
      el.classList.contains('chs') ||
      el.classList.contains('lki') ||
      el.classList.contains('swr')
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function detectRtl(el: HTMLElement | null): boolean {
  if (!el) return false;
  const closestDir = el.closest('[dir]')?.getAttribute('dir');
  if (closestDir === 'rtl') return true;
  if (closestDir === 'ltr') return false;
  if (typeof document !== 'undefined') {
    return document.documentElement.dir === 'rtl';
  }
  return false;
}

/**
 * Reusable pointer gesture hook with:
 * - slop & axis lock
 * - pointer capture
 * - rolling velocity tracking
 * - single requestAnimationFrame write batching
 * - mouse + touch + pen support
 * - clean cancellation on pointercancel / unmount
 * - click swallow only when a genuine drag occurred
 */
export function usePointerDrag(options: PointerDragOptions) {
  const optsRef = useRef(options);
  optsRef.current = options;

  const activeRef = useRef<{
    pointerId: number;
    pointerType: string;
    target: HTMLElement;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    locked: 'x' | 'y' | null;
    started: boolean;
    vxTracker: VelocityTracker;
    vyTracker: VelocityTracker;
  } | null>(null);

  const rafRef = useRef<number | null>(null);
  const swallowClickRef = useRef(false);
  const swallowTimerRef = useRef<number | null>(null);
  const cleanupWindowRef = useRef<(() => void) | null>(null);

  const cancelRaf = () => {
    if (rafRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const clearSwallow = () => {
    if (swallowTimerRef.current !== null) {
      window.clearTimeout(swallowTimerRef.current);
      swallowTimerRef.current = null;
    }
    swallowClickRef.current = false;
  };

  const detachWindow = () => {
    if (cleanupWindowRef.current) {
      cleanupWindowRef.current();
      cleanupWindowRef.current = null;
    }
  };

  useEffect(
    () => () => {
      cancelRaf();
      clearSwallow();
      detachWindow();
      const s = activeRef.current;
      activeRef.current = null;
      if (s) {
        optsRef.current.onEnd?.({
          pointerId: s.pointerId,
          pointerType: s.pointerType,
          startX: s.startX,
          startY: s.startY,
          dx: s.dx,
          dy: s.dy,
          vx: 0,
          vy: 0,
          axis: s.locked ?? 'x',
          started: s.started,
          cancelled: true,
        });
      }
    },
    [],
  );

  const finish = (cancelled: boolean, pointerId?: number) => {
    const s = activeRef.current;
    if (!s) return;
    if (pointerId !== undefined && s.pointerId !== pointerId) return;

    cancelRaf();
    detachWindow();
    activeRef.current = null;

    if (s.started) {
      try {
        s.target.releasePointerCapture?.(s.pointerId);
      } catch {
        // Ignore when capture already released.
      }
      swallowClickRef.current = true;
      if (swallowTimerRef.current !== null) window.clearTimeout(swallowTimerRef.current);
      swallowTimerRef.current = window.setTimeout(() => {
        swallowClickRef.current = false;
        swallowTimerRef.current = null;
      }, 120);
    }

    const now = nowMs();
    optsRef.current.onEnd?.({
      pointerId: s.pointerId,
      pointerType: s.pointerType,
      startX: s.startX,
      startY: s.startY,
      dx: s.dx,
      dy: s.dy,
      vx: s.started ? s.vxTracker.getVelocity(now) : 0,
      vy: s.started ? s.vyTracker.getVelocity(now) : 0,
      axis: s.locked ?? 'x',
      started: s.started,
      cancelled,
    });
  };

  const handleMove = (e: PointerEvent) => {
    const s = activeRef.current;
    if (!s || e.pointerId !== s.pointerId) return;
    const opts = optsRef.current;
    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;
    const t = nowMs();

    if (!s.started) {
      const lock = resolveAxisLock(dx, dy, opts.slop ?? DRAG_SLOP_PX, opts.xBias ?? 1);
      if (!lock) return;
      if (opts.axis !== 'both' && lock !== opts.axis) {
        // Wrong axis — release cleanly so native scroll wins AND resume any interrupted settle
        activeRef.current = null;
        detachWindow();
        opts.onEnd?.({
          pointerId: s.pointerId,
          pointerType: s.pointerType,
          startX: s.startX,
          startY: s.startY,
          dx,
          dy,
          vx: 0,
          vy: 0,
          axis: lock,
          started: false,
          cancelled: false,
        });
        return;
      }
      s.locked = lock;
      s.started = true;
      s.dx = dx;
      s.dy = dy;
      s.vxTracker.reset(dx, t);
      s.vyTracker.reset(dy, t);
      try {
        s.target.setPointerCapture?.(s.pointerId);
      } catch {
        // Ignore synthetic pointers without active capture.
      }
      const startState: DragState = {
        pointerId: s.pointerId,
        pointerType: s.pointerType,
        startX: s.startX,
        startY: s.startY,
        dx,
        dy,
        vx: 0,
        vy: 0,
        axis: lock,
        started: true,
        cancelled: false,
      };
      opts.onStart?.(startState, e);
      opts.onMove?.(startState);
      return;
    }

    s.dx = dx;
    s.dy = dy;
    s.vxTracker.add(dx, t);
    s.vyTracker.add(dy, t);

    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const cur = activeRef.current;
        if (!cur || !cur.started) return;
        const now = nowMs();
        optsRef.current.onMove?.({
          pointerId: cur.pointerId,
          pointerType: cur.pointerType,
          startX: cur.startX,
          startY: cur.startY,
          dx: cur.dx,
          dy: cur.dy,
          vx: cur.vxTracker.getVelocity(now),
          vy: cur.vyTracker.getVelocity(now),
          axis: cur.locked ?? 'x',
          started: true,
          cancelled: false,
        });
      });
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const opts = optsRef.current;
    if (opts.enabled === false) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (opts.shouldStart && !opts.shouldStart(e)) return;

    detachWindow();
    cancelRaf();
    clearSwallow();

    const t = nowMs();
    const vxTracker = new VelocityTracker();
    const vyTracker = new VelocityTracker();
    vxTracker.reset(0, t);
    vyTracker.reset(0, t);

    activeRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      target: e.currentTarget,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      locked: null,
      started: false,
      vxTracker,
      vyTracker,
    };

    opts.onPress?.(e);

    const onUp = (ev: PointerEvent) => finish(false, ev.pointerId);
    const onCancel = (ev: PointerEvent) => finish(true, ev.pointerId);
    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onCancel, { passive: true });
    cleanupWindowRef.current = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  };

  const onClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (swallowClickRef.current) {
      swallowClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return {
    onPointerDown,
    onClickCapture,
    cancel: () => finish(true),
  };
}
