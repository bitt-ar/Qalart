'use client';

import {
  formatTicketCode,
  normalizeQueueCode,
  t,
  type GuestTicketStateResponse,
  type LocaleCode,
  type QueueRepository,
} from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import { D1AdapterError } from '@/lib/d1-adapter';
import { capacitorQrScannerBridge, type QrScannerBridge } from '@/lib/qr-scanner';
import {
  clearGuestTicketSession,
  getOrCreateGuestDeviceId,
  loadGuestTicketSession,
  saveGuestTicketSession,
} from '@/lib/storage';
import { CloseIcon, QrIcon, RefreshIcon, TicketIcon } from './Icons';
import { SpecialtyArtwork, getSpecialtyMeta } from './SpecialtyArtwork';

export interface GuestQueueViewProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  queueRepository: QueueRepository;
  qrScannerBridge?: QrScannerBridge;
  initialTicketState?: GuestTicketStateResponse | null;
  onSwitchToOperator: () => void;
  onOpenSettings: () => void;
}

function mapGuestError(locale: LocaleCode, err: unknown): string {
  if (err instanceof D1AdapterError) {
    if (err.status === 404) return t(locale, 'guest.errorNotFound');
    if (err.status === 403) return t(locale, 'guest.errorBanned');
    if (err.status === 409) {
      const msg = err.message.toLowerCase();
      if (msg.includes('paused')) return t(locale, 'guest.errorPaused');
      if (msg.includes('closed')) return t(locale, 'guest.errorClosed');
      if (msg.includes('capacity')) return t(locale, 'guest.errorFull');
      return err.message;
    }
    if (err.status === 400) return t(locale, 'guest.errorInvalidCode');
  }
  return t(locale, 'queue.errorGeneric');
}

