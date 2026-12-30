'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { prefersReducedMotion } from './reducedMotion';

/**
 * FLIP helper for lists and filtered grids.
 * Tag each movable item with `data-flip="<unique-key>"`.
 * Pass a dependency value (e.g. item ids string or filter key) that triggers measurement.
 */
export function useFlip<T extends HTMLElement>(
  containerRef: RefObject<T | null>,
  depsKey: string | number,
  durationMs = 420,
): void {
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const prevKeyRef = useRef<string | number>(depsKey);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const nodes = container.querySelectorAll<HTMLElement>('[data-flip]');
    const nextRects = new Map<string, DOMRect>();
    nodes.forEach((node) => {
      const key = node.dataset.flip;
      if (key) nextRects.set(key, node.getBoundingClientRect());
    });

    if (prevKeyRef.current !== depsKey && !prefersReducedMotion()) {
      nodes.forEach((node) => {
        const key = node.dataset.flip;
        if (!key) return;
        const prev = prevRectsRef.current.get(key);
        const next = nextRects.get(key);
        if (!prev || !next) return;
        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) + Math.abs(dy) < 1) return;
        if (Math.abs(dx) > 900 || Math.abs(dy) > 900) return;
        if (typeof node.animate === 'function') {
          node.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            {
              duration: durationMs,
              easing: 'cubic-bezier(0.22, 1, 0.3, 1)',
            },
          );
        }
      });
    }

    prevRectsRef.current = nextRects;
    prevKeyRef.current = depsKey;
  }, [containerRef, depsKey, durationMs]);
}
