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
import { useEffect, useMemo, useRef, useState } from 'react';
import { ImeInput } from '@/lib/input-utils';
import { QCallClock, registerBackHandler } from '@/lib/motion';
import { filterWaitingTicketsLowestFirst, pickNowServingTicket } from '@/lib/tv-board';
import { HoldButton, SwipeRow, useFlip, useLeave } from '@/v3/motion';
import {
  Button,
  Digits,
  Header,
  Icon,
  IconButton,
  Pill,
  PullRefresh,
} from '@/v3/ui';
import {
  NO_GUESTS_IN_SUB,
  OPERATOR_LABELS,
  computePendingChangeDiffCount,
  formatMoneyParts,
  formatMoneyText,
  formatQueueStatusLabel,
  formatStageDigits,
  isServingTicketLate,
  resolveTicketLook,
  stageDigitScaleClass,
  summarizeOrderItems,
  waitMinutesLabel,
} from './helpers';
import { PausedBanner } from './OperatorStageHome';
import { OrderSummary } from './OrderSummary';

export interface OperatorListHomeProps {
  locale: LocaleCode;
  storeName: string;
  queues: MainQueue[];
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
  searchOpen: boolean;
  searchQuery: string;
  hapticsEnabled?: boolean;
  onSubFilterChange: (subId: string) => void;
  onAddSubQueue?: () => void;
  onOpenDrawer: () => void;
  onOpenDirectory: () => void;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  onSearchChange: (next: string) => void;
  onOpenQr: () => void;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenQueueMenu: (queue: MainQueue) => void;
  onResumeQueue: (queue: MainQueue) => void;
  onOpenReports: () => void;
  onOpenStore: () => void;
  onRefresh: () => void | Promise<unknown>;
  onCallTicket: (ticket: Ticket) => void | Promise<unknown>;
  onRingTicket: (ticket: Ticket) => void | Promise<unknown>;
  onCompleteTicket: (ticket: Ticket) => void | Promise<unknown>;
  onMoveBackTicket: (ticket: Ticket) => void | Promise<unknown>;
  onRemoveTicket: (ticket: Ticket) => void | Promise<unknown>;
  onOpenTicket: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
}

