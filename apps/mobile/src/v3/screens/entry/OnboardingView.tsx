'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  animateSpring,
  clamp,
  mixHexColor,
  rubberBand,
  shouldCommit,
  SPRING_SNAP,
  SURFACE_COLORS,
  triggerHaptic,
  usePointerDrag,
  useReducedMotion,
  type SpringAnimationHandle,
} from '@/v3/motion';
import { Button, Cut, Digits } from '@/v3/ui';
import {
  libraryCutoutPath,
  libraryTexturePath,
  ONBOARDING_SLIDE_LOOKS,
  useV3RootProps,
} from './v3Scope';
import './entry.css';

export interface OnboardingSlideData {
  title: string;
  body: string;
}

export interface OnboardingViewProps {
  locale: 'ar' | 'en' | 'fr' | 'es' | 'de' | 'tr';
  slides: readonly OnboardingSlideData[];
  ariaRootLabel: string;
  ariaProgressLabel: string;
  stepLabel: string;
  helpLabel: string;
  skipLabel: string;
  nextLabel: string;
  getStartedLabel: string;
  notifTitle: string;
  notifHint: string;
  notificationsEnabled: boolean;
  helpOpen: boolean;
  onIndexChange?: (index: number) => void;
  onOpenHelp: () => void;
  onCloseHelp: () => void;
  onToggleNotifications: (enabled: boolean) => void;
  onSkip: () => void;
  onComplete: () => void;
  helpSlot?: React.ReactNode;
}

const SLIDE_COUNT = 4;

