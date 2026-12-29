'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { LifecyclePromptKind } from '@/lib/lifecycle-prompts';
import { QIcon } from './QalartArt';

const PROMO_CONNECT_URL = 'https://www.quantomatter.uk/';
const PROMO_CONNECT_IMAGE = '/assets/images/connect.webp';

export interface LifecyclePromptCardProps {
  kind: LifecyclePromptKind;
  locale: LocaleCode;
  onAccept: () => void;
  onDismiss: () => void;
}

/**
 * Lifecycle prompts:
 * - Support: The exact 9:16 "Connect & Support Me" promotional banner dialog from the
 *   previous Qalart app (`PromoConnectDialog`), opening quantomatter.uk on tap.
 * - Rating: Centered popup rating dialog with backdrop scrim, Escape, and outside-tap dismiss.
 */
export function LifecyclePromptCard({
  kind,
  locale,
  onAccept,
  onDismiss,
}: LifecyclePromptCardProps) {
  const isRating = kind === 'rating';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  if (!isRating) {
    const handleOpenPromo = () => {
      try {
        if (typeof window !== 'undefined' && typeof window.open === 'function') {
          window.open(PROMO_CONNECT_URL, '_blank', 'noopener,noreferrer');
        }
      } catch {
        // Best-effort external launch.
      }
      onAccept();
    };

    const modal = (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t(locale, 'lifecycle.supportTitle')}
        data-testid="lifecycle-support-card"
        onClick={(e) => {
          if (e.target === e.currentTarget) onDismiss();
        }}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 950,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 16px',
        }}
      >
        <div
          style={{
            position: 'relative',
            aspectRatio: '9 / 16',
            height: 'min(72vh, 560px)',
            maxWidth: 'min(85vw, 340px)',
            borderRadius: 20,
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.38)',
          }}
        >
          <button
            type="button"
            data-testid="lifecycle-accept-btn"
            aria-label={t(locale, 'lifecycle.supportAction')}
            onClick={handleOpenPromo}
            style={{
              display: 'block',
              width: '100%',
              height: '100%',
              padding: 0,
              margin: 0,
              border: 'none',
              borderRadius: 20,
              overflow: 'hidden',
              background: '#1E293B',
              cursor: 'pointer',
            }}
          >
            <img
              src={PROMO_CONNECT_IMAGE}
              alt={t(locale, 'lifecycle.supportTitle')}
              draggable={false}
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          </button>

          <button
            type="button"
            data-testid="lifecycle-dismiss-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onDismiss}
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              width: 36,
              height: 36,
              borderRadius: '50%',
              border: '1.5px solid rgba(255, 255, 255, 0.3)',
              background: 'rgba(0, 0, 0, 0.65)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 0,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.4)',
            }}
          >
            <QIcon name="close" size={20} />
          </button>
        </div>
      </div>
    );

    return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
  }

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
            onClick={onAccept}
          >
            {t(locale, 'lifecycle.rateAction')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(ratingModal, document.body) : ratingModal;
}
