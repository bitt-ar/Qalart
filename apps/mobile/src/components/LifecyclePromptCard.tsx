'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { LifecyclePromptKind } from '@/lib/lifecycle-prompts';
import { QIcon } from './QalartArt';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.qalart';

export interface LifecyclePromptCardProps {
  kind: LifecyclePromptKind;
  locale: LocaleCode;
  onAccept: () => void;
  onDismiss: () => void;
}

/**
 * Lifecycle prompts:
 * - External Support/promo banners are removed for Google Play Payments Policy compliance.
 * - Rating: Centered popup rating dialog opening the Google Play Store listing directly
 *   (zero review gating), with backdrop scrim, Escape, and outside-tap dismiss.
 */
export function LifecyclePromptCard({
  kind,
  locale,
  onAccept,
  onDismiss,
}: LifecyclePromptCardProps) {
  const isRating = kind === 'rating';

  useEffect(() => {
    if (!isRating) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRating, onDismiss]);

  if (!isRating) {
    return null;
  }

  const handleRate = () => {
    try {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // Best-effort external launch.
    }
    onAccept();
  };

  const ratingModal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'lifecycle.rateTitle')}
      data-testid="lifecycle-rating-card"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 950,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 20px',
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 360,
          margin: 0,
          padding: 20,
          borderRadius: 24,
          boxShadow: '0 16px 40px rgba(0, 0, 0, 0.24)',
        }}
      >
        <div
          className="row-card"
          style={{ padding: 0, border: 'none', background: 'transparent', boxShadow: 'none' }}
        >
          <span className="row-sq bg-butter">
            <QIcon name="star" size={20} />
          </span>
          <span className="row-txt">
            <span className="row-title">{t(locale, 'lifecycle.rateTitle')}</span>
            <span className="row-sub row-sub-wrap">{t(locale, 'lifecycle.rateBody')}</span>
          </span>
        </div>
        <div className="btn-row" style={{ marginTop: 16 }}>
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
            className="btn forest aui-ripple"
            data-testid="lifecycle-accept-btn"
            onClick={handleRate}
          >
            {t(locale, 'lifecycle.rateAction')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(ratingModal, document.body) : ratingModal;
}