export function GuestQueueView({
  locale,
  notificationsEnabled,
  queueRepository,
  qrScannerBridge = capacitorQrScannerBridge,
  initialTicketState = null,
  onSwitchToOperator,
  onOpenSettings,
}: GuestQueueViewProps) {
  const [code, setCode] = useState('');
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [ticketState, setTicketState] = useState<GuestTicketStateResponse | null>(
    initialTicketState,
  );
  const [confirmCancel, setConfirmCancel] = useState(false);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialTicketState) {
      setTicketState(initialTicketState);
    }
  }, [initialTicketState]);

  // Restore saved Guest ticket once on mount (zero polling).
  useEffect(() => {
    if (initialTicketState) return;
    let cancelled = false;
    void loadGuestTicketSession().then(async (session) => {
      if (!session || cancelled) return;
      try {
        const refreshed = await queueRepository.getGuestTicketState(
          session.ticketId,
          session.ticketToken,
        );
        if (cancelled) return;
        setTicketState(refreshed);
        void saveGuestTicketSession({
          ticketId: refreshed.ticket.id,
          ticketToken: refreshed.ticketToken,
        });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof D1AdapterError && (err.status === 401 || err.status === 403 || err.status === 404)) {
          void clearGuestTicketSession();
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialTicketState, queueRepository]);

  const handleScanQr = async () => {
    setError(null);
    setScanNotice(null);
    const result = await qrScannerBridge.scanJoinCode({
      promptText: t(locale, 'scanner.prompt'),
      invalidQrText: t(locale, 'scanner.invalidQr'),
      manualFallbackText: t(locale, 'scanner.manualFallback'),
      torchText: t(locale, 'scanner.torch'),
      closeText: t(locale, 'scanner.close'),
    });
    if (result.cancelled) return;
    if (result.fallbackToManual) {
      if ('unavailable' in result && result.unavailable) {
        setScanNotice(t(locale, 'scanner.unavailable'));
      }
      codeInputRef.current?.focus();
      return;
    }

    setBusy(true);
    try {
      const guestDeviceId = await getOrCreateGuestDeviceId();
      const joined = await queueRepository.joinQueueAsGuest({
        code: result.code,
        guestDeviceId,
        ...(result.inviteToken ? { inviteToken: result.inviteToken } : {}),
        ...(guestName.trim() ? { guestName: guestName.trim() } : {}),
        locale,
      });
      setTicketState(joined);
      await saveGuestTicketSession({
        ticketId: joined.ticket.id,
        ticketToken: joined.ticketToken,
      });
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = normalizeQueueCode(code);
    if (!normalized) {
      setError(t(locale, 'guest.errorInvalidCode'));
      return;
    }
    setBusy(true);
    try {
      const guestDeviceId = await getOrCreateGuestDeviceId();
      const joined = await queueRepository.joinQueueAsGuest({
        code: normalized,
        guestDeviceId,
        ...(guestName.trim() ? { guestName: guestName.trim() } : {}),
        locale,
      });
      setTicketState(joined);
      await saveGuestTicketSession({
        ticketId: joined.ticket.id,
        ticketToken: joined.ticketToken,
      });
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    if (!ticketState) return;
    setError(null);
    setBusy(true);
    try {
      const refreshed = await queueRepository.getGuestTicketState(
        ticketState.ticket.id,
        ticketState.ticketToken,
      );
      setTicketState(refreshed);
      await saveGuestTicketSession({
        ticketId: refreshed.ticket.id,
        ticketToken: refreshed.ticketToken,
      });
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!ticketState) return;
    setError(null);
    setBusy(true);
    try {
      const cancelled = await queueRepository.cancelGuestTicket(
        ticketState.ticket.id,
        ticketState.ticketToken,
      );
      setTicketState(cancelled);
      await clearGuestTicketSession();
      setConfirmCancel(false);
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const activeTicket = ticketState?.ticket ?? null;
  const activeQueue = ticketState?.queue ?? null;
  const activeStore = ticketState?.store ?? null;
  const specMeta = getSpecialtyMeta(activeStore?.specialty);
  const isTerminal =
    activeTicket?.status === 'completed' || activeTicket?.status === 'cancelled';

  const statusText = activeTicket
    ? activeTicket.status === 'called'
      ? t(locale, 'guest.statusCalled')
      : activeTicket.status === 'en_route'
        ? t(locale, 'guest.statusEnRoute')
        : activeTicket.status === 'completed'
          ? t(locale, 'guest.statusCompleted')
          : activeTicket.status === 'cancelled'
            ? t(locale, 'guest.statusCancelled')
            : t(locale, 'guest.statusWaiting')
    : '';

  const stepIndex =
    activeTicket?.status === 'completed'
      ? 2
      : activeTicket?.status === 'called' || activeTicket?.status === 'en_route'
        ? 1
        : 0;

  return (
    <div style={{ maxWidth: 620, margin: '0 auto' }}>
      <section className="hero-card" aria-label={t(locale, 'guest.title')}>
        <div>
          <div className="hero-label">{t(locale, 'guest.badge')}</div>
          <h1 className="hero-metric" style={{ fontSize: 'clamp(22px, 5vw, 28px)' }}>
            {activeTicket ? activeQueue?.name ?? t(locale, 'guest.activeTicketTitle') : t(locale, 'guest.title')}
          </h1>
        </div>
        <button
          type="button"
          className="hero-waiting"
          onClick={onOpenSettings}
        >
          {t(locale, notificationsEnabled ? 'guest.alertsStatusOn' : 'guest.alertsStatusOff')}
        </button>
      </section>

      {error && (
        <div className="info-banner danger" role="alert">
          {error}
        </div>
      )}

      {ticketState && activeTicket && activeQueue ? (
        <section aria-label={t(locale, 'guest.activeTicketTitle')}>
          {ticketState.reopened && !isTerminal && (
            <div className="info-banner">{t(locale, 'guest.reopenedBanner')}</div>
          )}
          {(activeTicket.status === 'called' || activeTicket.status === 'en_route') && (
            <div className="info-banner mint" role="status">
              {t(locale, 'guest.calledBanner')}
            </div>
          )}

          <div
            className="ticket-card"
            data-testid="guest-ticket-card"
            data-specialty={specMeta.id}
          >
            <div className={`ticket-specialty-strip ${specMeta.toneClass}`}>
              <span className="ticket-spec-art">
                <SpecialtyArtwork specialty={specMeta.id} size={26} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="ticket-spec-store">
                  {activeStore?.displayName ?? activeQueue.name}
                </div>
                <div className="ticket-spec-type">{t(locale, specMeta.nameKey)}</div>
              </div>
            </div>

            <div className="tk-head">
              <div>
                <div className="tk-label">
                  {t(locale, 'guest.ticketLabel')} · {activeQueue.code}
                </div>
                <div className="tk-code num">{activeTicket.code}</div>
                {activeTicket.guestName && (
                  <div className="tk-name">{activeTicket.guestName}</div>
                )}
              </div>
              <span className={`status-pill ${activeTicket.status}`}>{statusText}</span>
            </div>

            {!isTerminal && (
              <div className="step-bar" aria-label="Ticket progress">
                {[
                  t(locale, 'guest.statusWaiting'),
                  t(locale, 'guest.statusCalled'),
                  t(locale, 'guest.statusCompleted'),
                ].map((label, idx) => (
                  <div
                    key={label}
                    className={`step${idx === stepIndex ? ' active' : idx < stepIndex ? ' done' : ''}`}
                  >
                    <span className="step-dot num">{idx + 1}</span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="tk-dash" />

            <div className="tk-grid">
              <div className="tk-stat">
                <span className="k">{t(locale, 'guest.aheadLabel')}</span>
                <span className="v num">{ticketState.aheadCount}</span>
              </div>
              <div className="tk-stat">
                <span className="k">{t(locale, 'guest.nowServingLabel')}</span>
                <span className="v num">
                  {activeQueue.nowServingSeq > 0
                    ? formatTicketCode(activeQueue.nowServingSeq)
                    : '—'}
                </span>
              </div>
            </div>

            <div className="q-btn-row">
              {!isTerminal ? (
                <>
                  <button
                    type="button"
                    className="q-btn q-btn-well"
                    disabled={busy}
                    onClick={() => void handleRefresh()}
                  >
                    <RefreshIcon size={16} />
                    <span>{t(locale, 'queue.refreshBtn')}</span>
                  </button>
                  <button
                    type="button"
                    className="q-btn q-btn-danger-soft"
                    disabled={busy}
                    onClick={() => setConfirmCancel(true)}
                  >
                    {t(locale, 'guest.cancelTicketBtn')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="q-btn q-btn-forest q-btn-block"
                  onClick={() => {
                    setTicketState(null);
                    setCode('');
                    void clearGuestTicketSession();
                  }}
                >
                  {t(locale, 'guest.newJoinBtn')}
                </button>
              )}
            </div>
          </div>
        </section>
      ) : (
        <section className="q-card" aria-label={t(locale, 'guest.joinTitle')}>
          <div className="section-head" style={{ marginBottom: 14 }}>
            <h2 className="section-title">{t(locale, 'guest.joinTitle')}</h2>
            <TicketIcon size={20} />
          </div>

          <button
            type="button"
            className="q-btn q-btn-forest q-btn-block"
            style={{ marginBottom: 14 }}
            disabled={busy}
            onClick={() => void handleScanQr()}
          >
            <QrIcon size={18} />
            <span>{t(locale, 'guest.scanQrBtn')}</span>
          </button>

          {scanNotice && (
            <div className="info-banner" role="status">
              {scanNotice}
            </div>
          )}

          <form onSubmit={(e) => void handleJoin(e)}>
            <div className="q-field">
              <label className="q-label" htmlFor="guestQueueCode">
                {t(locale, 'guest.codeLabel')}
              </label>
              <input
                ref={codeInputRef}
                id="guestQueueCode"
                className="q-input code-input num"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={6}
                placeholder={t(locale, 'guest.codePlaceholder')}
                value={code}
                onChange={(e) =>
                  setCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 6),
                  )
                }
              />
            </div>
            <div className="q-field">
              <label className="q-label" htmlFor="guestNameInput">
                {t(locale, 'guest.nameLabel')}
              </label>
              <input
                id="guestNameInput"
                className="q-input"
                maxLength={60}
                placeholder={t(locale, 'guest.namePlaceholder')}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="q-btn q-btn-forest q-btn-block"
              disabled={busy || code.length !== 6}
            >
              {busy ? t(locale, 'guest.joining') : t(locale, 'guest.joinBtn')}
            </button>
          </form>
        </section>
      )}

      <div className="section-head" style={{ marginTop: 18 }}>
        <span className="queue-hint" style={{ margin: 0 }}>
          {t(locale, 'guest.noTicketBody')}
        </span>
        <button
          type="button"
          className="q-btn q-btn-well q-btn-sm"
          onClick={onSwitchToOperator}
        >
          {t(locale, 'guest.signInOperator')}
        </button>
      </div>

      {confirmCancel && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'guest.cancelConfirmTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmCancel(false);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'guest.cancelConfirmTitle')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setConfirmCancel(false)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <p className="empty-body" style={{ maxWidth: 'none', marginBottom: 16 }}>
              {t(locale, 'guest.cancelConfirmBody')}
            </p>
            <div className="q-btn-row">
              <button
                type="button"
                className="q-btn q-btn-well"
                disabled={busy}
                onClick={() => setConfirmCancel(false)}
              >
                {t(locale, 'guest.keepTicketBtn')}
              </button>
              <button
                type="button"
                className="q-btn q-btn-danger-soft"
                disabled={busy}
                onClick={() => void handleConfirmCancel()}
              >
                {t(locale, 'guest.cancelTicketBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
