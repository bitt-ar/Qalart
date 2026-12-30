'use client';

import type { LocaleCode, CurrencyCode } from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import { Sheet, type SurfaceKey } from '@/v3/motion';
import { Button, CountUp, Cut, Digits, Header, Icon, IconButton, Pill, Row, Toggle } from '@/v3/ui';
import { useV3RootProps } from '../entry/v3Scope';
import './guest.css';

export interface GuestPassOrderLine {
  key: string;
  qty: number;
  name: string;
  variantLabel?: string | null;
  lineTotalMajor: number;
  colorKey: SurfaceKey;
  cutoutUrl: string | null;
}

export interface GuestPassDiffLine {
  key: string;
  tag: string;
  text: string;
}

export interface GuestPassDetailViewProps {
  locale: LocaleCode;
  colorKey: SurfaceKey;
  textureUrl: string;
  cutoutUrl: string | null;
  storeName: string;
  queueName: string;
  queueCode: string;
  ticketId: string;
  ticketCode: string;
  guestName: string;
  joinedTime: string;
  statusLabel: string;
  statusTone: 'waiting' | 'called' | 'en_route' | 'completed' | 'cancelled';
  headline: string;
  subline: string;
  aheadCount: number;
  nowServingCode?: string | null;
  callerIdentity?: string | null;
  callerLabel?: string;
  enRouteBanner?: string | null;
  stepIndex: number; // 0..2
  stepLabels: readonly [string, string, string];
  progressAria: string;
  peopleAheadAria: string;
  specialtyId?: string;
  nowServingLabel: string;
  backLabel: string;
  moreLabel?: string;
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
  requestChangeLabel: string;
  yourOrderLabel: string;
  pendingTitle?: string;
  pendingBody?: string;
  pendingDiffLines?: readonly GuestPassDiffLine[];
  cancelRequestLabel?: string;
  currency: CurrencyCode;
  orderTotalMajor: number;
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
  onRefresh: () => void;
  onOnMyWay: () => void;
  onToggleSound: (checked: boolean) => void;
  onOpenEditOrder: () => void;
  onCancelChangeRequest: () => void;
  onOpenSwitchSubQueue: () => void;
  onOpenLeaveConfirm: () => void;
  onCloseLeaveConfirm: () => void;
  onConfirmLeave: () => void;
  children?: React.ReactNode;
}

