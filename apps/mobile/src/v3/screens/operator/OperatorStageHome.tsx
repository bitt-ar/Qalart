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

export interface OperatorStageHomeProps {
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
  subFilterId: string;
  searchOpen: boolean;
  searchQuery: string;
  hapticsEnabled?: boolean;
  exitHint?: { key: string | number; reason: StageExitReason } | null;
  onOpenDrawer: () => void;
  onOpenDirectory: () => void;
  onOpenSearch: () => void;
  onCloseSearch: () => void;
  onSearchChange: (next: string) => void;
  onOpenQr: () => void;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenQueueMenu: (queue: MainQueue) => void;
  onResumeQueue: (queue: MainQueue) => void;
  onOpenCreateQueue: () => void;
  onRefresh: () => void | Promise<unknown>;
  onCallTicket: (ticket: Ticket) => void | Promise<unknown>;
  onRingTicket: (ticket: Ticket) => void | Promise<unknown>;
  onCompleteTicket: (ticket: Ticket) => void | Promise<unknown>;
  onMoveBackTicket: (ticket: Ticket) => void | Promise<unknown>;
  onOpenTicket: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
  onActiveTicketChange?: (ticket: Ticket | null) => void;
  onSurfaceChange?: (colorKey: SurfaceKey, cutoutSrc: string | null) => void;
}

