'use client';

import {
  formatTicketCode,
  normalizeQueueCode,
  t,
  type GuestTicketStateResponse,
  type LocaleCode,
  type PublicQueueLookupResponse,
  type PublicSubQueue,
  type QueueRepository,
  type SwitchSubQueueInput,
} from '@qalart/shared';
import { useEffect, useState } from 'react';
import { D1AdapterError } from '@/lib/d1-adapter';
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
      if (msg.includes('different main queue')) return t(locale, 'subq.errorWrongQueue');
      if (msg.includes('occupied')) return t(locale, 'subq.errorOccupied');
      if (msg.includes('hidden')) return t(locale, 'subq.errorHidden');
      if (msg.includes('sub-queue') && (msg.includes('capacity') || msg.includes('full'))) {
        return t(locale, 'subq.errorFull');
      }
      if (msg.includes('called or closed')) return t(locale, 'subq.switchLocked');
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
  const [pickerState, setPickerState] = useState<PublicQueueLookupResponse | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchCode, setSwitchCode] = useState('');
  const [pendingSwitch, setPendingSwitch] = useState<{ label: string; input: SwitchSubQueueInput } | null>(null);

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

  const completeJoin = async (targetCode: string, subQueueId?: string) => {
    setBusy(true);
    setError(null);
    try {
      const guestDeviceId = await getOrCreateGuestDeviceId();
      const joined = await queueRepository.joinQueueAsGuest({
        code: targetCode,
        guestDeviceId,
        ...(guestName.trim() ? { guestName: guestName.trim() } : {}),
        ...(subQueueId ? { subQueueId } : {}),
        locale,
      });
      setPickerState(null);
      setTicketState(joined);
      await saveGuestTicketSession({
        ticketId: joined.ticket.id,
        ticketToken: joined.ticketToken,
      });
    } catch (err) {
      setPickerState(null);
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
      const details = await queueRepository.lookupPublicQueueDetails(normalized);
      if (
        details &&
        !details.matchedSubQueue &&
        details.subQueuePickerEnabled &&
        details.availableSubQueues.length > 0
      ) {
        setPickerState(details);
        return;
      }
      await completeJoin(normalized);
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSwitch = async () => {
    if (!ticketState || !pendingSwitch) return;
    setError(null);
    setBusy(true);
    try {
      const switched = await queueRepository.switchTicketSubQueue(
        ticketState.ticket.id,
        ticketState.ticketToken,
        pendingSwitch.input,
      );
      setTicketState(switched);
      await saveGuestTicketSession({
        ticketId: switched.ticket.id,
        ticketToken: switched.ticketToken,
      });
      setPendingSwitch(null);
      setSwitchOpen(false);
      setSwitchCode('');
    } catch (err) {
      setPendingSwitch(null);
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
  const activeSubQueue = ticketState?.subQueue ?? null;
  const canSwitchSubQueue =
    activeTicket?.status === 'waiting' && Boolean(ticketState?.subQueuePickerEnabled);
  const switchOptions: PublicSubQueue[] = ticketState?.availableSubQueues ?? [];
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

          <div className="ticket-card" data-testid="guest-ticket-card">
            <div className="tk-head">
              <div>
                <div className="tk-label" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span>{t(locale, 'guest.ticketLabel')} · {activeQueue.code}</span>
                  {activeSubQueue && (
                    <span className="subq-badge" data-testid="guest-subqueue-badge">
                      {activeSubQueue.name}
                    </span>
                  )}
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
                  {canSwitchSubQueue && (
                    <button
                      type="button"
                      className="q-btn q-btn-surface"
                      data-testid="guest-change-subq-btn"
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setSwitchOpen(true);
                      }}
                    >
                      {t(locale, 'subq.changeBtn')}
                    </button>
                  )}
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

      {pickerState && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'subq.pickerTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerState(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'subq.pickerTitle')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setPickerState(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <p className="empty-body" style={{ maxWidth: 'none', marginBottom: 12 }}>
              {t(locale, 'subq.pickerBody')}
            </p>
            <div className="picker-list" data-testid="subqueue-picker-list">
              {pickerState.availableSubQueues.map((sq) => (
                <button
                  key={sq.id}
                  type="button"
                  className="picker-opt"
                  disabled={busy}
                  onClick={() => void completeJoin(pickerState.queue.code, sq.id)}
                >
                  <span>{sq.name}</span>
                  <span className="queue-code-pill num">{sq.code}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {switchOpen && !pendingSwitch && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'subq.switchTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSwitchOpen(false);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'subq.switchTitle')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSwitchOpen(false)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            {switchOptions.length > 0 && (
              <div className="picker-list" data-testid="switch-subqueue-list">
                {switchOptions.map((sq) => (
                  <button
                    key={sq.id}
                    type="button"
                    className="picker-opt"
                    disabled={busy}
                    onClick={() =>
                      setPendingSwitch({
                        label: sq.name,
                        input: { targetSubQueueId: sq.id },
                      })
                    }
                  >
                    <span>{sq.name}</span>
                    <span className="queue-code-pill num">{sq.code}</span>
                  </button>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const normalized = normalizeQueueCode(switchCode);
                if (!normalized) {
                  setError(t(locale, 'guest.errorInvalidCode'));
                  return;
                }
                setPendingSwitch({
                  label: normalized,
                  input: { targetSubQueueCode: normalized },
                });
              }}
            >
              <div className="q-field">
                <label className="q-label" htmlFor="switchSubQueueCode">
                  {t(locale, 'subq.switchCodeLabel')}
                </label>
                <input
                  id="switchSubQueueCode"
                  className="q-input code-input num"
                  autoCapitalize="characters"
                  maxLength={6}
                  placeholder={t(locale, 'guest.codePlaceholder')}
                  value={switchCode}
                  onChange={(e) =>
                    setSwitchCode(
                      e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 6),
                    )
                  }
                />
              </div>
              <button
                type="submit"
                className="q-btn q-btn-forest q-btn-block"
                disabled={busy || switchCode.length !== 6}
              >
                {t(locale, 'subq.changeBtn')}
              </button>
            </form>
          </div>
        </div>
      )}

      {pendingSwitch && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'subq.switchConfirmTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingSwitch(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'subq.switchConfirmTitle')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setPendingSwitch(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <p className="empty-body" style={{ maxWidth: 'none', marginBottom: 16 }}>
              {pendingSwitch.label} — {t(locale, 'subq.switchConfirmBody')}
            </p>
            <div className="q-btn-row">
              <button
                type="button"
                className="q-btn q-btn-well"
                disabled={busy}
                onClick={() => setPendingSwitch(null)}
              >
                {t(locale, 'common.cancel')}
              </button>
              <button
                type="button"
                className="q-btn q-btn-forest"
                disabled={busy}
                onClick={() => void handleConfirmSwitch()}
              >
                {t(locale, 'subq.switchConfirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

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
