'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { TourLauncherView, TourOverlayView } from '@/v3/screens/entry/SpotlightTourView';
import type { QalartIconName } from './QalartArt';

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
  { id: 'g1', target: 'scan-qr-btn', icon: 'scan', titleKey: 'tour.g1.title', bodyKey: 'tour.g1.body', tab: 'join' },
  { id: 'g2', target: 'guest-join-area', icon: 'ticket', titleKey: 'tour.g2.title', bodyKey: 'tour.g2.body', tab: 'join' },
  { id: 'g3', target: 'guest-join-area', icon: 'store', titleKey: 'tour.g3.title', bodyKey: 'tour.g3.body', tab: 'join' },
  { id: 'g4', target: 'drawer-btn', icon: 'bell', titleKey: 'tour.g4.title', bodyKey: 'tour.g4.body', tab: 'join' },
  { id: 'g5', target: 'drawer-btn', icon: 'archive', titleKey: 'tour.g5.title', bodyKey: 'tour.g5.body', tab: 'join' },
];

export const OPERATOR_TOUR_STEPS: readonly TourStepDef[] = [
  { id: 'o1', target: 'store-switcher', icon: 'store', titleKey: 'tour.o1.title', bodyKey: 'tour.o1.body', tab: 'home' },
  { id: 'o2', target: 'home-qr-btn', icon: 'qr', titleKey: 'tour.o2.title', bodyKey: 'tour.o2.body', tab: 'home' },
  { id: 'o3', target: 'fab-add', icon: 'plus', titleKey: 'tour.o3.title', bodyKey: 'tour.o3.body', tab: 'home' },
  { id: 'o4', target: 'operator-stage', icon: 'ticket', titleKey: 'tour.o4.title', bodyKey: 'tour.o4.body', tab: 'home' },
  { id: 'o5', target: 'drawer-btn', icon: 'users', titleKey: 'tour.o5.title', bodyKey: 'tour.o5.body', tab: 'home' },
  { id: 'o6', target: 'nav-store', icon: 'store', titleKey: 'tour.o6.title', bodyKey: 'tour.o6.body', tab: 'store' },
  { id: 'o7', target: 'nav-reports', icon: 'chart', titleKey: 'tour.o7.title', bodyKey: 'tour.o7.body', tab: 'account' },
  { id: 'o8', target: 'drawer-btn', icon: 'check', titleKey: 'tour.o8.title', bodyKey: 'tour.o8.body', tab: 'home' },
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <TourLauncherView
      locale={locale}
      role={role}
      title={t(locale, 'tour.launcherTitle')}
      subtitle=""
      backLabel={t(locale, 'common.back')}
      part1Title={t(locale, 'tour.part1Title')}
      part1Badge={t(locale, 'tour.part1Badge')}
      part1Body={t(locale, 'tour.part1Body')}
      part2Title={t(locale, 'tour.part2Title')}
      part2Badge={t(locale, 'tour.part2Badge')}
      part2Body={t(locale, 'tour.part2Body')}
      onStartGuest={() => onStartPart('guest')}
      onStartOperator={() => onStartPart('operator')}
      onClose={onClose}
    />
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
  const [viewportH, setViewportH] = useState<number>(
    typeof window !== 'undefined' ? window.innerHeight : 844,
  );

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
    setViewportH(vh);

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

  return (
    <TourOverlayView
      locale={locale}
      part={part}
      stepIndex={stepIdx}
      totalSteps={steps.length}
      title={t(locale, current.titleKey)}
      body={t(locale, current.bodyKey)}
      skipLabel={t(locale, 'tour.skip')}
      prevLabel={t(locale, 'tour.prev')}
      nextLabel={t(locale, 'tour.next')}
      doneLabel={t(locale, 'tour.done')}
      continuePart2Label={t(locale, 'tour.continuePart2')}
      signInCtaLabel={t(locale, 'tour.signInCta')}
      showSignInCta={part === 'operator' && role === 'guest' && Boolean(onRequestSignIn)}
      rect={rect}
      viewportHeight={viewportH}
      onPrev={() => setStepIdx((i) => Math.max(0, i - 1))}
      onNext={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
      onSkip={onClose}
      onContinuePart2={() => onSwitchPart('operator')}
      onRequestSignIn={onRequestSignIn}
    />
  );
}
