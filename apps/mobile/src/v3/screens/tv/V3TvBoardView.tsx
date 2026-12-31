'use client';

import {
  t,
  type CatalogItem,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { RealQrCode } from '@/components/RealQrCode';
import {
  formatStageDigits,
  resolveTicketCutouts,
  resolveTicketLook,
} from '@/v3/screens/operator/helpers';
import { useV3SlidePage } from '@/v3/screens/store/useV3SlidePage';
import { buildV3FixedRootStyle, useV3RootClass } from '@/v3/screens/store/v3Root';
import {
  Button,
  Cut,
  Digits,
  Empty,
  Icon,
  IconButton,
  Page,
  Row,
  TextToast,
} from '@/v3/ui';
import { lookForTicket } from '@/v3/look';

export interface V3TvBoardSessionInfo {
  broadcasting: boolean;
  url: string | null;
  ip: string | null;
  port: number | null;
  detectedIps: string[];
  setupQrSvg: string | null;
  clients: number;
  error: string | null;
}

export interface V3TvBoardViewProps {
  locale: LocaleCode;
  storeName: string;
  specialty?: string;
  standardMode?: boolean;
  queue: MainQueue | null;
  serving: Ticket | null;
  waitingOnly: Ticket[];
  catalogItems?: readonly CatalogItem[];
  subQueues?: SubQueue[];
  isOffline?: boolean;
  session: V3TvBoardSessionInfo;
  voiceEnabled?: boolean;
  lastAnnouncement?: {
    ticketCode: string;
    calledByIdentity?: string | null;
    subQueueName?: string | null;
  } | null;
  toastText: string | null;
  onToastDismiss?: () => void;
  infoOpen: boolean;
  ipsOpen: boolean;
  onBack: () => void;
  onOpenInfo: () => void;
  onCloseInfo: () => void;
  onToggleIps: () => void;
  onToggleBroadcast: () => void;
  onToggleVoice: () => void;
  onPreviewChime: () => void;
  onCopyUrl: (url: string) => void;
  onOpenUrl: () => void;
  onOpenCreateQueue?: () => void;
  onOpenQueueMenu?: (queue: MainQueue) => void;
}

/**
 * Exact prototype `SC.tv` and `SH.keep` layout with full app behaviour.
 */
export function V3TvBoardView({
  locale,
  storeName,
  specialty = 'cafe_bakery',
  standardMode = false,
  queue,
  serving,
  waitingOnly,
  catalogItems = [],
  isOffline = false,
  session,
  voiceEnabled = true,
  lastAnnouncement = null,
  toastText,
  onToastDismiss,
  infoOpen,
  ipsOpen,
  onBack,
  onOpenInfo,
  onCloseInfo,
  onToggleIps,
  onToggleBroadcast,
  onToggleVoice,
  onPreviewChime,
  onCopyUrl,
  onOpenUrl,
  onOpenCreateQueue,
  onOpenQueueMenu,
}: V3TvBoardViewProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });

  const displayUrl = session.url ?? '';
  const otherIps = session.detectedIps.filter((ip) => ip !== session.ip);
  const setupQrDataUri = session.setupQrSvg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(session.setupQrSvg)}`
    : null;

  const front = serving ?? waitingOnly[0] ?? null;
  const frontLook = resolveTicketLook(front, catalogItems, specialty, standardMode, queue?.nowServingSeq ?? 0);
  const frontCut = front
    ? resolveTicketCutouts(front, catalogItems, specialty, standardMode)[0]
    : undefined;
  const emptyLook = lookForTicket({ ticketSeq: 0 }, catalogItems, specialty, { standard: standardMode });
  const frontDigits = front
    ? formatStageDigits(front.code || front.ticketSeq)
    : queue && queue.nowServingSeq > 0
      ? formatStageDigits(queue.nowServingSeq)
      : null;
  const isWaitingFront = Boolean(front && !serving);
  const upNextList = waitingOnly.filter((tk) => tk.id !== front?.id).slice(0, 5);

  if (!queue) {
    return (
      <div
        className={rootClass}
        dir={dir}
        lang={locale}
        style={buildV3FixedRootStyle(46)}
        id="screen-tv-board"
        data-testid="tv-board-screen"
      >
        <Page
          title={t(locale, 'tv.title')}
          colorKey="t"
          className="tvp"
          backLabel={t(locale, 'common.back')}
          onBack={onBack}
        >
          <Empty
            title={t(locale, 'tv.noQueueTitle')}
            body={t(locale, 'tv.noQueueBody')}
            imageSrc={standardMode ? undefined : (emptyLook.cutout ?? undefined)}
            action={
              onOpenCreateQueue ? (
                <Button variant="p" onClick={onOpenCreateQueue}>
                  {t(locale, 'queue.createBtn')}
                </Button>
              ) : undefined
            }
          />
        </Page>
      </div>
    );
  }

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(46)}
      id="screen-tv-board"
      data-testid="tv-board-screen"
    >
      <TextToast text={toastText} onDismiss={() => onToastDismiss?.()} />
      <div className="vw pg tvp k-t">
        <header className="ph2">
          <div className="ph2r">
            <IconButton icon="bk" ariaLabel={t(locale, 'common.back')} onClick={onBack} />
            <span />
          </div>
          <h1>{t(locale, 'tv.title')}</h1>
        </header>

        <div className="scroll pb" data-sc="tv">
          <div
            className={`tvs k-${frontLook.colorKey} bg2`}
            role="region"
            aria-label={t(locale, 'tv.nowServing')}
            onClick={onOpenQueueMenu ? () => onOpenQueueMenu(queue) : undefined}
          >
            {isOffline && (
              <span className="tvo" role="status" data-testid="tv-offline-banner">
                {t(locale, 'tv.offlineBanner')}
              </span>
            )}
            <div className="tva">
              <small>
                {isWaitingFront ? t(locale, 'tv.waitingNextGuest') : t(locale, 'tv.nowServing')}
                {queue.status === 'paused' ? ` · ${t(locale, 'printer.pausedChip')}` : ''}
              </small>
              {frontDigits ? (
                <Digits value={frontDigits} textureUrl={frontLook.texture} className="dg" />
              ) : (
                <b className="num dg">—</b>
              )}
              <span>
                {serving
                  ? `${serving.guestName || t(locale, 'drawer.guest')}${serving.calledByIdentity ? ` · ${serving.calledByIdentity}` : ` · ${queue.name}`}`
                  : storeName}
              </span>
            </div>
            {!standardMode && frontCut ? (
              <Cut
                src={frontCut.src}
                alt=""
                framed={frontCut.framed}
                fallbackSrc={frontCut.fallbackSrc}
              />
            ) : null}
            <div className="tvb">
              <small>{t(locale, 'tv.upNext')}</small>
              {upNextList.map((tk) => {
                const callTag =
                  tk.status === 'called'
                    ? t(locale, 'guest.statusCalled')
                    : tk.status === 'en_route'
                      ? t(locale, 'guest.statusEnRoute')
                      : null;
                return (
                  <b key={tk.id} className="num">
                    {formatStageDigits(tk.code || tk.ticketSeq)}
                    {callTag ? ` · ${callTag}` : ''}
                  </b>
                );
              })}
            </div>
          </div>

          {session.error && (
            <div className="bnr er" role="alert" data-testid="tv-error-banner">
              <Icon name="warn" />
              <span>{session.error}</span>
            </div>
          )}

          {lastAnnouncement && (
            <div className="bnr" role="status" data-testid="tv-call-banner">
              <Icon name="bell" />
              <span>
                {t(locale, 'tv.liveCallBanner')}:{' '}
                <b className="num">{formatStageDigits(lastAnnouncement.ticketCode)}</b>
                {lastAnnouncement.subQueueName ? ` · ${lastAnnouncement.subQueueName}` : ''}
                {lastAnnouncement.calledByIdentity ? ` · ${lastAnnouncement.calledByIdentity}` : ''}
              </span>
            </div>
          )}

          <div className="rws">
            <button
              type="button"
              className="rw tg"
              role="switch"
              aria-checked={session.broadcasting}
              data-testid="tv-broadcast-toggle"
              onClick={onToggleBroadcast}
            >
              <span className="rt">
                <b>{t(locale, 'tv.broadcast')}</b>
                <small>
                  {session.broadcasting ? (
                    <>
                      {t(locale, 'tv.onAir')} ·{' '}
                      <span className="num">{session.clients}</span>{' '}
                      {t(locale, 'tv.clientsLabel')}
                    </>
                  ) : (
                    t(locale, 'tv.off')
                  )}
                </small>
              </span>
              <i className="sw" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="rw tg"
              role="switch"
              aria-checked={voiceEnabled}
              aria-label={t(locale, 'tv.voiceLabel')}
              data-testid="tv-voice-toggle"
              onClick={onToggleVoice}
            >
              <span className="ri">
                <Icon name="vol" />
              </span>
              <span className="rt">
                <b>{t(locale, 'tv.voiceLabel')}</b>
              </span>
              <i className="sw" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="rw"
              data-testid="tv-chime-preview-btn"
              onClick={onPreviewChime}
            >
              <span className="ri">
                <Icon name="bell" />
              </span>
              <span className="rt">
                <b>{t(locale, 'tv.chimeLabel')}</b>
              </span>
              <span className="re">{t(locale, 'tv.alwaysOn')}</span>
            </button>
          </div>

          {session.broadcasting && displayUrl && (
            <>
              <button
                type="button"
                className="lnk"
                data-testid="tv-url-copy-btn"
                onClick={() => onCopyUrl(displayUrl)}
              >
                <bdi className="num" dir="ltr" data-testid="tv-lan-url">
                  {displayUrl}
                </bdi>
                <small>{t(locale, 'tv.tapToCopy')}</small>
              </button>

              <Button variant="p" icon="tv" onClick={onOpenUrl}>
                {t(locale, 'tv.openBoard')}
              </Button>

              <div className="stq">
                <div className="qrs">
                  {setupQrDataUri ? (
                    <img
                      src={setupQrDataUri}
                      alt={t(locale, 'tv.setupQrLabel')}
                      style={{ display: 'block', width: '100%', height: 'auto' }}
                    />
                  ) : (
                    <RealQrCode
                      payload={displayUrl}
                      size={92}
                      margin={2}
                      label={t(locale, 'tv.setupQrLabel')}
                    />
                  )}
                </div>
                <div>
                  <b>{t(locale, 'tv.setupQrLabel')}</b>
                  <small>{t(locale, 'tv.otherIps')}</small>
                  {otherIps.length > 0 ? (
                    <button
                      type="button"
                      className="lk"
                      aria-expanded={ipsOpen}
                      onClick={onToggleIps}
                      style={{ minHeight: 32, padding: 0 }}
                    >
                      <bdi className="num" dir="ltr">
                        {otherIps[0]}
                      </bdi>
                    </button>
                  ) : (
                    <bdi className="num" dir="ltr">
                      {storeName} · {queue.code}
                    </bdi>
                  )}
                </div>
              </div>

              {ipsOpen && otherIps.length > 0 && (
                <div className="rws" style={{ marginBottom: 10 }}>
                  {otherIps.map((ip) => {
                    const port = session.port ?? 2000;
                    const addr = `${ip}:${port}`;
                    const fullUrl = session.url
                      ? session.url.replace(/^http:\/\/[^/]+/i, `http://${addr}`)
                      : `http://${addr}/`;
                    return (
                      <Row
                        key={ip}
                        icon="wifi"
                        title={<bdi className="num" dir="ltr">{addr}</bdi>}
                        subtitle={<bdi className="num" dir="ltr">{fullUrl}</bdi>}
                        onClick={() => onCopyUrl(fullUrl)}
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          <Row
            icon="help"
            testId="tv-info-btn"
            title={t(locale, 'tv.keepOnLabel')}
            onClick={onOpenInfo}
          />
        </div>
      </div>

      {infoOpen && <TvKeepOnPage locale={locale} onClose={onCloseInfo} />}
    </div>
  );
}

/** How to keep the board running: slides over the board and follows the finger back. */
function TvKeepOnPage({ locale, onClose }: { locale: LocaleCode; onClose: () => void }) {
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const slide = useV3SlidePage({ onClose, systemBack: true });
  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page`}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
      style={buildV3FixedRootStyle(48)}
      id="screen-tv-info"
      data-testid="tv-info-page"
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
      <Page
        title={t(locale, 'tv.keepOnTitle')}
        colorKey="t"
        className="lp"
        backLabel={t(locale, 'common.back')}
        onBack={slide.dismiss}
      >
        <ol className="ols">
          <li>{t(locale, 'tv.keepOnStep1')}</li>
          <li>{t(locale, 'tv.keepOnStep2')}</li>
          <li>{t(locale, 'tv.keepOnStep3')}</li>
          <li>{t(locale, 'tv.keepOnStep4')}</li>
        </ol>
      </Page>
    </div>
  );
}
