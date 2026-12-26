'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { QIcon } from './QalartArt';

export type LegalKind = 'terms' | 'privacy' | 'faq';

interface LegalModalProps {
  kind: LegalKind;
  locale: LocaleCode;
  onClose: () => void;
}

export function LegalModal({ kind, locale, onClose }: LegalModalProps) {
  const title =
    kind === 'terms'
      ? t(locale, 'legal.termsTitle')
      : kind === 'privacy'
        ? t(locale, 'legal.privacyTitle')
        : t(locale, 'onboarding.help.title');

  const sections =
    kind === 'terms'
      ? [
          {
            h: t(locale, 'legal.termsSection1Title'),
            p: t(locale, 'legal.termsSection1Body'),
          },
          {
            h: t(locale, 'legal.termsSection2Title'),
            p: t(locale, 'legal.termsSection2Body'),
          },
          {
            h: t(locale, 'legal.termsSection3Title'),
            p: t(locale, 'legal.termsSection3Body'),
          },
        ]
      : kind === 'privacy'
        ? [
            {
              h: t(locale, 'legal.privacySection1Title'),
              p: t(locale, 'legal.privacySection1Body'),
            },
            {
              h: t(locale, 'legal.privacySection2Title'),
              p: t(locale, 'legal.privacySection2Body'),
            },
            {
              h: t(locale, 'legal.privacySection3Title'),
              p: t(locale, 'legal.privacySection3Body'),
            },
          ]
        : [
            {
              h: t(locale, 'onboarding.help.title'),
              p: t(locale, 'onboarding.help.body'),
            },
            {
              h: t(locale, 'settings.turnAlerts'),
              p: t(locale, 'onboarding.help.noBattery'),
            },
          ];

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>
        <div className="legal-body">
          {sections.map((sec) => (
            <div className="legal-block" key={sec.h}>
              <h3 className="legal-h">{sec.h}</h3>
              <p className="legal-p">{sec.p}</p>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn forest q-solid-forest sheet-full aui-ripple"
          onClick={onClose}
        >
          {t(locale, 'common.ok')}
        </button>
      </div>
    </div>
  );
}
