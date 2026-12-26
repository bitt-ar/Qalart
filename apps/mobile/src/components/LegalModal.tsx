'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { CloseIcon } from './Icons';

export type LegalKind = 'terms' | 'privacy';

interface LegalModalProps {
  kind: LegalKind;
  locale: LocaleCode;
  onClose: () => void;
}

export function LegalModal({ kind, locale, onClose }: LegalModalProps) {
  const isTerms = kind === 'terms';
  const title = t(locale, isTerms ? 'legal.termsTitle' : 'legal.privacyTitle');
  const sections = isTerms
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
    : [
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
      ];

  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <div>
          {sections.map((sec) => (
            <div className="legal-section" key={sec.h}>
              <h3>{sec.h}</h3>
              <p>{sec.p}</p>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="q-btn q-btn-forest q-btn-block"
          style={{ marginTop: 14 }}
          onClick={onClose}
        >
          {t(locale, 'common.ok')}
        </button>
      </div>
    </div>
  );
}
