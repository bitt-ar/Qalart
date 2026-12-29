'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useRef, useState } from 'react';
import { closeSubScreen } from '@/lib/motion';
import { LegalModal, type LegalKind } from './LegalModal';
import { QalartBrandLogo, QGoogleMark, QIcon } from './QalartArt';

interface SignInScreenProps {
  locale: LocaleCode;
  signingIn: boolean;
  errorMessage: string | null;
  onGoogleSignIn: () => void;
  onContinueAsGuest: () => void;
  onBack?: () => void;
}

const LOGIN_SUBTITLE: Record<LocaleCode, string> = {
  en: 'Queues, orders, and turn alerts in one calm place.',
  ar: 'الطوابير والطلبات وتنبيهات الدور في مكان واحد هادئ.',
  fr: 'Files, commandes et alertes de tour au même endroit.',
  es: 'Colas, pedidos y alertas de turno en un solo lugar.',
  de: 'Warteschlangen, Bestellungen und Aufrufe an einem ruhigen Ort.',
  tr: 'Sıralar, siparişler ve sıra uyarıları tek bir sakin yerde.',
};

const PRIVACY_POLICY_LABEL: Record<LocaleCode, string> = {
  en: 'Privacy Policy',
  ar: 'سياسة الخصوصية',
  fr: 'Politique de confidentialité',
  es: 'Política de privacidad',
  de: 'Datenschutzerklärung',
  tr: 'Gizlilik Politikası',
};

export function SignInScreen({
  locale,
  signingIn,
  errorMessage,
  onGoogleSignIn,
  onContinueAsGuest,
  onBack,
}: SignInScreenProps) {
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);

  return (
    <div ref={screenRef} className="screen guest-login aui-stagger" aria-label={t(locale, 'auth.title')}>
      <div className="guest-top-links has-back">
        {onBack ? (
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={() => closeSubScreen(screenRef.current, onBack)}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
        ) : (
          <span style={{ width: 34, height: 34 }} aria-hidden="true" />
        )}
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.help')}
          onClick={() => setLegal('faq')}
        >
          <QIcon name="help" size={18} />
        </button>
      </div>

      <div className="guest-login-main">
        <div className="guest-login-head">
          <span className="guest-login-logo">
            <QalartBrandLogo size={80} />
          </span>
          <h1 className="guest-login-title">{t(locale, 'auth.title')}</h1>
          <p className="guest-login-sub">{LOGIN_SUBTITLE[locale]}</p>
        </div>

        <div className="guest-login-actions">
          <button
            type="button"
            className="btn google guest-login-google block aui-ripple"
            disabled={signingIn}
            onClick={onGoogleSignIn}
          >
            {signingIn ? (
              <>
                <span
                  className="q-spin"
                  style={{
                    borderColor: 'rgba(35,107,67,0.25)',
                    borderTopColor: 'var(--forest)',
                  }}
                  aria-hidden="true"
                />
                <span>{t(locale, 'auth.googleLoading')}</span>
              </>
            ) : (
              <>
                <QGoogleMark size={19} />
                <span>{t(locale, 'auth.googleBtn')}</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="link-btn guest-login-guest"
            disabled={signingIn}
            onClick={onContinueAsGuest}
          >
            {t(locale, 'auth.guestBtn')}
          </button>
        </div>

        {errorMessage && (
          <div className="guest-danger-card" role="alert" style={{ width: '100%' }}>
            <span className="row-sq guest-danger-sq">
              <QIcon name="warning" size={20} />
            </span>
            <div className="grow" style={{ textAlign: 'start' }}>
              <div className="row-title">{t(locale, 'auth.errorTitle')}</div>
              <div className="row-sub">{errorMessage}</div>
            </div>
            <button
              type="button"
              className="btn danger sm aui-ripple"
              onClick={onGoogleSignIn}
            >
              {t(locale, 'common.retry')}
            </button>
          </div>
        )}
      </div>

      <p className="guest-login-legal">
        <span>{t(locale, 'auth.legalPrefix')} </span>
        <button
          type="button"
          className="link-btn"
          style={{ paddingInline: 0 }}
          onClick={() => setLegal('terms')}
        >
          {t(locale, 'auth.terms')}
        </button>
        <span> {t(locale, 'auth.and')} </span>
        <button
          type="button"
          className="link-btn"
          style={{ paddingInline: 0 }}
          onClick={() => setLegal('privacy')}
        >
          {PRIVACY_POLICY_LABEL[locale]}
        </button>
        <span>.</span>
      </p>

      {legal && (
        <LegalModal kind={legal} locale={locale} onClose={() => setLegal(null)} />
      )}
    </div>
  );
}
