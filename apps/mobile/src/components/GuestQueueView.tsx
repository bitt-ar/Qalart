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
import { QFxCounter, QIcon, QScene, QTicketArt } from './QalartArt';

export interface GuestQueueViewProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  queueRepository: QueueRepository;
  onToggleNotifications?: (enabled: boolean) => void;
  openJoinRequestSeq?: number;
  openPassRequestSeq?: number;
  onSwitchToOperator?: () => void;
  onOpenSettings?: () => void;
}

const ACTIVE_PASSES_LABEL: Record<LocaleCode, string> = {
  en: 'Active passes',
  ar: 'التذاكر النشطة',
  fr: 'Pass actifs',
  es: 'Pases activos',
  de: 'Aktive Pässe',
  tr: 'Aktif biletler',
};

const NO_ACTIVE_PASSES_LABEL: Record<LocaleCode, string> = {
  en: 'No active passes',
  ar: 'لا توجد تذاكر نشطة',
  fr: 'Aucun pass actif',
  es: 'Sin pases activos',
  de: 'Keine aktiven Pässe',
  tr: 'Aktif bilet yok',
};

const YOUR_PASS_LABEL: Record<LocaleCode, string> = {
  en: 'Your Pass',
  ar: 'تذكرتك',
  fr: 'Votre pass',
  es: 'Tu pase',
  de: 'Dein Pass',
  tr: 'Biletiniz',
};

const STEP_JOINED: Record<LocaleCode, string> = {
  en: 'Joined',
  ar: 'تم الانضمام',
  fr: 'Rejoint',
  es: 'Unido',
  de: 'Beigetreten',
  tr: 'Katıldı',
};

const STEP_WAITING: Record<LocaleCode, string> = {
  en: 'Waiting',
  ar: 'انتظار',
  fr: 'En attente',
  es: 'Esperando',
  de: 'Warten',
  tr: 'Bekliyor',
};

const STEP_READY: Record<LocaleCode, string> = {
  en: 'Ready',
  ar: 'جاهز',
  fr: 'Prêt',
  es: 'Listo',
  de: 'Bereit',
  tr: 'Hazır',
};

