'use client';

import {
  formatTicketCode,
  normalizeQueueCode,
  t,
  type GuestTicketStateResponse,
  type LocaleCode,
  type QueueRepository,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '@/lib/config';
import { D1AdapterError } from '@/lib/d1-adapter';
import { createSseClient, type SseClientHandle } from '@/lib/sse-client';
import {
  clearGuestTicketSession,
  getOrCreateGuestDeviceId,
  loadGuestTicketSession,
  saveGuestTicketSession,
} from '@/lib/storage';
import { CloseIcon, RefreshIcon, TicketIcon } from './Icons';

export interface GuestQueueViewProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  queueRepository: QueueRepository;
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
  onSwitchToOperator,
  onOpenSettings,
}: GuestQueueViewProps) {
  const [code, setCode] = useState('');
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketState, setTicketState] = useState<GuestTicketStateResponse | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const ticketTokenRef = useRef<string | null>(null);
  const sseRef = useRef<SseClientHandle | null>(null);

  useEffect(() => {
    ticketTokenRef.current = ticketState?.ticketToken ?? null;
  }, [ticketState?.ticketToken]);

  const silentRefreshGuestTicket = useCallback(
    async (ticketId: string) => {
      const token = ticketTokenRef.current;
      if (!token) return;
      try {
        const refreshed = await queueRepository.getGuestTicketState(ticketId, token);
        sseRef.current?.updateLastSeenVersion(refreshed.queue.version);
        ticketTokenRef.current = refreshed.ticketToken;
        setTicketState(refreshed);
        void saveGuestTicketSession({
          ticketId: refreshed.ticket.id,
          ticketToken: refreshed.ticketToken,
        });
      } catch (err) {
        if (err instanceof D1AdapterError && (err.status === 401 || err.status === 403 || err.status === 404)) {
          void clearGuestTicketSession();
        }
      }
    },
    [queueRepository],
  );

  // Restore saved Guest ticket once on mount (zero polling).
  useEffect(() => {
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
  }, [queueRepository]);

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
  const isTerminal =
    activeTicket?.status === 'completed' || activeTicket?.status === 'cancelled';

  // Self-healing Guest SSE stream while Ticket is active (zero /api polling).
  const activeStreamTicketId = activeTicket && !isTerminal ? activeTicket.id : null;
  useEffect(() => {
    const baseUrl = getApiBaseUrl();
    if (!activeStreamTicketId || !baseUrl) {
      return;
    }

    const handle = createSseClient({
      url: `${baseUrl}/v2/stream/tickets/${encodeURIComponent(activeStreamTicketId)}`,
      initialVersion: activeQueue?.version ?? null,
      skipInitialSync: true,
      getToken: async () => ticketTokenRef.current,
      onEvent: () => {
        void silentRefreshGuestTicket(activeStreamTicketId);
      },
      onSyncRequired: () => {
        void silentRefreshGuestTicket(activeStreamTicketId);
      },
    });
    sseRef.current = handle;

    return () => {
      handle.close();
      if (sseRef.current === handle) {
        sseRef.current = null;
      }
    };
    // Keep stream open across sliding token refreshes & state updates for the same active ticket.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStreamTicketId, silentRefreshGuestTicket]);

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

          <div className="ticket-card" data-testid="guest-ticket-card">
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
          <form onSubmit={(e) => void handleJoin(e)}>
            <div className="q-field">
              <label className="q-label" htmlFor="guestQueueCode">
                {t(locale, 'guest.codeLabel')}
              </label>
              <input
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
