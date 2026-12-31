'use client';

import {
  getLocaleDirection,
  t,
  type LocaleCode,
  type ThemePalette,
} from '@qalart/shared';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { registerBackHandler } from '@/lib/motion';
import {
  SPRING_PIXELS,
  VelocityTracker,
  animateSpring,
  clamp,
  nowMs,
  prefersReducedMotion,
  resolveAxisLock,
  rubberBand,
  shouldCommit,
  useLeave,
  useReducedMotion,
  type SpringAnimationHandle,
} from '@/v3/motion';
import { useV3SlidePage } from '@/v3/screens/store/useV3SlidePage';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import { Icon, Page, Row, type IconName } from '@/v3/ui';

export type TourPart = 'guest' | 'operator';

type TranslationKey = Parameters<typeof t>[1];

export interface TourStepDef {
  id: string;
  target: string;
  icon: IconName;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  tab?: 'home' | 'join' | 'store' | 'account';
}

export const GUEST_TOUR_STEPS: readonly TourStepDef[] = [
  {
    id: 'g1',
    target: 'scan-qr-btn',
    icon: 'scan',
    titleKey: 'tour.g1.title',
    bodyKey: 'tour.g1.body',
    tab: 'join',
  },
  {
    id: 'g2',
    target: 'guest-join-area',
    icon: 'ticket',
    titleKey: 'tour.g2.title',
    bodyKey: 'tour.g2.body',
    tab: 'join',
  },
  {
    id: 'g3',
    target: 'guest-join-area',
    icon: 'store',
    titleKey: 'tour.g3.title',
    bodyKey: 'tour.g3.body',
    tab: 'join',
  },
  {
    id: 'g4',
    target: 'drawer-btn',
    icon: 'bell',
    titleKey: 'tour.g4.title',
    bodyKey: 'tour.g4.body',
    tab: 'join',
  },
  {
    id: 'g5',
    target: 'drawer-btn',
    icon: 'box',
    titleKey: 'tour.g5.title',
    bodyKey: 'tour.g5.body',
    tab: 'join',
  },
];

export const OPERATOR_TOUR_STEPS: readonly TourStepDef[] = [
  {
    id: 'o1',
    target: 'store-switcher',
    icon: 'store',
    titleKey: 'tour.o1.title',
    bodyKey: 'tour.o1.body',
    tab: 'home',
  },
  {
    id: 'o2',
    target: 'home-qr-btn',
    icon: 'qr',
    titleKey: 'tour.o2.title',
    bodyKey: 'tour.o2.body',
    tab: 'home',
  },
  {
    id: 'o3',
    target: 'fab-add',
    icon: 'plus',
    titleKey: 'tour.o3.title',
    bodyKey: 'tour.o3.body',
    tab: 'home',
  },
  {
    id: 'o4',
    target: 'operator-stage',
    icon: 'ticket',
    titleKey: 'tour.o4.title',
    bodyKey: 'tour.o4.body',
    tab: 'home',
  },
  {
    id: 'o5',
    target: 'drawer-btn',
    icon: 'users',
    titleKey: 'tour.o5.title',
    bodyKey: 'tour.o5.body',
    tab: 'home',
  },
  {
    id: 'o6',
    target: 'nav-store',
    icon: 'store',
    titleKey: 'tour.o6.title',
    bodyKey: 'tour.o6.body',
    tab: 'store',
  },
  {
    id: 'o7',
    target: 'nav-reports',
    icon: 'chart',
    titleKey: 'tour.o7.title',
    bodyKey: 'tour.o7.body',
    tab: 'account',
  },
  {
    id: 'o8',
    target: 'drawer-btn',
    icon: 'check',
    titleKey: 'tour.o8.title',
    bodyKey: 'tour.o8.body',
    tab: 'home',
  },
];

export interface SpotlightTourLauncherProps {
  locale: LocaleCode;
  role: 'operator' | 'guest';
  onStartPart: (part: TourPart) => void;
  onClose: () => void;
  onReplayOnboarding?: () => void;
  theme?: ThemePalette;
  isDark?: boolean;
}

