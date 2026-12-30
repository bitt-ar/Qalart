'use client';

import type { LocaleCode } from '@qalart/shared';
import { usePointerDrag, useReducedMotion } from '@/v3/motion';
import { Icon, Page } from '@/v3/ui';
import { useV3RootProps } from './v3Scope';
import './entry.css';

export interface TourLauncherViewProps {
  locale: LocaleCode;
  role: 'operator' | 'guest';
  title: string;
  subtitle: string;
  backLabel: string;
  part1Title: string;
  part1Badge: string;
  part1Body: string;
  part2Title: string;
  part2Badge: string;
  part2Body: string;
  onStartGuest: () => void;
  onStartOperator: () => void;
  onClose: () => void;
}

export function TourLauncherView({
  locale,
  title,
  subtitle,
  backLabel,
  part1Title,
  part1Badge,
  part1Body,
  part2Title,
  part2Badge,
  part2Body,
  onStartGuest,
  onStartOperator,
  onClose,
}: TourLauncherViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-entry-host');

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      data-testid="spotlight-tour-launcher"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="v3-entry-col">
        <Page title={title} subtitle={subtitle} backLabel={backLabel} onBack={onClose}>
          <div className="tour-launch-cards">
            <button
              type="button"
              className="tour-card k-f"
              data-testid="tour-start-guest"
              onClick={onStartGuest}
            >
              <Icon name="ticket" />
              <h2>{part1Title}</h2>
              <small>{part1Badge}</small>
              <p>{part1Body}</p>
            </button>
            <button
              type="button"
              className="tour-card k-e"
              data-testid="tour-start-operator"
              onClick={onStartOperator}
            >
              <Icon name="store" />
              <h2>{part2Title}</h2>
              <small>{part2Badge}</small>
              <p>{part2Body}</p>
            </button>
          </div>
        </Page>
      </div>
    </div>
  );
}

export interface TourOverlayViewProps {
  locale: LocaleCode;
  part: 'guest' | 'operator';
  stepIndex: number;
  totalSteps: number;
  title: string;
  body: string;
  skipLabel: string;
  prevLabel: string;
  nextLabel: string;
  doneLabel: string;
  continuePart2Label: string;
  signInCtaLabel: string;
  showSignInCta: boolean;
  rect: { left: number; top: number; width: number; height: number } | null;
  viewportHeight: number;
  onPrev: () => void;
  onNext: () => void;
  onSkip: () => void;
  onContinuePart2: () => void;
  onRequestSignIn?: () => void;
}

export function TourOverlayView({
  locale,
  part,
  stepIndex,
  totalSteps,
  title,
  body,
  skipLabel,
  prevLabel,
  nextLabel,
  doneLabel,
  continuePart2Label,
  signInCtaLabel,
  showSignInCta,
  rect,
  viewportHeight,
  onPrev,
  onNext,
  onSkip,
  onContinuePart2,
  onRequestSignIn,
}: TourOverlayViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-entry-host v3-overlay-host');
  const isRtl = dir === 'rtl';
  const reduced = useReducedMotion();
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;

  // Swipe forward and back on the tour card/overlay (RTL mirrored)
  const { onPointerDown, onClickCapture } = usePointerDrag({
    axis: 'x',
    slop: 10,
    onEnd: (s) => {
      if (!s.started || Math.abs(s.dx) < 44) return;
      const forward = isRtl ? s.dx > 0 : s.dx < 0;
      if (forward && !isLast) onNext();
      else if (!forward && !isFirst) onPrev();
    },
  });

  const placeAbove = rect ? rect.top + rect.height / 2 > viewportHeight * 0.52 : false;
  const cardTransform = rect
    ? placeAbove
      ? `translate3d(0, ${Math.max(16, rect.top - 220)}px, 0)`
      : `translate3d(0, ${Math.min(viewportHeight - 230, rect.top + rect.height + 16)}px, 0)`
    : `translate3d(0, ${Math.max(80, viewportHeight / 2 - 110)}px, 0)`;

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="spotlight-tour-overlay"
      data-tour-part={part}
      data-tour-step={stepIndex}
    >
      <div className="spt" onPointerDown={onPointerDown} onClickCapture={onClickCapture}>
        {rect ? (
          <div
            className="spt-ring"
            aria-hidden="true"
            style={{
              left: 0,
              top: 0,
              width: rect.width,
              height: rect.height,
              transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
              transition: reduced ? 'opacity 0.12s linear' : undefined,
            }}
          />
        ) : (
          <div className="spt-scrim-full" aria-hidden="true" onClick={onSkip} />
        )}

        <div
          className="spc"
          style={{
            top: 0,
            transform: cardTransform,
            transition: reduced ? 'opacity 0.12s linear' : undefined,
          }}
        >
          <small className="num">
            {stepIndex + 1} / {totalSteps}
          </small>
          <h2>{title}</h2>
          <p>{body}</p>
          <div className="spc-actions">
            {!isLast && (
              <button type="button" data-testid="tour-skip-btn" onClick={onSkip}>
                {skipLabel}
              </button>
            )}
            <span className="spc-gap" />
            {!isFirst && (
              <button type="button" data-testid="tour-prev-btn" onClick={onPrev}>
                {prevLabel}
              </button>
            )}
            {isLast && part === 'guest' ? (
              <button
                type="button"
                className="y"
                data-testid="tour-continue-part2-btn"
                onClick={onContinuePart2}
              >
                {continuePart2Label}
              </button>
            ) : isLast && showSignInCta && onRequestSignIn ? (
              <button
                type="button"
                className="y"
                data-testid="tour-signin-cta-btn"
                onClick={() => {
                  onSkip();
                  onRequestSignIn();
                }}
              >
                {signInCtaLabel}
              </button>
            ) : (
              <button
                type="button"
                className="y"
                data-testid="tour-next-btn"
                onClick={isLast ? onSkip : onNext}
              >
                {isLast ? doneLabel : nextLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
