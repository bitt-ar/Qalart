'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { triggerHaptic } from './haptics';
import { detectRtl, usePointerDrag } from './pointer';
import { prefersReducedMotion } from './reducedMotion';
import {
  SPRING_SNAP,
  animateSpring,
  carouselProgressDelta,
  clamp,
  lerp,
  resolveCarouselTarget,
  rubberBand,
  rtlSign,
  type SpringAnimationHandle,
} from './spring';

export type SurfaceKey = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';

export const SURFACE_COLORS: Record<SurfaceKey, { bg: string; fg: string; fl: string }> = {
  a: { bg: '#F6E4C8', fg: '#2A1608', fl: '#8a4a12' },
  b: { bg: '#F9C6D0', fg: '#3A0E1B', fl: '#a11d45' },
  c: { bg: '#45132C', fg: '#FFE9CF', fl: '#000000' },
  d: { bg: '#FF6A3A', fg: '#2A0C02', fl: '#000000' },
  e: { bg: '#BDE4C6', fg: '#0F2E19', fl: '#000000' },
  f: { bg: '#2340E8', fg: '#FFFFFF', fl: '#000000' },
  g: { bg: '#FFC73A', fg: '#40140A', fl: '#a34700' },
};

export type StageExitReason = 'done' | 'removed' | 'moved';

export interface StageController {
  getProgress: () => number;
  getCount: () => number;
  getActiveIndex: () => number;
  getTargetIndex: () => number;
  setCount: (count: number) => void;
  setProgress: (progress: number, opts?: { notifyIndex?: boolean }) => void;
  stopAnimation: () => void;
  springTo: (targetIndex: number, velocitySlidesPerMs?: number) => void;
  subscribe: (listener: (progress: number) => void) => () => void;
  setHapticsEnabled: (enabled: boolean) => void;
}

export function useStageController(options: {
  count: number;
  initialIndex?: number;
  hapticsEnabled?: boolean;
  onIndexChange?: (index: number) => void;
}): StageController {
  const countRef = useRef(options.count);
  const progressRef = useRef(clamp(options.initialIndex ?? 0, 0, Math.max(0, options.count - 1)));
  const activeIndexRef = useRef(Math.round(progressRef.current));
  const targetIndexRef = useRef(Math.round(progressRef.current));
  const hapticsRef = useRef(options.hapticsEnabled ?? true);
  const onIndexChangeRef = useRef(options.onIndexChange);
  onIndexChangeRef.current = options.onIndexChange;
  hapticsRef.current = options.hapticsEnabled ?? true;

  const listenersRef = useRef(new Set<(progress: number) => void>());
  const animRef = useRef<SpringAnimationHandle | null>(null);

  const emit = useCallback((p: number, notifyIndex = true) => {
    progressRef.current = p;
    listenersRef.current.forEach((fn) => fn(p));
    if (notifyIndex) {
      const maxIdx = Math.max(0, countRef.current - 1);
      const nextIdx = clamp(Math.round(p), 0, maxIdx);
      if (nextIdx !== activeIndexRef.current) {
        activeIndexRef.current = nextIdx;
        triggerHaptic('tick', hapticsRef.current);
        onIndexChangeRef.current?.(nextIdx);
      }
    }
  }, []);

  const controller = useMemo<StageController>(
    () => ({
      getProgress: () => progressRef.current,
      getCount: () => countRef.current,
      getActiveIndex: () => activeIndexRef.current,
      getTargetIndex: () => targetIndexRef.current,
      setCount: (count: number) => {
        countRef.current = count;
        const maxIdx = Math.max(0, count - 1);
        if (progressRef.current > maxIdx) {
          targetIndexRef.current = maxIdx;
          emit(maxIdx, true);
        }
      },
      setProgress: (progress: number, opts) => {
        emit(progress, opts?.notifyIndex ?? true);
      },
      stopAnimation: () => {
        animRef.current?.stop();
        animRef.current = null;
      },
      springTo: (targetIndex: number, velocitySlidesPerMs = 0) => {
        animRef.current?.stop();
        const maxIdx = Math.max(0, countRef.current - 1);
        const clampedTarget = clamp(targetIndex, 0, maxIdx);
        targetIndexRef.current = clampedTarget;
        animRef.current = animateSpring({
          from: progressRef.current,
          to: clampedTarget,
          velocityPerMs: velocitySlidesPerMs,
          config: SPRING_SNAP,
          reducedMotion: prefersReducedMotion(),
          onUpdate: (val) => emit(val, true),
          onComplete: () => {
            animRef.current = null;
            emit(clampedTarget, true);
          },
        });
      },
      subscribe: (listener: (progress: number) => void) => {
        listenersRef.current.add(listener);
        return () => {
          listenersRef.current.delete(listener);
        };
      },
      setHapticsEnabled: (enabled: boolean) => {
        hapticsRef.current = enabled;
      },
    }),
    [emit],
  );

  useEffect(() => {
    controller.setCount(options.count);
  }, [controller, options.count]);

  useEffect(
    () => () => {
      controller.stopAnimation();
    },
    [controller],
  );

  return controller;
}

