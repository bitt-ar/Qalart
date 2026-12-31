'use client';

import {
  getLocaleDirection,
  t,
  type LocaleCode,
  type ThemePalette,
} from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import { LegalModal, type LegalKind } from '@/components/LegalModal';
import { registerBackHandler } from '@/lib/motion';
import { useLeave } from '@/v3/motion';
import { useReducedMotion } from '@/v3/motion';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import { Cut, Icon, IconButton } from '@/v3/ui';

export interface SignInScreenProps {
  locale: LocaleCode;
  signingIn: boolean;
  errorMessage: string | null;
  onGoogleSignIn: () => void;
  onContinueAsGuest: () => void;
  onBack?: () => void;
  theme?: ThemePalette;
  isDark?: boolean;
}

interface SignInCard {
  color: 'e' | 'g' | 'f' | 'b' | 'a';
  art: string;
  num: string;
}

const SIGN_IN_CARDS: readonly SignInCard[] = [
  { color: 'e', art: 'salon3', num: '028' },
  { color: 'g', art: 'restaurant0', num: '061' },
  { color: 'f', art: 'retail0', num: '126' },
  { color: 'b', art: 'clinic0', num: '017' },
  { color: 'a', art: 'cafe0', num: '042' },
];

const LIB_BASE = '/assets/library';
const ADVANCE_MS = 3400;
const EXIT_MS = 320;

type ArtPhase = 'idle' | 'go' | 'cm';

export function SignInScreen({
  locale,
  signingIn,
  errorMessage,
  onGoogleSignIn,
  onContinueAsGuest,
  onBack,
  theme,
  isDark,
}: SignInScreenProps) {
  const rootClass = useV3RootClass({ theme, isDark, surfaceKey: 't' });
  const reducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<ArtPhase>('idle');
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const moveRef = useLeave<HTMLDivElement>('page', Boolean(onBack));

  useEffect(() => {
    if (!onBack) return undefined;
    return registerBackHandler(() => {
      onBack();
      return true;
    });
  }, [onBack]);

  const paused = signingIn || Boolean(errorMessage) || reducedMotion;

  useEffect(() => {
    if (paused) {
      setPhase('idle');
      return;
    }
    let cancelled = false;
    const timers: number[] = [];
    const runCycle = () => {
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return;
          setPhase('go');
          timers.push(
            window.setTimeout(() => {
              if (cancelled) return;
              setIndex((prev) => (prev + 1) % SIGN_IN_CARDS.length);
              setPhase('cm');
              runCycle();
            }, EXIT_MS),
          );
        }, ADVANCE_MS),
      );
    };
    runCycle();
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [paused]);

  const card = SIGN_IN_CARDS[index]!;
  const isExpired = errorMessage === t(locale, 'auth.sessionExpired');
  const isError = Boolean(errorMessage);

  return (
    <div ref={moveRef} className={rootClass} dir={getLocaleDirection(locale)} style={buildV3FixedRootStyle(45)}>
      <div
        className={`vw st0 sgn k-${card.color}${isError ? ' er' : ''}${signingIn ? ' ld' : ''}`}
      >
        <div className="stg" />
        <div className="ph2r">
          {onBack ? (
            <IconButton
              icon="bk"
              ariaLabel={t(locale, 'common.back')}
              onClick={onBack}
            />
          ) : (
            <span className="ib no" aria-hidden="true" />
          )}
          <b className="wm" dir="ltr" role="img" aria-label="Qalart">
            Qalart
          </b>
          <IconButton
            icon="help"
            ariaLabel={t(locale, 'common.help')}
            onClick={() => setLegal('faq')}
          />
        </div>

        <div className={`sgv${phase === 'idle' ? '' : ` ${phase}`}`} aria-hidden="true">
          <b
            className="gh num"
            style={{ backgroundImage: `url(${LIB_BASE}/m_${card.art}.webp)` }}
          >
            {card.num}
          </b>
          <div className="pr n1">
            <Cut src={`${LIB_BASE}/c_${card.art}.webp`} />
          </div>
        </div>

        <div className="sgx">
          {isError ? (
            <div role="alert">
              <h1>{isExpired ? t(locale, 'v3.sessT') : t(locale, 'auth.errorTitle')}</h1>
              <p>
                {isExpired
                  ? t(locale, 'auth.sessionExpired')
                  : errorMessage || t(locale, 'auth.errorGeneric')}
              </p>
            </div>
          ) : (
            <>
              <h1>{t(locale, 'auth.title')}</h1>
              <p>{t(locale, 'auth.subtitle')}</p>
            </>
          )}

          <button
            type="button"
            className="bt p gg"
            disabled={signingIn}
            aria-busy={signingIn ? true : undefined}
            onClick={onGoogleSignIn}
          >
            <Icon name={signingIn ? 'spin' : 'goog'} />
            <span>
              {signingIn ? t(locale, 'auth.googleLoading') : t(locale, 'auth.googleBtn')}
            </span>
          </button>
          <button
            type="button"
            className="bt gs"
            disabled={signingIn}
            onClick={onContinueAsGuest}
          >
            <span>{t(locale, 'auth.guestBtn')}</span>
          </button>

          <small>
            {t(locale, 'auth.legalPrefix')}{' '}
            <button type="button" onClick={() => setLegal('terms')}>
              {t(locale, 'auth.terms')}
            </button>{' '}
            {t(locale, 'auth.and')}{' '}
            <button type="button" onClick={() => setLegal('privacy')}>
              {t(locale, 'auth.privacyPolicy')}
            </button>
          </small>
        </div>
      </div>

      {legal && <LegalModal kind={legal} locale={locale} onClose={() => setLegal(null)} />}
    </div>
  );
}
