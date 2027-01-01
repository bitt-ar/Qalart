'use client';

import {
  t,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
  type MainQueue,
  type QueueStateResponse,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { useMemo, useRef } from 'react';
import { QCallClock } from '@/lib/motion';
import { filterWaitingTicketsLowestFirst, pickNowServingTicket } from '@/lib/tv-board';
import { HoldButton, SwipeRow, useFlip } from '@/v3/motion';
import { useTapHold } from '@/v3/motion/tapHold';
import { Digits, Icon, IconButton, PullRefresh } from '@/v3/ui';
import { availabilityLabel } from '../queues/labels';
import {
  NO_GUESTS_IN_SUB,
  OPERATOR_LABELS,
  computePendingChangeDiffCount,
  formatMoneyParts,
  formatQueueStatusLabel,
  formatStageDigits,
  isServingTicketLate,
  resolveTicketLook,
  summarizeOrderItems,
  waitMinutesLabel,
} from '../operator/helpers';
import { OrderSummary } from '../operator/OrderSummary';
import './list-home.css';

export interface OperatorListHomeProps {
  locale: LocaleCode;
  storeName: string;
  activeQueue: MainQueue | null;
  queueState: QueueStateResponse | null;
  catalogItems: readonly CatalogItem[];
  specialty?: string | null;
  currency: CurrencyCode;
  standardMode: boolean;
  offline: boolean;
  errorMessage: string | null;
  busy: boolean;
  servedCount: number;
  salesTotalMinor: number;
  lowStockCount: number;
  subFilterId: string;
  hapticsEnabled?: boolean;
  onSubFilterChange: (subId: string) => void;
  onOpenSubQueue: (subQueue: SubQueue) => void;
  onOpenDrawer: () => void;
  /** Back to the page with every queue; absent when this is the only one. */
  onBack?: () => void;
  onOpenSearch: () => void;
  onOpenQr: () => void;
  onOpenQueueMenu: (queue: MainQueue) => void;
  onResumeQueue?: (queue: MainQueue) => void;
  onOpenReports: () => void;
  onOpenStore: () => void;
  onRefresh: () => void | Promise<unknown>;
  onCallTicket: (ticket: Ticket) => void | Promise<unknown>;
  onRingTicket: (ticket: Ticket) => void | Promise<unknown>;
  onCompleteTicket: (ticket: Ticket) => void | Promise<unknown>;
  onMoveBackTicket: (ticket: Ticket) => void | Promise<unknown>;
  onRemoveTicket?: (ticket: Ticket) => void | Promise<unknown>;
  onOpenTicket: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
}

function ListTabs({
  locale,
  subQueues,
  activeTickets,
  activeId,
  onSelect,
  onOpenOptions,
}: {
  locale: LocaleCode;
  subQueues: readonly SubQueue[];
  activeTickets: readonly Ticket[];
  activeId: string;
  onSelect: (id: string) => void;
  onOpenOptions: (subQueue: SubQueue) => void;
}) {
  const bind = useTapHold();
  const items = [
    { id: 'all', name: OPERATOR_LABELS.all[locale], count: activeTickets.length, sub: null as SubQueue | null },
    ...subQueues.map((sq) => ({
      id: sq.id,
      name: sq.name,
      count: activeTickets.filter((tk) => tk.subQueueId === sq.id).length,
      sub: sq,
    })),
  ];
  return (
    <div className="lh-tabbar">
      <div className="lh-tabs" role="tablist">
        {items.map(({ id, name, count, sub }) => {
          const selected = id === activeId;
          const closed = sub !== null && sub.effectiveAvailability !== 'open';
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              data-testid={sub ? `sub-chip-${sub.code}` : 'sub-chip-all'}
              {...bind(
                () => {
                  if (selected && sub) onOpenOptions(sub);
                  else onSelect(id);
                },
                sub ? () => onOpenOptions(sub) : undefined,
              )}
            >
              <span>
                {name}
                {closed && sub ? <em> · {availabilityLabel(locale, sub.effectiveAvailability)}</em> : null}
              </span>
              <b className="num">{count}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PausedBanner({
  locale,
  busy,
  onResume,
}: {
  locale: LocaleCode;
  busy: boolean;
  /** Missing for a team member without the right to resume: the notice stays, without an action. */
  onResume?: () => void;
}) {
  if (!onResume) {
    return (
      <div className="lh-banner lh-banner-er" data-testid="paused-banner" role="status">
        <Icon name="pause" />
        <span>{t(locale, 'queue.statusPaused')}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="lh-banner lh-banner-er"
      data-testid="paused-banner"
      disabled={busy}
      onClick={onResume}
    >
      <Icon name="pause" />
      <span>{t(locale, 'queue.statusPaused')}</span>
      <b>{t(locale, 'queue.resume')}</b>
    </button>
  );
}

export function OperatorListHome({
  locale,
  storeName,
  activeQueue,
  queueState,
  catalogItems,
  specialty,
  currency,
  standardMode,
  offline,
  errorMessage,
  busy,
  servedCount,
  salesTotalMinor,
  lowStockCount,
  subFilterId,
  hapticsEnabled = true,
  onSubFilterChange,
  onOpenSubQueue,
  onOpenDrawer,
  onBack,
  onOpenSearch,
  onOpenQr,
  onOpenQueueMenu,
  onResumeQueue,
  onOpenReports,
  onOpenStore,
  onRefresh,
  onCallTicket,
  onRingTicket,
  onCompleteTicket,
  onMoveBackTicket,
  onRemoveTicket,
  onOpenTicket,
  onOpenTicketOptions,
}: OperatorListHomeProps) {
  const listRef = useRef<HTMLDivElement | null>(null);

  const subQueues: SubQueue[] = useMemo(
    () => queueState?.subQueues ?? [],
    [queueState?.subQueues],
  );
  const subQueueById = useMemo(
    () => new Map(subQueues.map((sq) => [sq.id, sq])),
    [subQueues],
  );
  const activeSubFilter =
    subFilterId !== 'all' ? (subQueueById.get(subFilterId) ?? null) : null;

  const activeTickets = useMemo(() => {
    const all = queueState?.tickets ?? [];
    return all.filter(
      (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
    );
  }, [queueState?.tickets]);

  // A chosen sub-queue is a list of its own: its guest at the counter and its own line.
  const shownTickets = useMemo(
    () =>
      activeSubFilter
        ? activeTickets.filter((tk) => tk.subQueueId === activeSubFilter.id)
        : activeTickets,
    [activeSubFilter, activeTickets],
  );

  const servingTicket = useMemo(
    () => (activeQueue ? pickNowServingTicket(shownTickets, activeQueue.nowServingSeq) : null),
    [activeQueue, shownTickets],
  );
  const waitingLowest = useMemo(
    () => filterWaitingTicketsLowestFirst(shownTickets),
    [shownTickets],
  );

  const rows = useMemo(() => {
    const leadId = servingTicket ? null : (waitingLowest[0]?.id ?? null);
    return waitingLowest.filter((tk) => tk.id !== leadId);
  }, [servingTicket, waitingLowest]);

  useFlip(listRef, rows.map((r) => r.id).join('|'));

  const hasTickets = activeTickets.length > 0;
  const heroTicket = servingTicket ?? waitingLowest[0] ?? null;
  const heroLook = resolveTicketLook(
    heroTicket,
    catalogItems,
    specialty,
    standardMode,
    activeQueue?.nextTicketSeq ?? 1,
  );
  const heroTexture = heroLook.texture
    ? { backgroundImage: `url("${heroLook.texture}")` }
    : undefined;
  const waitingCount = queueState?.waitingCount ?? activeQueue?.waitingCount ?? 0;

  const statusText = activeQueue
    ? formatQueueStatusLabel(activeQueue, (key) => t(locale, key))
    : t(locale, 'operator.badge');

  const renderHeader = () => (
    <header className="lh-hd">
      {activeQueue && onBack ? (
        <IconButton
          icon="bk"
          data-testid="queue-back-btn"
          ariaLabel={t(locale, 'queue.allQueues')}
          onClick={onBack}
        />
      ) : (
        <IconButton
          icon="menu"
          data-tour="drawer-btn"
          ariaLabel={t(locale, 'nav.menu')}
          onClick={onOpenDrawer}
        />
      )}
      {activeQueue ? (
        <button
          type="button"
          className="lh-tt lh-tt-btn"
          aria-label={`${t(locale, 'queue.menuTitle')} ${activeQueue.name}`}
          onClick={() => onOpenQueueMenu(activeQueue)}
        >
          <b className="lh-title">
            <span>{activeQueue.name}</span>
            <Icon name="dn" />
          </b>
          <small>
            {statusText} · <bdi className="num">{activeQueue.code}</bdi>
          </small>
        </button>
      ) : (
        <div className="lh-tt">
          <b>
            <span>{storeName || t(locale, 'app.name')}</span>
          </b>
          <small>{t(locale, 'operator.badge')}</small>
        </div>
      )}
      <div className="lh-hr">
        {activeQueue ? (
          <>
            {hasTickets ? (
              <IconButton
                icon="search"
                ariaLabel={t(locale, 'common.search')}
                onClick={onOpenSearch}
              />
            ) : null}
            <IconButton
              icon="qr"
              data-testid="home-qr-btn"
              data-tour="home-qr-btn"
              ariaLabel={t(locale, 'queue.qrCode')}
              onClick={onOpenQr}
            />
          </>
        ) : null}
      </div>
    </header>
  );

  const renderHero = () => {
    if (!activeQueue) return null;

    if (activeQueue.status === 'paused' && !heroTicket) {
      const pausedDigits = formatStageDigits(activeQueue.nextTicketSeq);
      return (
        <section className="lh-hero" data-testid="operator-hero-card">
          <div className="lh-hrt">
            <b className="num lh-hrd" style={heroTexture}>
              {pausedDigits}
            </b>
            <span className="lh-hri">
              <span className="lh-hrn">
                <strong>{t(locale, 'queue.statusPaused')}</strong>
                <em>
                  {t(locale, 'operator.waitingLabel')} <b className="num">{waitingCount}</b>
                </em>
              </span>
            </span>
          </div>
          {onResumeQueue && (
            <div className="lh-cta">
              <button
                type="button"
                className="lh-cta-btn"
                disabled={busy}
                onClick={() => onResumeQueue(activeQueue)}
              >
                <Icon name="play" />
                <span>{t(locale, 'queue.resume')}</span>
              </button>
            </div>
          )}
        </section>
      );
    }

    if (!heroTicket) {
      const nextDigits = formatStageDigits(activeQueue.nextTicketSeq);
      return (
        <section className="lh-hero" data-testid="operator-hero-card">
          <div className="lh-hrt">
            <b className="num lh-hrd" style={heroTexture}>
              {nextDigits}
            </b>
            <span className="lh-hri">
              <span className="lh-hrn">
                <strong>{OPERATOR_LABELS.noGuestAtCounter[locale]}</strong>
              </span>
            </span>
          </div>
        </section>
      );
    }

    const digits = formatStageDigits(heroTicket.code);
    const isServing = servingTicket?.id === heroTicket.id;
    const subQueue = heroTicket.subQueueId ? subQueueById.get(heroTicket.subQueueId) : null;
    const lines = heroTicket.orderItems ?? [];
    const totalMinor =
      heroTicket.orderTotalMinor > 0
        ? heroTicket.orderTotalMinor
        : lines.reduce((sum, l) => sum + l.lineTotalMinor, 0);
    const guestLabel = heroTicket.guestName?.trim() || t(locale, 'drawer.guest');
    const summaryText = standardMode
      ? (subQueue?.name || activeQueue.name)
      : lines.length > 0
        ? summarizeOrderItems(lines, 3, locale)
        : OPERATOR_LABELS.noOrderTap[locale];
    const changeCount = !standardMode ? computePendingChangeDiffCount(heroTicket) : 0;
    const calledMs =
      heroTicket.status === 'called' &&
      typeof heroTicket.calledAtMs === 'number' &&
      heroTicket.calledAtMs > 0
        ? heroTicket.calledAtMs
        : null;
    const isLate = isServing && isServingTicketLate(heroTicket);
    const holdLabel = standardMode ? t(locale, 'v3.finish') : t(locale, 'v3.deliver');

    return (
      <section className="lh-hero" data-testid="operator-hero-card">
        <button
          type="button"
          className="lh-hrt"
          aria-label={`${t(locale, 'order.openOrderBtn')} ${digits}`}
          onClick={() => onOpenTicket(heroTicket)}
          onContextMenu={(e) => {
            e.preventDefault();
            onOpenTicketOptions(heroTicket);
          }}
        >
          <b className="num lh-hrd" style={heroTexture}>
            {digits}
          </b>
          <span className="lh-hri">
            <span className="lh-hrn">
              <strong>{guestLabel}</strong>
              <em>
                {!standardMode && lines.length > 0 ? (
                  <OrderSummary items={lines} maxLines={3} locale={locale} />
                ) : (
                  summaryText
                )}
              </em>
            </span>
            {changeCount > 0 ? (
              <span className="lh-chb">
                {t(locale, 'order.changeRequestLabel')} <b className="num">{changeCount}</b>
              </span>
            ) : isServing ? (
              heroTicket.status === 'en_route' ? (
                <span className="lh-pi-wrap" data-testid="operator-en-route-banner">
                  <span className="lh-pi lh-act" data-testid="operator-serving-status-pill">
                    <Icon name="check" />
                    {t(locale, 'guest.statusEnRoute')}
                  </span>
                </span>
              ) : calledMs !== null ? (
                <span
                  className={`lh-pi${isLate ? ' lh-act' : ''}`}
                  data-testid="operator-serving-status-pill"
                >
                  {isLate ? OPERATOR_LABELS.notHereYet[locale] : t(locale, 'guest.statusCalled')}{' '}
                  <b className="num">
                    <QCallClock sinceMs={calledMs} />
                  </b>
                </span>
              ) : null
            ) : (
              <span className="lh-pi">{OPERATOR_LABELS.next[locale]}</span>
            )}
          </span>
        </button>

        {isServing && isLate ? (
          <button
            type="button"
            className="lh-late"
            data-testid="operator-noshow-row"
            disabled={busy}
            onClick={() => void onMoveBackTicket(heroTicket)}
          >
            <Icon name="end" />
            <span>{OPERATOR_LABELS.moveToEnd[locale]}</span>
          </button>
        ) : null}

        <div className="lh-cta">
          {isServing ? (
            <>
              <HoldButton
                label={holdLabel}
                hint={t(locale, 'v3.hold')}
                ariaLabel={`${holdLabel} ${t(locale, 'v3.hold')}`}
                disabled={busy}
                hapticsEnabled={hapticsEnabled}
                endSlot={
                  !standardMode && totalMinor > 0 ? (() => {
                    const mp = formatMoneyParts(totalMinor, currency, locale);
                    return (
                      <bdi className="mny">
                        <span className="num">{mp.num}</span> <small>{mp.cur}</small>
                      </bdi>
                    );
                  })() : undefined
                }
                onConfirm={() => onCompleteTicket(heroTicket)}
              />
              <button
                type="button"
                className="lh-rg"
                aria-label={t(locale, 'queue.callBtn')}
                disabled={busy}
                onClick={() => void onRingTicket(heroTicket)}
              >
                <Icon name="bell" />
              </button>
            </>
          ) : (
            <button
              type="button"
              className="lh-call"
              disabled={busy}
              onClick={() => void onCallTicket(heroTicket)}
            >
              <Icon name="bell" />
              <span>
                {t(locale, 'queue.callBtn')} <b className="num">{digits}</b>
              </span>
            </button>
          )}
        </div>
      </section>
    );
  };

  return (
    <div
      className={`v3-lh k-${heroLook.colorKey}`}
      id="screen-home"
      data-tour="operator-stage"
    >
      {renderHeader()}

      <div className="scroll lh-scroll">
        <PullRefresh
          onRefresh={onRefresh}
          ariaLabel={t(locale, 'queue.refreshBtn')}
          hapticsEnabled={hapticsEnabled}
        >
          <div className="lh-inner">
            {offline && (
              <div className="lh-banner" role="status">
                <Icon name="wifi" />
                <span>{t(locale, 'operator.storeOffline')}</span>
              </div>
            )}
            {errorMessage && (
              <button
                type="button"
                className="lh-banner lh-banner-er"
                role="alert"
                onClick={() => void onRefresh()}
              >
                <Icon name="warn" />
                <span>{errorMessage}</span>
                <b>{t(locale, 'queue.refreshBtn')}</b>
              </button>
            )}

            {activeQueue?.status === 'paused' && heroTicket ? (
              <PausedBanner
                locale={locale}
                busy={busy}
                onResume={onResumeQueue ? () => onResumeQueue(activeQueue) : undefined}
              />
            ) : null}

            {renderHero()}

            {activeQueue && subQueues.length > 0 ? (
              <ListTabs
                locale={locale}
                subQueues={subQueues}
                activeTickets={activeTickets}
                activeId={activeSubFilter ? activeSubFilter.id : 'all'}
                onSelect={onSubFilterChange}
                onOpenOptions={onOpenSubQueue}
              />
            ) : null}

            <div
              ref={listRef}
              className="lh-list"
              id="homeWaitingList"
              data-testid="operator-ticket-list"
            >
              {rows.length === 0 ? (
                !heroTicket && !activeSubFilter ? null : (
                  <p className="lh-note">
                    {heroTicket
                      ? OPERATOR_LABELS.noOneElse[locale]
                      : activeSubFilter
                        ? NO_GUESTS_IN_SUB[locale](activeSubFilter.name)
                        : null}
                  </p>
                )
              ) : (
                rows.map((tk) => {
                  const look = resolveTicketLook(tk, catalogItems, specialty, standardMode);
                  const digits = formatStageDigits(tk.code);
                  const subQueue = tk.subQueueId ? subQueueById.get(tk.subQueueId) : null;
                  const lines = tk.orderItems ?? [];
                  const changeCount = !standardMode ? computePendingChangeDiffCount(tk) : 0;
                  const guestLabel = tk.guestName?.trim() || t(locale, 'drawer.guest');
                  const subText = standardMode
                    ? (subQueue?.name || '')
                    : lines.length > 0
                      ? summarizeOrderItems(lines, 2, locale)
                      : OPERATOR_LABELS.noOrderYet[locale];
                  const waitLabel = waitMinutesLabel(tk.createdAtMs, locale);

                  return (
                    <div
                      key={tk.id}
                      data-testid={`ticket-row-${tk.code}`}
                      data-flip={tk.id}
                    >
                      <SwipeRow
                        colorKey={look.colorKey}
                        callLabel={t(locale, 'queue.callBtn')}
                        removeLabel={t(locale, 'queue.removeBtn')}
                        callIcon={<Icon name="bell" />}
                        removeIcon={<Icon name="trash" />}
                        disabled={busy}
                        hapticsEnabled={hapticsEnabled}
                        onCall={() => void onCallTicket(tk)}
                        onRemove={onRemoveTicket ? () => onRemoveTicket(tk) : undefined}
                        onTap={() => (standardMode ? onOpenTicketOptions(tk) : onOpenTicket(tk))}
                        onHold={() => onOpenTicketOptions(tk)}
                      >
                        <div
                          className="lh-row"
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onOpenTicketOptions(tk);
                          }}
                        >
                          <div className="lh-row-main">
                            <h3>{guestLabel}</h3>
                            {subText ? (
                              <p>
                                {!standardMode && lines.length > 0 ? (
                                  <OrderSummary items={lines} maxLines={2} locale={locale} />
                                ) : (
                                  subText
                                )}
                              </p>
                            ) : null}
                            {changeCount > 0 ? (
                              <span className="lh-chb">
                                {t(locale, 'order.changeRequestLabel')}{' '}
                                <b className="num">{changeCount}</b>
                              </span>
                            ) : (
                              <span className="lh-stm">
                                {waitLabel ? <b>{waitLabel}</b> : null}
                                {!standardMode && subQueue ? <i>{subQueue.name}</i> : null}
                              </span>
                            )}
                          </div>
                          <Digits
                            className="lh-rdg"
                            value={digits}
                            variant="dg"
                            textureUrl={look.texture}
                            rolling={false}
                            sharedId={`ticket-num-${tk.id}`}
                          />
                        </div>
                      </SwipeRow>
                    </div>
                  );
                })
              )}
            </div>

            <section className="lh-tdy" data-testid="operator-day-summary">
              <h2>{OPERATOR_LABELS.today[locale]}</h2>
              <div className={`lh-tdy-grid${standardMode ? ' lh-tdy-one' : ''}`}>
                <button type="button" onClick={onOpenReports}>
                  <b className="num">{servedCount}</b>
                  <span>{OPERATOR_LABELS.served[locale]}</span>
                </button>
                <button type="button" className="lh-tdy-w" onClick={onOpenReports}>
                  <b className="num">
                    {formatMoneyParts(salesTotalMinor, currency, locale).num}
                  </b>
                  <span>{OPERATOR_LABELS.sales[locale]}</span>
                </button>
                {!standardMode ? (
                  <button type="button" className="lh-tdy-low" onClick={onOpenStore}>
                    <b className="num">{lowStockCount}</b>
                    <span>{OPERATOR_LABELS.lowStock[locale]}</span>
                  </button>
                ) : null}
              </div>
            </section>
          </div>
        </PullRefresh>
      </div>
    </div>
  );
}
