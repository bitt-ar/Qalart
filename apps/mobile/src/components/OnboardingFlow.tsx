'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useState } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { OnboardingView } from '@/v3/screens/entry/OnboardingView';
import { LegalModal } from './LegalModal';

interface OnboardingFlowProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  alertsBridge?: QalartAlertsBridge;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleAlarmMode?: (enabled: boolean) => void;
  onComplete: (notificationsEnabled: boolean) => void;
}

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

const ONBOARDING_ARIA_LABEL: Record<LocaleCode, { root: string; progress: string; step: string }> = {
  en: { root: 'Onboarding', progress: 'Onboarding progress', step: 'Step' },
  ar: { root: 'الجولة التعريفية', progress: 'تقدّم الجولة التعريفية', step: 'الخطوة' },
  fr: { root: 'Présentation', progress: 'Progression de la présentation', step: 'Étape' },
  es: { root: 'Introducción', progress: 'Progreso de la introducción', step: 'Paso' },
  de: { root: 'Einführung', progress: 'Fortschritt der Einführung', step: 'Schritt' },
  tr: { root: 'Başlangıç turu', progress: 'Başlangıç turu ilerlemesi', step: 'Adım' },
};

export function OnboardingFlow({
  locale,
  notificationsEnabled,
  alertsBridge = capacitorAlertsBridge,
  onToggleNotifications,
  onToggleAlarmMode,
  onComplete,
}: OnboardingFlowProps) {
  const [helpOpen, setHelpOpen] = useState(false);

  const slides = [
    {
      title: t(locale, 'onboarding.slide1.title'),
      body: t(locale, 'onboarding.slide1.body'),
    },
    {
      title: t(locale, 'onboarding.slide2.title'),
      body: t(locale, 'onboarding.slide2.body'),
    },
    {
      title: t(locale, 'onboarding.slide3.title'),
      body: t(locale, 'onboarding.slide3.body'),
    },
    {
      title: t(locale, 'onboarding.slide4.title'),
      body: t(locale, 'onboarding.slide4.body'),
    },
  ];

  const handleToggleNotifications = (next: boolean) => {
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
  };

  const labels = ONBOARDING_ARIA_LABEL[locale];

  return (
    <OnboardingView
      locale={locale}
      slides={slides}
      ariaRootLabel={labels.root}
      ariaProgressLabel={labels.progress}
      stepLabel={labels.step}
      helpLabel={t(locale, 'common.help')}
      skipLabel={t(locale, 'common.skip')}
      nextLabel={t(locale, 'common.next')}
      getStartedLabel={t(locale, 'onboarding.getStarted')}
      notifTitle={notificationsEnabled ? NOTIF_ON_LABEL[locale] : NOTIF_OFF_LABEL[locale]}
      notifHint={t(locale, 'onboarding.slide4.body')}
      notificationsEnabled={notificationsEnabled}
      helpOpen={helpOpen}
      onOpenHelp={() => setHelpOpen(true)}
      onCloseHelp={() => setHelpOpen(false)}
      onToggleNotifications={handleToggleNotifications}
      onSkip={() => onComplete(notificationsEnabled)}
      onComplete={() => onComplete(notificationsEnabled)}
      helpSlot={
        <LegalModal kind="faq" locale={locale} onClose={() => setHelpOpen(false)} />
      }
    />
  );
}
