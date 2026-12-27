'use client';

import {
  formatTicketCode,
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { useState } from 'react';
import { QIcon, QQrArt, QScene } from './QalartArt';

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
  lastAnnouncement = null,
  onBack,
  onToggleBroadcast,
  onOpenCreateQueue,
  onOpenQueueMenu,
}: TvBoardViewProps) {
  const [ipsOpen, setIpsOpen] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);

  const subQueueById = new Map(subQueues.map((sq) => [sq.id, sq]));
  const activeTickets = tickets.filter(
    (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
  );
  const serving =
    activeTickets.find((tk) => tk.status === 'called' || tk.status === 'en_route') ?? null;
  const servingNum = serving
    ? serving.code
    : queue && queue.nowServingSeq > 0
      ? formatTicketCode(queue.nowServingSeq)
      : '—';
  const waitingOnly = activeTickets.filter((tk) => tk.id !== serving?.id);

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

  return (
    <section className="screen" id="screen-tv-board" data-testid="tv-board-screen">
      <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr auto' }}>
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={onBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">{t(locale, 'tv.title')}</h2>
        <div className="sub-act" />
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
              className="btn forest q-solid-forest aui-ripple"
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
            className="card"
            style={{
              marginTop: 12,
              background: '#FFFFFF',
              border: '2px solid var(--t236B43,#236B43)',
              borderRadius: 22,
              padding: 18,
              boxShadow: 'none',
              marginBottom: 14,
            }}
          >
            <div>
              <div className="row-between tv-top">
                <div className="tk-label" style={{ color: 'var(--t236B43,#236B43)', fontSize: 12 }}>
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
                className="aui-num num"
                id="tvServingNum"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: 46,
                  lineHeight: 1.04,
                  letterSpacing: '-0.03em',
                  color: 'var(--t236B43,#236B43)',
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
                borderTop: '1.5px dashed rgba(var(--t236B43rgb,35,107,67),0.28)',
                margin: '14px 0',
              }}
            />

            <div className="tk-label" style={{ color: 'var(--t236B43,#236B43)' }}>
              {t(locale, 'tv.upNext')}
            </div>
            <div className="row row-wrap" style={{ gap: 8, marginTop: 7 }}>
              {waitingOnly.slice(0, 6).map((tk) => {
                const sqName = tk.subQueueId ? subQueueById.get(tk.subQueueId)?.name : null;
                return (
                  <span
                    key={tk.id}
                    className="chip mint num"
                    style={{ fontSize: 15, padding: '8px 14px' }}
                  >
                    {tk.code}
                    {sqName ? ` · ${sqName}` : ''}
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
                    <span className="row-title num" data-testid="tv-lan-url">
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
                  <QQrArt name="counter_stand" size={148} />
                )}
              </div>
              <div className="row-sub" style={{ marginTop: 6 }}>
                {storeName} · {queue.code}
              </div>
            </div>
          )}

          {otherIps.length > 0 && (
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
                              <span className="row-title num">{addr}</span>
                              <span className="row-sub num">{fullUrl}</span>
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
