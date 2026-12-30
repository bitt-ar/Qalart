'use client';

import type { LocaleCode } from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { triggerHaptic, usePointerDrag, useReducedMotion } from '@/v3/motion';
import { BrandMark } from '@/v3/ui/BrandMark';
import { Button, Cut, Digits, Icon, IconButton } from '@/v3/ui';
import {
  libraryCutoutPath,
  libraryTexturePath,
  SIGN_IN_SLIDES,
  useV3RootProps,
} from './v3Scope';
import './entry.css';

export interface SignInViewProps {
  locale: LocaleCode;
  title: string;
  subtitle: string;
  errorTitle: string;
  errorMessage: string | null;
  signingIn: boolean;
  googleBtnLabel: string;
  googleLoadingLabel: string;
  retryLabel: string;
  guestBtnLabel: string;
  legalPrefix: string;
  termsLabel: string;
  andLabel: string;
  privacyLabel: string;
  backLabel: string;
  helpLabel: string;
  onGoogleSignIn: () => void;
  onContinueAsGuest: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  onOpenHelp: () => void;
  onBack?: () => void;
}

const ROTATE_DELAY_MS = 3400;

/**
 * ONE full screen sign-in (no bottom sheet, no popup card).
 * Background business rotates automatically and by swipe; stops on error or loading.
 */
export function SignInView({
  locale,
  title,
  subtitle,
  errorTitle,
  errorMessage,
  signingIn,
  googleBtnLabel,
  googleLoadingLabel,
  retryLabel,
  guestBtnLabel,
  legalPrefix,
  termsLabel,
  andLabel,
  privacyLabel,
  backLabel,
  helpLabel,
  onGoogleSignIn,
  onContinueAsGuest,
  onOpenTerms,
  onOpenPrivacy,
  onOpenHelp,
  onBack,
}: SignInViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-entry-host');
  const isRtl = dir === 'rtl';
  const reduced = useReducedMotion();

  const [bizIdx, setBizIdx] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [animKey, setAnimKey] = useState(0);
  const [shakeOn, setShakeOn] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevErrRef = useRef<string | null>(null);

  const cycle = useCallback((delta: 1 | -1) => {
    setBizIdx((prev) => (prev + delta + SIGN_IN_SLIDES.length) % SIGN_IN_SLIDES.length);
    setAnimKey((k) => k + 1);
  }, []);

  // Auto-rotate background business; pause immediately on error, loading, or reduced motion
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (reduced || signingIn || errorMessage) return undefined;
    const schedule = () => {
      timerRef.current = setTimeout(() => {
        cycle(1);
        schedule();
      }, ROTATE_DELAY_MS);
    };
    schedule();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [cycle, errorMessage, reduced, signingIn]);

  // Shake error once with warning haptic on new error without remounting DOM nodes
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    if (errorMessage && errorMessage !== prevErrRef.current) {
      setShakeOn(true);
      triggerHaptic('warn', true);
      t = setTimeout(() => setShakeOn(false), 420);
    }
    prevErrRef.current = errorMessage;
    return () => {
      if (t) clearTimeout(t);
    };
  }, [errorMessage]);

  const { onPointerDown, onClickCapture } = usePointerDrag({
    axis: 'x',
    slop: 8,
    shouldStart: () => !errorMessage && !signingIn,
    onMove: (s) => {
      setDragX(s.dx);
    },
    onEnd: (s) => {
      if (s.started && Math.abs(s.dx) >= 48) {
        const forward = isRtl ? s.dx > 0 : s.dx < 0;
        cycle(forward ? 1 : -1);
      }
      setDragX(0);
    },
  });

  const current = SIGN_IN_SLIDES[bizIdx]!;
  const isError = Boolean(errorMessage);

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      data-testid="signin-v3-root"
      aria-label={title}
    >
      <div className="v3-entry-col">
        <div
          className={`sgn k-${current.colorKey}${isError ? ' er' : ''}${signingIn ? ' ld' : ''}`}
          data-biz-index={bizIdx}
        >
          <div className="stg" aria-hidden="true" />

          <div className="ph2r">
            {onBack ? (
              <IconButton icon="bk" ariaLabel={backLabel} onClick={onBack} />
            ) : (
              <span className="ib no" aria-hidden="true" />
            )}
            <span className="sgn-brand">
              <BrandMark
                size={30}
                state={signingIn ? 'loading' : 'idle'}
                color="currentColor"
                ariaLabel="Qalart"
              />
              <b className="wm">Qalart</b>
            </span>
            <IconButton icon="help" ariaLabel={helpLabel} onClick={onOpenHelp} />
          </div>

          <div
            key={animKey}
            className={`sgv${animKey > 0 && !reduced ? ' sgv-enter' : ''}`}
            data-testid="signin-bg-stage"
            aria-hidden="true"
            style={{
              transform: dragX !== 0 ? `translate3d(${dragX * 0.45}px, 0, 0)` : undefined,
            }}
            onPointerDown={onPointerDown}
            onClickCapture={onClickCapture}
          >
            <Digits
              value={current.digits}
              variant="gh"
              textureUrl={libraryTexturePath(current.libId)}
              rolling={false}
            />
            <div className="pr n1">
              <Cut src={libraryCutoutPath(current.libId)} alt="" />
            </div>
          </div>

          <div className="sgx">
            <div
              className={`sgx-head${isError && shakeOn && !reduced ? ' sgx-shake' : ''}`}
            >
              <h1>{title}</h1>
              {isError ? (
                <div role="alert">
                  <p>
                    <b>{errorTitle}:</b> {errorMessage}
                  </p>
                </div>
              ) : (
                <p>{subtitle}</p>
              )}
            </div>

            {isError ? (
              <Button
                variant="gg"
                disabled={signingIn}
                onClick={onGoogleSignIn}
              >
                <span>{retryLabel}</span>
              </Button>
            ) : (
              <Button
                variant="gg"
                disabled={signingIn}
                aria-busy={signingIn || undefined}
                onClick={onGoogleSignIn}
              >
                {signingIn ? (
                  <Icon name="spin" />
                ) : (
                  <Icon name="goog" />
                )}
                <span>{signingIn ? googleLoadingLabel : googleBtnLabel}</span>
              </Button>
            )}

            <Button
              variant="gs"
              disabled={signingIn}
              onClick={onContinueAsGuest}
            >
              {guestBtnLabel}
            </Button>

            <small>
              {legalPrefix}{' '}
              <button type="button" onClick={onOpenTerms}>
                {termsLabel}
              </button>{' '}
              {andLabel}{' '}
              <button type="button" onClick={onOpenPrivacy}>
                {privacyLabel}
              </button>
            </small>
          </div>
        </div>
      </div>
    </div>
  );
}
