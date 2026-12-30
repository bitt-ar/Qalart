'use client';

import { registerBackHandler } from '@/lib/motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { detectRtl, isInsideHorizontalScroller, usePointerDrag } from './pointer';
import { prefersReducedMotion } from './reducedMotion';
import {
  SPRING_SHEET,
  animateSpring,
  clamp,
  rtlSign,
  shouldCommit,
  startToEndDelta,
  type SpringAnimationHandle,
} from './spring';

export interface StackPageEntry {
  key: string;
  render: () => ReactNode;
}

export interface PageStackProps {
  pages: StackPageEntry[];
  onPop: () => void;
  /** Fraction of width on start side where drag-back can start (Android gestures own outer edges). */
  backZoneRatio?: number;
  className?: string;
}

function captureSharedRects(container: HTMLElement): Map<string, { rect: DOMRect; clone: HTMLElement }> {
  const map = new Map<string, { rect: DOMRect; clone: HTMLElement }>();
  container.querySelectorAll<HTMLElement>('[data-shared]').forEach((node) => {
    const id = node.dataset.shared;
    if (!id) return;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const clone = node.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-shared');
    map.set(id, { rect, clone });
  });
  return map;
}

function runSharedTransitions(
  host: HTMLElement,
  before: Map<string, { rect: DOMRect; clone: HTMLElement }>,
  incomingContainer: HTMLElement,
  durationMs: number,
): void {
  if (prefersReducedMotion() || before.size === 0) return;
  const hostRect = host.getBoundingClientRect();
  incomingContainer.querySelectorAll<HTMLElement>('[data-shared]').forEach((targetNode) => {
    const id = targetNode.dataset.shared;
    if (!id) return;
    const source = before.get(id);
    if (!source) return;
    const targetRect = targetNode.getBoundingClientRect();
    if (targetRect.width === 0 || targetRect.height === 0) return;

    const flying = source.clone;
    flying.style.position = 'fixed';
    flying.style.left = `${source.rect.left}px`;
    flying.style.top = `${source.rect.top}px`;
    flying.style.width = `${source.rect.width}px`;
    flying.style.height = `${source.rect.height}px`;
    flying.style.margin = '0';
    flying.style.zIndex = '50';
    flying.style.pointerEvents = 'none';
    flying.style.transformOrigin = '0 0';
    // Keep flying element clipped to the stack bounds if scrolled
    if (hostRect.width > 0) {
      flying.style.willChange = 'transform';
    }
    document.body.appendChild(flying);

    const prevOpacity = targetNode.style.opacity;
    targetNode.style.opacity = '0';

    const dx = targetRect.left - source.rect.left;
    const dy = targetRect.top - source.rect.top;
    const sx = targetRect.width / source.rect.width;
    const sy = targetRect.height / source.rect.height;

    if (typeof flying.animate === 'function') {
      const anim = flying.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1, 1)' },
          { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
        ],
        {
          duration: durationMs,
          easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)',
          fill: 'forwards',
        },
      );
      const cleanup = () => {
        targetNode.style.opacity = prevOpacity;
        flying.remove();
      };
      anim.addEventListener('finish', cleanup, { once: true });
      anim.addEventListener('cancel', cleanup, { once: true });
    } else {
      targetNode.style.opacity = prevOpacity;
      flying.remove();
    }
  });
}

/**
 * Navigation stack supporting:
 * - Animated push (340ms) and pop (260ms) with reading-direction mirroring.
 * - Page beneath parallax (0.3 speed) and brightness transition.
 * - Drag-back from anywhere in the start-side 45% (avoids Android edge gestures).
 * - System back via `registerBackHandler`.
 * - Shared-element FLIP for elements tagged `data-shared="<id>"`.
 */
