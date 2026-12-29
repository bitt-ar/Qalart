'use client';

import {
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { closeSubScreen, registerBackHandler } from '@/lib/motion';
import { pickNowServingTicket, previewTvBoardChime, sortTvWaitingList } from '@/lib/tv-board';
import { QIcon, QScene } from './QalartArt';
import { RealQrCode } from './RealQrCode';

export interface TvBoardSessionInfo {
  broadcasting: boolean;
  url: string | null;
  ip: string | null;
  port: number | null;
  detectedIps: string[];
  setupQrSvg: string | null;
  clients: number;
  error: string | null;
}

export interface TvBoardViewProps {
  locale: LocaleCode;
  storeName: string;
  queue: MainQueue | null;
  tickets: Ticket[];
  subQueues?: SubQueue[];
  isOffline?: boolean;
  session: TvBoardSessionInfo;
  voiceEnabled?: boolean;
  onToggleVoice?: () => void;
  lastAnnouncement?: {
    ticketCode: string;
    calledByIdentity?: string | null;
    subQueueName?: string | null;
  } | null;
  onBack: () => void;
  onToggleBroadcast: () => void;
  onOpenCreateQueue?: () => void;
  onOpenQueueMenu?: (queue: MainQueue) => void;
}

/**
 * Exact 1:1 `renderTvBoard` sub-screen from `E:\code\Qalart\qalart-app.html` (L8570-8690).
 * Hosts the read-only local Wi-Fi HTTP/SSE TV Board via `QalartTvBoard` Capacitor plugin.
 * Strictly NO `.top-bar`, NO `.bottom-nav`, and ZERO raw HTML injection!
 */
export function TvBoardView({
  locale,
  storeName,
  queue,
  tickets,
  subQueues = [],
  isOffline = false,
  session,
  voiceEnabled = true,
  onToggleVoice,
  lastAnnouncement = null,
  onBack,
  onToggleBroadcast,
  onOpenCreateQueue,
  onOpenQueueMenu,
}: TvBoardViewProps) {
  const [ipsOpen, setIpsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const screenRef = useRef<HTMLElement | null>(null);
  const infoScreenRef = useRef<HTMLElement | null>(null);
  const handleBack = useCallback(() => {
    closeSubScreen(screenRef.current, onBack);
  }, [onBack]);
  const handleCloseInfo = useCallback(() => {
    closeSubScreen(infoScreenRef.current, () => setInfoOpen(false));
  }, []);

  useEffect(() => {
    if (!infoOpen) return;
    return registerBackHandler(() => {
      handleCloseInfo();
      return true;
    });
  }, [handleCloseInfo, infoOpen]);

  const subQueueById = new Map(subQueues.map((sq) => [sq.id, sq]));
  const activeTickets = tickets.filter(
    (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
  );
  const serving = pickNowServingTicket(activeTickets, queue?.nowServingSeq);
  const servingNum = serving ? serving.code : '—';
  const waitingOnly = sortTvWaitingList(activeTickets, serving?.id);

  const displayUrl = session.url ?? '';
  const displayAddr = displayUrl.replace(/^https?:\/\//i, '');
  const otherIps = session.detectedIps.filter((ip) => ip !== session.ip);
  const setupQrDataUri = session.setupQrSvg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(session.setupQrSvg)}`
    : null;

  const copyUrl = async (urlToCopy: string) => {
    if (!urlToCopy) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlToCopy);
      }
    } catch {
      // Ignore clipboard restrictions.
    }
    setToastText(`${t(locale, 'tv.copied')} · ${urlToCopy}`);
  };

  const openUrl = () => {
    if (!displayUrl) return;
    try {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(displayUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // Ignore popup restrictions.
    }
  };

  if (infoOpen) {
    const steps = [
      t(locale, 'tv.keepOnStep1'),
      t(locale, 'tv.keepOnStep2'),
      t(locale, 'tv.keepOnStep3'),
      t(locale, 'tv.keepOnStep4'),
    ];
    return (
      <section
        key="tv-info"
        ref={infoScreenRef}
        className="screen"
        id="screen-tv-info"
        data-testid="tv-info-page"
      >
        <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr auto' }}>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            data-testid="tv-info-back-btn"
            onClick={handleCloseInfo}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <h2 className="sub-title">{t(locale, 'tv.keepOnTitle')}</h2>
          <div className="sub-act" />
        </div>

        <div className="card-group" style={{ marginTop: 12 }}>
          {steps.map((step, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
                padding: '16px',
                borderBottom: idx < steps.length - 1 ? '1px solid var(--line)' : 'none',
              }}
            >
              <span
                className="num"
                style={{
                  width: 28,
                  height: 28,
                  flex: '0 0 28px',
                  borderRadius: '50%',
                  background: 'var(--well)',
                  color: 'var(--muted)',
                  display: 'grid',
                  placeItems: 'center',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: 13,
                }}
              >
                {idx + 1}
              </span>
              <span
                style={{
                  fontSize: 14,
                  lineHeight: 1.5,
                  color: 'var(--ink)',
                  paddingTop: 3,
                }}
              >
                {step}
              </span>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      key="tv-board"
      ref={screenRef}
      className="screen"
      id="screen-tv-board"
      data-testid="tv-board-screen"
    >
      <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr auto' }}>
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={handleBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">{t(locale, 'tv.title')}</h2>
        <div className="sub-act">
          <button
            type="button"
            className="icon-btn"
            aria-label={t(locale, 'tv.keepOnLabel')}
            data-testid="tv-info-btn"
            onClick={() => setInfoOpen(true)}
          >
            <svg
              viewBox="0 0 24 24"
              width={20}
              height={20}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx={12} cy={12} r={9.5} />
              <line x1={12} y1={11} x2={12} y2={16.5} />
              <circle cx={12} cy={7.6} r={0.85} fill="currentColor" stroke="none" />
            </svg>
          </button>
        </div>
      </div>

      {!queue ? (
        <div className="empty-state" style={{ marginTop: 12 }}>
          <div className="empty-art">
            <QScene name="empty_queues" />
          </div>
          <div className="empty-title">{t(locale, 'tv.noQueueTitle')}</div>
          <div className="empty-text">{t(locale, 'tv.noQueueBody')}</div>
          {onOpenCreateQueue && (
            <button
              type="button"
              className="btn forest aui-ripple"
              onClick={onOpenCreateQueue}
            >
              {t(locale, 'queue.createBtn')}
            </button>
          )}
        </div>
      ) : (
        <>
          {isOffline && (
            <div className="info-banner danger" role="status" data-testid="tv-offline-banner">
              {t(locale, 'tv.offlineBanner')}
            </div>
          )}

          {session.error && (
            <div className="info-banner danger" role="alert" data-testid="tv-error-banner">
              {session.error}
            </div>
          )}

          {lastAnnouncement && (
            <div className="info-banner mint" role="status" data-testid="tv-call-banner">
              <QIcon name="bell" size={15} />
              <span>
                {t(locale, 'tv.liveCallBanner')}: <strong className="num">{lastAnnouncement.ticketCode}</strong>
                {lastAnnouncement.subQueueName ? ` · ${lastAnnouncement.subQueueName}` : ''}
                {lastAnnouncement.calledByIdentity ? ` · ${lastAnnouncement.calledByIdentity}` : ''}
              </span>
            </div>
          )}

          {toastText && (
            <div className="info-banner mint" role="status">
              {toastText}
            </div>
          )}

          <div
            className="card tv-preview-card"
            style={{ marginTop: 12 }}
          >
            <div>
              <div className="row-between tv-top">
                <div className="tk-label tv-accent" style={{ fontSize: 12 }}>
                  {t(locale, 'tv.nowServing')}
                </div>
                {onOpenQueueMenu ? (
                  <button
                    type="button"
                    className="chip mint q-switch"
                    aria-haspopup="menu"
                    onClick={() => onOpenQueueMenu(queue)}
                  >
                    <span>{queue.name}</span>
                    <QIcon name="chevron_down" size={13} />
                  </button>
                ) : (
                  <span className="chip mint">{queue.name}</span>
                )}
              </div>
              <div
                className="aui-num num tv-accent"
                id="tvServingNum"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: 46,
                  lineHeight: 1.04,
                  letterSpacing: '-0.03em',
                  whiteSpace: 'nowrap',
                }}
              >
                {servingNum}
              </div>
            </div>

            {queue.status === 'paused' && (
              <div
                className="info-banner warn"
                style={{
                  justifyContent: 'center',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: 14,
                  letterSpacing: '0.08em',
                  margin: '10px 0 0',
                }}
              >
                {t(locale, 'printer.pausedChip')}
              </div>
            )}

            <div className="tk-name" style={{ marginTop: 6, fontSize: 14 }}>
              {serving ? (
                <>
                  {serving.guestName || t(locale, 'drawer.guest')} ·{' '}
                  <span className="num">{serving.code}</span>
                  {serving.calledByIdentity ? ` · ${serving.calledByIdentity}` : ''}
                </>
              ) : (
                t(locale, 'tv.waitingNextGuest')
              )}
            </div>

            <div
              style={{
                borderTop: '1.5px dashed var(--line)',
                margin: '14px 0',
              }}
            />

            <div className="tk-label" style={{ color: 'var(--t236B43,#236B43)' }}>
              {t(locale, 'tv.upNext')}
            </div>
            <div className="row row-wrap" style={{ gap: 8, marginTop: 7 }}>
              {waitingOnly.slice(0, 6).map((tk) => {
                const sqName = tk.subQueueId ? subQueueById.get(tk.subQueueId)?.name : null;
                const isExtraCall = tk.status === 'called' || tk.status === 'en_route';
                const callTag =
                  tk.status === 'called'
                    ? t(locale, 'guest.statusCalled')
                    : tk.status === 'en_route'
                      ? t(locale, 'guest.statusEnRoute')
                      : null;
                return (
                  <span
                    key={tk.id}
                    className={`chip ${isExtraCall ? 'butter' : 'mint'} num`}
                    style={{ fontSize: 15, padding: '8px 14px' }}
                  >
                    {tk.code}
                    {sqName ? ` · ${sqName}` : ''}
                    {callTag ? ` · ${callTag}` : ''}
                  </span>
                );
              })}
              {waitingOnly.length === 0 && (
                <span className="row-sub">{t(locale, 'tv.waitingNextGuest')}</span>
              )}
            </div>
          </div>

          <div className="card-group" style={{ marginBottom: 12 }}>
            <div className="set-row">
              <span className="row-sq bg-mint">
                <QIcon name="tv" size={20} />
              </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'tv.broadcast')}</span>
                <span className="row-sub">
                  {session.broadcasting
                    ? `${t(locale, 'tv.onAir')}${session.clients > 0 ? ` · ${session.clients} ${t(locale, 'tv.clientsLabel')}` : ''}`
                    : t(locale, 'tv.off')}
                </span>
              </span>
              <label className="q-sw">
                <input
                  type="checkbox"
                  data-testid="tv-broadcast-toggle"
                  aria-label={t(locale, 'tv.broadcast')}
                  checked={session.broadcasting}
                  onChange={onToggleBroadcast}
                />
                <span />
              </label>
            </div>

            <div className="set-row">
              <span className="row-sq bg-sky">
                <svg
                  viewBox="0 0 24 24"
                  width={20}
                  height={20}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  <path d="M18.8 5.8a9 9 0 0 1 0 12.4" />
                </svg>
              </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'tv.voiceLabel')}</span>
              </span>
              <label className="q-sw">
                <input
                  type="checkbox"
                  data-testid="tv-voice-toggle"
                  aria-label={t(locale, 'tv.voiceLabel')}
                  checked={voiceEnabled}
                  onChange={() => onToggleVoice?.()}
                />
                <span />
              </label>
            </div>

            <button
              type="button"
              className="set-row"
              data-testid="tv-chime-preview-btn"
              onClick={previewTvBoardChime}
            >
              <span className="row-sq bg-butter">
                <svg
                  viewBox="0 0 24 24"
                  width={20}
                  height={20}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 18V5l12-2v13" />
                  <circle cx={6} cy={18} r={3} />
                  <circle cx={18} cy={16} r={3} />
                </svg>
              </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'tv.chimeLabel')}</span>
              </span>
              <span className="chip mint" style={{ fontSize: 11.5 }}>
                {t(locale, 'tv.alwaysOn')}
              </span>
            </button>

            {session.broadcasting && displayUrl && (
              <div className="set-row">
                <button
                  type="button"
                  className="q-plain"
                  aria-label={t(locale, 'tv.tapToCopy')}
                  data-testid="tv-url-copy-btn"
                  onClick={() => void copyUrl(displayUrl)}
                >
                  <span className="row-sq bg-sky">
                    <QIcon name="wifi" size={20} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title num" dir="ltr" data-testid="tv-lan-url">
                      {displayAddr}
                    </span>
                    <span className="row-sub">{t(locale, 'tv.tapToCopy')}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn soft"
                  aria-label={t(locale, 'tv.openBoard')}
                  onClick={openUrl}
                >
                  <QIcon name="external" size={16} />
                </button>
              </div>
            )}
          </div>

          {session.broadcasting && displayUrl && (
            <div className="card" style={{ padding: 14, marginBottom: 12, textAlign: 'center' }}>
              <div className="tk-label" style={{ marginBottom: 6 }}>
                {t(locale, 'tv.setupQrLabel')}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                {setupQrDataUri ? (
                  <img
                    src={setupQrDataUri}
                    alt={t(locale, 'tv.setupQrLabel')}
                    width={168}
                    height={168}
                    style={{ borderRadius: 12, background: '#fff', padding: 6 }}
                  />
                ) : (
                  <RealQrCode
                    payload={displayUrl}
                    size={168}
                    label={t(locale, 'tv.setupQrLabel')}
                  />
                )}
              </div>
              <div className="row-sub" style={{ marginTop: 6 }}>
                {storeName} · {queue.code}
              </div>
            </div>
          )}

          {session.broadcasting && otherIps.length > 0 && (
            <div className="aui-acc" data-open={ipsOpen ? 'true' : 'false'}>
              <button
                type="button"
                className="aui-acc-btn"
                onClick={() => setIpsOpen((prev) => !prev)}
              >
                <span>{t(locale, 'tv.otherIps')}</span>
                <span className="chev">
                  <QIcon name="chevron_down" size={18} />
                </span>
              </button>
              <div className="aui-acc-body">
                <div className="aui-acc-clip">
                  <div className="aui-acc-in">
                    <div className="stack-sm">
                      {otherIps.map((ip) => {
                        const port = session.port ?? 2000;
                        const addr = `${ip}:${port}`;
                        const fullUrl = session.url
                          ? session.url.replace(/^http:\/\/[^/]+/i, `http://${addr}`)
                          : `http://${addr}/`;
                        return (
                          <button
                            key={ip}
                            type="button"
                            className="row-card"
                            style={{ padding: '9px 10px' }}
                            onClick={() => void copyUrl(fullUrl)}
                          >
                            <span
                              className="row-sq bg-well"
                              style={{ width: 36, height: 36, flexBasis: 36, borderRadius: 12 }}
                            >
                              <QIcon name="wifi" size={17} />
                            </span>
                            <span className="row-txt">
                              <span className="row-title num" dir="ltr">{addr}</span>
                              <span className="row-sub num" dir="ltr">{fullUrl}</span>
                            </span>
                            <span className="act-circle soft small" aria-label={t(locale, 'tv.tapToCopy')}>
                              <QIcon name="copy" size={14} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
