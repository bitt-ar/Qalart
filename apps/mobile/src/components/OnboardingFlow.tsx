'use client';

import { getLocaleDirection, t, type LocaleCode } from '@qalart/shared';
import { useRef, useState } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { QIcon } from './QalartArt';

interface OnboardingFlowProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  alertsBridge?: QalartAlertsBridge;
  onToggleNotifications: (enabled: boolean) => void;
  onComplete: (notificationsEnabled: boolean) => void;
}

const SLIDE_IMAGES = [
  '/assets/onboarding/onboarding_1.png',
  '/assets/onboarding/onboarding_2.png',
  '/assets/onboarding/onboarding_3.png',
  '/assets/onboarding/onboarding_4.png',
] as const;

const NOTIF_ON_LABEL: Record<LocaleCode, string> = {
  en: 'Notifications on',
  ar: 'التنبيهات مفعّلة',
  fr: 'Notifications activées',
  es: 'Notificaciones activas',
  de: 'Benachrichtigungen an',
  tr: 'Bildirimler açık',
};

const NOTIF_OFF_LABEL: Record<LocaleCode, string> = {
  en: 'Enable notifications',
  ar: 'تفعيل التنبيهات',
  fr: 'Activer les notifications',
  es: 'Activar notificaciones',
  de: 'Benachrichtigungen aktivieren',
  tr: 'Bildirimleri aç',
};

const TOTAL_SLIDES = 4;
const SWIPE_THRESHOLD_PX = 48;

export function OnboardingFlow({
  locale,
  notificationsEnabled,
  alertsBridge = capacitorAlertsBridge,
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

  const offsetPct = -(index * (100 / TOTAL_SLIDES));
  const trackTransform = dragging
    ? `translate3d(calc(${offsetPct}% + ${dragPx}px), 0, 0)`
    : `translate3d(${offsetPct}%, 0, 0)`;
  const isLastSlide = index === TOTAL_SLIDES - 1;

  return (
    <div className="screen guest-tour" id="screen-tour" aria-label="Onboarding">
      <div className="guest-top-links">
        <button
          type="button"
          className="link-btn"
          aria-label={t(locale, 'common.help')}
          onClick={() => setHelpOpen(true)}
        >
          <QIcon name="help" size={16} />
          <span>{t(locale, 'common.help')}</span>
        </button>
        <button
          type="button"
          className="link-btn"
          onClick={() => onComplete(notificationsEnabled)}
        >
          {t(locale, 'common.skip')}
        </button>
      </div>

      <div
        className={`guest-tour-viewport${dragging ? ' is-dragging' : ''}`}
        id="tourViewport"
        data-step={index}
        data-testid="onboarding-viewport"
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
      >
        <div
          className="guest-tour-track"
          id="tourTrack"
          style={{ transform: trackTransform }}
        >
          {slides.map((slide, idx) => {
            const isSetup = idx === TOTAL_SLIDES - 1;
            return (
              <div
                key={slide.img}
                className={`guest-tour-slide${idx === index ? ' is-active' : ''}`}
                data-tour-slide={idx}
                aria-hidden={idx !== index}
              >
                <div className={`guest-tour-stage${isSetup ? ' guest-setup-stage' : ''}`}>
                  <div className="guest-tour-imgwrap">
                    <img
                      src={slide.img}
                      alt={slide.title}
                      className="guest-tour-img"
                      draggable={false}
                    />
                  </div>
                </div>
                <div className="guest-tour-copy">
                  <h1 className="guest-tour-title">{slide.title}</h1>
                  <p className="guest-tour-text">{slide.body}</p>
                </div>
                {isSetup && (
                  <div className="guest-setup-act">
                    <button
                      type="button"
                      id="tourNotifBtn"
                      className={`guest-setup-pill aui-ripple${notificationsEnabled ? ' on' : ''}`}
                      aria-pressed={notificationsEnabled}
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = !notificationsEnabled;
                        onToggleNotifications(next);
                        if (next) {
                          void alertsBridge.requestNotificationPermission().then((granted) => {
                            if (!granted) {
                              onToggleNotifications(false);
                            }
                          });
                        }
                      }}
                    >
                      <QIcon name={notificationsEnabled ? 'check' : 'bell'} size={16} />
                      <span>
                        {notificationsEnabled
                          ? NOTIF_ON_LABEL[locale]
                          : NOTIF_OFF_LABEL[locale]}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="guest-tour-foot">
        <div className="tour-dots" role="tablist" aria-label="Onboarding progress">
          {slides.map((slide, idx) => (
            <button
              key={slide.img}
              type="button"
              role="tab"
              aria-selected={idx === index}
              aria-label={`Step ${idx + 1}: ${slide.title}`}
              className={`tour-dot${idx < index ? ' done' : ''}${idx === index ? ' on' : ''}`}
              onClick={() => setIndex(idx)}
            />
          ))}
        </div>

        <button
          type="button"
          id="tourNextBtn"
          className="btn forest q-solid-forest guest-tour-next aui-ripple"
          onClick={() => {
            if (isLastSlide) {
              onComplete(notificationsEnabled);
            } else {
              setIndex((prev) => Math.min(TOTAL_SLIDES - 1, prev + 1));
            }
          }}
        >
          {isLastSlide ? t(locale, 'onboarding.getStarted') : t(locale, 'common.next')}
        </button>
      </div>

      {helpOpen && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'onboarding.help.title')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setHelpOpen(false);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'onboarding.help.title')}</h2>
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.close')}
                onClick={() => setHelpOpen(false)}
              >
                <QIcon name="close" size={18} />
              </button>
            </div>
            <div className="legal-block">
              <p className="legal-p">{t(locale, 'onboarding.help.body')}</p>
              <p className="legal-p">{t(locale, 'onboarding.help.noBattery')}</p>
            </div>
            <button
              type="button"
              className="btn forest q-solid-forest sheet-full aui-ripple"
              onClick={() => setHelpOpen(false)}
            >
              {t(locale, 'common.ok')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
