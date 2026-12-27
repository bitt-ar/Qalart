'use client';

import { t, type LocaleCode } from '@qalart/shared';
import type { LifecyclePromptKind } from '@/lib/lifecycle-prompts';
import { QIcon } from './QalartArt';

export interface LifecyclePromptCardProps {
  kind: LifecyclePromptKind;
  locale: LocaleCode;
  onAccept: () => void;
  onDismiss: () => void;
}

/**
 * Cozy, respectful, non-blocking inline home-screen card for Support / Donation
 * and In-App Rating prompts. Never stacks and never overlays active flows.
 */
export function LifecyclePromptCard({
  kind,
  locale,
  onAccept,
  onDismiss,
}: LifecyclePromptCardProps) {
  const isRating = kind === 'rating';
  return (
    <section
      className="card"
      role="region"
      aria-label={
        isRating ? t(locale, 'lifecycle.rateTitle') : t(locale, 'lifecycle.supportTitle')
      }
      data-testid={isRating ? 'lifecycle-rating-card' : 'lifecycle-support-card'}
      style={{ marginTop: 14, marginBottom: 4 }}
    >
      <div className="row-card" style={{ padding: 0, border: 'none', background: 'transparent', boxShadow: 'none' }}>
        <span className={`row-sq ${isRating ? 'bg-butter' : 'bg-mint'}`}>
          <QIcon name={isRating ? 'star' : 'sparkles'} size={20} />
        </span>
        <span className="row-txt">
          <span className="row-title">
            {isRating ? t(locale, 'lifecycle.rateTitle') : t(locale, 'lifecycle.supportTitle')}
          </span>
          <span className="row-sub">
            {isRating ? t(locale, 'lifecycle.rateBody') : t(locale, 'lifecycle.supportBody')}
          </span>
        </span>
      </div>
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn soft aui-ripple"
          data-testid="lifecycle-dismiss-btn"
          onClick={onDismiss}
        >
          {t(locale, 'lifecycle.maybeLater')}
        </button>
        <button
          type="button"
          className="btn forest q-solid-forest aui-ripple"
          data-testid="lifecycle-accept-btn"
          onClick={onAccept}
        >
          {isRating ? t(locale, 'lifecycle.rateAction') : t(locale, 'lifecycle.supportAction')}
        </button>
      </div>
    </section>
  );
}
