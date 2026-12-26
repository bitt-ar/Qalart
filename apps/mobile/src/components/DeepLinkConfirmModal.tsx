'use client';

import {
  t,
  type LocaleCode,
  type ParsedJoinPayload,
  type PublicQueue,
  type PublicStore,
} from '@qalart/shared';
import { CloseIcon } from './Icons';
import { SpecialtyArtwork, getSpecialtyMeta } from './SpecialtyArtwork';

export interface DeepLinkConfirmModalProps {
  locale: LocaleCode;
  payload: ParsedJoinPayload;
  loading: boolean;
  joining: boolean;
  lookupError: string | null;
  queue: PublicQueue | null;
  store: PublicStore | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation modal shown whenever an external `qalart://join` deep link arrives.
 * Never auto-joins from external apps: displays the verified store & queue name first.
 */
export function DeepLinkConfirmModal({
  locale,
  payload,
  loading,
  joining,
  lookupError,
  queue,
  store,
  onConfirm,
  onCancel,
}: DeepLinkConfirmModalProps) {
  const specialty = getSpecialtyMeta(store?.specialty);

  return (
    <div
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'deeplink.title')}
      data-testid="deeplink-confirm-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !joining) onCancel();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'deeplink.title')}</h2>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            disabled={joining}
            onClick={onCancel}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <p className="empty-body" style={{ maxWidth: 'none', marginBottom: 14 }}>
          {t(locale, 'deeplink.body')}
        </p>

        {loading ? (
          <div className="info-banner" role="status">
            {t(locale, 'deeplink.loading')}
          </div>
        ) : lookupError || !queue ? (
          <div className="info-banner danger" role="alert">
            {lookupError ?? t(locale, 'deeplink.invalid')}
          </div>
        ) : (
          <div
            className="deeplink-preview"
            style={{ background: specialty.accentBg }}
            data-testid="deeplink-store-preview"
          >
            <span className="biz-art" style={{ background: 'var(--card)' }}>
              <SpecialtyArtwork specialty={store?.specialty} size={34} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="tk-label" style={{ marginBottom: 2 }}>
                {t(locale, 'deeplink.storeLabel')}
              </div>
              <div className="deeplink-store-name">
                {store?.displayName ?? queue.name}
              </div>
              <div className="deeplink-meta">
                <span>
                  {t(locale, 'deeplink.queueLabel')}: <strong>{queue.name}</strong>
                </span>
                <span className="queue-code-pill num">{payload.code}</span>
              </div>
            </div>
          </div>
        )}

        <div className="q-btn-row" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="q-btn q-btn-well"
            disabled={joining}
            onClick={onCancel}
          >
            {t(locale, 'deeplink.cancelBtn')}
          </button>
          <button
            type="button"
            className="q-btn q-btn-forest"
            disabled={loading || joining || !queue || Boolean(lookupError)}
            onClick={onConfirm}
          >
            {joining ? t(locale, 'guest.joining') : t(locale, 'deeplink.confirmBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