export function GuestPassDetailView({
  locale,
  colorKey,
  textureUrl,
  cutoutUrl,
  storeName,
  queueName,
  queueCode,
  ticketId,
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
  enRouteBanner,
  stepIndex,
  stepLabels,
  progressAria,
  peopleAheadAria,
  specialtyId,
  nowServingLabel,
  backLabel,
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
  requestChangeLabel,
  yourOrderLabel,
  pendingTitle,
  pendingBody,
  pendingDiffLines,
  cancelRequestLabel,
  currency,
  orderTotalMajor,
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
  const isWaiting = statusTone === 'waiting';
  const dotCount = Math.min(aheadCount, 5);

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      style={{ '--b': undefined } as React.CSSProperties}
      data-testid="guest-pass-v3-root"
    >
      <div className="v3-guest-col">
        <div
          className={`pst k-${colorKey}`}
          data-testid="guest-ticket-card"
          data-specialty={specialtyId}
        >
          <Header
            left={<IconButton icon="bk" ariaLabel={backLabel} onClick={onBack} />}
            title={storeName}
            subtitle={queueName}
            right={<span className="ib no" aria-hidden="true" />}
          />

          <div className="pst-scroll">
            {reopenedBanner && !isTerminal && (
              <div className="bnr" style={{ margin: '0 16px 8px', width: 'auto' }}>
                <span>{reopenedBanner}</span>
              </div>
            )}
            {errorMessage && (
              <div className="bnr er" role="alert" style={{ margin: '0 16px 8px', width: 'auto' }}>
                <span>{errorMessage}</span>
              </div>
            )}

            {enRouteBanner && statusTone === 'en_route' && (
              <div
                className="bnr"
                role="status"
                data-testid="guest-en-route-banner"
                style={{ margin: '0 16px 8px', width: 'auto' }}
              >
                <span>{enRouteBanner}</span>
              </div>
            )}

            <section className="hro">
              <div data-shared={`pass-num-${ticketId}`}>
                <Digits value={ticketCode} variant="dg" textureUrl={textureUrl} rolling />
              </div>

              {cutoutUrl && (
                <div className="pst-cut-wrap" aria-hidden="true">
                  <Cut src={cutoutUrl} alt="" />
                </div>
              )}

              <div className="hri">
                <div className="hrn">
                  <strong>{headline}</strong>
                  <em>{subline}</em>
                  {callerIdentity && (statusTone === 'called' || statusTone === 'en_route') && (
                    <em data-testid="guest-caller-identity">
                      {callerLabel ? `${callerLabel}: ` : ''}
                      {callerIdentity}
                    </em>
                  )}
                  {subQueueName && (
                    <span className="hri-subq" data-testid="guest-subqueue-badge">
                      {subQueueName}
                    </span>
                  )}
                </div>
                {statusTone === 'completed' ? (
                  <span className="done-stamp" data-testid="guest-pass-done-stamp">
                    <Icon name="check" />
                    <span>{statusLabel}</span>
                  </span>
                ) : (
                  <Pill variant={isWaiting ? 'default' : 'act'}>
                    {statusLabel}
                  </Pill>
                )}
              </div>

              <div className="cta">
                {statusTone === 'called' ? (
                  <Button
                    variant="p"
                    icon="check"
                    data-testid="guest-on-my-way-btn"
                    disabled={enRouteBusy}
                    onClick={onOnMyWay}
                  >
                    {enRouteBusy ? sendingLabel : onMyWayLabel}
                  </Button>
                ) : isWaiting && showEditOrderBtn ? (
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
                ) : isWaiting ? (
                  <Button
                    variant="p"
                    icon="ref"
                    aria-label={`${statusLabel} — ${refreshLabel}`}
                    disabled={busy}
                    onClick={onRefresh}
                  >
                    {refreshLabel}
                  </Button>
                ) : null}
              </div>
            </section>

            {statusTone !== 'cancelled' && (
              <div className="stpb" aria-label={progressAria}>
                {stepLabels.map((lbl, idx) => (
                  <span key={lbl} className={stepIndex >= idx ? 'on' : undefined}>
                    {lbl}
                  </span>
                ))}
              </div>
            )}

            {isWaiting && nowServingCode && (
              <div className="svn" role="img" aria-label={peopleAheadAria}>
                <small>{nowServingLabel}</small>
                <b className="num">{nowServingCode}</b>
                <span className="gap" aria-hidden="true">
                  {Array.from({ length: dotCount }).map((_, idx) => (
                    <i key={idx} className={walkOff && idx === 0 ? 'walk-off' : undefined} />
                  ))}
                  {aheadCount > 5 && <u className="num">+{aheadCount - 5}</u>}
                </span>
                <b className="num you">{ticketCode}</b>
              </div>
            )}

            {pendingTitle && (
              <div className="gch" data-testid="guest-pending-change-banner">
                <b>{pendingTitle}</b>
                {pendingBody && <p>{pendingBody}</p>}
                {pendingDiffLines && pendingDiffLines.length > 0 && (
                  <div className="gch-diffs">
                    {pendingDiffLines.map((d) => (
                      <div key={d.key} className="gch-diff">
                        <span>
                          <em>{d.tag}</em>
                          {d.text}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {isWaiting && cancelRequestLabel && (
                  <Button variant="s" disabled={busy} onClick={onCancelChangeRequest}>
                    {cancelRequestLabel}
                  </Button>
                )}
              </div>
            )}

            {showOrderSection && (orderLines.length > 0 || (isWaiting && showEditOrderBtn)) && (
              <div data-testid="guest-order-items">
                <div className="tabb plain">
                  <h2>{yourOrderLabel}</h2>
                  <CountUp value={orderTotalMajor} currency={currency} />
                </div>
                {orderLines.map((line) => (
                  <div key={line.key} className={`obd k-${line.colorKey}`}>
                    <b className="num">{line.qty}×</b>
                    <span>
                      <strong>{line.name}</strong>
                      {line.variantLabel && <small>{line.variantLabel}</small>}
                      <CountUp value={line.lineTotalMajor} currency={currency} />
                    </span>
                    {line.cutoutUrl && <Cut src={line.cutoutUrl} alt="" />}
                  </div>
                ))}
              </div>
            )}

            <section className="g2">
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
                {!isTerminal && showSoundToggle && (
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

              {!isTerminal && (
                <Button variant="d" disabled={busy} onClick={onOpenLeaveConfirm}>
                  {leaveLabel}
                </Button>
              )}
            </section>
          </div>

          <Sheet
            open={confirmLeaveOpen}
            onClose={onCloseLeaveConfirm}
            ariaLabel={cancelConfirmTitle}
            title={cancelConfirmTitle}
          >
            <p className="lead">{cancelConfirmBody}</p>
            <div className="b2">
              <Button variant="s" disabled={busy} onClick={onCloseLeaveConfirm}>
                {keepTicketLabel}
              </Button>
              <Button variant="d" disabled={busy} onClick={onConfirmLeave}>
                {leaveLabel}
              </Button>
            </div>
          </Sheet>

          {children}
        </div>
      </div>
    </div>
  );
}