export function OperatorListHome({
  locale,
  storeName,
  queues,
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
  searchOpen,
  searchQuery,
  hapticsEnabled = true,
  onSubFilterChange,
  onAddSubQueue,
  onOpenDrawer,
  onOpenDirectory,
  onOpenSearch,
  onCloseSearch,
  onSearchChange,
  onOpenQr,
  onSelectQueue,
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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const subBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useLeave<HTMLDivElement>('menu');
  const [subMenuTop, setSubMenuTop] = useState<number | null>(null);

  useEffect(() => {
    if (subMenuTop === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSubMenuTop(null);
    };
    window.addEventListener('keydown', onKey);
    const unregisterBack = registerBackHandler(() => {
      setSubMenuTop(null);
      return true;
    });
    return () => {
      window.removeEventListener('keydown', onKey);
      unregisterBack();
    };
  }, [subMenuTop]);

  const openSubMenu = () => {
    if (subMenuTop !== null) {
      setSubMenuTop(null);
      return;
    }
    const button = subBtnRef.current;
    const root = rootRef.current;
    if (!button || !root) return;
    const anchorRect = button.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const scale = rootRect.width / 390 || 1;
    setSubMenuTop(Math.min((anchorRect.bottom - rootRect.top) / scale + 4, 540));
  };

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

  const servingTicket = useMemo(
    () => (activeQueue ? pickNowServingTicket(activeTickets, activeQueue.nowServingSeq) : null),
    [activeQueue, activeTickets],
  );
  const waitingLowest = useMemo(
    () => filterWaitingTicketsLowestFirst(activeTickets),
    [activeTickets],
  );

  const filteredWaiting = useMemo(
    () =>
      activeSubFilter
        ? waitingLowest.filter((tk) => tk.subQueueId === activeSubFilter.id)
        : waitingLowest,
    [activeSubFilter, waitingLowest],
  );

  const needle = searchQuery.trim().toLowerCase();
  const isSearching = searchOpen && needle.length > 0;

  const rows = useMemo(() => {
    if (isSearching) {
      const base = servingTicket ? [servingTicket, ...waitingLowest] : waitingLowest;
      return base.filter((tk) => {
        if (activeSubFilter && tk.subQueueId !== activeSubFilter.id) return false;
        const sqName = tk.subQueueId ? (subQueueById.get(tk.subQueueId)?.name ?? '') : '';
        return `${tk.code} ${tk.ticketSeq} ${tk.guestName ?? ''} ${sqName}`
          .toLowerCase()
          .includes(needle);
      });
    }
    const leadId = servingTicket ? null : (waitingLowest[0]?.id ?? null);
    return filteredWaiting.filter((tk) => tk.id !== leadId);
  }, [
    activeSubFilter,
    filteredWaiting,
    isSearching,
    needle,
    servingTicket,
    subQueueById,
    waitingLowest,
  ]);

  const flipKey = rows.map((r) => r.id).join('|');
  useFlip(listRef, flipKey);

  const hasTickets = activeTickets.length > 0;
  const heroTicket = servingTicket ?? waitingLowest[0] ?? null;
  const heroLook = resolveTicketLook(
    heroTicket,
    catalogItems,
    specialty,
    standardMode,
    activeQueue?.nextTicketSeq ?? 1,
  );
  const chipQueues = queues.length > 0 ? queues : activeQueue ? [activeQueue] : [];
  const waitingCount = queueState?.waitingCount ?? activeQueue?.waitingCount ?? 0;

  const renderHeader = () => {
    if (searchOpen) {
      return (
        <header className="hd sr">
          <label className="sf">
            <Icon name="search" />
            <ImeInput
              type="text"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              placeholder={t(locale, 'nav.searchTickets')}
              aria-label={t(locale, 'nav.searchTickets')}
              value={searchQuery}
              onValueChange={onSearchChange}
            />
          </label>
          <IconButton
            icon="x"
            ariaLabel={t(locale, 'nav.closeSearch')}
            onClick={onCloseSearch}
          />
        </header>
      );
    }

    const statusText = activeQueue
      ? formatQueueStatusLabel(activeQueue, (key) => t(locale, key))
      : t(locale, 'operator.badge');

    return (
      <Header
        left={
          <IconButton
            icon="menu"
            data-tour="drawer-btn"
            ariaLabel={t(locale, 'nav.menu')}
            onClick={onOpenDrawer}
          />
        }
        title={storeName || t(locale, 'app.name')}
        subtitle={
          activeQueue ? (
            <>
              {statusText} · <bdi className="num">{activeQueue.code}</bdi>
            </>
          ) : statusText
        }
        onTitleClick={activeQueue ? onOpenDirectory : undefined}
        titleAriaLabel={activeQueue ? t(locale, 'queue.allQueues') : undefined}
        right={
          activeQueue ? (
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
          ) : null
        }
      />
    );
  };

  const renderHero = () => {
    if (!activeQueue || isSearching) return null;

    if (activeQueue.status === 'paused' && !heroTicket) {
      const pausedDigits = formatStageDigits(activeQueue.nextTicketSeq);
      return (
        <section className="hro" data-testid="operator-hero-card">
          <div className="hrt">
            <Digits
              value={pausedDigits}
              variant="hrd"
              className={stageDigitScaleClass(pausedDigits)}
              textureUrl={heroLook.texture}
              rolling={false}
            />
            <span className="hri">
              <span className="hrn">
                <strong>{t(locale, 'queue.statusPaused')}</strong>
                <em>
                  {t(locale, 'operator.waitingLabel')} <b className="num">{waitingCount}</b>
                </em>
              </span>
            </span>
          </div>
          <div className="cta">
            <Button variant="p" icon="play" disabled={busy} onClick={() => onResumeQueue(activeQueue)}>
              {t(locale, 'queue.resume')}
            </Button>
          </div>
        </section>
      );
    }

    if (!heroTicket) {
      const nextDigits = formatStageDigits(activeQueue.nextTicketSeq);
      return (
        <section className="hro" data-testid="operator-hero-card">
          <div className="hrt">
            <Digits
              value={nextDigits}
              variant="hrd"
              className={stageDigitScaleClass(nextDigits)}
              textureUrl={heroLook.texture}
              rolling={false}
            />
            <span className="hri">
              <span className="hrn">
                <strong>{OPERATOR_LABELS.noGuestAtCounter[locale]}</strong>
                <em>{OPERATOR_LABELS.noOneWaiting[locale]}</em>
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
      <section className="hro" data-testid="operator-hero-card">
        <button
          type="button"
          className="hrt"
          aria-label={`${t(locale, 'order.openOrderBtn')} ${digits}`}
          onClick={() => onOpenTicket(heroTicket)}
          onContextMenu={(e) => {
            e.preventDefault();
            onOpenTicketOptions(heroTicket);
          }}
        >
          <Digits
            value={digits}
            variant="hrd"
            className={stageDigitScaleClass(digits)}
            textureUrl={heroLook.texture}
            rolling={isServing}
            sharedId={`ticket-num-${heroTicket.id}`}
          />
          <span className="hri">
            <span className="hrn">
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
              <span className="chb">
                {t(locale, 'order.changeRequestLabel')} <b className="num">{changeCount}</b>
              </span>
            ) : isServing ? (
              heroTicket.status === 'en_route' ? (
                <span data-testid="operator-en-route-banner">
                  <Pill variant="act" icon="check">
                    <span data-testid="operator-serving-status-pill">
                      {t(locale, 'guest.statusEnRoute')}
                    </span>
                  </Pill>
                </span>
              ) : calledMs !== null ? (
                <span
                  className={`pi${isLate ? ' act' : ''}`}
                  data-testid="operator-serving-status-pill"
                >
                  {isLate ? OPERATOR_LABELS.notHereYet[locale] : t(locale, 'guest.statusCalled')}{' '}
                  <b className="num">
                    <QCallClock sinceMs={calledMs} />
                  </b>
                </span>
              ) : null
            ) : (
              <Pill>{OPERATOR_LABELS.next[locale]}</Pill>
            )}
          </span>
        </button>

        {isServing && isLate ? (
          <button
            type="button"
            className="lk late"
            data-testid="operator-noshow-row"
            disabled={busy}
            onClick={() => void onMoveBackTicket(heroTicket)}
          >
            <Icon name="end" />
            <span>{OPERATOR_LABELS.moveToEnd[locale]}</span>
          </button>
        ) : null}

        <div className="cta">
          {isServing ? (
            <>
              <HoldButton
                label={holdLabel}
                hint={t(locale, 'v3.hold')}
                ariaLabel={`${holdLabel}، ${t(locale, 'v3.hold')}`}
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
                className="rg"
                aria-label={t(locale, 'queue.callBtn')}
                disabled={busy}
                onClick={() => void onRingTicket(heroTicket)}
              >
                <Icon name="bell" />
              </button>
            </>
          ) : (
            <Button
              variant="p"
              icon="bell"
              disabled={busy}
              onClick={() => void onCallTicket(heroTicket)}
            >
              {t(locale, 'queue.callBtn')} <b className="num">{digits}</b>
            </Button>
          )}
        </div>
      </section>
    );
  };

  return (
    <div
      ref={rootRef}
      className={`vw pst k-${heroLook.colorKey}${standardMode ? ' ns' : ''}`}
      id="screen-home"
      data-tour="operator-stage"
    >
      {renderHeader()}

      <div className="scroll">
        <PullRefresh
          onRefresh={onRefresh}
          ariaLabel={t(locale, 'queue.refreshBtn')}
          hapticsEnabled={hapticsEnabled}
        >
          <div className="v3-list-inner">
            {offline && (
              <div className="bnr" role="status">
                <Icon name="wifi" />
                <span>{t(locale, 'operator.storeOffline')}</span>
              </div>
            )}
            {errorMessage && (
              <button
                type="button"
                className="bnr er"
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
                onResume={() => onResumeQueue(activeQueue)}
              />
            ) : null}

            {renderHero()}

            {activeQueue && (
              <div className="tabb">
                <div className="tbs" role="tablist" data-hscroll="">
                  {chipQueues.map((q) => {
                    const isActive = q.id === activeQueue.id;
                    const count = isActive
                      ? waitingLowest.length
                      : (q.waitingCount ?? 0);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        data-testid={isActive ? 'active-queue-chip' : `queue-chip-${q.code}`}
                        onClick={() => {
                          if (isActive) onOpenQueueMenu(q);
                          else onSelectQueue(q);
                        }}
                      >
                        {q.name}
                        <b className="num">{count}</b>
                      </button>
                    );
                  })}
                </div>

                {subQueues.length > 0 && (
                  <>
                    <button
                      ref={subBtnRef}
                      type="button"
                      className={`fil${activeSubFilter ? ' on' : ''}`}
                      aria-haspopup="menu"
                      aria-expanded={subMenuTop !== null}
                      aria-label={activeSubFilter ? activeSubFilter.name : OPERATOR_LABELS.all[locale]}
                      onClick={openSubMenu}
                    >
                      <Icon name="filt" />
                      {activeSubFilter ? <span>{activeSubFilter.name}</span> : null}
                    </button>
                  </>
                )}
              </div>
            )}

            <div
              ref={listRef}
              className="sts"
              id="homeWaitingList"
              data-testid="operator-ticket-list"
            >
              {rows.length === 0 ? (
                <p className="nob">
                  {isSearching
                    ? t(locale, 'common.noResults')
                    : activeSubFilter
                      ? NO_GUESTS_IN_SUB[locale](activeSubFilter.name)
                      : OPERATOR_LABELS.noOneWaiting[locale]}
                </p>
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
                        onRemove={() => onRemoveTicket(tk)}
                        onTap={() => (standardMode ? onOpenTicketOptions(tk) : onOpenTicket(tk))}
                        onHold={() => onOpenTicketOptions(tk)}
                      >
                        <div
                          className="str"
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onOpenTicketOptions(tk);
                          }}
                        >
                          <div className="sti">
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
                              <span className="chb">
                                {t(locale, 'order.changeRequestLabel')}{' '}
                                <b className="num">{changeCount}</b>
                              </span>
                            ) : (
                              <span className="stm">
                                {waitLabel ? <b>{waitLabel}</b> : null}
                                {!standardMode && subQueue ? <i>{subQueue.name}</i> : null}
                              </span>
                            )}
                          </div>
                          <Digits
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

            <section className="tdy" data-testid="operator-day-summary">
              {rows.length > 0 ? (
                <p className="hint">{OPERATOR_LABELS.swipeHint[locale]}</p>
              ) : null}
              <h2>{OPERATOR_LABELS.today[locale]}</h2>
              <div className={standardMode ? 'one' : undefined}>
                <button type="button" onClick={onOpenReports}>
                  <b className="num">{servedCount}</b>
                  <span>{OPERATOR_LABELS.served[locale]}</span>
                </button>
                {!standardMode ? (
                  <>
                    <button type="button" className="w" onClick={onOpenReports}>
                      <b className="num">
                        {formatMoneyParts(salesTotalMinor, currency, locale).num}
                      </b>
                      <span>{OPERATOR_LABELS.sales[locale]}</span>
                    </button>
                    <button type="button" onClick={onOpenStore}>
                      <b className="num">{lowStockCount}</b>
                      <span>{OPERATOR_LABELS.lowStock[locale]}</span>
                    </button>
                  </>
                ) : (
                  <button type="button" className="w" onClick={onOpenReports}>
                    <b className="num">{waitingCount}</b>
                    <span>{t(locale, 'operator.waitingLabel')}</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        </PullRefresh>
      </div>

      {subMenuTop !== null && activeQueue ? (
        <div
          ref={menuRef}
          className="mnu"
          style={{ '--mt': `${subMenuTop}px` } as React.CSSProperties}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSubMenuTop(null);
          }}
        >
          <div role="menu" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={subFilterId === 'all'}
              onClick={() => {
                setSubMenuTop(null);
                onSubFilterChange('all');
              }}
            >
              {subFilterId === 'all' ? <Icon name="check" /> : <i aria-hidden="true" />}
              <span>{OPERATOR_LABELS.all[locale]}</span>
              <b className="num">{waitingLowest.length}</b>
            </button>
            {subQueues.map((sq) => (
              <button
                key={sq.id}
                type="button"
                role="menuitemradio"
                aria-checked={subFilterId === sq.id}
                onClick={() => {
                  setSubMenuTop(null);
                  onSubFilterChange(sq.id);
                }}
              >
                {subFilterId === sq.id ? <Icon name="check" /> : <i aria-hidden="true" />}
                <span>{sq.name}</span>
                <b className="num">
                  {waitingLowest.filter((tk) => tk.subQueueId === sq.id).length}
                </b>
              </button>
            ))}
            {onAddSubQueue ? (
              <button
                type="button"
                className="nwm"
                onClick={() => {
                  setSubMenuTop(null);
                  onAddSubQueue();
                }}
              >
                <Icon name="plus" />
                <span>{OPERATOR_LABELS.newSubQueue[locale]}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