function renderStageBanners(options: {
  locale: LocaleCode;
  offline: boolean;
  errorMessage: string | null;
  onRefresh: () => void;
}): ReactNode {
  if (!options.offline && !options.errorMessage) return null;
  return (
    <div className="v3-stage-banners">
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
  subFilterId,
  searchOpen,
  searchQuery,
  hapticsEnabled = true,
  exitHint = null,
  onOpenDrawer,
  onOpenDirectory,
  onOpenSearch,
  onCloseSearch,
  onSearchChange,
  onOpenQr,
  onSelectQueue,
  onOpenQueueMenu,
  onResumeQueue,
  onOpenCreateQueue,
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
  const [queueSlideDir, setQueueSlideDir] = useState<'none' | 'next' | 'prev'>('none');
  const prevQueueIdRef = useRef<string | null>(activeQueue?.id ?? null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Subtle 1s chained timeout clock (never setInterval) so late pill flips cleanly at NO_SHOW_LATE_MS
  useEffect(() => {
    const timer = window.setTimeout(() => setNowTick(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [nowTick]);

  // Track queue switch direction for horizontal slide-in
  useEffect(() => {
    const nextId = activeQueue?.id ?? null;
    const prevId = prevQueueIdRef.current;
    if (prevId && nextId && prevId !== nextId) {
      const prevIdx = queues.findIndex((q) => q.id === prevId);
      const nextIdx = queues.findIndex((q) => q.id === nextId);
      setQueueSlideDir(nextIdx >= prevIdx ? 'next' : 'prev');
    }
    prevQueueIdRef.current = nextId;
  }, [activeQueue?.id, queues]);

  const chipQueues = useMemo(
    () => (queues.length > 0 ? queues : activeQueue ? [activeQueue] : []),
    [activeQueue, queues],
  );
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

  const waitingTickets = useMemo(() => {
    const lowest = filterWaitingTicketsLowestFirst(activeTickets);
    const filtered = activeSubFilter
      ? lowest.filter((tk) => tk.subQueueId === activeSubFilter.id)
      : lowest;
    return filtered;
  }, [activeSubFilter, activeTickets]);

  const stageTickets = useMemo(() => {
    if (!servingTicket) return waitingTickets;
    if (activeSubFilter && servingTicket.subQueueId !== activeSubFilter.id) {
      return [servingTicket, ...waitingTickets];
    }
    return [servingTicket, ...waitingTickets];
  }, [activeSubFilter, servingTicket, waitingTickets]);

  const waitingCount = queueState?.waitingCount ?? activeQueue?.waitingCount ?? 0;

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
    onSurfaceChange?.(activeLook.colorKey, activeLook.cutout);
  }, [activeLook.colorKey, activeLook.cutout, activeTicket, onActiveTicketChange, onSurfaceChange]);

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

  // Sliding highlight pill on queue chips
  const qcsRef = useRef<HTMLDivElement | null>(null);
  const qChipPillRef = useRef<HTMLSpanElement | null>(null);
  const qChipBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  useEffect(() => {
    const activeId = activeQueue?.id;
    const pill = qChipPillRef.current;
    const activeBtn = activeId ? qChipBtnRefs.current.get(activeId) : null;
    if (!pill || !activeBtn) return;
    const place = () => {
      pill.style.width = `${activeBtn.offsetWidth}px`;
      pill.style.height = `${activeBtn.offsetHeight}px`;
      pill.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
      pill.style.opacity = '1';
    };
    place();
    // Fonts, rotation and text size change the chip after the first paint.
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place);
    ro.observe(activeBtn);
    return () => ro.disconnect();
  }, [activeQueue?.id, activeSubFilter?.name, chipQueues.length, waitingCount]);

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
          onTitleClick={onOpenDirectory}
          titleAriaLabel={t(locale, 'queue.allQueues')}
          right={
            <>
              <IconButton
                icon="search"
                ariaLabel={t(locale, 'common.search')}
                onClick={onOpenSearch}
              />
              <IconButton
                icon="qr"
                ariaLabel={t(locale, 'queue.qrCode')}
                disabled
                onClick={onOpenQr}
              />
            </>
          }
        />
      );
    }

    const statusText = formatQueueStatusLabel(activeQueue, (key) => t(locale, key));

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
          <>
            {statusText} · <bdi className="num">{activeQueue.code}</bdi>
          </>
        }
        onTitleClick={onOpenDirectory}
        titleAriaLabel={t(locale, 'queue.allQueues')}
        right={
          <>
            <IconButton
              icon="search"
              ariaLabel={t(locale, 'common.search')}
              onClick={onOpenSearch}
            />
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

  const renderQueueChips = () => {
    if (!activeQueue) return null;
    return (
      <div className="qch">
        <div
          ref={qcsRef}
          className="qcs v3-qcs"
          id="homeQueueTabs"
          role="tablist"
          data-hscroll=""
        >
          <span ref={qChipPillRef} className="v3-qchip-pill" aria-hidden="true" />
          {chipQueues.map((q) => {
            const isActive = q.id === activeQueue.id;
            const chipCount = isActive
              ? activeSubFilter
                ? waitingTickets.length
                : waitingCount
              : (q.waitingCount ?? 0);
            return (
              <button
                key={q.id}
                ref={(node) => {
                  if (node) qChipBtnRefs.current.set(q.id, node);
                  else qChipBtnRefs.current.delete(q.id);
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={isActive ? 'active-queue-chip' : `queue-chip-${q.code}`}
                onClick={() => {
                  if (isActive) onOpenQueueMenu(q);
                  else onSelectQueue(q);
                }}
              >
                <span className="v3-qch-lbl">
                  {q.name}
                  {isActive && activeSubFilter ? ` · ${activeSubFilter.name}` : ''}
                </span>
                <b className="num">{chipCount}</b>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const specMeta = getSpecialtyMeta(specialty);
  const specId = specMeta.id;
  const specArt = specMeta.bizKey;

  // Solo state 1: no queue created yet
  if (!activeQueue) {
    const emptyLook = resolveTicketLook(null, catalogItems, specialty, standardMode, 0);
    return (
      <div
        ref={surfaceRef}
        className={`vw st0 k-${emptyLook.colorKey}${standardMode ? ' ns' : ''} v3-stage-surface`}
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
              <div className="cta">
                <Button variant="p" icon="plus" onClick={onOpenCreateQueue}>
                  {t(locale, 'queue.createBtn')}
                </Button>
              </div>
            </div>
          </div>
        </PullRefresh>
      </div>
    );
  }

  // Solo state 2: paused queue (desaturated drained backdrop, picture sinks 8px)
  if (activeQueue.status === 'paused') {
    const sampleTicket = stageTickets[0] ?? null;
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
        className={`vw st0 k-${pausedLook.colorKey}${standardMode ? ' ns' : ''} psd v3-stage-surface`}
        id="screen-home"
        data-tour="operator-stage"
        data-specialty={specId}
        data-testid="operator-hero-card"
      >
        <div className="stg" aria-hidden="true" />
        {renderHeader()}
        {renderQueueChips()}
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
            </div>
          </div>
        </PullRefresh>
      </div>
    );
  }

  // Solo state 3: closed queue
  if (activeQueue.status === 'closed') {
    const closedLook = resolveTicketLook(null, catalogItems, specialty, standardMode, activeQueue.nextTicketSeq);
    const digits = formatStageDigits(activeQueue.nextTicketSeq);
    return (
      <div
        ref={surfaceRef}
        className={`vw st0 k-${closedLook.colorKey}${standardMode ? ' ns' : ''} psd v3-stage-surface`}
        id="screen-home"
        data-tour="operator-stage"
        data-specialty={specId}
        data-testid="operator-hero-card"
      >
        <div className="stg" aria-hidden="true" />
        {renderHeader()}
        {renderQueueChips()}
        <PullRefresh onRefresh={onRefresh} ariaLabel={t(locale, 'queue.refreshBtn')} hapticsEnabled={hapticsEnabled}>
          <div className="v3-solo-body">
            {renderStageBanners({ locale, offline, errorMessage, onRefresh: () => void onRefresh() })}
            <Digits
              value={digits}
              variant="gh"
              textureUrl={closedLook.texture}
              rolling={false}
              className={stageDigitScaleClass(digits)}
            />
            {!standardMode && closedLook.cutout ? (
              <div className="pr n1">
                <Cut src={closedLook.cutout} />
              </div>
            ) : null}
            <div className="tx">
              <h2>{t(locale, 'queue.statusClosed')}</h2>
              <p>
                {t(locale, 'operator.waitingLabel')} <b className="num">{waitingCount}</b>
              </p>
              <div className="cta">
                <Button variant="p" icon="plus" onClick={onOpenCreateQueue}>
                  {t(locale, 'queue.createBtn')}
                </Button>
              </div>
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
        className={`vw st0 k-${emptyLook.colorKey}${standardMode ? ' ns' : ''} v3-stage-surface`}
        id="screen-home"
        data-tour="operator-stage"
        data-testid="operator-hero-card"
      >
        <div className="stg" aria-hidden="true" />
        {renderHeader()}
        {renderQueueChips()}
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
              <div className="cta">
                <Button variant="p" icon="qr" onClick={onOpenQr}>
                  {t(locale, 'queue.qrCode')}
                </Button>
              </div>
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
              {cutouts.map((src, cIdx) => (
                <Cut
                  key={src}
                  src={src}
                  sharedId={cIdx === 0 ? `ticket-pic-${tk.id}` : undefined}
                />
              ))}
            </div>
          ) : null}

          <div className="lbt" data-specialty-art={specArt}>{roleLabel}</div>

          <div className="tx">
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
    const look = resolveTicketLook(tk, catalogItems, specialty, standardMode);
    const digits = formatStageDigits(tk.code);
    const shortNum = formatShortDigits(tk.code);
    const guestLabel = tk.guestName?.trim() || t(locale, 'drawer.guest');
    return {
      key: tk.id,
      label: shortNum,
      ariaLabel: `${digits} ${guestLabel}`,
      image: !standardMode && look.cutout ? <Cut src={look.cutout} /> : undefined,
      onHold: () => onOpenTicketOptions(tk),
    };
  });

  const bannersNode = renderStageBanners({
    locale,
    offline,
    errorMessage,
    onRefresh: () => void onRefresh(),
  });

  return (
    <div
      ref={surfaceRef}
      className={`vw st0 k-${activeLook.colorKey}${standardMode ? ' ns' : ''} v3-stage-surface`}
      id="screen-home"
      data-tour="operator-stage"
    >
      {renderHeader()}
      {renderQueueChips()}
      {bannersNode}

      <div
        key={activeQueue.id}
        className={`v3-stage-wrap${queueSlideDir === 'next' ? ' is-from-end' : queueSlideDir === 'prev' ? ' is-from-start' : ''}`}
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