export interface StageSlideData {
  key: string | number;
  colorKey: SurfaceKey;
  render: () => ReactNode;
}

export interface StageProps {
  slides: StageSlideData[];
  controller?: StageController;
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  /** Optional surface element whose discrete `--k`/`--b` updates when rounded guest changes. */
  surfaceRef?: RefObject<HTMLElement | null>;
  /** Optional reason explaining why a slide just left or moved ('done' | 'removed' | 'moved'). */
  exitHint?: { key: string | number; reason: StageExitReason } | null;
  /** Renders two GPU-composited stacked gradient layers blended by opacity (zero per-frame gradient repaint). */
  renderBlendedBackdrop?: boolean;
  ariaLabel?: string;
  hapticsEnabled?: boolean;
  className?: string;
}

interface CachedSlideNodes {
  el: HTMLElement;
  pic: HTMLElement | null;
  tx: HTMLElement | null;
  lbt: HTMLElement | null;
}

function spawnExitGhost(
  root: HTMLElement,
  sourceEl: HTMLElement,
  reason: StageExitReason,
  isRtl: boolean,
): void {
  if (prefersReducedMotion()) return;
  const dir = rtlSign(isRtl);
  const ghost = sourceEl.cloneNode(true) as HTMLElement;
  ghost.classList.add('v3-stage-ghost');
  ghost.style.visibility = 'visible';
  ghost.style.opacity = '1';
  ghost.style.pointerEvents = 'none';
  ghost.style.zIndex = '6';
  ghost.style.transform = 'translate3d(0, 0, 0)';
  root.appendChild(ghost);

  const pic = ghost.querySelector<HTMLElement>('.pr');
  const gh = ghost.querySelector<HTMLElement>('.gh, .dg');
  const cleanup = () => ghost.remove();

  if (reason === 'done') {
    if (pic && typeof pic.animate === 'function') {
      pic.animate(
        [
          { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1)', opacity: 1 },
          {
            transform: `translate3d(${-420 * dir}px, -48px, 0) rotate(${-10 * dir}deg) scale(0.86)`,
            opacity: 0,
          },
        ],
        { duration: 420, easing: 'cubic-bezier(0.6, -0.15, 0.85, 0.4)', fill: 'forwards' },
      );
    }
    if (gh && typeof gh.animate === 'function') {
      gh.animate(
        [
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
          { transform: 'translate3d(0, 64px, 0)', opacity: 0 },
        ],
        { duration: 340, easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)', fill: 'forwards' },
      );
    }
    if (typeof ghost.animate === 'function') {
      const a = ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 420,
        easing: 'ease-in',
        fill: 'forwards',
      });
      a.addEventListener('finish', cleanup, { once: true });
      a.addEventListener('cancel', cleanup, { once: true });
      return;
    }
  } else if (reason === 'moved') {
    if (typeof ghost.animate === 'function') {
      const a = ghost.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
          { transform: `translate3d(${160 * dir}px, 280px, 0) scale(0.2)`, opacity: 0 },
        ],
        { duration: 440, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)', fill: 'forwards' },
      );
      a.addEventListener('finish', cleanup, { once: true });
      a.addEventListener('cancel', cleanup, { once: true });
      return;
    }
  } else if (typeof ghost.animate === 'function') {
    const a = ghost.animate(
      [
        { transform: 'translate3d(0, 0, 0)', opacity: 1 },
        { transform: `translate3d(${-140 * dir}px, 0, 0)`, opacity: 0 },
      ],
      { duration: 300, easing: 'cubic-bezier(0.6, 0, 0.9, 0.4)', fill: 'forwards' },
    );
    a.addEventListener('finish', cleanup, { once: true });
    a.addEventListener('cancel', cleanup, { once: true });
    return;
  }
  cleanup();
}

