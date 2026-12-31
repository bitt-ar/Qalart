'use client';

import { useBackHandler } from '@/lib/motion';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { detectRtl, isInsideHorizontalScroller, usePointerDrag } from './pointer';
import { isOffScreen, leaveBehind } from './leave';
import { prefersReducedMotion } from './reducedMotion';
import {
  SPRING_SHEET,
  animateSpring,
  clamp,
  lerp,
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

interface SharedSnapshot {
  rect: DOMRect;
  clone: HTMLElement;
  isText: boolean;
  fontSize: number;
  surfaceClass: string;
}

function getSurfaceClass(el: HTMLElement): string {
  const host = el.closest('[class*="k-"]');
  if (!host) return '';
  for (const cls of host.classList) {
    if (/^k-([a-g]|t)$/.test(cls)) return cls;
  }
  return '';
}

function isTextSharedElement(el: HTMLElement): boolean {
  if (el.tagName === 'IMG') return false;
  if (el.querySelector('img')) return false;
  return (
    el.classList.contains('dg') ||
    el.classList.contains('gh') ||
    el.classList.contains('num') ||
    Boolean(el.textContent?.trim())
  );
}

function makeClone(node: HTMLElement, rect: DOMRect): SharedSnapshot {
  const clone = node.cloneNode(true) as HTMLElement;
  clone.removeAttribute('data-shared');
  clone.removeAttribute('id');
  clone.classList.add('v3-shared-clone');
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(node) : null;
  const fontSize = cs ? parseFloat(cs.fontSize) || 16 : 16;
  return {
    rect,
    clone,
    isText: isTextSharedElement(node),
    fontSize,
    surfaceClass: getSurfaceClass(node),
  };
}

function captureSharedRects(container: HTMLElement): Map<string, SharedSnapshot> {
  const map = new Map<string, SharedSnapshot>();
  container.querySelectorAll<HTMLElement>('[data-shared]').forEach((node) => {
    const id = node.dataset.shared;
    if (!id) return;
    const slide = node.closest<HTMLElement>('.sl');
    if (slide && slide.getAttribute('aria-hidden') === 'true') return;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    map.set(id, makeClone(node, rect));
  });
  return map;
}

function buildOverlayLayer(host: HTMLElement): HTMLDivElement {
  const layer = document.createElement('div');
  layer.className = 'v3-shared-layer';
  layer.setAttribute('aria-hidden', 'true');
  host.appendChild(layer);
  return layer;
}

function runSharedTransitions(
  host: HTMLElement,
  before: Map<string, SharedSnapshot>,
  incomingContainer: HTMLElement,
  durationMs: number,
): void {
  if (prefersReducedMotion() || before.size === 0) return;
  const hostRect = host.getBoundingClientRect();
  const matches: Array<{
    source: SharedSnapshot;
    targetNode: HTMLElement;
    targetRect: DOMRect;
    targetFontSize: number;
  }> = [];

  incomingContainer.querySelectorAll<HTMLElement>('[data-shared]').forEach((targetNode) => {
    const id = targetNode.dataset.shared;
    if (!id) return;
    const slide = targetNode.closest<HTMLElement>('.sl');
    if (slide && slide.getAttribute('aria-hidden') === 'true') return;
    const source = before.get(id);
    if (!source) return;
    const targetRect = targetNode.getBoundingClientRect();
    if (targetRect.width === 0 || targetRect.height === 0) return;
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(targetNode) : null;
    const targetFontSize = cs ? parseFloat(cs.fontSize) || source.fontSize : source.fontSize;
    matches.push({ source, targetNode, targetRect, targetFontSize });
  });

  if (matches.length === 0) return;
  const layer = buildOverlayLayer(host);
  let remaining = matches.length;

  matches.forEach(({ source, targetNode, targetRect, targetFontSize }) => {
    const wrap = document.createElement('div');
    wrap.className = `v3-shared-wrap ${source.surfaceClass}`.trim();
    wrap.style.left = `${source.rect.left - hostRect.left}px`;
    wrap.style.top = `${source.rect.top - hostRect.top}px`;
    wrap.style.width = `${source.rect.width}px`;
    wrap.style.height = `${source.rect.height}px`;

    const flying = source.clone;
    flying.style.position = 'static';
    flying.style.margin = '0';
    flying.style.width = '100%';
    flying.style.height = '100%';
    flying.style.transform = 'none';
    wrap.appendChild(flying);
    layer.appendChild(wrap);

    const prevOpacity = targetNode.style.opacity;
    targetNode.style.opacity = '0';

    const dx = targetRect.left - source.rect.left;
    const dy = targetRect.top - source.rect.top;
    // Uniform scale (font-size ratio for text, aspect-preserving ratio for images)
    const uniformScale = source.isText
      ? targetFontSize / Math.max(1, source.fontSize)
      : Math.min(
          targetRect.width / Math.max(1, source.rect.width),
          targetRect.height / Math.max(1, source.rect.height),
        );

    const srcAspect = source.rect.width / Math.max(1, source.rect.height);
    const dstAspect = targetRect.width / Math.max(1, targetRect.height);
    const crossFade = Math.abs(srcAspect - dstAspect) > 0.25;

    const done = () => {
      targetNode.style.opacity = prevOpacity;
      wrap.remove();
      remaining -= 1;
      if (remaining <= 0) layer.remove();
    };

    if (typeof wrap.animate === 'function') {
      const anim = wrap.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(${uniformScale})`,
            opacity: crossFade ? 0.35 : 1,
          },
        ],
        {
          duration: durationMs,
          easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)',
          fill: 'forwards',
        },
      );
      if (crossFade && typeof targetNode.animate === 'function') {
        targetNode.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: durationMs,
          easing: 'ease-out',
        });
      }
      anim.addEventListener('finish', done, { once: true });
      anim.addEventListener('cancel', done, { once: true });
    } else {
      done();
    }
  });
}

interface ActiveDragShared {
  layer: HTMLDivElement;
  items: Array<{
    wrap: HTMLDivElement;
    targetNode: HTMLElement;
    sourceNode: HTMLElement;
    prevTargetOpacity: string;
    prevSourceOpacity: string;
    dx: number;
    dy: number;
    scale: number;
  }>;
}

/** One page of the stack; `onLeave` runs while its element is still on screen. */
function StackPage({
  pageKey,
  refs,
  onLeave,
  className,
  hidden,
  under,
  children,
}: {
  pageKey: string;
  refs: Map<string, HTMLDivElement>;
  onLeave: (node: HTMLDivElement) => void;
  className: string;
  hidden: boolean;
  under: boolean;
  children: ReactNode;
}) {
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return undefined;
      refs.set(pageKey, node);
      return () => {
        onLeaveRef.current(node);
        if (refs.get(pageKey) === node) refs.delete(pageKey);
      };
    },
    [pageKey, refs],
  );
  return (
    <div
      ref={attach}
      className={className}
      style={hidden ? { display: 'none' } : undefined}
      aria-hidden={under ? true : undefined}
    >
      {children}
    </div>
  );
}

export function PageStack({
  pages,
  onPop,
  backZoneRatio = 0.45,
  className = '',
}: PageStackProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const animRef = useRef<SpringAnimationHandle | null>(null);
  const dragOffsetRef = useRef(0);
  const startOffsetRef = useRef(0);
  const widthRef = useRef(390);
  const isRtlRef = useRef(false);
  const prevLenRef = useRef(pages.length);
  const prevTopKeyRef = useRef<string | undefined>(pages[pages.length - 1]?.key);
  const poppingKeyRef = useRef<string | null>(null);
  const sharedSnapshotRef = useRef<Map<string, SharedSnapshot>>(new Map());
  const dragSharedRef = useRef<ActiveDragShared | null>(null);
  const cutRef = useRef<'slide' | 'fade' | null>(null);
  const onPopRef = useRef(onPop);
  onPopRef.current = onPop;
  const [, setTick] = useState(0);

  const canPop = pages.length > 1;
  const topPage = pages[pages.length - 1];
  const underPage = canPop ? pages[pages.length - 2] : null;

  const clearDragShared = useCallback(() => {
    const active = dragSharedRef.current;
    if (!active) return;
    active.items.forEach((it) => {
      it.sourceNode.style.opacity = it.prevSourceOpacity;
      it.targetNode.style.opacity = it.prevTargetOpacity;
    });
    active.layer.remove();
    dragSharedRef.current = null;
  }, []);

  const setupDragShared = useCallback(() => {
    clearDragShared();
    if (prefersReducedMotion()) return;
    const host = hostRef.current;
    if (!host || !topPage || !underPage) return;
    const curTop = pageRefs.current.get(topPage.key);
    const curUnder = pageRefs.current.get(underPage.key);
    if (!curTop || !curUnder) return;

    const hostRect = host.getBoundingClientRect();
    const sources = captureSharedRects(curTop);
    if (sources.size === 0) return;

    const items: ActiveDragShared['items'] = [];
    const layer = buildOverlayLayer(host);

    curUnder.querySelectorAll<HTMLElement>('[data-shared]').forEach((targetNode) => {
      const id = targetNode.dataset.shared;
      if (!id) return;
      const slide = targetNode.closest<HTMLElement>('.sl');
      if (slide && slide.getAttribute('aria-hidden') === 'true') return;
      const src = sources.get(id);
      if (!src) return;
      const srcNode = curTop.querySelector<HTMLElement>(`[data-shared="${id}"]`);
      if (!srcNode) return;
      const tRect = targetNode.getBoundingClientRect();
      if (tRect.width === 0 || tRect.height === 0) return;
      const tCs = typeof getComputedStyle === 'function' ? getComputedStyle(targetNode) : null;
      const tFont = tCs ? parseFloat(tCs.fontSize) || src.fontSize : src.fontSize;

      const wrap = document.createElement('div');
      wrap.className = `v3-shared-wrap ${src.surfaceClass}`.trim();
      wrap.style.left = `${src.rect.left - hostRect.left}px`;
      wrap.style.top = `${src.rect.top - hostRect.top}px`;
      wrap.style.width = `${src.rect.width}px`;
      wrap.style.height = `${src.rect.height}px`;
      src.clone.style.position = 'static';
      src.clone.style.width = '100%';
      src.clone.style.height = '100%';
      src.clone.style.margin = '0';
      src.clone.style.transform = 'none';
      wrap.appendChild(src.clone);
      layer.appendChild(wrap);

      const prevSourceOpacity = srcNode.style.opacity;
      const prevTargetOpacity = targetNode.style.opacity;
      srcNode.style.opacity = '0';
      targetNode.style.opacity = '0';

      const scale = src.isText
        ? tFont / Math.max(1, src.fontSize)
        : Math.min(
            tRect.width / Math.max(1, src.rect.width),
            tRect.height / Math.max(1, src.rect.height),
          );

      items.push({
        wrap,
        sourceNode: srcNode,
        targetNode,
        prevSourceOpacity,
        prevTargetOpacity,
        dx: tRect.left - src.rect.left,
        dy: tRect.top - src.rect.top,
        scale,
      });
    });

    if (items.length === 0) {
      layer.remove();
      return;
    }
    dragSharedRef.current = { layer, items };
  }, [clearDragShared, topPage, underPage]);

  const applyProgress = useCallback(
    (offsetPx: number) => {
      dragOffsetRef.current = offsetPx;
      const width = widthRef.current || 390;
      const dir = rtlSign(isRtlRef.current);
      const p = clamp(Math.abs(offsetPx) / width, 0, 1);

      const curTop = topPage ? pageRefs.current.get(topPage.key) : null;
      const curUnder = underPage ? pageRefs.current.get(underPage.key) : null;

      if (curTop) {
        curTop.style.transform =
          offsetPx === 0 ? '' : `translate3d(${offsetPx.toFixed(2)}px, 0, 0)`;
      }
      if (curUnder) {
        const parallax = -0.3 * (1 - p) * width * dir;
        curUnder.style.transform =
          offsetPx === 0 ? '' : `translate3d(${parallax.toFixed(2)}px, 0, 0)`;
        curUnder.style.opacity = offsetPx === 0 ? '' : `${(0.72 + 0.28 * p).toFixed(3)}`;
      }
      const dragShared = dragSharedRef.current;
      if (dragShared) {
        dragShared.items.forEach((it) => {
          const x = lerp(0, it.dx, p);
          const y = lerp(0, it.dy, p);
          const s = lerp(1, it.scale, p);
          it.wrap.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(3)})`;
        });
      }
    },
    [topPage, underPage],
  );

  const popAnimated = useCallback(
    (velocityPxPerMs = 0) => {
      if (!canPop || !topPage) return;
      if (poppingKeyRef.current === topPage.key) return;
      poppingKeyRef.current = topPage.key;

      const host = hostRef.current;
      const curTop = pageRefs.current.get(topPage.key);
      if (curTop && !dragSharedRef.current) {
        sharedSnapshotRef.current = captureSharedRects(curTop);
      }
      if (!host || !curTop || prefersReducedMotion()) {
        clearDragShared();
        dragOffsetRef.current = 0;
        poppingKeyRef.current = null;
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
          clearDragShared();
          dragOffsetRef.current = 0;
          poppingKeyRef.current = null;
          onPopRef.current();
          // The owner may answer with the same page (a sheet closed, a filter cleared): it must not
          // stay off screen as an invisible layer that swallows every tap.
          window.setTimeout(() => {
            if (curTop.isConnected && pageRefs.current.get(topPage.key) === curTop && !animRef.current) {
              applyProgress(0);
            }
          }, 300);
        },
      });
    },
    [applyProgress, canPop, clearDragShared, topPage],
  );

  useLayoutEffect(() => {
    pages.forEach((p, idx) => {
      const el = pageRefs.current.get(p.key);
      if (!el) return;
      const isTop = idx === pages.length - 1;
      if (isTop) el.removeAttribute('inert');
      else el.setAttribute('inert', '');
    });
    const liveKeys = new Set(pages.map((p) => p.key));
    for (const k of pageRefs.current.keys()) {
      if (!liveKeys.has(k)) pageRefs.current.delete(k);
    }
  }, [pages]);

  useLayoutEffect(() => {
    const prevLen = prevLenRef.current;
    const nextLen = pages.length;
    const nextTopKey = topPage?.key;
    const host = hostRef.current;
    const curTop = nextTopKey ? pageRefs.current.get(nextTopKey) : null;
    const curUnder = underPage ? pageRefs.current.get(underPage.key) : null;

    if (host && curTop && (nextLen !== prevLen || prevTopKeyRef.current !== nextTopKey)) {
      clearDragShared();
      poppingKeyRef.current = null;
      isRtlRef.current = detectRtl(host);
      const dir = rtlSign(isRtlRef.current);
      const width = host.getBoundingClientRect().width || 390;
      widthRef.current = width;
      applyProgress(0);

      // IMPORTANT: runSharedTransitions MUST measure resting target rects BEFORE
      // starting curTop's slide animation, otherwise getBoundingClientRect() returns ±width!
      if (prefersReducedMotion()) {
        if (typeof curTop.animate === 'function') {
          curTop.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 120,
            easing: 'ease-out',
          });
        }
      } else if (nextLen > prevLen) {
        runSharedTransitions(host, sharedSnapshotRef.current, curTop, 340);
        if (typeof curTop.animate === 'function') {
          curTop.animate(
            [
              { transform: `translate3d(${width * dir}px, 0, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            { duration: 340, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' },
          );
        }
        if (curUnder && typeof curUnder.animate === 'function') {
          curUnder.animate(
            [
              { transform: 'translate3d(0, 0, 0)', opacity: 1 },
              { transform: `translate3d(${-0.3 * width * dir}px, 0, 0)`, opacity: 0.72 },
            ],
            { duration: 340, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' },
          );
        }
      } else {
        if (cutRef.current !== 'slide') {
          runSharedTransitions(host, sharedSnapshotRef.current, curTop, 260);
        } else if (typeof curTop.animate === 'function') {
          curTop.animate(
            [
              { transform: `translate3d(${-0.3 * width * dir}px, 0, 0)`, opacity: 0.72 },
              { transform: 'translate3d(0, 0, 0)', opacity: 1 },
            ],
            { duration: 300, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' },
          );
        }
      }
      cutRef.current = null;
      sharedSnapshotRef.current = new Map();
    }

    prevLenRef.current = nextLen;
    prevTopKeyRef.current = nextTopKey;
  }, [applyProgress, clearDragShared, pages.length, topPage?.key, underPage]);

  useBackHandler(canPop, () => popAnimated());

  useEffect(
    () => () => {
      animRef.current?.stop();
      clearDragShared();
    },
    [clearDragShared],
  );

  const handleSnapshotBeforeAction = () => {
    if (!topPage) return;
    const curTop = pageRefs.current.get(topPage.key);
    if (curTop) {
      sharedSnapshotRef.current = captureSharedRects(curTop);
    }
  };

  const snapBackToZero = useCallback(
    (velocityPxPerMs = 0) => {
      animRef.current?.stop();
      poppingKeyRef.current = null;
      animRef.current = animateSpring({
        from: dragOffsetRef.current,
        to: 0,
        velocityPerMs: velocityPxPerMs,
        config: SPRING_SHEET,
        reducedMotion: prefersReducedMotion(),
        onUpdate: applyProgress,
        onComplete: () => {
          animRef.current = null;
          clearDragShared();
          applyProgress(0);
          setTick((n) => n + 1);
        },
      });
    },
    [applyProgress, clearDragShared],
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
      return localX >= 0 && localX <= rect.width * backZoneRatio;
    },
    onPress: () => {
      animRef.current?.stop();
      poppingKeyRef.current = null;
      // Cancel any running Web Animations on top/under so inline transform tracks the finger 1:1
      const curTop = topPage ? pageRefs.current.get(topPage.key) : null;
      const curUnder = underPage ? pageRefs.current.get(underPage.key) : null;
      curTop?.getAnimations?.().forEach((a) => a.cancel());
      curUnder?.getAnimations?.().forEach((a) => a.cancel());
      const host = hostRef.current;
      if (host) {
        isRtlRef.current = detectRtl(host);
        widthRef.current = host.getBoundingClientRect().width || 390;
      }
      startOffsetRef.current = dragOffsetRef.current;
    },
    onStart: () => {
      setupDragShared();
    },
    onMove: (state) => {
      const raw = startOffsetRef.current + state.dx;
      const logical = startToEndDelta(raw, isRtlRef.current);
      if (logical < 0) {
        applyProgress(0);
        return;
      }
      applyProgress(raw);
    },
    onEnd: (state) => {
      if (!state.started) {
        if (Math.abs(dragOffsetRef.current) > 0.5) snapBackToZero(0);
        return;
      }
      const dist = Math.max(0, startToEndDelta(dragOffsetRef.current, isRtlRef.current));
      const vel = startToEndDelta(state.vx, isRtlRef.current);
      if (!state.cancelled && shouldCommit(dist, widthRef.current, vel, 0.35, 0.5)) {
        popAnimated(state.vx);
        return;
      }
      snapBackToZero(state.vx);
    },
  });

  // Closed by a button instead of a drag: the page still leaves with a movement. When both pages
  // show the same picture it flies back to its place and the page only fades.
  const leavePage = (node: HTMLDivElement) => {
    if (!node.classList.contains('v3-stack-top') || isOffScreen(node)) return;
    const host = node.parentElement;
    const flies = [...sharedSnapshotRef.current.keys()].some((id) =>
      host?.querySelector(`.v3-stack-page:not(.v3-stack-top) [data-shared="${CSS.escape(id)}"]`),
    );
    cutRef.current = flies ? 'fade' : 'slide';
    leaveBehind(node, flies ? 'fade' : 'page');
  };

  if (!topPage) return null;

  return (
    <div
      ref={hostRef}
      data-pops={canPop ? '' : undefined}
      className={`v3-stack${className ? ` ${className}` : ''}`}
      data-stack-depth={pages.length}
      onPointerDownCapture={handleSnapshotBeforeAction}
      onClickCapture={(e) => {
        handleSnapshotBeforeAction();
        drag.onClickCapture(e);
      }}
      onPointerDown={drag.onPointerDown}
    >
      {pages.map((page, idx) => {
        const isTop = idx === pages.length - 1;
        const isUnder = idx === pages.length - 2;
        const isDeep = idx < pages.length - 2;
        return (
          <StackPage
            key={page.key}
            pageKey={page.key}
            refs={pageRefs.current}
            onLeave={leavePage}
            className={`sc v3-stack-page${isTop ? ' v3-stack-top' : isUnder ? ' v3-stack-under' : ' v3-stack-deep'}`}
            hidden={isDeep}
            under={!isTop}
          >
            {page.render()}
          </StackPage>
        );
      })}
    </div>
  );
}
