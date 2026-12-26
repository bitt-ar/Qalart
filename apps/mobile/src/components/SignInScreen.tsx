'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useState } from 'react';
import { GoogleBadgeIcon } from './Icons';
import { LegalModal, type LegalKind } from './LegalModal';
import { QalartLogo } from './QalartLogo';

interface SignInScreenProps {
  locale: LocaleCode;
  signingIn: boolean;
  errorMessage: string | null;
  onGoogleSignIn: () => void;
  onContinueAsGuest: () => void;
}

export function SignInScreen({
  locale,
  signingIn,
  errorMessage,
  onGoogleSignIn,
  onContinueAsGuest,
}: SignInScreenProps) {
  const [legal, setLegal] = useState<LegalKind | null>(null);

  return (
    <section className="auth-wrap" aria-label={t(locale, 'auth.title')}>
      <div className="auth-hero">
        <QalartLogo size={84} className="auth-emblem" />
        <h1 className="auth-title">{t(locale, 'auth.title')}</h1>
      </div>

      <div className="auth-actions">
        {errorMessage && (
          <div className="auth-error" role="alert">
            <strong>{t(locale, 'auth.errorTitle')}</strong>
            <span>{errorMessage}</span>
            <button
              type="button"
              className="q-btn q-btn-danger-soft q-btn-sm"
              onClick={onGoogleSignIn}
            >
              {t(locale, 'common.retry')}
            </button>
          </div>
        )}

        <button
          type="button"
          className="q-btn q-btn-forest q-btn-block"
          disabled={signingIn}
          onClick={onGoogleSignIn}
        >
          <GoogleBadgeIcon size={18} />
          <span>
            {signingIn ? t(locale, 'auth.googleLoading') : t(locale, 'auth.googleBtn')}
          </span>
        </button>

        <button
          type="button"
          className="q-btn q-btn-surface q-btn-block"
          disabled={signingIn}
          onClick={onContinueAsGuest}
        >
          {t(locale, 'auth.guestBtn')}
        </button>

        <p className="auth-legal">
          <span>{t(locale, 'auth.legalPrefix')}</span>
          <button type="button" onClick={() => setLegal('terms')}>
            {t(locale, 'auth.terms')}
          </button>
          <span>{t(locale, 'auth.and')}</span>
          <button type="button" onClick={() => setLegal('privacy')}>
            {t(locale, 'auth.privacy')}
          </button>
        </p>
      </div>

      {legal && (
        <LegalModal kind={legal} locale={locale} onClose={() => setLegal(null)} />
      )}
    </section>
  );
}
