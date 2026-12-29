'use client';

import { getLocaleDirection, t, type LocaleCode } from '@qalart/shared';
import { useRef, useState } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { QIcon } from './QalartArt';
import { LegalModal } from './LegalModal';

interface OnboardingFlowProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  alertsBridge?: QalartAlertsBridge;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleAlarmMode?: (enabled: boolean) => void;
  onComplete: (notificationsEnabled: boolean) => void;
}

const SLIDE_IMAGES = [
  '/assets/onboarding/onboarding_1.png',
  '/assets/onboarding/onboarding_2.png',
  '/assets/onboarding/onboarding_3.png',
  '/assets/onboarding/onboarding_4.png',
] as const;

const NOTIF_ON_LABEL: Record<LocaleCode, string> = {
  en: 'Notifications & alarm on',
  ar: 'الإشعارات والمنبّه مفعّلان',
  fr: 'Notifications et alarme actives',
  es: 'Notificaciones y alarma activas',
  de: 'Benachrichtigungen & Alarm aktiv',
  tr: 'Bildirim ve alarm açık',
};

const NOTIF_OFF_LABEL: Record<LocaleCode, string> = {
  en: 'Enable notifications & alarm',
  ar: 'تفعيل الإشعارات والمنبّه',
  fr: 'Activer notifications et alarme',
  es: 'Activar notificaciones y alarma',
  de: 'Benachrichtigungen & Alarm an',
  tr: 'Bildirim ve alarmı aç',
};

const ONBOARDING_ARIA_LABEL: Record<LocaleCode, { root: string; progress: string }> = {
  en: { root: 'Onboarding', progress: 'Onboarding progress' },
  ar: { root: 'الجولة التعريفية', progress: 'تقدّم الجولة التعريفية' },
  fr: { root: 'Présentation', progress: 'Progression de la présentation' },
  es: { root: 'Introducción', progress: 'Progreso de la introducción' },
  de: { root: 'Einführung', progress: 'Fortschritt der Einführung' },
  tr: { root: 'Başlangıç turu', progress: 'Başlangıç turu ilerlemesi' },
};

const TOTAL_SLIDES = 4;
const SWIPE_THRESHOLD_PX = 48;

export function OnboardingFlow({
  locale,
  notificationsEnabled,
  alertsBridge = capacitorAlertsBridge,
  onToggleNotifications,
  onToggleAlarmMode,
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
    <div className="screen guest-tour" id="screen-tour" aria-label={ONBOARDING_ARIA_LABEL[locale].root}>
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
        <div className="tour-dots" role="tablist" aria-label={ONBOARDING_ARIA_LABEL[locale].progress}>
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
          className="btn forest guest-tour-next aui-ripple"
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
        <LegalModal kind="faq" locale={locale} onClose={() => setHelpOpen(false)} />
      )}
    </div>
  );
}
