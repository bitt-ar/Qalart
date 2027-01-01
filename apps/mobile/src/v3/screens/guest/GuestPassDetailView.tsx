'use client';

import type { LocaleCode, CurrencyCode } from '@qalart/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Sheet, type SurfaceKey } from '@/v3/motion';
import { Button, Cut, Icon, IconButton, Row, Toggle } from '@/v3/ui';
import { formatMoneyParts, stageDigitScaleClass } from '../operator/helpers';
import { useV3RootProps } from '../entry/v3Scope';
import { GuestSheetPortal } from './GuestSheetPortal';
import './guest.css';

export interface GuestPassOrderLine {
  key: string;
  qty: number;
  name: string;
  variantLabel?: string | null;
  lineTotalMinor: number;
  colorKey: SurfaceKey;
  cutoutUrl: string | null;
  framed?: boolean;
  fallbackCutout?: string | null;
}

export interface GuestPassDiffLine {
  key: string;
  qtyLabel: string;
  name: string;
  variantLabel?: string | null;
  colorKey: SurfaceKey;
  cutoutUrl: string | null;
  framed?: boolean;
  fallbackCutout?: string | null;
  kind: 'add' | 'del' | 'upd';
  wasQty?: number;
}

export interface GuestPassDetailViewProps {
  locale: LocaleCode;
  colorKey: SurfaceKey;
  textureUrl: string;
  storeName: string;
  queueName: string;
  queueCode: string;
  ticketId: string;
  ticketCode: string;
  guestName: string;
  joinedTime: string;
  statusLabel: string;
  statusTone: 'waiting' | 'called' | 'en_route' | 'completed' | 'cancelled';
  headline: ReactNode;
  subline: ReactNode;
  aheadCount: number;
  nowServingCode?: string | null;
  callerIdentity?: string | null;
  callerLabel?: string;
  stepIndex: number; // 0..2
  stepLabels: readonly [string, string, string];
  progressAria: string;
  peopleAheadAria: string;
  specialtyId?: string;
  nowServingLabel: string;
  backLabel: string;
  moreLabel: string;
  livePassLabel: string;
  yourPassLabel: string;
  refreshLabel: string;
  codeShortLabel: string;
  nameLabel: string;
  joinedLabel: string;
  soundChimeLabel: string;
  soundChecked: boolean;
  showSoundToggle: boolean;
  reopenedBanner?: string | null;
  errorMessage?: string | null;
  onMyWayLabel: string;
  sendingLabel: string;
  /** Off when the round nav button on the same screen already joins a queue. */
  showNewJoin?: boolean;
  newJoinLabel: string;
  onNewJoin: () => void;
  menuMode: boolean;
  requestChangeLabel: string;
  yourOrderLabel: string;
  pendingTitle?: string;
  pendingBody?: string;
  pendingDiffLines?: readonly GuestPassDiffLine[];
  cancelRequestLabel?: string;
  wasLabel: string;
  addedLabel: string;
  removedLabel: string;
  currency: CurrencyCode;
  orderTotalMinor: number;
  orderLines: readonly GuestPassOrderLine[];
  showOrderSection: boolean;
  showEditOrderBtn: boolean;
  canSwitchSubQueue: boolean;
  switchLabel: string;
  subQueueName?: string | null;
  leaveLabel: string;
  keepTicketLabel: string;
  cancelConfirmTitle: string;
  cancelConfirmBody: string;
  confirmLeaveOpen: boolean;
  busy: boolean;
  enRouteBusy: boolean;
  onBack: () => void;
  onOpenMenu?: () => void;
  onRefresh: () => void;
  onOnMyWay: () => void;
  onToggleSound: (checked: boolean) => void;
  onOpenEditOrder: () => void;
  onCancelChangeRequest: () => void;
  onOpenSwitchSubQueue: () => void;
  onOpenLeaveConfirm: () => void;
  onCloseLeaveConfirm: () => void;
  onConfirmLeave: () => void;
  children?: ReactNode;
}

function Money({
  minor,
  currency,
  locale,
}: {
  minor: number;
  currency: CurrencyCode;
  locale: LocaleCode;
}) {
  const { num, cur } = formatMoneyParts(minor, currency, locale);
  return (
    <bdi className="mny">
      <span className="num">{num}</span> <small>{cur}</small>
    </bdi>
  );
}

