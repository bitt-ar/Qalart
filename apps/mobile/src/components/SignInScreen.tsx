'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useState } from 'react';
import { SignInView } from '@/v3/screens/entry/SignInView';
import { LegalModal, type LegalKind } from './LegalModal';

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

  return (
    <>
      <SignInView
        locale={locale}
        title={t(locale, 'auth.title')}
        subtitle={LOGIN_SUBTITLE[locale]}
        errorTitle={t(locale, 'auth.errorTitle')}
        errorMessage={errorMessage}
        signingIn={signingIn}
        googleBtnLabel={t(locale, 'auth.googleBtn')}
        googleLoadingLabel={t(locale, 'auth.googleLoading')}
        retryLabel={t(locale, 'common.retry')}
        guestBtnLabel={t(locale, 'auth.guestBtn')}
        legalPrefix={t(locale, 'auth.legalPrefix')}
        termsLabel={t(locale, 'auth.terms')}
        andLabel={t(locale, 'auth.and')}
        privacyLabel={PRIVACY_POLICY_LABEL[locale]}
        backLabel={t(locale, 'common.back')}
        helpLabel={t(locale, 'common.help')}
        onGoogleSignIn={onGoogleSignIn}
        onContinueAsGuest={onContinueAsGuest}
        onOpenTerms={() => setLegal('terms')}
        onOpenPrivacy={() => setLegal('privacy')}
        onOpenHelp={() => setLegal('faq')}
        onBack={onBack}
      />

      {legal && (
        <LegalModal kind={legal} locale={locale} onClose={() => setLegal(null)} />
      )}
    </>
  );
}