export function OnboardingView({
  locale,
  slides,
  ariaRootLabel,
  ariaProgressLabel,
  stepLabel,
  helpLabel,
  skipLabel,
  nextLabel,
  getStartedLabel,
  notifTitle,
  notifHint,
  notificationsEnabled,
  helpOpen,
  onIndexChange,
  onOpenHelp,
  onToggleNotifications,
  onSkip,
  onComplete,
  helpSlot,
}: OnboardingViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-entry-host');
  const isRtl = dir === 'rtl';
  const reduced = useReducedMotion();

  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const indexRef = useRef(0);
  const springRef = useRef<SpringAnimationHandle | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const widthRef = useRef(390);
  const startProgressRef = useRef(0);

  const commitProgress = useCallback((p: number) => {
    progressRef.current = p;
    setProgress(p);
  }, []);

  const stopSpring = useCallback(() => {
    springRef.current?.stop();
    springRef.current = null;
  }, []);

  const touchStartXRef = useRef<number | null>(null);
  const touchDeltaXRef = useRef(0);
  const pointerActiveRef = useRef(false);

  const settleTo = useCallback(
    (targetIdx: number, initialVelocity = 0) => {
      const clamped = clamp(Math.round(targetIdx), 0, SLIDE_COUNT - 1);
      if (clamped !== indexRef.current) {
        indexRef.current = clamped;
        setIndex(clamped);
        onIndexChange?.(clamped);
        triggerHaptic('tick', true);
      }
      stopSpring();
      if (reduced) {
        commitProgress(clamped);
        return;
      }
      springRef.current = animateSpring({
        from: progressRef.current,
        to: clamped,
        velocityPerMs: initialVelocity,
        config: SPRING_SNAP,
        reducedMotion: reduced,
        onUpdate: (v) => commitProgress(v),
        onComplete: () => {
          springRef.current = null;
          commitProgress(clamped);
        },
      });
    },
    [commitProgress, onIndexChange, reduced, stopSpring],
  );

  useEffect(() => () => stopSpring(), [stopSpring]);

  const { onPointerDown, onClickCapture } = usePointerDrag({
    axis: 'x',
    slop: 7,
    shouldStart: (e) => {
      const target = e.target as HTMLElement | null;
      return !target?.closest('button, [role="switch"], [role="dialog"]');
    },
    onPress: () => {
      pointerActiveRef.current = true;
      stopSpring();
      startProgressRef.current = progressRef.current;
      widthRef.current = Math.max(1, trackRef.current?.getBoundingClientRect().width ?? 390);
    },
    onMove: (state) => {
      const dirSign = isRtl ? 1 : -1;
      const raw = startProgressRef.current + (state.dx * dirSign) / widthRef.current;
      const next = rubberBand(raw, 0, SLIDE_COUNT - 1, 0.28);
      commitProgress(next);
    },
    onEnd: (state) => {
      pointerActiveRef.current = false;
      if (!state.started) return;
      const dirSign = isRtl ? 1 : -1;
      const deltaPages = (state.dx * dirSign) / widthRef.current;
      const velocityPages = (state.vx * dirSign) / widthRef.current;
      let target = indexRef.current;
      const sign = deltaPages !== 0 ? Math.sign(deltaPages) : Math.sign(velocityPages);
      if (
        sign !== 0 &&
        shouldCommit(
          deltaPages * sign,
          1,
          velocityPages * sign,
          0.35,
          0.5 / widthRef.current,
        )
      ) {
        target = clamp(indexRef.current + sign, 0, SLIDE_COUNT - 1);
      } else {
        target = clamp(Math.round(progressRef.current), 0, SLIDE_COUNT - 1);
      }
      settleTo(target, velocityPages);
    },
  });

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pointerActiveRef.current) return;
    const x = e.touches[0]?.clientX;
    if (typeof x !== 'number') return;
    touchStartXRef.current = x;
    touchDeltaXRef.current = 0;
    startProgressRef.current = progressRef.current;
    widthRef.current = Math.max(1, trackRef.current?.getBoundingClientRect().width ?? 390);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pointerActiveRef.current || touchStartXRef.current === null) return;
    const x = e.touches[0]?.clientX;
    if (typeof x !== 'number') return;
    const dx = x - touchStartXRef.current;
    touchDeltaXRef.current = dx;
    const dirSign = isRtl ? 1 : -1;
    const raw = startProgressRef.current + (dx * dirSign) / widthRef.current;
    commitProgress(rubberBand(raw, 0, SLIDE_COUNT - 1, 0.28));
  };

  const handleTouchEnd = () => {
    if (pointerActiveRef.current || touchStartXRef.current === null) return;
    const dx = touchDeltaXRef.current;
    touchStartXRef.current = null;
    touchDeltaXRef.current = 0;
    const effective = isRtl ? -dx : dx;
    if (effective <= -48 && indexRef.current < SLIDE_COUNT - 1) {
      settleTo(indexRef.current + 1);
    } else if (effective >= 48 && indexRef.current > 0) {
      settleTo(indexRef.current - 1);
    } else {
      settleTo(indexRef.current);
    }
  };

  // Continuous background colour blend between neighboring slides
  const baseIdx = clamp(Math.floor(progress), 0, SLIDE_COUNT - 1);
  const nextIdx = clamp(baseIdx + 1, 0, SLIDE_COUNT - 1);
  const frac = clamp(progress - baseIdx, 0, 1);
  const bgA = SURFACE_COLORS[ONBOARDING_SLIDE_LOOKS[baseIdx]!.colorKey].bg;
  const bgB = SURFACE_COLORS[ONBOARDING_SLIDE_LOOKS[nextIdx]!.colorKey].bg;
  const inkA = SURFACE_COLORS[ONBOARDING_SLIDE_LOOKS[baseIdx]!.colorKey].fg;
  const inkB = SURFACE_COLORS[ONBOARDING_SLIDE_LOOKS[nextIdx]!.colorKey].fg;
  const blendedBg = mixHexColor(bgA, bgB, frac);
  const blendedInk = frac < 0.5 ? inkA : inkB;
  const isLast = index === SLIDE_COUNT - 1;

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      style={{ '--b': blendedBg, '--k': blendedInk } as React.CSSProperties}
      aria-label={ariaRootLabel}
      data-testid="onboarding-v3-root"
    >
      <div className="v3-entry-col">
        <div
          className={`onb k-${ONBOARDING_SLIDE_LOOKS[index]!.colorKey}`}
          id="screen-tour"
          style={{ background: blendedBg, color: blendedInk }}
        >
          <div className="ph2r">
            <Button variant="g" icon="help" aria-label={helpLabel} onClick={onOpenHelp}>
              {helpLabel}
            </Button>
            {!isLast ? (
              <Button variant="g" onClick={onSkip}>
                {skipLabel}
              </Button>
            ) : (
              <span />
            )}
          </div>

          <div
            ref={trackRef}
            className="onb-track"
            id="tourViewport"
            data-step={index}
            data-testid="onboarding-viewport"
            onPointerDown={onPointerDown}
            onClickCapture={onClickCapture}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {slides.map((slide, idx) => {
              const look = ONBOARDING_SLIDE_LOOKS[idx]!;
              const delta = idx - progress;
              const abs = Math.abs(delta);
              const readDir = isRtl ? -1 : 1;
              const digitsX = reduced ? 0 : delta * 100 * readDir;
              const picX = reduced ? 0 : delta * 118 * readDir;
              const picScale = reduced ? 1 : clamp(1 - abs * 0.12, 0.88, 1);
              const opacity = clamp(1 - abs * 1.15, 0, 1);

              return (
                <div
                  key={look.libId}
                  className={`onb-slide${idx === index ? ' is-active' : ''}`}
                  data-tour-slide={idx}
                  aria-hidden={idx !== index}
                  style={{
                    opacity,
                    transform: reduced ? 'none' : undefined,
                  }}
                >
                  <div
                    style={{
                      transform: reduced ? 'none' : `translate3d(${digitsX}%, 0, 0)`,
                      willChange: 'transform',
                    }}
                  >
                    <Digits
                      value={look.digits}
                      variant="gh"
                      textureUrl={libraryTexturePath(look.libId)}
                      rolling={false}
                    />
                  </div>
                  <div
                    className="pr n1"
                    style={{
                      transform: reduced
                        ? 'none'
                        : `translate3d(${picX}%, 0, 0) scale(${picScale})`,
                    }}
                  >
                    <Cut src={libraryCutoutPath(look.libId)} alt="" />
                  </div>
                  <div className="tx">
                    <h2>{slide.title}</h2>
                    <p>{slide.body}</p>
                    {idx === SLIDE_COUNT - 1 && (
                      <div className="onb-notif">
                        <button
                          type="button"
                          id="tourNotifBtn"
                          className="rw tg"
                          aria-label={notifTitle}
                          aria-pressed={notificationsEnabled}
                          data-checked={notificationsEnabled ? 'true' : 'false'}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleNotifications(!notificationsEnabled);
                          }}
                        >
                          <span className="rt">
                            <b>{notifTitle}</b>
                            <small>{notifHint}</small>
                          </span>
                          <i
                            className={`sw${notificationsEnabled ? ' on' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="onf">
            <div className="dts" role="tablist" aria-label={ariaProgressLabel}>
              {slides.map((slide, idx) => {
                const closeness = clamp(1 - Math.abs(progress - idx), 0, 1);
                const scaleX = 1 + closeness * 1.16;
                const dotOpacity = 0.35 + closeness * 0.65;
                return (
                  <button
                    key={slide.title}
                    type="button"
                    role="tab"
                    aria-selected={idx === index}
                    aria-label={`${stepLabel} ${idx + 1}: ${slide.title}`}
                    onClick={() => settleTo(idx)}
                  >
                    <span
                      style={{
                        transform: `scaleX(${scaleX.toFixed(3)})`,
                        opacity: dotOpacity,
                      }}
                    />
                  </button>
                );
              })}
            </div>
            <Button
              variant="p"
              onClick={() => {
                if (isLast) {
                  onComplete();
                } else {
                  settleTo(index + 1);
                }
              }}
            >
              {isLast ? getStartedLabel : nextLabel}
            </Button>
          </div>

          {helpOpen && helpSlot}
        </div>
      </div>
    </div>
  );
}