export function GuestPassDetailView({
  locale,
  colorKey,
  textureUrl,
  storeName,
  queueName,
  queueCode,
  ticketCode,
  guestName,
  joinedTime,
  statusLabel,
  statusTone,
  headline,
  subline,
  aheadCount,
  nowServingCode,
  callerIdentity,
  callerLabel,
  stepIndex,
  stepLabels,
  progressAria,
  peopleAheadAria,
  specialtyId,
  nowServingLabel,
  backLabel,
  moreLabel,
  livePassLabel,
  yourPassLabel,
  refreshLabel,
  codeShortLabel,
  nameLabel,
  joinedLabel,
  soundChimeLabel,
  soundChecked,
  showSoundToggle,
  reopenedBanner,
  errorMessage,
  onMyWayLabel,
  sendingLabel,
  showNewJoin = true,
  newJoinLabel,
  onNewJoin,
  menuMode,
  requestChangeLabel,
  yourOrderLabel,
  pendingTitle,
  pendingBody,
  pendingDiffLines,
  cancelRequestLabel,
  wasLabel,
  addedLabel,
  removedLabel,
  currency,
  orderTotalMinor,
  orderLines,
  showOrderSection,
  showEditOrderBtn,
  canSwitchSubQueue,
  switchLabel,
  subQueueName,
  leaveLabel,
  keepTicketLabel,
  cancelConfirmTitle,
  cancelConfirmBody,
  confirmLeaveOpen,
  busy,
  enRouteBusy,
  onBack,
  onOpenMenu,
  onRefresh,
  onOnMyWay,
  onToggleSound,
  onOpenEditOrder,
  onCancelChangeRequest,
  onOpenSwitchSubQueue,
  onOpenLeaveConfirm,
  onCloseLeaveConfirm,
  onConfirmLeave,
  children,
}: GuestPassDetailViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed');
  const prevAheadRef = useRef(aheadCount);
  const [walkOff, setWalkOff] = useState(false);

  // Trigger front dot walk-off whenever the waiting count decreases
  useEffect(() => {
    if (aheadCount < prevAheadRef.current) {
      setWalkOff(true);
      const timer = setTimeout(() => setWalkOff(false), 440);
      prevAheadRef.current = aheadCount;
      return () => clearTimeout(timer);
    }
    prevAheadRef.current = aheadCount;
    return undefined;
  }, [aheadCount]);

  const isTerminal = statusTone === 'completed' || statusTone === 'cancelled';
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // The outcome is at the top of the page, so show it wherever the guest had scrolled.
  useEffect(() => {
    if (isTerminal && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [isTerminal]);
  const isWaiting = statusTone === 'waiting';
  const showCallerIdentity = statusTone === 'called' || statusTone === 'en_route';
  const displayCode = ticketCode.replace(/^#/, '').padStart(3, '0');
  const ownCode = displayCode;
  const showServing = isWaiting && Boolean(nowServingCode) && nowServingCode !== ownCode;
  const dotCount = Math.min(aheadCount, 6);

  const diffStatus = (d: GuestPassDiffLine) => {
    if (d.kind === 'upd') {
      return (
        <>
          {wasLabel} <bdi className="num">{d.wasQty}×</bdi>
        </>
      );
    }
    return d.kind === 'add' ? addedLabel : removedLabel;
  };

  const orderBands = orderLines.map((line) => (
    <div key={line.key} className={`obd k-${line.colorKey}`}>
      <b className="num">{`${line.qty}×`}</b>
      <span>
        <strong>{line.name}</strong>
        {line.variantLabel && <small>{line.variantLabel} · </small>}
        <Money minor={line.lineTotalMinor} currency={currency} locale={locale} />
      </span>
      <Cut
        src={line.cutoutUrl ?? undefined}
        alt=""
        framed={line.framed === true}
        fallbackSrc={line.fallbackCutout ?? undefined}
      />
    </div>
  ));

  return (
    <div className={className} dir={dir} lang={lang} data-testid="guest-pass-v3-root">
      <div className="v3-guest-col">
        <div
          className={`pst k-${colorKey}`}
          data-testid="guest-ticket-card"
          data-specialty={specialtyId}
        >
          <header className="hd">
            <IconButton icon="bk" ariaLabel={backLabel} onClick={onBack} />
            <button type="button" className="tt" tabIndex={-1}>
              <b>{storeName}</b>
              <small>{isTerminal ? statusLabel : `${livePassLabel} · ${queueName}`}</small>
            </button>
            {isTerminal || !onOpenMenu ? (
              <span className="ib no" />
            ) : (
              <IconButton icon="more" ariaLabel={moreLabel} onClick={onOpenMenu} />
            )}
          </header>

          <div ref={scrollRef} className="scroll" data-testid="guest-order-items">
            {reopenedBanner && !isTerminal && (
              <div className="bnr">
                <Icon name="check" />
                <span>{reopenedBanner}</span>
              </div>
            )}
            {errorMessage && (
              <div className="bnr er" role="alert">
                <span>{errorMessage}</span>
              </div>
            )}

            <section className="hro">
              <button type="button" className="hrt" tabIndex={-1}>
                <b
                  className={`num hrd ${stageDigitScaleClass(displayCode)}`}
                  style={{ backgroundImage: textureUrl ? `url(${textureUrl})` : undefined }}
                >
                  {displayCode}
                </b>
                <span className="hri">
                  <span className="hrn">
                    <strong>{headline}</strong>
                    {showCallerIdentity ? (
                      <em data-testid="guest-caller-identity">
                        {callerIdentity ? (
                          <>
                            {callerLabel ? `${callerLabel} ` : ''}
                            <b>{callerIdentity}</b>
                          </>
                        ) : null}
                      </em>
                    ) : (
                      <em>{subline}</em>
                    )}
                  </span>
                  {statusTone === 'cancelled' ? null : statusTone === 'en_route' ||
                    statusTone === 'completed' ? (
                    <span className="pi act">
                      <Icon name="check" />
                      {statusLabel}
                    </span>
                  ) : (
                    <span className={`pi${isWaiting ? '' : ' act'}`}>{statusLabel}</span>
                  )}
                </span>
              </button>

              {((isTerminal && showNewJoin) || statusTone === 'called' || isWaiting) && (
                <div className="cta">
                  {isTerminal ? (
                    <Button
                      variant="p"
                      icon="scan"
                      data-testid="guest-new-join-btn"
                      onClick={onNewJoin}
                    >
                      {newJoinLabel}
                    </Button>
                  ) : statusTone === 'called' ? (
                    <Button
                      variant="p"
                      icon="check"
                      data-testid="guest-on-my-way-btn"
                      disabled={enRouteBusy}
                      onClick={onOnMyWay}
                    >
                      {enRouteBusy ? sendingLabel : onMyWayLabel}
                    </Button>
                  ) : showEditOrderBtn && !pendingTitle ? (
                    <>
                      <Button
                        variant="p"
                        icon="bag"
                        data-testid="guest-request-change-btn"
                        disabled={busy}
                        onClick={onOpenEditOrder}
                      >
                        {requestChangeLabel}
                      </Button>
                      <button
                        type="button"
                        className="rg"
                        aria-label={refreshLabel}
                        disabled={busy}
                        onClick={onRefresh}
                      >
                        <Icon name="ref" />
                      </button>
                    </>
                  ) : (
                    <Button variant="p" icon="ref" disabled={busy} onClick={onRefresh}>
                      {refreshLabel}
                    </Button>
                  )}
                </div>
              )}
            </section>

            {!isTerminal && (
              <div className="stpb" aria-label={progressAria}>
                {stepLabels.map((lbl, idx) => (
                  <span key={lbl} className={stepIndex >= idx ? 'on' : undefined}>
                    {lbl}
                  </span>
                ))}
              </div>
            )}

            {showServing && (
              <div className="svn" role="img" aria-label={peopleAheadAria}>
                <small>{nowServingLabel}</small>
                <b className="num">{nowServingCode}</b>
                <span className="gap" aria-hidden="true">
                  {Array.from({ length: dotCount }).map((_, idx) => (
                    <i key={idx} className={walkOff && idx === 0 ? 'walk-off' : undefined} />
                  ))}
                  {aheadCount > 6 && <u className="num">+{aheadCount - 6}</u>}
                </span>
                <b className="num you">{ownCode}</b>
              </div>
            )}

            {!isTerminal && pendingTitle && (
              <div className="gch" data-testid="guest-pending-change-banner">
                <b>{pendingTitle}</b>
                {pendingBody && <p>{pendingBody}</p>}
                {pendingDiffLines?.map((d) => (
                  <div key={d.key} className={`oln ${d.kind}`}>
                    <b className="num oq">{d.qtyLabel}</b>
                    <Cut
                      src={d.cutoutUrl ?? undefined}
                      alt=""
                      framed={d.framed === true}
                      fallbackSrc={d.fallbackCutout ?? undefined}
                    />
                    <span className="on">
                      <b>{d.name}</b>
                      {d.variantLabel && <small>{d.variantLabel}</small>}
                      <em>{diffStatus(d)}</em>
                    </span>
                  </div>
                ))}
                {isWaiting && cancelRequestLabel && (
                  <Button variant="s" disabled={busy} onClick={onCancelChangeRequest}>
                    {cancelRequestLabel}
                  </Button>
                )}
              </div>
            )}

            {!isTerminal && showOrderSection && orderLines.length > 0 && (
              <>
                <div className="tabb plain">
                  <h2>{yourOrderLabel}</h2>
                  <Money minor={orderTotalMinor} currency={currency} locale={locale} />
                </div>
                {orderBands}
              </>
            )}
            {isTerminal && menuMode && orderLines.length > 0 && orderBands}

            {!isTerminal && (
              <section className="g2">
                <h2 className="vh">{yourPassLabel}</h2>
                <div className="rws">
                  <Row
                    icon="qr"
                    title={codeShortLabel}
                    end={<bdi className="num">{queueCode}</bdi>}
                  />
                  <Row icon="users" title={nameLabel} end={guestName} />
                  <Row
                    icon="clock"
                    title={joinedLabel}
                    end={<bdi className="num">{joinedTime}</bdi>}
                  />
                  {showSoundToggle && (
                    <Toggle
                      icon="vol"
                      label={soundChimeLabel}
                      checked={soundChecked}
                      onChange={onToggleSound}
                    />
                  )}
                  {canSwitchSubQueue && (
                    <button
                      type="button"
                      className="rw"
                      data-testid="guest-change-subq-btn"
                      disabled={busy}
                      onClick={onOpenSwitchSubQueue}
                    >
                      <span className="ri">
                        <Icon name="door" />
                      </span>
                      <span className="rt">
                        <b>{switchLabel}</b>
                        {subQueueName && <small>{subQueueName}</small>}
                      </span>
                      <Icon name="fw" />
                    </button>
                  )}
                </div>

                <Button variant="d" disabled={busy} onClick={onOpenLeaveConfirm}>
                  {leaveLabel}
                </Button>
              </section>
            )}
          </div>

          <GuestSheetPortal locale={locale}>
            <Sheet
              open={confirmLeaveOpen}
              onClose={onCloseLeaveConfirm}
              ariaLabel={cancelConfirmTitle}
              header={
                <div className={`tkh k-${colorKey}`}>
                  <b
                    className="num dg"
                    style={{ backgroundImage: textureUrl ? `url(${textureUrl})` : undefined }}
                  >
                    {displayCode}
                  </b>
                  <h2>{cancelConfirmTitle}</h2>
                </div>
              }
            >
              <p className="lead">{cancelConfirmBody}</p>
              <Button variant="p" disabled={busy} onClick={onCloseLeaveConfirm}>
                {keepTicketLabel}
              </Button>
              <Button variant="d" disabled={busy} onClick={onConfirmLeave}>
                {leaveLabel}
              </Button>
            </Sheet>
          </GuestSheetPortal>

          {children}
        </div>
      </div>
    </div>
  );
}

export interface GuestPassNoTicketViewProps {
  locale: LocaleCode;
  colorKey: SurfaceKey;
  textureUrl: string;
  backLabel: string;
  titleLabel: string;
  appName: string;
  headline: string;
  body: string;
  showJoin?: boolean;
  joinLabel: string;
  onBack: () => void;
  onJoin: () => void;
  children?: ReactNode;
}

export function GuestPassNoTicketView({
  locale,
  colorKey,
  textureUrl,
  backLabel,
  titleLabel,
  appName,
  headline,
  body,
  showJoin = true,
  joinLabel,
  onBack,
  onJoin,
  children,
}: GuestPassNoTicketViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed');
  return (
    <div className={className} dir={dir} lang={lang} data-testid="guest-pass-v3-root">
      <div className="v3-guest-col">
        <div className={`pst k-${colorKey}`}>
          <header className="hd">
            <IconButton icon="bk" ariaLabel={backLabel} onClick={onBack} />
            <button type="button" className="tt" tabIndex={-1}>
              <b>{titleLabel}</b>
              <small>{appName}</small>
            </button>
            <span className="ib no" />
          </header>
          <div className="scroll">
            <section className="hro">
              <button type="button" className="hrt" tabIndex={-1}>
                <b
                  className="num hrd"
                  style={{ backgroundImage: textureUrl ? `url(${textureUrl})` : undefined }}
                >
                  000
                </b>
                <span className="hri">
                  <span className="hrn">
                    <strong>{headline}</strong>
                    <em>{body}</em>
                  </span>
                </span>
              </button>
              {showJoin ? (
                <div className="cta">
                  <Button variant="p" icon="scan" onClick={onJoin}>
                    {joinLabel}
                  </Button>
                </div>
              ) : null}
            </section>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