export function Stage({
  slides,
  controller: externalController,
  initialIndex = 0,
  onIndexChange,
  surfaceRef,
  exitHint,
  renderBlendedBackdrop = true,
  ariaLabel,
  hapticsEnabled = true,
  className = '',
}: StageProps) {
  const internalController = useStageController({
    count: slides.length,
    initialIndex,
    hapticsEnabled,
    onIndexChange,
  });
  const controller = externalController ?? internalController;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const bgLayerARef = useRef<HTMLDivElement | null>(null);
  const bgLayerBRef = useRef<HTMLDivElement | null>(null);
  const cacheMapRef = useRef<Map<string | number, CachedSlideNodes>>(new Map());
  const prevSlidesRef = useRef<StageSlideData[]>(slides);
  const anchoredKeyRef = useRef<string | number | undefined>(
    slides[clamp(initialIndex, 0, Math.max(0, slides.length - 1))]?.key,
  );
  const widthRef = useRef(390);
  const isRtlRef = useRef(false);
  const dragStartProgressRef = useRef(0);
  const dragStartIndexRef = useRef(0);
  const draggingRef = useRef(false);
  const lastLayerKeysRef = useRef<{ a: string; b: string }>({ a: '', b: '' });
  const [liveIndex, setLiveIndex] = useState(controller.getActiveIndex());

  const applyFrame = useCallback(
    (progress: number) => {
      const root = rootRef.current;
      const width = widthRef.current || 390;
      const dirSign = isRtlRef.current ? -1 : 1;
      const reduced = prefersReducedMotion();
      const maxIdx = Math.max(0, slides.length - 1);
      const clampedP = clamp(progress, 0, maxIdx);

      if (root) {
        root.dataset.progress = progress.toFixed(4);
      }

      // GPU-composited two-layer opacity blend (zero per-frame gradient repaint!)
      if (slides.length > 0) {
        const i0 = Math.floor(clampedP);
        const i1 = Math.min(maxIdx, i0 + 1);
        const frac = clampedP - i0;
        const k0 = slides[i0]!.colorKey;
        const k1 = slides[i1]!.colorKey;

        const layerA = bgLayerARef.current;
        const layerB = bgLayerBRef.current;
        if (layerA && lastLayerKeysRef.current.a !== k0) {
          layerA.className = `stg v3-stg-layer k-${k0}`;
          lastLayerKeysRef.current.a = k0;
        }
        if (layerB) {
          if (lastLayerKeysRef.current.b !== k1) {
            layerB.className = `stg v3-stg-layer k-${k1}`;
            lastLayerKeysRef.current.b = k1;
          }
          layerB.style.opacity = i0 === i1 ? '0' : frac.toFixed(3);
        }

        const nearestIdx = clamp(Math.round(clampedP), 0, maxIdx);
        const nearestKey = slides[nearestIdx]!.colorKey;
        if (surfaceRef?.current) {
          const surf = surfaceRef.current;
          if (surf.dataset.activeColor !== nearestKey) {
            surf.dataset.activeColor = nearestKey;
            surf.style.setProperty('--k', SURFACE_COLORS[nearestKey].fg);
            surf.style.setProperty('--b', SURFACE_COLORS[nearestKey].bg);
          }
        }
      }

      for (let i = 0; i < slides.length; i += 1) {
        const slide = slides[i]!;
        const cached = cacheMapRef.current.get(slide.key);
        if (!cached) continue;
        const { el: slideEl, pic, tx, lbt } = cached;
        const delta = i - progress;
        const absDelta = Math.abs(delta);

        if (absDelta > 1.45 && !draggingRef.current) {
          slideEl.style.visibility = 'hidden';
          slideEl.style.pointerEvents = 'none';
          continue;
        }
        slideEl.style.visibility = absDelta > 1.8 ? 'hidden' : 'visible';
        const isSettlingOnto =
          !draggingRef.current && controller.getTargetIndex() === i && absDelta < 1.35;
        slideEl.style.pointerEvents = absDelta <= 0.5 || isSettlingOnto ? 'auto' : 'none';

        if (reduced && !draggingRef.current) {
          slideEl.style.transform = 'translate3d(0, 0, 0)';
          slideEl.style.opacity = `${clamp(1 - absDelta * 1.4, 0, 1)}`;
          continue;
        }

        const x = delta * width * dirSign;
        slideEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
        slideEl.style.opacity = '1';

        if (pic) {
          const parallaxX = delta * width * 0.18 * dirSign;
          const scale = lerp(1, 0.88, clamp(absDelta, 0, 1));
          pic.style.transform = `translate3d(${parallaxX.toFixed(2)}px, 0, 0) scale(${scale.toFixed(3)})`;
        }

        const fade = clamp(1 - absDelta * 1.35, 0, 1);
        if (tx) tx.style.opacity = fade.toFixed(3);
        if (lbt) lbt.style.opacity = fade.toFixed(3);
      }

      if (!draggingRef.current) {
        const rounded = clamp(Math.round(progress), 0, maxIdx);
        anchoredKeyRef.current = slides[rounded]?.key;
        setLiveIndex((prev) => (prev === rounded ? prev : rounded));
      }
    },
    [slides, surfaceRef],
  );

  // The page outlives the stage: with the last guest gone it goes back to its own colour.
  useEffect(() => {
    const surf = surfaceRef?.current;
    if (!surf) return undefined;
    return () => {
      surf.style.removeProperty('--k');
      surf.style.removeProperty('--b');
      delete surf.dataset.activeColor;
    };
  }, [surfaceRef]);

  const usedHintRef = useRef<typeof exitHint>(null);

  useLayoutEffect(() => {
    const prevSlides = prevSlidesRef.current;
    const prevKey = anchoredKeyRef.current;
    const root = rootRef.current;

    if (prevSlides !== slides) {
      const prevKeys = prevSlides.map((s) => s.key);
      const nextKeys = new Set(slides.map((s) => s.key));

      if (root && !prefersReducedMotion()) {
        // A hint is for one departure. The screen re-renders every second, so a guest who stays in
        // the list after "move to back" must not set the animation off again each time.
        const hint = exitHint && exitHint !== usedHintRef.current ? exitHint : null;
        const movedBack =
          hint?.reason === 'moved' &&
          prevKeys.includes(hint.key) &&
          slides.findIndex((s) => s.key === hint.key) > prevKeys.indexOf(hint.key);
        const leftKey = movedBack ? hint!.key : prevKeys.find((k) => !nextKeys.has(k));
        if (leftKey !== undefined) {
          const hinted = hint !== null && hint.key === leftKey;
          const reason: StageExitReason =
            hinted && (movedBack || hint.reason !== 'moved') ? hint.reason : 'removed';
          if (hinted) usedHintRef.current = hint;
          const prevCached = cacheMapRef.current.get(leftKey);
          if (prevCached) {
            spawnExitGhost(root, prevCached.el, reason, isRtlRef.current);
          }
        }
      }

      for (const k of cacheMapRef.current.keys()) {
        if (!nextKeys.has(k)) cacheMapRef.current.delete(k);
      }

      if (prevKey !== undefined) {
        const newIdx = slides.findIndex((s) => s.key === prevKey);
        const samePlace = newIdx !== -1 && prevSlides[newIdx]?.key === prevKey;
        if (samePlace) {
          // Only a re-render (or a change behind this guest): never cut a running settle short.
        } else if (newIdx !== -1) {
          controller.stopAnimation();
          controller.setProgress(newIdx);
          setLiveIndex(newIdx);
          anchoredKeyRef.current = prevKey;
        } else {
          const clampedIdx = clamp(controller.getActiveIndex(), 0, Math.max(0, slides.length - 1));
          controller.stopAnimation();
          controller.setProgress(clampedIdx);
          setLiveIndex(clampedIdx);
          anchoredKeyRef.current = slides[clampedIdx]?.key;
          const entering = slides[clampedIdx]
            ? cacheMapRef.current.get(slides[clampedIdx]!.key)
            : undefined;
          if (entering?.pic && !prefersReducedMotion() && typeof entering.pic.animate === 'function') {
            entering.pic.animate(
              [
                { transform: 'scale(0.88)', opacity: 0.6 },
                { transform: 'scale(1)', opacity: 1 },
              ],
              { duration: 360, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' },
            );
          }
        }
      }

      prevSlidesRef.current = slides;
    }
  }, [controller, exitHint, slides]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const rect = root.getBoundingClientRect();
      if (rect.width > 0) widthRef.current = rect.width;
      isRtlRef.current = detectRtl(root);
      applyFrame(controller.getProgress());
    };
    measure();
    const unsub = controller.subscribe(applyFrame);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(root);
    }
    return () => {
      unsub();
      ro?.disconnect();
    };
  }, [applyFrame, controller]);

  useEffect(
    () => () => {
      cacheMapRef.current.clear();
    },
    [],
  );

  const drag = usePointerDrag({
    axis: 'x',
    slop: 6,
    onPress: () => {
      const root = rootRef.current;
      if (root) {
        const w = root.getBoundingClientRect().width;
        if (w > 0) widthRef.current = w;
        isRtlRef.current = detectRtl(root);
      }
      dragStartProgressRef.current = controller.getProgress();
      dragStartIndexRef.current = clamp(
        Math.round(dragStartProgressRef.current),
        0,
        Math.max(0, slides.length - 1),
      );
    },
    onStart: () => {
      controller.stopAnimation();
      draggingRef.current = true;
      rootRef.current?.classList.add('is-dragging');
    },
    onMove: (state) => {
      const width = widthRef.current || 390;
      const rawProgress =
        dragStartProgressRef.current +
        carouselProgressDelta(state.dx, width, isRtlRef.current);
      const maxIdx = Math.max(0, slides.length - 1);
      controller.setProgress(rubberBand(rawProgress, 0, maxIdx, 0.28), {
        notifyIndex: true,
      });
    },
    onEnd: (state) => {
      draggingRef.current = false;
      rootRef.current?.classList.remove('is-dragging');
      if (!state.started) {
        const p = controller.getProgress();
        const maxIdx = Math.max(0, slides.length - 1);
        const nearest = clamp(Math.round(p), 0, maxIdx);
        if (Math.abs(p - nearest) > 0.002) {
          controller.springTo(nearest, 0);
        }
        return;
      }
      const width = widthRef.current || 390;
      const velSlidesPerMs = carouselProgressDelta(state.vx, width, isRtlRef.current);
      const target = resolveCarouselTarget(
        controller.getProgress(),
        dragStartIndexRef.current,
        slides.length,
        state.cancelled ? 0 : velSlidesPerMs,
      );
      controller.springTo(target, state.cancelled ? 0 : velSlidesPerMs);
    },
  });

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const isRtl = detectRtl(rootRef.current);
    const maxIdx = Math.max(0, slides.length - 1);
    const cur = controller.getActiveIndex();
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      controller.springTo(clamp(cur + (isRtl ? -1 : 1), 0, maxIdx));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      controller.springTo(clamp(cur + (isRtl ? 1 : -1), 0, maxIdx));
    } else if (e.key === 'Home') {
      e.preventDefault();
      controller.springTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      controller.springTo(maxIdx);
    }
  };

  return (
    <div
      ref={rootRef}
      className={`car v3-stage${className ? ` ${className}` : ''}`}
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      tabIndex={0}
      data-active-index={liveIndex}
      onKeyDown={handleKeyDown}
      onPointerDown={drag.onPointerDown}
      onClickCapture={drag.onClickCapture}
    >
      {renderBlendedBackdrop && (
        <div className="v3-stg-layers" aria-hidden="true">
          <div ref={bgLayerARef} className={`stg v3-stg-layer k-${slides[0]?.colorKey ?? 'a'}`} />
          <div
            ref={bgLayerBRef}
            className={`stg v3-stg-layer k-${slides[1]?.colorKey ?? slides[0]?.colorKey ?? 'a'}`}
            style={{ opacity: 0 }}
          />
        </div>
      )}
      {slides.map((slide, i) => (
        <section
          key={slide.key}
          ref={(node) => {
            if (node) {
              cacheMapRef.current.set(slide.key, {
                el: node,
                pic: node.querySelector<HTMLElement>('.pr'),
                tx: node.querySelector<HTMLElement>('.tx'),
                lbt: node.querySelector<HTMLElement>('.lbt'),
              });
            }
          }}
          className={`sl k-${slide.colorKey}`}
          data-index={i}
          data-slide-key={String(slide.key)}
          aria-hidden={liveIndex !== i}
        >
          {slide.render()}
        </section>
      ))}
    </div>
  );
}

