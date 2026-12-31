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
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { useBackHandler } from '@/lib/motion';
import {
  SPRING_PIXELS,
  VelocityTracker,
  animateSpring,
  nowMs,
  prefersReducedMotion,
  resolveCarouselTarget,
  rubberBand,
  Sheet,
  type SpringAnimationHandle,
} from '@/v3/motion';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import { Button, Cut, Toggle } from '@/v3/ui';

export interface OnboardingFlowProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  alertsBridge?: QalartAlertsBridge;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleAlarmMode?: (enabled: boolean) => void;
  onComplete: (notificationsEnabled: boolean) => void;
  theme?: ThemePalette;
  isDark?: boolean;
}

interface OnboardingSlide {
  lib: string;
  color: 'a' | 'b' | 'd' | 'e';
  num: string;
  titleKey: Parameters<typeof t>[1];
  bodyKey: Parameters<typeof t>[1];
}

const SLIDES: readonly OnboardingSlide[] = [
  {
    lib: 'cafe0',
    color: 'a',
    num: '042',
    titleKey: 'onboarding.slide1.title',
    bodyKey: 'onboarding.slide1.body',
  },
  {
    lib: 'cafe3',
    color: 'd',
    num: '043',
    titleKey: 'onboarding.slide2.title',
    bodyKey: 'onboarding.slide2.body',
  },
  {
    lib: 'cafe1',
    color: 'b',
    num: '044',
    titleKey: 'onboarding.slide3.title',
    bodyKey: 'onboarding.slide3.body',
  },
  {
    lib: 'cafe4',
    color: 'e',
    num: '045',
    titleKey: 'onboarding.slide4.title',
    bodyKey: 'onboarding.slide4.body',
  },
];

const TOTAL_SLIDES = SLIDES.length;
const LIB_BASE = '/assets/library';
const FALLBACK_WIDTH = 390;

type DragSource = 'pointer' | 'touch' | 'mouse';