function mapGuestError(locale: LocaleCode, err: unknown): string {
  if (err instanceof D1AdapterError) {
    if (err.status === 401) return t(locale, 'auth.sessionExpired');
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

function statusChipTone(status: string): string {
  if (status === 'called' || status === 'en_route') return 'mint';
  if (status === 'completed') return 'sky';
  if (status === 'cancelled') return 'danger';
  return 'butter';
}

export function GuestQueueView({
  locale,
  notificationsEnabled,
  queueRepository,
  onToggleNotifications,
  openJoinRequestSeq = 0,
  openPassRequestSeq = 0,
}: GuestQueueViewProps) {
  const [view, setView] = useState<'home' | 'pass'>('home');
  const [joinSheetOpen, setJoinSheetOpen] = useState(false);
  const [code, setCode] = useState('');
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketState, setTicketState] = useState<GuestTicketStateResponse | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const ticketTokenRef = useRef<string | null>(null);
  const sseRef = useRef<SseClientHandle | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localeRef = useRef<LocaleCode>(locale);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    ticketTokenRef.current = ticketState?.ticketToken ?? null;
  }, [ticketState?.ticketToken]);

  const cancelScheduledRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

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
          cancelScheduledRefresh();
          sseRef.current?.close();
          sseRef.current = null;
          ticketTokenRef.current = null;
          setTicketState(null);
          setView('home');
          setError(mapGuestError(localeRef.current, err));
          void clearGuestTicketSession();
        }
      }
    },
    [cancelScheduledRefresh, queueRepository],
  );

  const scheduleSilentRefresh = useCallback(
    (ticketId: string) => {
      cancelScheduledRefresh();
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        void silentRefreshGuestTicket(ticketId);
      }, 300);
    },
    [cancelScheduledRefresh, silentRefreshGuestTicket],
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
        if (
          err instanceof D1AdapterError &&
          (err.status === 401 || err.status === 403 || err.status === 404)
        ) {
          void clearGuestTicketSession();
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [queueRepository]);

  useEffect(() => {
    if (openJoinRequestSeq > 0) {
      setError(null);
      setJoinSheetOpen(true);
    }
  }, [openJoinRequestSeq]);

  useEffect(() => {
    if (openPassRequestSeq > 0 && ticketState) {
      setView('pass');
    }
  }, [openPassRequestSeq, ticketState]);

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
      setJoinSheetOpen(false);
      setView('pass');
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
        scheduleSilentRefresh(activeStreamTicketId);
      },
      onSyncRequired: () => {
        cancelScheduledRefresh();
        void silentRefreshGuestTicket(activeStreamTicketId);
      },
    });
    sseRef.current = handle;

    return () => {
      cancelScheduledRefresh();
      handle.close();
      if (sseRef.current === handle) {
        sseRef.current = null;
      }
    };
    // Keep stream open across sliding token refreshes & state updates for the same active ticket.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStreamTicketId, cancelScheduledRefresh, scheduleSilentRefresh, silentRefreshGuestTicket]);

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
    activeTicket?.status === 'called' ||
    activeTicket?.status === 'en_route' ||
    activeTicket?.status === 'completed'
      ? 2
      : 1;

  const aheadCount = ticketState?.aheadCount ?? 0;
  const shownPeople = Math.min(aheadCount, 5);

  const renderJoinSheet = () => {
    if (!joinSheetOpen) return null;
    return (
      <div
        className="q-scrim open"
        role="dialog"
        aria-modal="true"
        aria-label={t(locale, 'guest.joinTitle')}
        onClick={(e) => {
          if (e.target === e.currentTarget) setJoinSheetOpen(false);
        }}
      >
        <div className="q-sheet open">
          <div className="sheet-grip" />
          <div className="sheet-head">
            <h2 className="sheet-title">{t(locale, 'guest.joinTitle')}</h2>
            <button
              type="button"
              className="icon-btn flat"
              aria-label={t(locale, 'common.close')}
              onClick={() => setJoinSheetOpen(false)}
            >
              <QIcon name="close" size={18} />
            </button>
          </div>

          <form className="jn" onSubmit={(e) => void handleJoin(e)}>
            <div className="empty-art" style={{ width: 132, marginBottom: 4 }}>
              <QScene name="tour_queue" />
            </div>
            <p className="jn-sub">{t(locale, 'guest.noTicketBody')}</p>

            <label
              className="label"
              htmlFor="guestQueueCode"
              style={{ alignSelf: 'flex-start' }}
            >
              {t(locale, 'guest.codeLabel')}
            </label>
            <div className="jn-code" style={{ marginBottom: 12 }}>
              <input
                id="guestQueueCode"
                className="jn-input"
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
              <div className="jn-boxes" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, idx) => {
                  const ch = code[idx] ?? '';
                  const isNext = idx === code.length && code.length < 6;
                  return (
                    <span
                      key={idx}
                      className={`jn-box num${ch ? ' on' : ''}${isNext ? ' next' : ''}${idx === 3 ? ' split' : ''}`}
                    >
                      {ch}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="field" style={{ width: '100%', textAlign: 'start' }}>
              <label className="label" htmlFor="guestNameInput">
                {t(locale, 'guest.nameLabel')}
              </label>
              <input
                id="guestNameInput"
                className="input"
                maxLength={60}
                placeholder={t(locale, 'guest.namePlaceholder')}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </div>

            {error && (
              <div className="form-err jn-err" role="alert" style={{ width: '100%', textAlign: 'start' }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn forest q-solid-forest sheet-full jn-go aui-ripple"
              disabled={busy || code.length !== 6}
            >
              <QIcon name="ticket" size={17} />
              <span>{busy ? t(locale, 'guest.joining') : t(locale, 'guest.joinBtn')}</span>
            </button>
          </form>
        </div>
      </div>
    );
  };

  // ---------- GUEST PASS SUB-VIEW (1:1 renderGuestPass) ----------
  if (view === 'pass' && ticketState && activeTicket && activeQueue) {
    const isCalled =
      activeTicket.status === 'called' || activeTicket.status === 'en_route';
    const isCompleted = activeTicket.status === 'completed';
    const isCancelled = activeTicket.status === 'cancelled';

    return (
      <div className="guest-sub">
        <div className="sub-top">
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={() => setView('home')}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <div className="sub-title">{YOUR_PASS_LABEL[locale]}</div>
          <div className="sub-act">
            <span className="sub-spacer" />
          </div>
        </div>

        <div className="screen guest-pass-body">
          <div className="aui-stagger">
            {/* 3-Step Animated Stepper */}
            {!isCancelled && (
              <div className="step-bar" aria-label="Ticket progress">
                {[
                  STEP_JOINED[locale],
                  STEP_WAITING[locale],
                  STEP_READY[locale],
                ].map((label, idx) => (
                  <div
                    key={label}
                    className={`step${idx === stepIndex ? ' active' : idx < stepIndex ? ' done' : ''}`}
                  >
                    <span className="step-dot num">
                      {idx < stepIndex ? <QIcon name="check" size={15} /> : idx + 1}
                    </span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="info-banner danger" role="alert">
                {error}
              </div>
            )}
            {ticketState.reopened && !isTerminal && (
              <div className="info-banner">{t(locale, 'guest.reopenedBanner')}</div>
            )}
            {isCalled && (
              <div className="info-banner mint" role="status">
                {t(locale, 'guest.calledBanner')}
              </div>
            )}

            <div className="ticket-card pass-ticket" data-testid="guest-ticket-card">
              <div className="pass-biz-art">
                <QTicketArt bizType="cafe" />
                <span className="pass-biz-lbl">{activeQueue.name}</span>
              </div>

              <div className="tk-head">
                <div>
                  <div className="tk-label">
                    {t(locale, 'guest.ticketLabel')} · {activeQueue.code}
                  </div>
                  <div className="tk-code num">{activeTicket.code}</div>
                  <div className="tk-name">
                    {activeTicket.guestName
                      ? `${activeTicket.guestName} · ${activeQueue.name}`
                      : activeQueue.name}
                  </div>
                </div>
                <span className={`chip ${statusChipTone(activeTicket.status)}`}>
                  {statusText}
                </span>
              </div>

              <div className="tk-dash" />

              {isCalled ? (
                <div className="pass-note mint" style={{ marginBottom: 12 }}>
                  <QIcon name="bell" size={20} />
                  <span>{t(locale, 'guest.statusCalled')}</span>
                </div>
              ) : isCompleted ? (
                <div className="pass-note sky" style={{ marginBottom: 12 }}>
                  <QIcon name="check" size={20} />
                  <span>{t(locale, 'guest.statusCompleted')}</span>
                </div>
              ) : isCancelled ? (
                <div className="pass-note" style={{ marginBottom: 12 }}>
                  <QIcon name="archive" size={20} />
                  <span>{t(locale, 'guest.statusCancelled')}</span>
                </div>
              ) : (
                <div
                  className="fx-queue"
                  role="img"
                  aria-label={t(locale, 'guest.peopleAheadAria').replace('{count}', String(aheadCount))}
                >
                  <span className="fx-path" />
                  <span className="fx-you">{t(locale, 'guest.you')}</span>
                  {aheadCount > shownPeople && (
                    <b className="num">+{aheadCount - shownPeople}</b>
                  )}
                  {Array.from({ length: shownPeople }).map((_, i) => (
                    <i key={i} style={{ ['--n' as string]: shownPeople - i }} />
                  ))}
                  <span className="fx-counter">
                    <QFxCounter size={26} />
                  </span>
                </div>
              )}

              <div className="pass-nums">
                <div>
                  <div className="v num">{aheadCount}</div>
                  <div className="k">{t(locale, 'guest.aheadLabel')}</div>
                </div>
                <div>
                  <div className="v num">
                    {activeQueue.nowServingSeq > 0
                      ? formatTicketCode(activeQueue.nowServingSeq)
                      : '—'}
                  </div>
                  <div className="k">{t(locale, 'guest.nowServingLabel')}</div>
                </div>
              </div>

              {onToggleNotifications && (
                <div className="pass-line pass-chime">
                  <span className="pass-chime-t">
                    <QIcon name="volume" size={17} /> {t(locale, 'settings.turnAlerts')}
                  </span>
                  <label className="q-sw">
                    <input
                      type="checkbox"
                      checked={notificationsEnabled}
                      aria-label={t(locale, 'settings.turnAlerts')}
                      onChange={(e) => onToggleNotifications(e.target.checked)}
                    />
                    <span />
                  </label>
                </div>
              )}

              <div className="btn-row" style={{ marginTop: 14 }}>
                {!isTerminal ? (
                  <>
                    <button
                      type="button"
                      className="btn soft aui-ripple"
                      disabled={busy}
                      onClick={() => void handleRefresh()}
                    >
                      <QIcon name="refresh" size={16} />
                      <span>{t(locale, 'queue.refreshBtn')}</span>
                    </button>
                    <button
                      type="button"
                      className="q-quiet-danger"
                      disabled={busy}
                      onClick={() => setConfirmCancel(true)}
                    >
                      {t(locale, 'guest.cancelTicketBtn')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn forest q-solid-forest sheet-full aui-ripple"
                    onClick={() => {
                      setTicketState(null);
                      setCode('');
                      setView('home');
                      void clearGuestTicketSession();
                    }}
                  >
                    {t(locale, 'guest.newJoinBtn')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {confirmCancel && (
          <div
            className="q-scrim open"
            role="dialog"
            aria-modal="true"
            aria-label={t(locale, 'guest.cancelConfirmTitle')}
            onClick={(e) => {
              if (e.target === e.currentTarget) setConfirmCancel(false);
            }}
          >
            <div className="q-sheet open">
              <div className="sheet-grip" />
              <div className="sheet-head">
                <h2 className="sheet-title">{t(locale, 'guest.cancelConfirmTitle')}</h2>
                <button
                  type="button"
                  className="icon-btn flat"
                  aria-label={t(locale, 'common.close')}
                  onClick={() => setConfirmCancel(false)}
                >
                  <QIcon name="close" size={18} />
                </button>
              </div>
              <p className="dlg-text" style={{ marginBottom: 14 }}>
                {t(locale, 'guest.cancelConfirmBody')}
              </p>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn well"
                  disabled={busy}
                  onClick={() => setConfirmCancel(false)}
                >
                  {t(locale, 'guest.keepTicketBtn')}
                </button>
                <button
                  type="button"
                  className="btn danger aui-ripple"
                  disabled={busy}
                  onClick={() => void handleConfirmCancel()}
                >
                  {t(locale, 'guest.cancelTicketBtn')}
                </button>
              </div>
            </div>
          </div>
        )}

        {renderJoinSheet()}
      </div>
    );
  }

  // ---------- GUEST HOME (1:1 renderGuestHome) ----------
  return (
    <div className="screen guest-home" id="screen-guest-home">
      {error && !joinSheetOpen && (
        <div className="info-banner danger" role="alert">
          {error}
        </div>
      )}

      {ticketState && activeTicket && activeQueue ? (
        <>
          <div className="section-head">
            <h2 className="section-title">{ACTIVE_PASSES_LABEL[locale]}</h2>
            <span className="count-pill num">1</span>
          </div>

          <div className="aui-stagger">
            <article
              className={`ticket-card guest-ticket-btn${activeTicket.status === 'completed' ? ' is-done' : ''}`}
              role="button"
              tabIndex={0}
              data-testid="guest-ticket-card"
              onClick={() => setView('pass')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setView('pass');
                }
              }}
            >
              <div className="tk-head">
                <div className="tk-code num">{activeTicket.code}</div>
                <div className="guest-tk-side">
                  {activeTicket.status === 'completed' ? (
                    <span className="pass-done">
                      <QIcon name="check" size={15} /> {statusText}
                    </span>
                  ) : (
                    <span className={`chip ${statusChipTone(activeTicket.status)}`}>
                      {statusText}
                    </span>
                  )}
                </div>
              </div>
              <div className="tk-name">
                {activeQueue.name} · {activeQueue.code}
              </div>
              <div className="tk-dash" />
              <div className="guest-tk-foot">
                <div className="guest-tk-meta">
                  <span className="tk-ico">
                    <QIcon
                      name={activeTicket.status === 'completed' ? 'check' : 'clock'}
                      size={14}
                    />
                    <span className="num">
                      {aheadCount} {t(locale, 'guest.aheadLabel')}
                    </span>
                  </span>
                </div>
                <span className="guest-tk-chev">
                  <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                </span>
              </div>
            </article>
          </div>
        </>
      ) : (
        <div className="empty-state aui-stagger">
          <div className="empty-art">
            <QScene name="empty_tickets" />
          </div>
          <div className="empty-title">{NO_ACTIVE_PASSES_LABEL[locale]}</div>
          <button
            type="button"
            className="btn forest q-solid-forest aui-ripple"
            onClick={() => {
              setError(null);
              setJoinSheetOpen(true);
            }}
          >
            <QIcon name="plus" size={17} />
            <span>{t(locale, 'guest.joinBtn')}</span>
          </button>
        </div>
      )}

      {renderJoinSheet()}
    </div>
  );
}