export function SpotlightTourLauncher({
  locale,
  role,
  onStartPart,
  onClose,
  onReplayOnboarding,
  theme,
  isDark,
}: SpotlightTourLauncherProps) {
  const rootClass = useV3RootClass({ theme, isDark, surfaceKey: 't', extra: 'v3-tlr' });
  const slide = useV3SlidePage({ onClose, systemBack: true });
  const handleClose = slide.dismiss;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page`}
      dir={getLocaleDirection(locale)}
      style={buildV3FixedRootStyle(55)}
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'tour.launcherTitle')}
      data-testid="spotlight-tour-launcher"
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
      <Page
        title={t(locale, 'tour.launcherTitle')}
        subtitle={t(locale, 'tour.launcherSub')}
        onBack={handleClose}
        backLabel={t(locale, 'common.back')}
      >
        <button
          type="button"
          className="tmc k-f"
          data-testid="tour-start-guest"
          onClick={() => onStartPart('guest')}
        >
          <Icon name="ticket" />
          <h2>{t(locale, 'tour.part1Title')}</h2>
          <small>{t(locale, 'tour.part1Badge')}</small>
          <p>{t(locale, 'tour.part1Body')}</p>
        </button>
        {role === 'operator' ? (
          <button
            type="button"
            className="tmc k-e"
            data-testid="tour-start-operator"
            onClick={() => onStartPart('operator')}
          >
            <Icon name="store" />
            <h2>{t(locale, 'tour.part2Title')}</h2>
            <small>{t(locale, 'tour.part2Badge')}</small>
            <p>{t(locale, 'tour.part2Body')}</p>
          </button>
        ) : null}
        <div className="rws">
          <Row
            icon="play"
            title={t(locale, 'settings.replayOnboarding')}
            onClick={() => onReplayOnboarding?.()}
          />
        </div>
      </Page>
    </div>
  );
}

export interface SpotlightTourProps {
  part: TourPart;
  locale: LocaleCode;
  role: 'operator' | 'guest';
  onPrepareStep: (step: TourStepDef) => void;
  onSwitchPart: (part: TourPart) => void;
  onRequestSignIn?: () => void;
  onClose: () => void;
  theme?: ThemePalette;
  isDark?: boolean;
}

interface SpotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TargetSpec {
  selectors?: readonly string[];
  pad: number;
  minH?: number;
  offsetY?: number;
  virtual?: SpotRect;
  operatorOnlyVirtual?: boolean;
}

const FALLBACK_RECT: SpotRect = { x: 150, y: 300, w: 90, h: 90 };
const FALLBACK_WIDTH = 390;
const FALLBACK_HEIGHT = 844;

const STEP_TARGETS: Record<string, TargetSpec> = {
  g1: { selectors: ['.v3 .nb.gn .add', '.v3 .nb .add', '[data-tour="fab-add"]'], pad: 7 },
  g2: {
    selectors: ['#screen-guest-home .pss', '.pss', '.guest-home .aui-stagger', '.guest-home .ticket-card', '[data-tour="guest-join-area"]'],
    pad: 7,
  },
  g3: {
    selectors: ['#screen-guest-home .pss', '.pss', '.guest-home .aui-stagger', '.guest-home .ticket-card', '[data-tour="guest-join-area"]'],
    pad: 7,
  },
  g4: { selectors: ['.top-bar [data-tour="drawer-btn"]', '[data-tour="drawer-btn"]'], pad: 7 },
  g5: { selectors: ['.top-bar [data-tour="drawer-btn"]', '[data-tour="drawer-btn"]'], pad: 7 },
  o1: { selectors: ['.v3 .st0 .hd .tt', '.v3 .hd .tt'], pad: 7 },
  o2: { selectors: ['.v3 .hd [data-tour="home-qr-btn"]', '[data-tour="home-qr-btn"]', '.v3 .st0 .hd'], pad: 7 },
  o3: { selectors: ['[data-tour="fab-add"]', '.v3 .nb .add'], pad: 7 },
  o4: { selectors: ['.v3 .tx .cta', '.v3 .tx .cta .bt', '.v3 .sl .cta', '.v3 .st0 .tx'], pad: 7 },
  o5: { selectors: ['.v3 .hd [data-tour="drawer-btn"]', '[data-tour="drawer-btn"]'], pad: 7 },
  o6: { selectors: ['.v3 .stv .chs', '.v3 .chs', '.v3 .stv .emp'], pad: 7, offsetY: 4 },
  o7: {
    pad: 7,
    virtual: { x: 14, y: 319.8, w: 362, h: 458.4 },
    operatorOnlyVirtual: true,
  },
  o8: { selectors: ['.v3 .nb:not(.gn)', '.v3 .nb'], pad: 7 },
};

const DEFAULT_TARGET: TargetSpec = { pad: 7 };

type DragSource = 'pointer' | 'touch' | 'mouse';

function sameRect(a: SpotRect, b: SpotRect): boolean {
  return (
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.w - b.w) < 0.5 &&
    Math.abs(a.h - b.h) < 0.5
  );
}

function lerpRect(a: SpotRect, b: SpotRect, tValue: number): SpotRect {
  return {
    x: a.x + (b.x - a.x) * tValue,
    y: a.y + (b.y - a.y) * tValue,
    w: a.w + (b.w - a.w) * tValue,
    h: a.h + (b.h - a.h) * tValue,
  };
}

export function SpotlightTour({
  part,
  locale,
  role,
  onPrepareStep,
  onSwitchPart,
  onRequestSignIn,
  onClose,
  theme,
  isDark,
}: SpotlightTourProps) {
  const rootClass = useV3RootClass({ theme, isDark, extra: 'v3-tour' });
  const fadeRef = useLeave<HTMLDivElement>('fade', true);
  const isRtl = getLocaleDirection(locale) === 'rtl';
  const dirSign = isRtl ? -1 : 1;
  const reducedMotion = useReducedMotion();

  const steps = part === 'guest' ? GUEST_TOUR_STEPS : OPERATOR_TOUR_STEPS;
  const [stepIdx, setStepIdx] = useState(0);
  const safeStepIdx = stepIdx >= 0 && stepIdx < steps.length ? stepIdx : 0;
  const current = steps[safeStepIdx] ?? steps[0]!;
  const isFirst = safeStepIdx === 0;
  const isLast = safeStepIdx === steps.length - 1;

  useEffect(() => {
    setStepIdx(0);
  }, [part]);

  useEffect(() => {
    onPrepareStep(current);
  }, [current, onPrepareStep]);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rectRef = useRef<SpotRect | null>(null);
  const displayRef = useRef<SpotRect | null>(null);
  const morphSpringRef = useRef<SpringAnimationHandle | null>(null);
  const dragSpringRef = useRef<SpringAnimationHandle | null>(null);
  const widthRef = useRef(FALLBACK_WIDTH);
  const heightRef = useRef(FALLBACK_HEIGHT);

  const [rect, setRect] = useState<SpotRect | null>(null);
  const [displayRect, setDisplayRect] = useState<SpotRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth || FALLBACK_WIDTH : FALLBACK_WIDTH,
    h: typeof window !== 'undefined' ? window.innerHeight || FALLBACK_HEIGHT : FALLBACK_HEIGHT,
  });
  const [cardH, setCardH] = useState(0);

  const [dragX, setDragX] = useState(0);
  const dragXRef = useRef(0);
  const baseXRef = useRef(0);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const rawDxRef = useRef(0);
  const axisRef = useRef<'x' | 'y' | null>(null);
  const dragSourceRef = useRef<DragSource | null>(null);
  const trackerRef = useRef(new VelocityTracker());
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);

  const stepRef = useRef({ isFirst, isLast });
  stepRef.current = { isFirst, isLast };

  const resolveRect = useCallback((): { next: SpotRect; hostW: number; hostH: number; hasLayout: boolean } => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return { next: FALLBACK_RECT, hostW: FALLBACK_WIDTH, hostH: FALLBACK_HEIGHT, hasLayout: false };
    }
    const hostEl = hostRef.current;
    const hostR = hostEl ? hostEl.getBoundingClientRect() : null;
    const hasLayout = !!hostR && hostR.width > 0 && hostR.height > 0;
    const hostW = hasLayout
      ? hostR!.width
      : window.innerWidth > 0
        ? window.innerWidth
        : FALLBACK_WIDTH;
    const hostH = hasLayout
      ? hostR!.height
      : window.innerHeight > 0
        ? window.innerHeight
        : FALLBACK_HEIGHT;
    if (!hasLayout || !hostR) {
      return { next: FALLBACK_RECT, hostW, hostH, hasLayout: false };
    }

    const spec = STEP_TARGETS[current.id] ?? DEFAULT_TARGET;
    if (spec.virtual && (!spec.operatorOnlyVirtual || role === 'operator')) {
      const sx = hostW / 390;
      const sy = hostH / 844;
      const next: SpotRect = {
        x: spec.virtual.x * sx - spec.pad,
        y: spec.virtual.y * sy - spec.pad,
        w: spec.virtual.w * sx + spec.pad * 2,
        h: Math.min(spec.virtual.h * sy + spec.pad * 2, 330),
      };
      return { next, hostW, hostH, hasLayout: true };
    }

    let target: Element | null = null;
    if (spec.selectors) {
      for (const selector of spec.selectors) {
        for (const candidate of Array.from(document.querySelectorAll(selector))) {
          if (hostEl && hostEl.contains(candidate)) continue;
          const r = candidate.getBoundingClientRect();
          if (r.width >= 4 && r.height >= 4) {
            target = candidate;
            break;
          }
        }
        if (target) break;
      }
    }
    // Nothing to point at on this screen: the card explains it, no false highlight.
    if (!target) return { next: { x: -40, y: hostH * 0.3, w: 0, h: 0 }, hostW, hostH, hasLayout: true };
    const r = target.getBoundingClientRect();
    const pad = spec.pad;
    const x = r.left - hostR.left - pad;
    const y = r.top - hostR.top - pad + (spec.offsetY ?? 0);
    const w = r.width + pad * 2;
    let h = Math.min(r.height + pad * 2, 330);
    if (spec.minH !== undefined) h = Math.max(h, spec.minH);
    return { next: { x, y, w, h }, hostW, hostH, hasLayout: true };
  }, [current.id, role]);

  const measure = useCallback(() => {
    const { next, hostW, hostH, hasLayout } = resolveRect();
    widthRef.current = hostW;
    heightRef.current = hostH;
    setViewport((prev) =>
      Math.abs(prev.w - hostW) > 0.5 || Math.abs(prev.h - hostH) > 0.5 ? { w: hostW, h: hostH } : prev,
    );

    const prev = rectRef.current;
    if (!prev) {
      rectRef.current = next;
      displayRef.current = next;
      setRect(next);
      setDisplayRect(next);
      return;
    }
    if (sameRect(prev, next)) return;

    rectRef.current = next;
    setRect(next);
    morphSpringRef.current?.stop();
    morphSpringRef.current = null;

    if (
      !hasLayout ||
      reducedMotion ||
      prefersReducedMotion() ||
      typeof requestAnimationFrame === 'undefined'
    ) {
      displayRef.current = next;
      setDisplayRect(next);
      return;
    }

    const from = displayRef.current ?? prev;
    morphSpringRef.current = animateSpring({
      from: 0,
      to: 1,
      config: { ...SPRING_PIXELS, precision: 0.001 },
      onUpdate: (progress) => {
        const currentRect = lerpRect(from, next, progress);
        displayRef.current = currentRect;
        setDisplayRect(currentRect);
      },
      onComplete: () => {
        morphSpringRef.current = null;
        displayRef.current = next;
        setDisplayRect(next);
      },
    });
  }, [resolveRect, reducedMotion]);

  useLayoutEffect(() => {
    measure();
    if (typeof window === 'undefined') return undefined;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : 0;
    const timers = [180, 380, 800].map((ms) => window.setTimeout(measure, ms));
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && hostRef.current) {
      observer = new ResizeObserver(() => measure());
      observer.observe(hostRef.current);
    }
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      for (const timer of timers) window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      observer?.disconnect();
    };
  }, [measure]);

  useLayoutEffect(() => {
    const measureCard = () => {
      const h = cardRef.current?.getBoundingClientRect().height ?? 0;
      if (h > 0) setCardH((prev) => (Math.abs(prev - h) > 0.5 ? h : prev));
    };
    measureCard();
    if (typeof window === 'undefined') return undefined;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measureCard) : 0;
    const timers = [180, 380].map((ms) => window.setTimeout(measureCard, ms));
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && cardRef.current) {
      observer = new ResizeObserver(measureCard);
      observer.observe(cardRef.current);
    }
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      for (const timer of timers) window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [safeStepIdx, locale, part]);

  useEffect(
    () => () => {
      morphSpringRef.current?.stop();
      dragSpringRef.current?.stop();
      morphSpringRef.current = null;
      dragSpringRef.current = null;
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        if (!isLast) setStepIdx((i) => Math.min(steps.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        if (!isFirst) setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFirst, isLast, onClose, steps.length]);

  useEffect(() => registerBackHandler(() => {
    onClose();
    return true;
  }), [onClose]);

  const markSuppressClick = useCallback(() => {
    suppressClickRef.current = true;
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, 350);
  }, []);

  const settleDrag = useCallback((residual: number, velocityPerMs: number) => {
    dragSpringRef.current?.stop();
    if (reducedMotion || prefersReducedMotion() || Math.abs(residual) < 0.5) {
      dragSpringRef.current = null;
      dragXRef.current = 0;
      setDragX(0);
      return;
    }
    dragSpringRef.current = animateSpring({
      from: residual,
      to: 0,
      velocityPerMs,
      config: SPRING_PIXELS,
      onUpdate: (value) => {
        dragXRef.current = value;
        setDragX(value);
      },
      onComplete: () => {
        dragSpringRef.current = null;
        dragXRef.current = 0;
        setDragX(0);
      },
    });
  }, [reducedMotion]);

  const beginDrag = (
    source: DragSource,
    clientX: number,
    clientY: number,
    target: EventTarget | null,
  ) => {
    if (dragSourceRef.current !== null && dragSourceRef.current !== source) return;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    const targetEl = target instanceof Element ? target : null;
    if (targetEl?.closest('button')) return;
    dragSpringRef.current?.stop();
    dragSpringRef.current = null;
    dragSourceRef.current = source;
    startXRef.current = clientX;
    startYRef.current = clientY;
    baseXRef.current = dragXRef.current;
    rawDxRef.current = 0;
    axisRef.current = null;
    trackerRef.current.reset(0, nowMs());
  };

  const updateDrag = (source: DragSource, clientX: number, clientY: number) => {
    if (dragSourceRef.current !== source || startXRef.current === null || startYRef.current === null) return;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    const rawDx = clientX - startXRef.current;
    const rawDy = clientY - startYRef.current;
    if (axisRef.current === null) {
      const lock = resolveAxisLock(rawDx, rawDy);
      if (lock === null) return;
      axisRef.current = lock;
      if (lock === 'y') return;
    }
    if (axisRef.current !== 'x') return;

    const forwardDelta = -(dirSign * rawDx);
    const { isFirst: first, isLast: last } = stepRef.current;
    const blocked = (last && forwardDelta > 0) || (first && forwardDelta < 0);
    const screenDx = blocked ? rubberBand(rawDx, 0, 0, 0.28) : rawDx;
    const dx = baseXRef.current + screenDx;
    rawDxRef.current = rawDx;
    dragXRef.current = dx;
    trackerRef.current.add(rawDx, nowMs());
    setDragX(dx);
  };

  const finishDrag = (source?: DragSource) => {
    if (source && dragSourceRef.current !== source) return;
    if (startXRef.current === null) return;
    const activeSource = dragSourceRef.current;
    const axis = axisRef.current;
    const rawDx = rawDxRef.current;
    const rawVelocity = trackerRef.current.getVelocity(nowMs());
    const dx = dragXRef.current;
    const width = widthRef.current || FALLBACK_WIDTH;
    const { isFirst: first, isLast: last } = stepRef.current;

    startXRef.current = null;
    startYRef.current = null;
    dragSourceRef.current = null;
    axisRef.current = null;
    rawDxRef.current = 0;
    baseXRef.current = 0;
    trackerRef.current.reset();

    if (activeSource && axis === 'x') {
      const forwardDelta = -(dirSign * rawDx);
      const forwardVelocity = -(dirSign * rawVelocity);
      if (!last && shouldCommit(forwardDelta, width, forwardVelocity)) {
        markSuppressClick();
        dragSpringRef.current?.stop();
        dragSpringRef.current = null;
        dragXRef.current = 0;
        setDragX(0);
        setStepIdx((i) => Math.min(steps.length - 1, i + 1));
        return;
      }
      if (!first && shouldCommit(-forwardDelta, width, -forwardVelocity)) {
        markSuppressClick();
        dragSpringRef.current?.stop();
        dragSpringRef.current = null;
        dragXRef.current = 0;
        setDragX(0);
        setStepIdx((i) => Math.max(0, i - 1));
        return;
      }
      if (Math.abs(dx) > 0.5) markSuppressClick();
      settleDrag(dx, rawVelocity);
      return;
    }
    if (Math.abs(dx) > 0.5) settleDrag(dx, rawVelocity);
  };

  const handleScrimClick = () => {
    if (suppressClickRef.current) return;
    onClose();
  };

  const handleCardClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (suppressClickRef.current) {
      e.preventDefault();
    }
  };

  const shownRect = displayRect ?? rect ?? FALLBACK_RECT;

  const cardStyle = useMemo<CSSProperties>(() => {
    const r = rect ?? FALLBACK_RECT;
    const hostH = viewport.h;
    const up = r.y > 430 * (hostH / 844);
    const style: CSSProperties = {};
    if (dragX !== 0) style.transform = `translate3d(${dragX}px,0,0)`;
    if (up) {
      if (cardH > 0) {
        const maxTop = Math.max(1, hostH - cardH - 1);
        style.top = clamp(r.y - 16 - cardH, 1, maxTop);
      } else {
        style.bottom = hostH - r.y + 16;
      }
    } else if (cardH > 0) {
      const maxTop = Math.max(1, hostH - cardH - 1);
      style.top = clamp(r.y + r.h + 16, 1, maxTop);
    } else {
      style.top = r.y + r.h + 16;
    }
    return style;
  }, [rect, viewport.h, cardH, dragX]);

  const goNext = () => {
    if (suppressClickRef.current) return;
    if (isLast) onClose();
    else setStepIdx((i) => Math.min(steps.length - 1, i + 1));
  };

  const goPrev = () => {
    if (suppressClickRef.current) return;
    if (!isFirst) setStepIdx((i) => Math.max(0, i - 1));
  };

  return (
    <div
      ref={fadeRef}
      className={rootClass}
      dir={getLocaleDirection(locale)}
      style={buildV3FixedRootStyle(60)}
    >
      <div
        ref={hostRef}
        className="spt"
        role="dialog"
        aria-modal="true"
        aria-label={t(locale, current.titleKey)}
        data-testid="spotlight-tour-overlay"
      data-dims-page=""
        data-tour-part={part}
        data-tour-step={safeStepIdx}
        onClick={handleScrimClick}
      >
        <i
          style={{
            left: shownRect.x,
            top: shownRect.y,
            width: shownRect.w,
            height: shownRect.h,
          }}
        />
        <div
          ref={cardRef}
          className="spc"
          style={cardStyle}
          onClick={handleCardClick}
          onPointerDown={(e: ReactPointerEvent<HTMLDivElement>) =>
            beginDrag('pointer', e.clientX, e.clientY, e.target)
          }
          onPointerMove={(e: ReactPointerEvent<HTMLDivElement>) =>
            updateDrag('pointer', e.clientX, e.clientY)
          }
          onPointerUp={() => finishDrag('pointer')}
          onPointerCancel={() => finishDrag('pointer')}
          onTouchStart={(e: ReactTouchEvent<HTMLDivElement>) => {
            const touch = e.touches[0];
            if (touch) beginDrag('touch', touch.clientX, touch.clientY, e.target);
          }}
          onTouchMove={(e: ReactTouchEvent<HTMLDivElement>) => {
            const touch = e.touches[0];
            if (touch) updateDrag('touch', touch.clientX, touch.clientY);
          }}
          onTouchEnd={() => finishDrag('touch')}
          onTouchCancel={() => finishDrag('touch')}
          onMouseDown={(e: ReactMouseEvent<HTMLDivElement>) =>
            beginDrag('mouse', e.clientX, e.clientY, e.target)
          }
          onMouseMove={(e: ReactMouseEvent<HTMLDivElement>) =>
            updateDrag('mouse', e.clientX, e.clientY)
          }
          onMouseUp={() => finishDrag('mouse')}
        >
          <small className="num">
            {safeStepIdx + 1}/{steps.length}
          </small>
          <h2>{t(locale, current.titleKey)}</h2>
          <p>{t(locale, current.bodyKey)}</p>
          <div>
            {!isLast && (
              <button type="button" data-testid="tour-skip-btn" onClick={onClose}>
                {t(locale, 'tour.skip')}
              </button>
            )}
            <span />
            {!isFirst && (
              <button type="button" data-testid="tour-prev-btn" onClick={goPrev}>
                {t(locale, 'tour.prev')}
              </button>
            )}
            {isLast && part === 'guest' && role === 'operator' ? (
              <button
                type="button"
                className="y"
                data-testid="tour-continue-part2-btn"
                onClick={() => {
                  if (suppressClickRef.current) return;
                  onSwitchPart('operator');
                }}
              >
                {t(locale, 'tour.continuePart2')}
              </button>
            ) : isLast && part === 'operator' && role === 'guest' && onRequestSignIn ? (
              <button
                type="button"
                className="y"
                data-testid="tour-signin-cta-btn"
                onClick={() => {
                  if (suppressClickRef.current) return;
                  onClose();
                  onRequestSignIn();
                }}
              >
                {t(locale, 'tour.signInCta')}
              </button>
            ) : (
              <button
                type="button"
                className="y"
                data-testid="tour-next-btn"
                onClick={goNext}
              >
                {isLast ? t(locale, 'tour.done') : t(locale, 'tour.next')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