export function OnboardingFlow({
  locale,
  notificationsEnabled,
  alertsBridge = capacitorAlertsBridge,
  onToggleNotifications,
  onToggleAlarmMode,
  onComplete,
  theme,
  isDark,
}: OnboardingFlowProps) {
  const rootClass = useV3RootClass({ theme, isDark, surfaceKey: 't' });
  const isRtl = getLocaleDirection(locale) === 'rtl';
  const dirSign = isRtl ? -1 : 1;

  const [index, setIndex] = useState(0);
  const [dragPx, setDragPx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [settlePx, setSettlePx] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);

  const indexRef = useRef(0);
  indexRef.current = index;
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef<number | null>(null);
  const dragSourceRef = useRef<DragSource | null>(null);
  const dragPxRef = useRef(0);
  const widthRef = useRef(FALLBACK_WIDTH);
  const trackerRef = useRef(new VelocityTracker());
  const springRef = useRef<SpringAnimationHandle | null>(null);

  useEffect(
    () => () => {
      springRef.current?.stop();
      springRef.current = null;
    },
    [],
  );

  const measureWidth = useCallback(() => {
    const rectWidth = viewportRef.current?.getBoundingClientRect().width ?? 0;
    if (rectWidth > 0) return rectWidth;
    if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 480) {
      return window.innerWidth;
    }
    return FALLBACK_WIDTH;
  }, []);

  const settleTo = useCallback((residual: number, velocityPerMs: number) => {
    springRef.current?.stop();
    if (prefersReducedMotion() || Math.abs(residual) < 0.5) {
      springRef.current = null;
      setSettlePx(0);
      return;
    }
    setSettlePx(residual);
    springRef.current = animateSpring({
      from: residual,
      to: 0,
      velocityPerMs,
      config: SPRING_PIXELS,
      onUpdate: (value) => setSettlePx(value),
      onComplete: () => {
        springRef.current = null;
        setSettlePx(0);
      },
    });
  }, []);

  const goTo = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(TOTAL_SLIDES - 1, target));
      const current = indexRef.current;
      if (clamped === current) return;
      springRef.current?.stop();
      const width = measureWidth();
      const residual = (clamped - current) * width * dirSign;
      indexRef.current = clamped;
      setIndex(clamped);
      setDragPx(0);
      setDragging(false);
      settleTo(residual, 0);
    },
    [dirSign, measureWidth, settleTo],
  );

  // The phone's back button goes one page back; it leaves the app only from the first page.
  useBackHandler(index > 0, () => goTo(indexRef.current - 1));

  const beginDrag = (source: DragSource, clientX: number) => {
    if (dragSourceRef.current !== null && dragSourceRef.current !== source) return;
    if (!Number.isFinite(clientX)) return;
    springRef.current?.stop();
    springRef.current = null;
    setSettlePx(0);
    widthRef.current = measureWidth();
    dragSourceRef.current = source;
    startXRef.current = clientX;
    dragPxRef.current = 0;
    trackerRef.current.reset(0, nowMs());
    setDragging(true);
    setDragPx(0);
  };

  const updateDrag = (source: DragSource, clientX: number) => {
    if (dragSourceRef.current !== source || startXRef.current === null) return;
    if (!Number.isFinite(clientX)) return;
    const width = widthRef.current || FALLBACK_WIDTH;
    const rawDx = clientX - startXRef.current;
    const progress = -(dirSign * rawDx) / width;
    const elasticIndex = rubberBand(indexRef.current + progress, 0, TOTAL_SLIDES - 1, 0.28);
    const dx = -(elasticIndex - indexRef.current) * width * dirSign;
    dragPxRef.current = dx;
    trackerRef.current.add(dx, nowMs());
    setDragPx(dx);
  };

  const finishDrag = (source?: DragSource) => {
    if (source && dragSourceRef.current !== source) return;
    if (startXRef.current === null) return;
    const oldIndex = indexRef.current;
    const width = widthRef.current || FALLBACK_WIDTH;
    const dx = dragPxRef.current;
    const velocityPx = trackerRef.current.getVelocity(nowMs());
    const progress = oldIndex - (dirSign * dx) / width;
    const target = resolveCarouselTarget(
      progress,
      oldIndex,
      TOTAL_SLIDES,
      -(dirSign * velocityPx) / width,
    );
    const residual = dx + (target - oldIndex) * width * dirSign;

    startXRef.current = null;
    dragSourceRef.current = null;
    dragPxRef.current = 0;
    trackerRef.current.reset();
    setDragging(false);
    setDragPx(0);

    if (target !== oldIndex) {
      indexRef.current = target;
      setIndex(target);
    }
    settleTo(residual, velocityPx);
  };

  const handleToggleNotifications = (next: boolean) => {
    onToggleNotifications(next);
    onToggleAlarmMode?.(next);
    if (next) {
      void alertsBridge.requestNotificationPermission().then((granted) => {
        if (granted) {
          void alertsBridge.initChannels();
        } else {
          onToggleNotifications(false);
          onToggleAlarmMode?.(false);
        }
      });
    }
  };

  const isLastSlide = index === TOTAL_SLIDES - 1;
  const basePct = -index * 100 * dirSign;
  const offsetPx = dragging ? dragPx : settlePx;

  return (
    <div className={rootClass} dir={getLocaleDirection(locale)} style={buildV3FixedRootStyle(45)}>
      <div
        ref={viewportRef}
        className={`vw onb k-${SLIDES[index]!.color}`}
        data-testid="onboarding-viewport"
        data-step={index}
        aria-label={t(locale, 'onboarding.ariaRoot')}
        onPointerDown={(e: ReactPointerEvent<HTMLDivElement>) => beginDrag('pointer', e.clientX)}
        onPointerMove={(e: ReactPointerEvent<HTMLDivElement>) => updateDrag('pointer', e.clientX)}
        onPointerUp={() => finishDrag('pointer')}
        onPointerCancel={() => finishDrag('pointer')}
        onTouchStart={(e: ReactTouchEvent<HTMLDivElement>) => {
          const x = e.touches[0]?.clientX;
          if (typeof x === 'number') beginDrag('touch', x);
        }}
        onTouchMove={(e: ReactTouchEvent<HTMLDivElement>) => {
          const x = e.touches[0]?.clientX;
          if (typeof x === 'number') updateDrag('touch', x);
        }}
        onTouchEnd={() => finishDrag('touch')}
        onTouchCancel={() => finishDrag('touch')}
        onMouseDown={(e: ReactMouseEvent<HTMLDivElement>) => beginDrag('mouse', e.clientX)}
        onMouseMove={(e: ReactMouseEvent<HTMLDivElement>) => updateDrag('mouse', e.clientX)}
        onMouseUp={() => finishDrag('mouse')}
      >
        <div className="ph2r">
          <Button variant="g" icon="help" onClick={() => setHelpOpen(true)}>
            {t(locale, 'common.help')}
          </Button>
          <span />
          {!isLastSlide ? (
            <Button variant="g" onClick={() => onComplete(notificationsEnabled)}>
              {t(locale, 'common.skip')}
            </Button>
          ) : null}
        </div>

        <div
          className="onb-track"
          style={{ transform: `translate3d(calc(${basePct}% + ${offsetPx}px), 0, 0)` }}
        >
          {SLIDES.map((slide, idx) => {
            const isSetup = idx === TOTAL_SLIDES - 1;
            return (
              <div
                key={slide.lib}
                className={`onb-slide k-${slide.color}`}
                aria-hidden={idx !== index}
              >
                <b
                  className="gh num"
                  style={{ backgroundImage: `url(${LIB_BASE}/m_${slide.lib}.webp)` }}
                >
                  {slide.num}
                </b>
                <div className="pr n1">
                  <Cut src={`${LIB_BASE}/c_${slide.lib}.webp`} />
                </div>
                <div className="tx">
                  <h2>{t(locale, slide.titleKey)}</h2>
                  <p>{t(locale, slide.bodyKey)}</p>
                  {isSetup ? (
                    <Toggle
                      label={t(
                        locale,
                        notificationsEnabled ? 'onboarding.notifOn' : 'onboarding.notifOff',
                      )}
                      subtitle={t(locale, 'onboarding.slide4.toggleHint')}
                      checked={notificationsEnabled}
                      onChange={handleToggleNotifications}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div className="onf">
          <div className="dts" role="tablist" aria-label={t(locale, 'onboarding.ariaProgress')}>
            {SLIDES.map((slide, idx) => (
              <button
                key={slide.lib}
                type="button"
                role="tab"
                aria-selected={idx === index}
                aria-label={`${t(locale, 'onboarding.stepLabel')} ${idx + 1}`}
                onClick={() => goTo(idx)}
              />
            ))}
          </div>
          <Button
            variant="p"
            id="tourNextBtn"
            onClick={() => {
              if (isLastSlide) {
                onComplete(notificationsEnabled);
              } else {
                goTo(index + 1);
              }
            }}
          >
            {isLastSlide ? t(locale, 'onboarding.getStarted') : t(locale, 'common.next')}
          </Button>
        </div>
      </div>

      <Sheet
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        ariaLabel={t(locale, 'onboarding.help.title')}
        title={t(locale, 'onboarding.help.title')}
        footer={
          <Button variant="p" onClick={() => setHelpOpen(false)}>
            {t(locale, 'common.done')}
          </Button>
        }
      >
        <p className="lead">{t(locale, 'onboarding.help.body')}</p>
        <p className="lead">{t(locale, 'onboarding.help.noBattery')}</p>
      </Sheet>
    </div>
  );
}