export interface ThumbStripItem {
  key: string | number;
  label: string;
  ariaLabel: string;
  image?: ReactNode;
}

export interface ThumbStripProps {
  items: ThumbStripItem[];
  controller: StageController;
  ariaLabel?: string;
  onHold?: (index: number) => void;
  className?: string;
}

export function ThumbStrip({
  items,
  controller,
  ariaLabel,
  onHold,
  className = '',
}: ThumbStripProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // How far the person has scrolled the strip away from the active guest.
  const offsetRef = useRef(0);
  const ownScrollRef = useRef<number | null>(null);
  const shownRef = useRef(-1);
  const pressRef = useRef<{ x: number; y: number; scroll: number; mouse: boolean } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const heldRef = useRef(false);
  const movedRef = useRef(false);
  const [activeIdx, setActiveIdx] = useState(controller.getActiveIndex());

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  /** Scroll position that centres the guest at `p`, or null when the strip fits. */
  const centreFor = useCallback(
    (p: number): number | null => {
      const strip = stripRef.current;
      if (!strip) return null;
      const range = strip.scrollWidth - strip.clientWidth;
      if (range <= 1) return null;
      const i0 = Math.floor(p);
      const b0 = btnRefs.current[i0];
      const b1 = btnRefs.current[Math.min(Math.max(0, items.length - 1), i0 + 1)];
      if (!b0 || !b1) return null;
      const c0 = b0.offsetLeft + b0.offsetWidth / 2;
      const c1 = b1.offsetLeft + b1.offsetWidth / 2;
      const left = lerp(c0, c1, p - i0) - strip.clientWidth / 2;
      return detectRtl(strip) ? clamp(left, -range, 0) : clamp(left, 0, range);
    },
    [items.length],
  );

  const applyFrame = useCallback(
    (progress: number) => {
      const strip = stripRef.current;
      const maxIdx = Math.max(0, items.length - 1);
      const p = clamp(progress, 0, maxIdx);

      for (let i = 0; i < items.length; i += 1) {
        const btn = btnRefs.current[i];
        if (!btn) continue;
        const w = clamp(1 - Math.abs(i - p), 0, 1);
        btn.style.setProperty('--w', w.toFixed(3));
      }

      const centre = strip ? centreFor(p) : null;
      if (strip && centre !== null) {
        if (p !== shownRef.current) {
          offsetRef.current = Math.abs(offsetRef.current) < 1 ? 0 : offsetRef.current * 0.82;
        }
        shownRef.current = p;
        strip.scrollLeft = centre + offsetRef.current;
        ownScrollRef.current = strip.scrollLeft;
      }

      const rounded = clamp(Math.round(p), 0, maxIdx);
      setActiveIdx((prev) => (prev === rounded ? prev : rounded));
    },
    [centreFor, items.length],
  );

  useLayoutEffect(() => {
    if (!stripRef.current) return;
    applyFrame(controller.getProgress());
    return controller.subscribe(applyFrame);
  }, [applyFrame, controller, items.length]);

  useEffect(() => () => clearHold(), []);

  // Touch scrolls the strip natively, so it stays under the finger and glides;
  // a mouse drags it the same way. Only a tap changes the active guest.
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const strip = stripRef.current;
    if (!strip || (e.pointerType === 'mouse' && e.button !== 0)) return;
    controller.stopAnimation();
    heldRef.current = false;
    movedRef.current = false;
    pressRef.current = {
      x: e.clientX,
      y: e.clientY,
      scroll: strip.scrollLeft,
      mouse: e.pointerType === 'mouse',
    };
    if (!onHold) return;
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-thumb-index]');
    const idx = btn ? Number(btn.dataset.thumbIndex) : -1;
    if (idx < 0) return;
    clearHold();
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      heldRef.current = true;
      onHold(idx);
    }, 480);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (!press) return;
    const dx = e.clientX - press.x;
    if (Math.abs(dx) + Math.abs(e.clientY - press.y) <= 6) return;
    clearHold();
    const strip = stripRef.current;
    if (!press.mouse || !strip || heldRef.current) return;
    movedRef.current = true;
    strip.scrollLeft = press.scroll - dx;
  };

  const endPress = () => {
    clearHold();
    pressRef.current = null;
    // A press that stopped a slide halfway lets it settle on the nearest guest.
    const p = controller.getProgress();
    const nearest = clamp(Math.round(p), 0, Math.max(0, items.length - 1));
    if (Math.abs(p - nearest) > 0.002) controller.springTo(nearest, 0);
  };

  const onScroll = () => {
    const strip = stripRef.current;
    if (!strip) return;
    if (ownScrollRef.current !== null && Math.abs(strip.scrollLeft - ownScrollRef.current) < 1) return;
    ownScrollRef.current = null;
    const centre = centreFor(controller.getProgress());
    offsetRef.current = centre === null ? 0 : strip.scrollLeft - centre;
  };

  return (
    <div
      ref={stripRef}
      className={`dots v3-thumbs${className ? ` ${className}` : ''}`}
      role="tablist"
      aria-label={ariaLabel}
      data-hscroll=""
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPress}
      onPointerCancel={endPress}
      onPointerLeave={endPress}
      onScroll={onScroll}
      onClickCapture={(e) => {
        if (!heldRef.current && !movedRef.current) return;
        heldRef.current = false;
        movedRef.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {items.map((item, i) => (
        <button
          key={item.key}
          ref={(node) => {
            btnRefs.current[i] = node;
          }}
          type="button"
          role="tab"
          data-thumb-index={i}
          aria-selected={activeIdx === i}
          aria-label={item.ariaLabel}
          className={activeIdx === i ? 'on' : undefined}
          onClick={() => controller.springTo(i)}
        >
          {item.image}
          <span className="num">{item.label}</span>
        </button>
      ))}
    </div>
  );
}
