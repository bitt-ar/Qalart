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
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ImeInput } from '@/lib/input-utils';
import { QCallClock } from '@/lib/motion';
import { getSpecialtyMeta } from '@/lib/specialty';
import { filterWaitingTicketsLowestFirst, pickNowServingTicket } from '@/lib/tv-board';
import {
  HoldButton,
  Stage,
  ThumbStrip,
  useStageController,
  type StageExitReason,
  type StageSlideData,
  type SurfaceKey,
} from '@/v3/motion';
import {
  Button,
  Cut,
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
  formatShortDigits,
  formatStageDigits,
  isServingTicketLate,
  resolveTicketCutouts,
  resolveTicketLook,
  stageDigitScaleClass,
  summarizeOrderItems,
  waitMinutesLabel,
} from './helpers';
import { OrderSummary } from './OrderSummary';
import { SubQueueStrip } from './SubQueueStrip';

export interface OperatorStageHomeProps {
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
  subFilterId: string;
  searchOpen: boolean;
  searchQuery: string;
  hapticsEnabled?: boolean;
  exitHint?: { key: string | number; reason: StageExitReason } | null;
  initialStageIndex?: number;
  onOpenDrawer: () => void;
  /** Back to the page with every queue; absent when this is the only one. */
  onBack?: () => void;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  onSearchChange: (next: string) => void;
  onOpenQr: () => void;
  onSubFilterChange: (subId: string) => void;
  onOpenSubQueue: (subQueue: SubQueue) => void;
  onOpenQueueMenu: (queue: MainQueue) => void;
  onResumeQueue?: (queue: MainQueue) => void;
  onRefresh: () => void | Promise<unknown>;
  onCallTicket: (ticket: Ticket) => void | Promise<unknown>;
  onRingTicket: (ticket: Ticket) => void | Promise<unknown>;
  onCompleteTicket: (ticket: Ticket) => void | Promise<unknown>;
  onMoveBackTicket: (ticket: Ticket) => void | Promise<unknown>;
  onOpenTicket: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
  onActiveTicketChange?: (ticket: Ticket | null) => void;
  onSurfaceChange?: (colorKey: SurfaceKey, cutoutSrc: string | null, framed?: boolean) => void;
}

/** Guests are still in the paused queue: the stage stays, this strip carries the state and Resume. */
export function PausedBanner({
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
      <div className="bnr er psb" data-testid="paused-banner" role="status">
        <Icon name="pause" />
        <span>{t(locale, 'queue.statusPaused')}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="bnr er psb"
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

export function renderStageBanners(options: {
  locale: LocaleCode;
  offline: boolean;
  errorMessage: string | null;
  onRefresh: () => void;
  paused?: { busy: boolean; onResume?: () => void } | null;
}): ReactNode {
  if (!options.offline && !options.errorMessage && !options.paused) return null;
  return (
    <div className="v3-stage-banners">
      {options.paused ? <PausedBanner locale={options.locale} {...options.paused} /> : null}
      {options.offline && (
        <div className="bnr" role="status">
          <Icon name="wifi" />
          <span>{t(options.locale, 'operator.storeOffline')}</span>
        </div>
      )}
      {options.errorMessage && (
        <button
          type="button"
          className="bnr er"
          role="alert"
          onClick={options.onRefresh}
        >
          <Icon name="warn" />
          <span>{options.errorMessage}</span>
          <b>{t(options.locale, 'queue.refreshBtn')}</b>
        </button>
      )}
    </div>
  );
}

function StageTapButton({
  ariaLabel,
  onTap,
  onHold,
}: {
  ariaLabel: string;
  onTap: () => void;
  onHold: () => void;
}) {
  const timerRef = useRef<number | null>(null);
  const heldRef = useRef(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  useEffect(() => clear, [clear]);
  return (
    <button
      type="button"
      className="tap"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        heldRef.current = false;
        startRef.current = { x: e.clientX, y: e.clientY };
        clear();
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          heldRef.current = true;
          onHold();
        }, 480);
      }}
      onPointerMove={(e) => {
        const s = startRef.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) clear();
      }}
      onPointerUp={clear}
      onPointerCancel={clear}
      onClick={(e) => {
        if (heldRef.current) {
          heldRef.current = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        onTap();
      }}
    />
  );
}

