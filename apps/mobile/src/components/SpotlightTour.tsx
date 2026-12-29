'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { closeFullSheet } from '@/lib/motion';
import { QIcon, type QalartIconName } from './QalartArt';

export type TourPart = 'guest' | 'operator';

type TranslationKey = Parameters<typeof t>[1];

export interface TourStepDef {
  id: string;
  target: string;
  icon: QalartIconName;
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
    icon: 'archive',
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
}

export function SpotlightTourLauncher({
  locale,
  role,
  onStartPart,
  onClose,
}: SpotlightTourLauncherProps) {
  const scrimRef = useRef<HTMLDivElement | null>(null);

  const handleClose = useCallback(() => {
    closeFullSheet(scrimRef.current, onClose);
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose]);

  return (
    <div
      ref={scrimRef}
      className="q-scrim full open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'tour.launcherTitle')}
      data-testid="spotlight-tour-launcher"
    >
      <div className="q-sheet full open">
        <div className="sub-top full-top">
          <button
            type="button"
            className="icon-btn flat aui-ripple"
            aria-label={t(locale, 'common.back')}
            onClick={handleClose}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <h3 className="sub-title">{t(locale, 'tour.launcherTitle')}</h3>
          <span className="sub-spacer" />
        </div>

        <div className="tour-launch-grid">
          <button
            type="button"
            className={`tour-launch-card aui-ripple${role === 'guest' ? ' recommended' : ''}`}
            data-testid="tour-start-guest"
            onClick={() => onStartPart('guest')}
          >
            <div className="tour-launch-top">
              <span className="row-sq bg-sky">
                <QIcon name="scan" size={20} />
              </span>
              <span className="chip mint">{t(locale, 'tour.part1Badge')}</span>
            </div>
            <div className="tour-launch-title">{t(locale, 'tour.part1Title')}</div>
            <div className="tour-launch-body">{t(locale, 'tour.part1Body')}</div>
          </button>

          <button
            type="button"
            className={`tour-launch-card aui-ripple${role === 'operator' ? ' recommended' : ''}`}
            data-testid="tour-start-operator"
            onClick={() => onStartPart('operator')}
          >
            <div className="tour-launch-top">
              <span className="row-sq bg-mint">
                <QIcon name="store" size={20} />
              </span>
              <span className="chip butter">{t(locale, 'tour.part2Badge')}</span>
            </div>
            <div className="tour-launch-title">{t(locale, 'tour.part2Title')}</div>
            <div className="tour-launch-body">{t(locale, 'tour.part2Body')}</div>
          </button>
        </div>
      </div>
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
}

interface SpotRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function SpotlightTour({
  part,
  locale,
  role,
  onPrepareStep,
  onSwitchPart,
  onRequestSignIn,
  onClose,
}: SpotlightTourProps) {
  const steps = part === 'guest' ? GUEST_TOUR_STEPS : OPERATOR_TOUR_STEPS;
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<SpotRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.innerHeight : 844,
  });

  useEffect(() => {
    setStepIdx(0);
  }, [part]);

  const current = steps[stepIdx] ?? steps[0]!;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === steps.length - 1;

  useEffect(() => {
    onPrepareStep(current);
  }, [current, onPrepareStep]);

  const measure = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ w: vw, h: vh });

    // Only highlight live operator targets if user is operator.
    if (part === 'operator' && role !== 'operator') {
      setRect(null);
      return;
    }

    const el = document.querySelector(`[data-tour="${current.target}"]`) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) {
      setRect(null);
      return;
    }
    const pad = 8;
    const left = Math.max(4, r.left - pad);
    const top = Math.max(4, r.top - pad);
    const right = Math.min(vw - 4, r.right + pad);
    const bottom = Math.min(vh - 4, r.bottom + pad);
    setRect({
      left,
      top,
      width: Math.max(24, right - left),
      height: Math.max(24, bottom - top),
    });
  }, [current.target, part, role]);

  useLayoutEffect(() => {
    measure();
    const raf = window.requestAnimationFrame(measure);
    const t1 = window.setTimeout(measure, 180);
    const t2 = window.setTimeout(measure, 380);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        if (!isLast) setStepIdx((i) => i + 1);
      } else if (e.key === 'ArrowLeft') {
        if (!isFirst) setStepIdx((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFirst, isLast, onClose]);

  const cardStyle = useMemo(() => {
    if (!rect) {
      return {
        top: '50%',
        transform: 'translateY(-50%)',
      };
    }
    const spaceBelow = viewport.h - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const estHeight = 230;
    if (spaceBelow >= estHeight + 24 || spaceBelow >= spaceAbove) {
      const top = Math.min(viewport.h - estHeight - 16, rect.top + rect.height + 16);
      return { top: Math.max(16, top) };
    }
    const bottom = Math.min(viewport.h - estHeight - 16, viewport.h - rect.top + 16);
    return { bottom: Math.max(16, bottom) };
  }, [rect, viewport.h]);

  const maskId = `q-tour-mask-${part}`;

  return (
    <div
      className="q-tour-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, current.titleKey)}
      data-testid="spotlight-tour-overlay"
      data-tour-part={part}
      data-tour-step={stepIdx}
    >
      <svg
        className="q-tour-scrim"
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        onClick={onClose}
      >
        <defs>
          <mask id={maskId}>
            <rect width={viewport.w} height={viewport.h} fill="#FFFFFF" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx={16}
                ry={16}
                fill="#000000"
              />
            )}
          </mask>
        </defs>
        <rect
          width={viewport.w}
          height={viewport.h}
          fill="rgba(9, 26, 17, 0.72)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {rect && (
        <div
          className="q-tour-ring"
          aria-hidden="true"
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}

      <div className="q-tour-card" style={cardStyle}>
        <div className="q-tour-meta">
          <span className={`chip ${part === 'guest' ? 'mint' : 'butter'}`}>
            {t(locale, part === 'guest' ? 'tour.part1Badge' : 'tour.part2Badge')}
          </span>
          <span className="q-tour-count num">
            {stepIdx + 1} / {steps.length}
          </span>
        </div>

        <div className="q-tour-head">
          <span className={`row-sq ${part === 'guest' ? 'bg-sky' : 'bg-mint'}`}>
            <QIcon name={current.icon} size={19} />
          </span>
          <h3 className="q-tour-title">{t(locale, current.titleKey)}</h3>
        </div>

        <p className="q-tour-body">{t(locale, current.bodyKey)}</p>

        <div className="q-tour-dots" aria-hidden="true">
          {steps.map((s, idx) => (
            <span
              key={s.id}
              className={`q-tour-dot${idx === stepIdx ? ' on' : ''}${idx < stepIdx ? ' done' : ''}`}
            />
          ))}
        </div>

        <div className="q-tour-actions">
          <button
            type="button"
            className="btn ghost sm aui-ripple"
            data-testid="tour-skip-btn"
            onClick={onClose}
          >
            {t(locale, 'tour.skip')}
          </button>
          <div className="q-tour-nav">
            {!isFirst && (
              <button
                type="button"
                className="btn soft sm aui-ripple"
                data-testid="tour-prev-btn"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              >
                {t(locale, 'tour.prev')}
              </button>
            )}
            {isLast && part === 'guest' ? (
              <button
                type="button"
                className="btn forest sm aui-ripple"
                data-testid="tour-continue-part2-btn"
                onClick={() => onSwitchPart('operator')}
              >
                {t(locale, 'tour.continuePart2')}
              </button>
            ) : isLast && part === 'operator' && role === 'guest' && onRequestSignIn ? (
              <button
                type="button"
                className="btn forest sm aui-ripple"
                data-testid="tour-signin-cta-btn"
                onClick={() => {
                  onClose();
                  onRequestSignIn();
                }}
              >
                {t(locale, 'tour.signInCta')}
              </button>
            ) : (
              <button
                type="button"
                className="btn forest sm aui-ripple"
                data-testid="tour-next-btn"
                onClick={() => {
                  if (isLast) onClose();
                  else setStepIdx((i) => Math.min(steps.length - 1, i + 1));
                }}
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
