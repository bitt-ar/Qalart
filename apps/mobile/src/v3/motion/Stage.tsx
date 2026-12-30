'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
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
  mixHexColor,
  resolveCarouselTarget,
  rubberBand,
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

export interface StageController {
  getProgress: () => number;
  getCount: () => number;
  getActiveIndex: () => number;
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
      setCount: (count: number) => {
        countRef.current = count;
        const maxIdx = Math.max(0, count - 1);
        if (progressRef.current > maxIdx) {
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
  /** Optional surface element whose `--b`, `--k`, and `--fl` blend continuously. */
  surfaceRef?: RefObject<HTMLElement | null>;
  ariaLabel?: string;
  hapticsEnabled?: boolean;
  className?: string;
}

function applyBlendedSurface(
  el: HTMLElement | null,
  slides: StageSlideData[],
  progress: number,
): void {
  if (!el || slides.length === 0) return;
  const maxIdx = slides.length - 1;
  const p = clamp(progress, 0, maxIdx);
  const i0 = Math.floor(p);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = p - i0;
  const c0 = SURFACE_COLORS[slides[i0]!.colorKey];
  const c1 = SURFACE_COLORS[slides[i1]!.colorKey];
  el.style.setProperty('--b', mixHexColor(c0.bg, c1.bg, frac));
  el.style.setProperty('--k', mixHexColor(c0.fg, c1.fg, frac));
  el.style.setProperty('--fl', mixHexColor(c0.fl, c1.fl, frac));
}

export function Stage({
  slides,
  controller: externalController,
  initialIndex = 0,
  onIndexChange,
  surfaceRef,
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
  const slideRefs = useRef<Array<HTMLElement | null>>([]);
  const cacheRefs = useRef<Array<{ pic: HTMLElement | null; tx: HTMLElement | null; lbt: HTMLElement | null } | null>>([]);
  const widthRef = useRef(390);
  const isRtlRef = useRef(false);
  const dragStartProgressRef = useRef(0);
  const dragStartIndexRef = useRef(0);
  const draggingRef = useRef(false);
  const [liveIndex, setLiveIndex] = useState(controller.getActiveIndex());

  const applyFrame = useCallback(
    (progress: number) => {
      const root = rootRef.current;
      const width = widthRef.current || 390;
      const dirSign = isRtlRef.current ? -1 : 1;
      const reduced = prefersReducedMotion();

      if (root) {
        root.dataset.progress = progress.toFixed(4);
      }

      applyBlendedSurface(surfaceRef?.current ?? root, slides, progress);

      for (let i = 0; i < slides.length; i += 1) {
        const slideEl = slideRefs.current[i];
        if (!slideEl) continue;
        const delta = i - progress;
        const absDelta = Math.abs(delta);

        if (absDelta > 1.45 && !draggingRef.current) {
          slideEl.style.visibility = 'hidden';
          slideEl.style.pointerEvents = 'none';
          continue;
        }
        slideEl.style.visibility = absDelta > 1.8 ? 'hidden' : 'visible';
        slideEl.style.pointerEvents = absDelta < 0.45 ? 'auto' : 'none';

        if (reduced && !draggingRef.current) {
          slideEl.style.transform = 'translate3d(0, 0, 0)';
          slideEl.style.opacity = `${clamp(1 - absDelta * 1.4, 0, 1)}`;
          continue;
        }

        const x = delta * width * dirSign;
        slideEl.style.transform = `translate3d(${x}px, 0, 0)`;
        slideEl.style.opacity = '1';

        let cached = cacheRefs.current[i];
        if (!cached) {
          cached = {
            pic: slideEl.querySelector<HTMLElement>('.pr'),
            tx: slideEl.querySelector<HTMLElement>('.tx'),
            lbt: slideEl.querySelector<HTMLElement>('.lbt'),
          };
          cacheRefs.current[i] = cached;
        }

        if (cached.pic) {
          const parallaxX = delta * width * 0.18 * dirSign;
          const scale = lerp(1, 0.88, clamp(absDelta, 0, 1));
          cached.pic.style.transform = `translate3d(${parallaxX}px, 0, 0) scale(${scale})`;
        }

        const fade = clamp(1 - absDelta * 1.35, 0, 1);
        if (cached.tx) cached.tx.style.opacity = `${fade}`;
        if (cached.lbt) cached.lbt.style.opacity = `${fade}`;
      }

      if (!draggingRef.current) {
        const rounded = clamp(Math.round(progress), 0, Math.max(0, slides.length - 1));
        setLiveIndex((prev) => (prev === rounded ? prev : rounded));
      }
    },
    [slides, surfaceRef],
  );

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

  const drag = usePointerDrag({
    axis: 'x',
    slop: 6,
    onPress: () => {
      // Interrupt any running settle immediately so user catches the slide in place
      controller.stopAnimation();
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
      draggingRef.current = true;
      rootRef.current?.classList.add('is-dragging');
    },
    onMove: (state) => {
      const width = widthRef.current || 390;
      const rawProgress =
        dragStartProgressRef.current +
        carouselProgressDelta(state.dx, width, isRtlRef.current);
      const maxIdx = Math.max(0, slides.length - 1);
      const resisted = rubberBand(rawProgress, 0, maxIdx, 0.28);
      controller.setProgress(resisted, { notifyIndex: true });
    },
    onEnd: (state) => {
      draggingRef.current = false;
      rootRef.current?.classList.remove('is-dragging');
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
      {slides.map((slide, i) => (
        <section
          key={slide.key}
          ref={(node) => {
            slideRefs.current[i] = node;
          }}
          className={`sl k-${slide.colorKey}`}
          data-index={i}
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
  const stepWidthRef = useRef(64);
  const isRtlRef = useRef(false);
  const dragStartProgressRef = useRef(0);
  const dragStartIndexRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);
  const heldRef = useRef(false);
  const [activeIdx, setActiveIdx] = useState(controller.getActiveIndex());

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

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
        btn.style.transform = `scale(${lerp(1, 1.12, w).toFixed(3)})`;
      }

      if (strip && strip.scrollWidth > strip.clientWidth + 1) {
        const i0 = Math.floor(p);
        const i1 = Math.min(maxIdx, i0 + 1);
        const b0 = btnRefs.current[i0];
        const b1 = btnRefs.current[i1];
        if (b0 && b1) {
          const c0 = b0.offsetLeft + b0.offsetWidth / 2;
          const c1 = b1.offsetLeft + b1.offsetWidth / 2;
          const center = lerp(c0, c1, p - i0);
          strip.scrollLeft = center - strip.clientWidth / 2;
        }
      }

      const rounded = clamp(Math.round(p), 0, maxIdx);
      setActiveIdx((prev) => (prev === rounded ? prev : rounded));
    },
    [items.length],
  );

  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    isRtlRef.current = detectRtl(strip);
    const first = btnRefs.current[0];
    const second = btnRefs.current[1];
    if (first && second) {
      const dist = Math.abs(second.offsetLeft - first.offsetLeft);
      if (dist > 0) stepWidthRef.current = dist;
    }
    applyFrame(controller.getProgress());
    return controller.subscribe(applyFrame);
  }, [applyFrame, controller, items.length]);

  useEffect(() => () => clearHold(), []);

  const drag = usePointerDrag({
    axis: 'x',
    slop: 6,
    onPress: (e) => {
      controller.stopAnimation();
      const strip = stripRef.current;
      if (strip) isRtlRef.current = detectRtl(strip);
      dragStartProgressRef.current = controller.getProgress();
      dragStartIndexRef.current = clamp(
        Math.round(dragStartProgressRef.current),
        0,
        Math.max(0, items.length - 1),
      );
      heldRef.current = false;
      if (onHold) {
        const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-thumb-index]');
        const idx = btn ? Number(btn.dataset.thumbIndex) : -1;
        if (idx >= 0) {
          clearHold();
          holdTimerRef.current = window.setTimeout(() => {
            holdTimerRef.current = null;
            heldRef.current = true;
            onHold(idx);
          }, 480);
        }
      }
    },
    onStart: () => {
      clearHold();
    },
    onMove: (state) => {
      const step = stepWidthRef.current || 64;
      const rawProgress =
        dragStartProgressRef.current +
        carouselProgressDelta(state.dx, step, isRtlRef.current);
      const maxIdx = Math.max(0, items.length - 1);
      controller.setProgress(rubberBand(rawProgress, 0, maxIdx, 0.28), {
        notifyIndex: true,
      });
    },
    onEnd: (state) => {
      clearHold();
      const step = stepWidthRef.current || 64;
      const velSlidesPerMs = carouselProgressDelta(state.vx, step, isRtlRef.current);
      const target = resolveCarouselTarget(
        controller.getProgress(),
        dragStartIndexRef.current,
        items.length,
        state.cancelled ? 0 : velSlidesPerMs,
      );
      controller.springTo(target, state.cancelled ? 0 : velSlidesPerMs);
    },
  });

  return (
    <div
      ref={stripRef}
      className={`dots v3-thumbs${className ? ` ${className}` : ''}`}
      role="tablist"
      aria-label={ariaLabel}
      data-hscroll=""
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