export function OperatorStageHome({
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
  subFilterId,
  searchOpen,
  searchQuery,
  hapticsEnabled = true,
  exitHint = null,
  initialStageIndex = 0,
  onOpenDrawer,
  onBack,
  onOpenSearch,
  onCloseSearch,
  onSearchChange,
  onOpenQr,
  onSubFilterChange,
  onOpenSubQueue,
  onOpenQueueMenu,
  onResumeQueue,
  onRefresh,
  onCallTicket,
  onRingTicket,
  onCompleteTicket,
  onMoveBackTicket,
  onOpenTicket,
  onOpenTicketOptions,
  onActiveTicketChange,
  onSurfaceChange,
}: OperatorStageHomeProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const bellRef = useRef<HTMLButtonElement | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [filterSlideDir, setFilterSlideDir] = useState<'none' | 'next' | 'prev'>('none');
  const prevFilterRef = useRef(subFilterId);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Subtle 1s chained timeout clock (never setInterval) so late pill flips cleanly at NO_SHOW_LATE_MS
  useEffect(() => {
    const timer = window.setTimeout(() => setNowTick(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [nowTick]);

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

  // The stage comes in from the side the chosen sub-queue sits on.
  useEffect(() => {
    const prev = prevFilterRef.current;
    if (prev === subFilterId) return;
    const at = (id: string) => subQueues.findIndex((sq) => sq.id === id);
    setFilterSlideDir(at(subFilterId) >= at(prev) ? 'next' : 'prev');
    prevFilterRef.current = subFilterId;
  }, [subFilterId, subQueues]);

  const activeTickets = useMemo(() => {
    const all = queueState?.tickets ?? [];
    return all.filter(
      (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
    );
  }, [queueState?.tickets]);

  // A chosen sub-queue is a stage of its own: its guest at the counter and its own line.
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

  const stageTickets = useMemo(() => {
    const waiting = filterWaitingTicketsLowestFirst(shownTickets);
    return servingTicket ? [servingTicket, ...waiting] : waiting;
  }, [servingTicket, shownTickets]);

  const waitingCount = queueState?.waitingCount ?? activeQueue?.waitingCount ?? 0;
  const hasTickets = activeTickets.length > 0;

  // Keep active slide index clamped when list shrinks
  useEffect(() => {
    if (activeSlideIdx >= stageTickets.length && stageTickets.length > 0) {
      setActiveSlideIdx(0);
    }
  }, [activeSlideIdx, stageTickets.length]);

  const controller = useStageController({
    count: stageTickets.length,
    initialIndex: 0,
    hapticsEnabled,
    onIndexChange: (idx) => {
      setActiveSlideIdx(idx);
    },
  });

  const initialStageJumpedRef = useRef(false);
  useEffect(() => {
    if (initialStageJumpedRef.current || stageTickets.length === 0) return;
    initialStageJumpedRef.current = true;
    const target = Math.min(Math.max(initialStageIndex, 0), stageTickets.length - 1);
    if (target > 0) controller.setProgress(target);
  }, [controller, initialStageIndex, stageTickets.length]);

  // Notify parent of active guest look for drawer colour/cutout sync
  const activeTicket = stageTickets[activeSlideIdx] ?? stageTickets[0] ?? null;
  const activeLook = useMemo(
    () =>
      resolveTicketLook(
        activeTicket,
        catalogItems,
        specialty,
        standardMode,
        activeQueue?.nextTicketSeq ?? 1,
      ),
    [activeQueue?.nextTicketSeq, activeTicket, catalogItems, specialty, standardMode],
  );

  useEffect(() => {
    onActiveTicketChange?.(activeTicket);
    onSurfaceChange?.(activeLook.colorKey, activeLook.cutout, activeLook.framed === true);
  }, [activeLook.colorKey, activeLook.cutout, activeLook.framed, activeTicket, onActiveTicketChange, onSurfaceChange]);

  const handleRingClick = useCallback(
    (tk: Ticket) => {
      void onRingTicket(tk);
      const btn = bellRef.current;
      if (btn && typeof btn.animate === 'function') {
        btn.animate(
          [
            { rotate: '0deg' },
            { rotate: '14deg' },
            { rotate: '-12deg' },
            { rotate: '8deg' },
            { rotate: '0deg' },
          ],
          { duration: 520, easing: 'ease-out' },
        );
      }
    },
    [onRingTicket],
  );

  // Header markup (search mode vs normal mode)
  const renderHeader = () => {
    if (searchOpen) {
      return (
        <header className="hd sr">
          <label className="sf">
            <Icon name="search" />
            <ImeInput
              ref={searchInputRef}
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

    if (!activeQueue) {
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
          subtitle={t(locale, 'operator.badge')}
        />
      );
    }

    const statusText = formatQueueStatusLabel(activeQueue, (key) => t(locale, key));

    return (
      <Header
        left={
          onBack ? (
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
          )
        }
        title={
          <>
            <span>{activeQueue.name}</span>
            <Icon name="dn" />
          </>
        }
        className="qh"
        subtitle={
          <>
            {statusText} · <bdi className="num">{activeQueue.code}</bdi>
          </>
        }
        onTitleClick={() => onOpenQueueMenu(activeQueue)}
        titleAriaLabel={`${t(locale, 'queue.menuTitle')} ${activeQueue.name}`}
        right={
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
        }
      />
    );
  };

  const hasSubs = subQueues.length > 0;
  const renderSubQueues = () =>
    hasSubs ? (
      <div className="qch">
        <SubQueueStrip
          locale={locale}
          subQueues={subQueues}
          activeTickets={activeTickets}
          activeId={activeSubFilter ? activeSubFilter.id : 'all'}
          onSelect={onSubFilterChange}
          onOpenOptions={onOpenSubQueue}
        />
      </div>
    ) : null;

  const specMeta = getSpecialtyMeta(specialty);
  const specId = specMeta.id;
  const specArt = specMeta.bizKey;

  // Solo state 1: no queue created yet
  if (!activeQueue) {
    const emptyLook = resolveTicketLook(null, catalogItems, specialty, standardMode, 0);
    return (
      <div
        ref={surfaceRef}
        className={`vw st0 k-${emptyLook.colorKey}${standardMode ? ' ns' : ''}${hasSubs ? '' : ' no-ch'} v3-stage-surface`}
        id="screen-home"
        data-tour="operator-stage"
        data-specialty={specId}
        data-testid="operator-hero-card"
      >
        <div className="stg" aria-hidden="true" />
        {renderHeader()}
        <PullRefresh onRefresh={onRefresh} ariaLabel={t(locale, 'queue.refreshBtn')} hapticsEnabled={hapticsEnabled}>
          <div className="v3-solo-body" data-specialty-art={specArt}>
            {renderStageBanners({ locale, offline, errorMessage, onRefresh: () => void onRefresh() })}
            <Digits
              value="000"
              variant="gh"
              textureUrl={emptyLook.texture}
              rolling={false}
            />
            {!standardMode && emptyLook.cutout ? (
              <div className="pr n1">
                <Cut src={emptyLook.cutout} />
              </div>
            ) : null}
            <div className="tx">
              <h2>{t(locale, 'operator.emptyQueueTitle')}</h2>
              <p>{t(locale, 'operator.emptyQueueBody')}</p>
            </div>
          </div>
        </PullRefresh>
      </div>
    );
  }

  // Solo state 2: paused queue (desaturated drained backdrop, picture sinks 8px)
  if (activeQueue.status === 'paused' && stageTickets.length === 0) {
    const sampleTicket = null as Ticket | null;
    const pausedLook = resolveTicketLook(
      sampleTicket,
      catalogItems,
      specialty,
      standardMode,
      activeQueue.nextTicketSeq,
    );
    const digits = formatStageDigits(sampleTicket ? sampleTicket.code : activeQueue.nextTicketSeq);
    const scaleCls = stageDigitScaleClass(digits);
    return (
      <div
        ref={surfaceRef}
        className={`vw st0 k-${pausedLook.colorKey}${standardMode ? ' ns' : ''}${hasSubs ? '' : ' no-ch'} psd v3-stage-surface`}
        id="screen-home"
        data-tour="operator-stage"
        data-specialty={specId}
        data-testid="operator-hero-card"
      >
        <div className="stg" aria-hidden="true" />
        {renderHeader()}
        {renderSubQueues()}
        <PullRefresh onRefresh={onRefresh} ariaLabel={t(locale, 'queue.refreshBtn')} hapticsEnabled={hapticsEnabled}>
          <div className="v3-solo-body">
            {renderStageBanners({ locale, offline, errorMessage, onRefresh: () => void onRefresh() })}
            <Digits
              value={digits}
              variant="gh"
              textureUrl={pausedLook.texture}
              rolling={false}
              className={scaleCls}
            />
            {!standardMode && pausedLook.cutout ? (
              <div className="pr n1">
                <Cut src={pausedLook.cutout} />
              </div>
            ) : null}
            <div className="tx">
              <h2>{t(locale, 'queue.statusPaused')}</h2>
              <p>
                {t(locale, 'operator.waitingLabel')} <b className="num">{waitingCount}</b>
              </p>
              {onResumeQueue && (
                <div className="cta">
                  <Button
                    variant="p"
                    icon="play"
                    disabled={busy}
                    onClick={() => onResumeQueue(activeQueue)}
                  >
                    {t(locale, 'queue.resume')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </PullRefresh>
      </div>
    );
  }

  // Solo state 4: open queue with no tickets waiting (or none in selected sub-queue)
  if (stageTickets.length === 0) {
    const emptyLook = resolveTicketLook(null, catalogItems, specialty, standardMode, 0);
    const digits = formatStageDigits(activeQueue.nextTicketSeq);
    return (
      <div
        ref={surfaceRef}
        className={`vw st0 k-${emptyLook.colorKey}${standardMode ? ' ns' : ''}${hasSubs ? '' : ' no-ch'} v3-stage-surface`}
        id="screen-home"
        data-tour="operator-stage"
        data-testid="operator-hero-card"
      >
        <div className="stg" aria-hidden="true" />
        {renderHeader()}
        {renderSubQueues()}
        <PullRefresh onRefresh={onRefresh} ariaLabel={t(locale, 'queue.refreshBtn')} hapticsEnabled={hapticsEnabled}>
          <div className="v3-solo-body">
            {renderStageBanners({ locale, offline, errorMessage, onRefresh: () => void onRefresh() })}
            <Digits
              value={digits}
              variant="gh"
              textureUrl={emptyLook.texture}
              rolling={false}
              className={stageDigitScaleClass(digits)}
            />
            {!standardMode && emptyLook.cutout ? (
              <div className="pr n1">
                <Cut src={emptyLook.cutout} />
              </div>
            ) : null}
            <div className="tx">
              <h2>{OPERATOR_LABELS.noGuestAtCounter[locale]}</h2>
              <p>
                {activeSubFilter
                  ? NO_GUESTS_IN_SUB[locale](activeSubFilter.name)
                  : OPERATOR_LABELS.noOneWaiting[locale]}
              </p>
            </div>
          </div>
        </PullRefresh>
      </div>
    );
  }

  // Build slides for the Stage carousel
  const slides: StageSlideData[] = stageTickets.map((tk, idx) => {
    const isServing = servingTicket?.id === tk.id;
    const look = resolveTicketLook(tk, catalogItems, specialty, standardMode);
    const cutouts = resolveTicketCutouts(tk, catalogItems, specialty, standardMode);
    const digits = formatStageDigits(tk.code);
    const scaleCls = stageDigitScaleClass(digits);
    const subQueue = tk.subQueueId ? subQueueById.get(tk.subQueueId) : null;
    const orderLines = tk.orderItems ?? [];
    const totalMinor =
      tk.orderTotalMinor > 0
        ? tk.orderTotalMinor
        : orderLines.reduce((sum, l) => sum + l.lineTotalMinor, 0);
    const guestLabel = tk.guestName?.trim() || t(locale, 'drawer.guest');
    const summaryText = standardMode
      ? (subQueue?.name || activeQueue.name)
      : orderLines.length > 0
        ? summarizeOrderItems(orderLines, 2, locale)
        : totalMinor > 0
          ? formatMoneyText(totalMinor, currency, locale)
          : OPERATOR_LABELS.noOrderTap[locale];
    const changeCount = !standardMode ? computePendingChangeDiffCount(tk) : 0;
    const calledMs =
      tk.status === 'called' && typeof tk.calledAtMs === 'number' && tk.calledAtMs > 0
        ? tk.calledAtMs
        : null;
    const isLate = isServing && isServingTicketLate(tk, nowTick);
    const waitLabel = waitMinutesLabel(tk.createdAtMs, locale);
    const holdLabel = standardMode ? t(locale, 'v3.finish') : t(locale, 'v3.deliver');
    const holdHint = t(locale, 'v3.hold');
    const picCountCls = cutouts.length >= 3 ? 'n3' : cutouts.length === 2 ? 'n2' : 'n1';
    const roleLabel = isServing
      ? t(locale, 'operator.servingLabel')
      : idx === 0
        ? OPERATOR_LABELS.noGuestAtCounter[locale]
        : OPERATOR_LABELS.upNext[locale];

    return {
      key: tk.id,
      colorKey: look.colorKey,
      render: () => (
        <div
          className="v3-slide-inner"
          data-specialty={specId}
          data-specialty-art={specArt}
          data-testid={isServing || idx === 0 ? 'operator-hero-card' : `stage-ticket-${digits}`}
          data-ticket-id={tk.id}
        >
          <Digits
            value={digits}
            variant="gh"
            textureUrl={look.texture}
            rolling={isServing}
            sharedId={`ticket-num-${tk.id}`}
            className={scaleCls}
          />

          <StageTapButton
            ariaLabel={`${t(locale, 'order.openOrderBtn')} ${digits}`}
            onTap={() => onOpenTicket(tk)}
            onHold={() => onOpenTicketOptions(tk)}
          />

          {!standardMode && cutouts.length > 0 ? (
            <div className={`pr ${picCountCls}`} data-o={tk.ticketSeq}>
              {cutouts.map((cut, cIdx) => (
                <Cut
                  key={cut.src}
                  src={cut.src}
                  framed={cut.framed}
                  fallbackSrc={cut.fallbackSrc}
                  sharedId={cIdx === 0 ? `ticket-pic-${tk.id}` : undefined}
                />
              ))}
            </div>
          ) : null}

          <div className="lbt" data-specialty-art={specArt}>{roleLabel}</div>

          {/* The name, the order and its "change request" mark open the order like the picture does. */}
          <div
            className="tx"
            onClick={(e) => {
              // The buttons in here (call, hand over, move back) do their own work.
              const hit = e.target as Element;
              if (hit.closest('h2, p, .mt') && !hit.closest('button')) onOpenTicket(tk);
            }}
          >
            <h2 title={guestLabel}>{guestLabel}</h2>
            <p title={summaryText}>
              {!standardMode && orderLines.length > 0 ? (
                <OrderSummary items={orderLines} maxLines={2} locale={locale} />
              ) : (
                summaryText
              )}
            </p>

            <div className="mt">
              {changeCount > 0 ? (
                <span className="chb">
                  {t(locale, 'order.changeRequestLabel')} <b className="num">{changeCount}</b>
                </span>
              ) : tk.status === 'en_route' ? (
                <span
                  data-testid={isServing ? 'operator-en-route-banner' : undefined}
                >
                  <Pill variant="act" icon="check">
                    <span data-testid={isServing ? 'operator-serving-status-pill' : undefined}>
                      {t(locale, 'guest.statusEnRoute')}
                    </span>
                  </Pill>
                </span>
              ) : tk.status === 'called' && calledMs !== null ? (
                <span
                  className={`pi v3-call-pill${isLate ? ' act' : ''}`}
                  data-testid={isServing ? 'operator-serving-status-pill' : undefined}
                >
                  <span>
                    {isLate ? OPERATOR_LABELS.notHereYet[locale] : t(locale, 'guest.statusCalled')}
                  </span>{' '}
                  <b className="num">
                    <QCallClock sinceMs={calledMs} />
                  </b>
                </span>
              ) : waitLabel ? (
                <Pill icon="clock">{waitLabel}</Pill>
              ) : null}

              {!standardMode && subQueue && !isLate ? (
                <Pill>{subQueue.name}</Pill>
              ) : null}

              {isServing && tk.status === 'called' ? (
                <span data-testid="operator-noshow-row" className="v3-noshow-wrap">
                  {isLate ? (
                    <button
                      type="button"
                      className="pi nh v3-late-move"
                      disabled={busy}
                      onClick={() => void onMoveBackTicket(tk)}
                    >
                      <Icon name="end" />
                      <span>{OPERATOR_LABELS.moveToEnd[locale]}</span>
                    </button>
                  ) : null}
                </span>
              ) : null}
            </div>

            <div className="cta">
              {isServing ? (
                <>
                  <HoldButton
                    label={holdLabel}
                    hint={holdHint}
                    ariaLabel={`${holdLabel}، ${holdHint}`}
                    disabled={busy}
                    hapticsEnabled={hapticsEnabled}
                    endSlot={
                      !standardMode && totalMinor > 0 ? (() => {
                        const mp = formatMoneyParts(totalMinor, currency, locale);
                        return (
                          <bdi className="mny">
                            <span className="num">{mp.num}</span>{' '}
                            <small>{mp.cur}</small>
                          </bdi>
                        );
                      })() : undefined
                    }
                    onConfirm={() => onCompleteTicket(tk)}
                  />
                  <button
                    ref={bellRef}
                    type="button"
                    className="rg"
                    aria-label={t(locale, 'queue.callBtn')}
                    disabled={busy}
                    onClick={() => handleRingClick(tk)}
                  >
                    <Icon name="bell" />
                  </button>
                </>
              ) : (
                <>
                  <Button
                    variant="p"
                    icon="bell"
                    disabled={busy}
                    onClick={() => void onCallTicket(tk)}
                  >
                    {t(locale, 'queue.callBtn')} <b className="num">{digits}</b>
                  </Button>
                  <button
                    type="button"
                    className="rg"
                    aria-label={`${t(locale, 'queue.menuTitle')} ${digits}`}
                    data-testid={`ticket-actions-${tk.code}`}
                    onClick={() => onOpenTicketOptions(tk)}
                  >
                    <Icon name="more" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ),
    };
  });

  const thumbItems = stageTickets.map((tk) => {
    const firstCut = resolveTicketCutouts(tk, catalogItems, specialty, standardMode)[0];
    const digits = formatStageDigits(tk.code);
    const shortNum = formatShortDigits(tk.code);
    const guestLabel = tk.guestName?.trim() || t(locale, 'drawer.guest');
    return {
      key: tk.id,
      label: shortNum,
      ariaLabel: `${digits} ${guestLabel}`,
      image:
        !standardMode && firstCut ? (
          <Cut src={firstCut.src} framed={firstCut.framed} fallbackSrc={firstCut.fallbackSrc} />
        ) : undefined,
      onHold: () => onOpenTicketOptions(tk),
    };
  });

  const bannersNode = renderStageBanners({
    locale,
    offline,
    errorMessage,
    onRefresh: () => void onRefresh(),
    paused:
      activeQueue.status === 'paused'
        ? { busy, onResume: onResumeQueue ? () => onResumeQueue(activeQueue) : undefined }
        : null,
  });

  return (
    <div
      ref={surfaceRef}
      className={`vw st0 k-${activeLook.colorKey}${standardMode ? ' ns' : ''}${hasSubs ? '' : ' no-ch'} v3-stage-surface`}
      id="screen-home"
      data-tour="operator-stage"
    >
      {renderHeader()}
      {renderSubQueues()}
      {bannersNode}

      <div
        key={`${activeQueue.id}:${activeSubFilter?.id ?? 'all'}`}
        className={`v3-stage-wrap${filterSlideDir === 'next' ? ' is-from-end' : filterSlideDir === 'prev' ? ' is-from-start' : ''}`}
      >
        <Stage
          slides={slides}
          controller={controller}
          surfaceRef={surfaceRef}
          exitHint={exitHint}
          renderBlendedBackdrop
          ariaLabel={activeQueue.name}
          hapticsEnabled={hapticsEnabled}
          onIndexChange={(idx) => {
            setActiveSlideIdx(idx);
          }}
        />
      </div>

      <ThumbStrip
        items={thumbItems}
        controller={controller}
        ariaLabel={OPERATOR_LABELS.upNext[locale]}
        onHold={(idx) => {
          const target = stageTickets[idx];
          if (target) onOpenTicketOptions(target);
        }}
      />
    </div>
  );
}
