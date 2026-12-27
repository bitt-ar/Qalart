'use client';

import {
  t,
  type LocaleCode,
  type ParsedJoinPayload,
  type PublicQueue,
  type PublicStore,
} from '@qalart/shared';
import { useEffect } from 'react';
import { getSpecialtyMeta } from '@/lib/specialty';
import { QBizArt } from './QalartArt';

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
 * Confirmation bottom sheet shown whenever an external `qalart://join` deep link arrives.
 * Never auto-joins from external apps: displays the verified store & queue name first.
 * Follows exact `qalart-app.html` sheet structure (no `×` close button, full-width primary
 * `.btn.forest.block` + quiet centered `.link-btn` cancel action below).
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !joining) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [joining, onCancel]);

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
          <div className="sheet-head-left">
            <h2 className="sheet-title">{t(locale, 'deeplink.title')}</h2>
          </div>
        </div>

        {loading ? (
          <div className="info-banner" role="status">
            {t(locale, 'deeplink.loading')}
          </div>
        ) : lookupError || !queue || !queueMatches ? (
          <div className="info-banner danger" role="alert">
            {lookupError ?? t(locale, 'deeplink.invalid')}
          </div>
        ) : (
          <div className="card-group" data-testid="deeplink-store-preview">
            <div className="row-card">
              <span
                className={`biz-art ${specialty.bgClass}`}
                data-specialty-art={specialty.bizKey}
              >
                <QBizArt name={specialty.bizKey} size={34} />
              </span>
              <span className="row-txt">
                <span className="row-title">
                  {store?.displayName ?? queue.name}
                </span>
                <span className="row-sub">
                  {t(locale, 'deeplink.queueLabel')}: <strong>{queue.name}</strong>
                </span>
              </span>
              <span className="code-chip num">{payload.code}</span>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, marginTop: 16 }}>
          <button
            type="button"
            className="btn forest q-solid-forest sheet-full aui-ripple"
            disabled={loading || joining || !queueMatches || Boolean(lookupError)}
            onClick={onConfirm}
          >
            {joining ? t(locale, 'guest.joining') : t(locale, 'deeplink.confirmBtn')}
          </button>
          <button
            type="button"
            className="link-btn"
            style={{ color: 'var(--muted)' }}
            disabled={joining}
            onClick={onCancel}
          >
            {t(locale, 'deeplink.cancelBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