export function PageStack({
  pages,
  onPop,
  backZoneRatio = 0.45,
  className = '',
}: PageStackProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);
  const underRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const dragOffsetRef = useRef(0);
  const widthRef = useRef(390);
  const isRtlRef = useRef(false);
  const prevLenRef = useRef(pages.length);
  const sharedSnapshotRef = useRef<Map<string, { rect: DOMRect; clone: HTMLElement }>>(new Map());
  const onPopRef = useRef(onPop);
  onPopRef.current = onPop;
  const [, setTick] = useState(0);

  const canPop = pages.length > 1;
  const topPage = pages[pages.length - 1];
  const underPage = canPop ? pages[pages.length - 2] : null;

  const applyProgress = useCallback((offsetPx: number) => {
    dragOffsetRef.current = offsetPx;
    const width = widthRef.current || 390;
    const dir = rtlSign(isRtlRef.current);
    const p = clamp(Math.abs(offsetPx) / width, 0, 1);

    if (topRef.current) {
      topRef.current.style.transform =
        offsetPx === 0 ? '' : `translate3d(${offsetPx.toFixed(2)}px, 0, 0)`;
    }
    if (underRef.current) {
      const parallax = -0.3 * (1 - p) * width * dir;
      underRef.current.style.transform =
        offsetPx === 0 ? '' : `translate3d(${parallax.toFixed(2)}px, 0, 0)`;
      underRef.current.style.opacity = offsetPx === 0 ? '' : `${(0.72 + 0.28 * p).toFixed(3)}`;
    }
  }, []);

  const popAnimated = useCallback(
    (velocityPxPerMs = 0) => {
      if (!canPop) return;
      const host = hostRef.current;
      const top = topRef.current;
      if (top) {
        sharedSnapshotRef.current = captureSharedRects(top);
      }
      if (!host || !top || prefersReducedMotion()) {
        onPopRef.current();
        return;
      }
      isRtlRef.current = detectRtl(host);
      widthRef.current = host.getBoundingClientRect().width || 390;
      const dir = rtlSign(isRtlRef.current);
      const target = widthRef.current * dir;
      animRef.current?.stop();
      animRef.current = animateSpring({
        from: dragOffsetRef.current,
        to: target,
        velocityPerMs: velocityPxPerMs,
        config: { ...SPRING_SHEET, precision: 2 },
        onUpdate: applyProgress,
        onComplete: () => {
          animRef.current = null;
          dragOffsetRef.current = 0;
          onPopRef.current();
        },
      });
    },
    [applyProgress, canPop],
  );

  // Snapshot shared elements before push animation
  useLayoutEffect(() => {
    const prevLen = prevLenRef.current;
    const nextLen = pages.length;
    const host = hostRef.current;
    const top = topRef.current;

    if (host && top && nextLen !== prevLen) {
      isRtlRef.current = detectRtl(host);
      const dir = rtlSign(isRtlRef.current);
      const width = host.getBoundingClientRect().width || 390;
      widthRef.current = width;

      applyProgress(0);

      if (prefersReducedMotion()) {
        if (typeof top.animate === 'function') {
          top.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 120,
            easing: 'ease-out',
          });
        }
      } else if (nextLen > prevLen) {
        // Push in from reading-direction end
        if (typeof top.animate === 'function') {
          top.animate(
            [
              { transform: `translate3d(${width * dir}px, 0, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            { duration: 340, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' },
          );
        }
        if (underRef.current && typeof underRef.current.animate === 'function') {
          underRef.current.animate(
            [
              { transform: 'translate3d(0, 0, 0)', opacity: 1 },
              { transform: `translate3d(${-0.3 * width * dir}px, 0, 0)`, opacity: 0.72 },
            ],
            { duration: 340, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' },
          );
        }
        runSharedTransitions(host, sharedSnapshotRef.current, top, 340);
      } else {
        // Pop completed — run shared elements landing onto under/new top
        runSharedTransitions(host, sharedSnapshotRef.current, top, 260);
      }
      sharedSnapshotRef.current = new Map();
    } else if (top) {
      // Keep snapshot refreshed while idle so imperative push can match sources
      sharedSnapshotRef.current = captureSharedRects(top);
    }

    prevLenRef.current = nextLen;
  }, [applyProgress, pages.length]);

  useEffect(() => {
    if (!canPop) return;
    return registerBackHandler(() => {
      popAnimated();
      return true;
    });
  }, [canPop, popAnimated]);

  useEffect(
    () => () => {
      animRef.current?.stop();
    },
    [],
  );

  const drag = usePointerDrag({
    axis: 'x',
    slop: 8,
    xBias: 1.25,
    enabled: canPop,
    shouldStart: (e) => {
      const host = hostRef.current;
      if (!host) return false;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [data-no-back]')) return false;
      if (isInsideHorizontalScroller(target, host)) return false;

      const rect = host.getBoundingClientRect();
      if (rect.width <= 0) return false;
      const isRtl = detectRtl(host);
      const localX = isRtl ? rect.right - e.clientX : e.clientX - rect.left;
      // Allow drag-back from anywhere in the start-side 45% (Android owns edges)
      return localX >= 0 && localX <= rect.width * backZoneRatio;
    },
    onPress: () => {
      animRef.current?.stop();
      const host = hostRef.current;
      if (host) {
        isRtlRef.current = detectRtl(host);
        widthRef.current = host.getBoundingClientRect().width || 390;
      }
    },
    onMove: (state) => {
      const logical = startToEndDelta(state.dx, isRtlRef.current);
      if (logical < 0) {
        applyProgress(0);
        return;
      }
      applyProgress(state.dx);
    },
    onEnd: (state) => {
      const dist = Math.max(0, startToEndDelta(dragOffsetRef.current, isRtlRef.current));
      const vel = startToEndDelta(state.vx, isRtlRef.current);
      if (!state.cancelled && shouldCommit(dist, widthRef.current, vel, 0.35, 0.5)) {
        popAnimated(state.vx);
        return;
      }
      animRef.current?.stop();
      animRef.current = animateSpring({
        from: dragOffsetRef.current,
        to: 0,
        velocityPerMs: state.vx,
        config: SPRING_SHEET,
        reducedMotion: prefersReducedMotion(),
        onUpdate: applyProgress,
        onComplete: () => {
          animRef.current = null;
          applyProgress(0);
          setTick((n) => n + 1);
        },
      });
    },
  });

  if (!topPage) return null;

  return (
    <div
      ref={hostRef}
      className={`v3-stack${className ? ` ${className}` : ''}`}
      data-stack-depth={pages.length}
      onPointerDown={drag.onPointerDown}
      onClickCapture={drag.onClickCapture}
    >
      {underPage && (
        <div
          key={`under-${underPage.key}`}
          ref={underRef}
          className="sc v3-stack-under"
          aria-hidden="true"
        >
          {underPage.render()}
        </div>
      )}
      <div
        key={`top-${topPage.key}`}
        ref={topRef}
        className="sc v3-stack-top"
      >
        {topPage.render()}
      </div>
    </div>
  );
}
