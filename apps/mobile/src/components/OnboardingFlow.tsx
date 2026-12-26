'use client';

import { getLocaleDirection, t, type LocaleCode } from '@qalart/shared';
import { useRef, useState } from 'react';
import { CloseIcon, HelpIcon } from './Icons';

interface OnboardingFlowProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  onToggleNotifications: (enabled: boolean) => void;
  onComplete: (notificationsEnabled: boolean) => void;
}

const SLIDE_IMAGES = [
  '/assets/onboarding/onboarding_1.png',
  '/assets/onboarding/onboarding_2.png',
  '/assets/onboarding/onboarding_3.png',
  '/assets/onboarding/onboarding_4.png',
] as const;

const TOTAL_SLIDES = 4;
const SWIPE_THRESHOLD_PX = 48;

export function OnboardingFlow({
  locale,
  notificationsEnabled,
  onToggleNotifications,
  onComplete,
}: OnboardingFlowProps) {
  const [index, setIndex] = useState(0);
  const [dragPx, setDragPx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const startXRef = useRef<number | null>(null);
  const dragDeltaRef = useRef(0);
  const dragSourceRef = useRef<'pointer' | 'touch' | 'mouse' | null>(null);
  const isRtl = getLocaleDirection(locale) === 'rtl';

  const slides = [
    {
      title: t(locale, 'onboarding.slide1.title'),
      body: t(locale, 'onboarding.slide1.body'),
      img: SLIDE_IMAGES[0],
    },
    {
      title: t(locale, 'onboarding.slide2.title'),
      body: t(locale, 'onboarding.slide2.body'),
      img: SLIDE_IMAGES[1],
    },
    {
      title: t(locale, 'onboarding.slide3.title'),
      body: t(locale, 'onboarding.slide3.body'),
      img: SLIDE_IMAGES[2],
    },
    {
      title: t(locale, 'onboarding.slide4.title'),
      body: t(locale, 'onboarding.slide4.body'),
      img: SLIDE_IMAGES[3],
    },
  ];

  const beginDrag = (source: 'pointer' | 'touch' | 'mouse', clientX: number) => {
    if (dragSourceRef.current !== null && dragSourceRef.current !== source) return;
    if (!Number.isFinite(clientX)) return;
    dragSourceRef.current = source;
    startXRef.current = clientX;
    dragDeltaRef.current = 0;
    setDragging(true);
    setDragPx(0);
  };

  const updateDrag = (source: 'pointer' | 'touch' | 'mouse', clientX: number) => {
    if (dragSourceRef.current !== source || startXRef.current === null) return;
    if (!Number.isFinite(clientX)) return;
    const delta = clientX - startXRef.current;
    dragDeltaRef.current = delta;
    setDragPx(delta);
  };

  const finishDrag = (source?: 'pointer' | 'touch' | 'mouse') => {
    if (source && dragSourceRef.current !== source) return;
    if (startXRef.current === null) return;
    const effectiveDelta = isRtl ? -dragDeltaRef.current : dragDeltaRef.current;
    if (effectiveDelta <= -SWIPE_THRESHOLD_PX && index < TOTAL_SLIDES - 1) {
      setIndex((prev) => prev + 1);
    } else if (effectiveDelta >= SWIPE_THRESHOLD_PX && index > 0) {
      setIndex((prev) => prev - 1);
    }
    startXRef.current = null;
    dragSourceRef.current = null;
    dragDeltaRef.current = 0;
    setDragging(false);
    setDragPx(0);
  };

  const dirSign = isRtl ? 1 : -1;
  const trackTransform = `translate3d(calc(${dirSign * index * 100}% + ${dragPx}px), 0, 0)`;
  const isLastSlide = index === TOTAL_SLIDES - 1;

  return (
    <section className="onb-wrap" aria-label="Onboarding">
      <header className="onb-top">
        <span className="onb-step-pill num">
          {t(locale, 'onboarding.stepLabel')} {index + 1}/{TOTAL_SLIDES}
        </span>
        <div className="onb-top-actions">
          <button
            type="button"
            className="onb-text-btn"
            aria-label={t(locale, 'common.help')}
            onClick={() => setHelpOpen(true)}
          >
            <HelpIcon size={17} />
            <span>{t(locale, 'common.help')}</span>
          </button>
          <button
            type="button"
            className="onb-text-btn"
            onClick={() => onComplete(notificationsEnabled)}
          >
            {t(locale, 'common.skip')}
          </button>
        </div>
      </header>

      <div
        className="onb-viewport"
        onPointerDown={(e) => beginDrag('pointer', e.clientX)}
        onPointerMove={(e) => updateDrag('pointer', e.clientX)}
        onPointerUp={() => finishDrag('pointer')}
        onPointerCancel={() => finishDrag('pointer')}
        onTouchStart={(e) => {
          const x = e.touches[0]?.clientX;
          if (typeof x === 'number') beginDrag('touch', x);
        }}
        onTouchMove={(e) => {
          const x = e.touches[0]?.clientX;
          if (typeof x === 'number') updateDrag('touch', x);
        }}
        onTouchEnd={() => finishDrag('touch')}
        onTouchCancel={() => finishDrag('touch')}
        onMouseDown={(e) => beginDrag('mouse', e.clientX)}
        onMouseMove={(e) => updateDrag('mouse', e.clientX)}
        onMouseUp={() => finishDrag('mouse')}
        data-testid="onboarding-viewport"
      >
        <div
          className={`onb-track${dragging ? ' is-dragging' : ''}`}
          style={{ transform: trackTransform }}
        >
          {slides.map((slide, idx) => (
            <article
              key={slide.img}
              className="onb-slide"
              aria-hidden={idx !== index}
            >
              <div className="onb-art-wrap">
                <img
                  src={slide.img}
                  alt={slide.title}
                  className="onb-art-img"
                  draggable={false}
                />
              </div>
              <h1 className="onb-title">{slide.title}</h1>
              <p className="onb-body">{slide.body}</p>

              {idx === 3 && (
                <div className="onb-perm-pill">
                  <div>
                    <div className="onb-perm-title">
                      {t(locale, 'onboarding.slide4.toggleTitle')}
                    </div>
                    <div className="onb-perm-hint">
                      {t(locale, 'onboarding.slide4.toggleHint')}
                    </div>
                  </div>
                  <label className="q-switch">
                    <input
                      type="checkbox"
                      checked={notificationsEnabled}
                      aria-label={t(locale, 'onboarding.slide4.toggleTitle')}
                      onChange={(e) => onToggleNotifications(e.target.checked)}
                    />
                    <span className="q-switch-track" />
                  </label>
                </div>
              )}
            </article>
          ))}
        </div>
      </div>

      <footer className="onb-footer">
        <div className="onb-dots" role="tablist" aria-label="Onboarding slides">
          {slides.map((slide, idx) => (
            <button
              key={slide.img}
              type="button"
              role="tab"
              aria-selected={idx === index}
              aria-label={`${idx + 1}: ${slide.title}`}
              className={`onb-dot${idx === index ? ' active' : ''}`}
              onClick={() => setIndex(idx)}
            />
          ))}
        </div>

        <button
          type="button"
          className="q-btn q-btn-forest q-btn-block"
          onClick={() => {
            if (isLastSlide) {
              onComplete(notificationsEnabled);
            } else {
              setIndex((prev) => Math.min(TOTAL_SLIDES - 1, prev + 1));
            }
          }}
        >
          {isLastSlide
            ? t(
                locale,
                notificationsEnabled
                  ? 'onboarding.slide4.continueBtn'
                  : 'onboarding.slide4.allowBtn',
              )
            : index === 0
              ? t(locale, 'onboarding.getStarted')
              : t(locale, 'common.next')}
        </button>
      </footer>

      {helpOpen && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'onboarding.help.title')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setHelpOpen(false);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'onboarding.help.title')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setHelpOpen(false)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <p className="onb-body" style={{ maxWidth: 'none', marginBottom: 10 }}>
              {t(locale, 'onboarding.help.body')}
            </p>
            <p className="onb-body" style={{ maxWidth: 'none', marginBottom: 16 }}>
              {t(locale, 'onboarding.help.noBattery')}
            </p>
            <button
              type="button"
              className="q-btn q-btn-forest q-btn-block"
              onClick={() => setHelpOpen(false)}
            >
              {t(locale, 'common.ok')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
