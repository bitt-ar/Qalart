'use client';

import {
  t,
  type LocaleCode,
  type ParsedJoinPayload,
  type PublicQueue,
  type PublicStore,
} from '@qalart/shared';
import { getSpecialtyMeta } from '@/lib/specialty';
import { QBizArt, QIcon } from './QalartArt';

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
 * Uses exact `qalart-design.css` classes and `QalartArt.tsx`'s `QBizArt` & `QIcon`.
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
  const queueMatches =
    queue !== null && queue.code.toUpperCase() === payload.code.toUpperCase();

  return (
    <div
      className="q-scrim deeplink-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'deeplink.title')}
      data-testid="deeplink-confirm-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !joining) onCancel();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title">{t(locale, 'deeplink.title')}</h2>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            disabled={joining}
            onClick={onCancel}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>

        <p className="dlg-text" style={{ marginBottom: 14 }}>
          {t(locale, 'deeplink.body')}
        </p>

        {loading ? (
          <div className="info-banner" role="status">
            {t(locale, 'deeplink.loading')}
          </div>
        ) : lookupError || !queue || !queueMatches ? (
          <div className="info-banner danger" role="alert">
            {lookupError ?? t(locale, 'deeplink.invalid')}
          </div>
        ) : (
          <div
            className={`deeplink-preview ${specialty.bgClass}`}
            data-testid="deeplink-store-preview"
          >
            <span
              className="biz-art"
              style={{ background: 'var(--card)' }}
              data-specialty-art={specialty.bizKey}
            >
              <QBizArt name={specialty.bizKey} size={34} />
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
                <span className="code-chip num">{payload.code}</span>
              </div>
            </div>
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn well"
            disabled={joining}
            onClick={onCancel}
          >
            {t(locale, 'deeplink.cancelBtn')}
          </button>
          <button
            type="button"
            className="btn forest q-solid-forest aui-ripple"
            disabled={loading || joining || !queueMatches || Boolean(lookupError)}
            onClick={onConfirm}
          >
            {joining ? t(locale, 'guest.joining') : t(locale, 'deeplink.confirmBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
