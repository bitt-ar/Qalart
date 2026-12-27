'use client';

import {
  formatTicketCode,
  getLocaleDirection,
  t,
  type CurrencyCode,
  type LocaleCode,
  type MainQueue,
  type QueueStateResponse,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import { RollingTicketCode, SwipeQueueRow } from '@/lib/motion';
import { getSpecialtyMeta } from '@/lib/specialty';
import { QIcon, QQrArt, QScene, QTicketArt } from './QalartArt';
import { SubQueueListSection } from './SubQueueSheets';
import { ChangeRequestDiffCard } from './TicketOrderTray';

const LONG_PRESS_MS = 480;

const SLIDE_TO_COMPLETE_LABEL: Record<LocaleCode, string> = {
  en: 'Slide to complete',
  ar: 'اسحب للإكمال',
  fr: 'Glisser pour terminer',
  es: 'Desliza para completar',
  de: 'Zum Abschließen schieben',
  tr: 'Tamamlamak için kaydır',
};

const NOT_HERE_YET_LABEL: Record<LocaleCode, string> = {
  en: 'Not here yet?',
  ar: 'لم يحضر بعد؟',
  fr: 'Pas encore là ?',
  es: '¿Aún no llega?',
  de: 'Noch nicht da?',
  tr: 'Henüz gelmedi mi?',
};

const MOVE_TO_END_LABEL: Record<LocaleCode, string> = {
  en: 'Move to end',
  ar: 'نقل للنهاية',
  fr: 'Mettre à la fin',
  es: 'Mover al final',
  de: 'Ans Ende setzen',
  tr: 'Sona al',
};

const UP_NEXT_LABEL: Record<LocaleCode, string> = {
  en: 'Up next',
  ar: 'التالي في الدور',
  fr: 'Suivants',
  es: 'Siguientes',
  de: 'Als Nächstes',
  tr: 'Sıradakiler',
};

const TODAY_LABEL: Record<LocaleCode, string> = {
  en: 'Today',
  ar: 'اليوم',
  fr: "Aujourd'hui",
  es: 'Hoy',
  de: 'Heute',
  tr: 'Bugün',
};

const SERVED_LABEL: Record<LocaleCode, string> = {
  en: 'Served',
  ar: 'تمت خدمته',
  fr: 'Servis',
  es: 'Atendidos',
  de: 'Bedient',
  tr: 'Hizmet',
};

const SALES_LABEL: Record<LocaleCode, string> = {
  en: 'Sales',
  ar: 'المبيعات',
  fr: 'Ventes',
  es: 'Ventas',
  de: 'Umsatz',
  tr: 'Satış',
};

const LOW_STOCK_LABEL: Record<LocaleCode, string> = {
  en: 'Low stock',
  ar: 'مخزون منخفض',
  fr: 'Stock bas',
  es: 'Stock bajo',
  de: 'Niedrig',
  tr: 'Az stok',
};

const SWIPE_HINT_LABEL: Record<LocaleCode, string> = {
  en: 'Swipe to call or remove · hold for actions',
  ar: 'اسحب للنداء أو الإزالة · اضغط مطولاً للخيارات',
  fr: 'Glisser pour appeler ou retirer · maintenir pour options',
  es: 'Desliza para llamar o quitar · mantén para opciones',
  de: 'Wischen zum Rufen/Entfernen · halten für Aktionen',
  tr: 'Çağır veya sil için kaydır · seçenekler için basılı tut',
};

const ALL_LABEL: Record<LocaleCode, string> = {
  en: 'All',
  ar: 'الكل',
  fr: 'Tous',
  es: 'Todos',
  de: 'Alle',
  tr: 'Tümü',
};

const NO_ORDER_YET_LABEL: Record<LocaleCode, string> = {
  en: 'No order yet',
  ar: 'بلا طلب بعد',
  fr: 'Sans commande',
  es: 'Sin pedido',
  de: 'Keine Bestellung',
  tr: 'Sipariş yok',
};

function waitMinutes(createdAtMs: number): number | null {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return null;
  return Math.max(0, Math.floor((Date.now() - createdAtMs) / 60_000));
}

function queueToneClass(status: string): string {
  if (status === 'paused') return 'warn';
  if (status === 'closed') return 'danger';
  return 'mint';
}

function ticketToneClass(status: string): string {
  if (status === 'called' || status === 'en_route') return 'mint';
  if (status === 'completed') return 'sky';
  if (status === 'cancelled') return 'danger';
  return '';
}

/**
 * Directory card for a Main Queue (1:1 renderQueues .qp-card).
 * Zero 3-dots buttons: tap opens queue, press-and-hold or right-click opens options,
 * aligned right QR trigger opens QR sheet directly.
 */
function QueueDirectoryCard({
  queue,
  isSelected,
  locale,
  onSelect,
  onOpenOptions,
  onOpenQr,
}: {
  queue: MainQueue;
  isSelected: boolean;
  locale: LocaleCode;
  onSelect: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenQr?: (queue: MainQueue) => void;
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  const handlePointerDown = () => {
    longPressedRef.current = false;
    clearTimer();
    timerRef.current = setTimeout(() => {
      longPressedRef.current = true;
      onOpenOptions(queue);
    }, LONG_PRESS_MS);
  };

  const handlePointerEnd = () => {
    clearTimer();
  };

  const handleClick = () => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    onSelect(queue);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    clearTimer();
    longPressedRef.current = false;
    onOpenOptions(queue);
  };

  const waitingCount = queue.waitingCount ?? 0;

  return (
    <div className={`qp-card${isSelected ? ' on' : ''}`}>
      <div className="qp-line">
        <button
          type="button"
          className="qp-main"
          data-testid={`queue-card-${queue.code}`}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onPointerLeave={handlePointerEnd}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
        >
          <span className="row-sq bg-mint">
            <QIcon name="ticket" size={20} />
          </span>
          <span className="qp-txt">
            <b>{queue.name}</b>
            <small className="num">
              {queue.code} ·{' '}
              {queue.status === 'paused'
                ? t(locale, 'queue.statusPaused')
                : `${waitingCount} ${t(locale, 'operator.waitingLabel').toLowerCase()}`}
            </small>
          </span>
        </button>
        {onOpenQr && (
          <button
            type="button"
            className="qp-btn"
            aria-label={`${t(locale, 'queue.qrCode')} ${queue.name}`}
            onClick={() => onOpenQr(queue)}
          >
            <QIcon name="qr" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

export interface QueuesDirectoryProps {
  locale: LocaleCode;
  queues: MainQueue[];
  activeQueueId: string | null;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenQr?: (queue: MainQueue) => void;
  onOpenCreate: () => void;
  onBack?: () => void;
}

export function QueuesDirectory({
  locale,
  queues,
  activeQueueId,
  onSelectQueue,
  onOpenOptions,
  onOpenQr,
  onOpenCreate,
  onBack,
}: QueuesDirectoryProps) {
  return (
    <section className="screen" id="screen-queues" aria-label={t(locale, 'queue.directoryTitle')}>
      <div className="sub-top" style={{ paddingInline: 0 }}>
        {onBack ? (
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={onBack}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
        ) : (
          <span className="sub-spacer" />
        )}
        <h2 className="sub-title">{t(locale, 'queue.directoryTitle')}</h2>
        <div className="sub-spacer" />
      </div>

      {queues.length === 0 ? (
        <div className="empty-state aui-stagger">
          <div className="empty-art">
            <QScene name="empty_queues" />
          </div>
          <div className="empty-title">{t(locale, 'queue.noQueuesYet')}</div>
          <p className="empty-text">{t(locale, 'queue.noQueuesBody')}</p>
          <button
            type="button"
            className="btn forest aui-ripple"
            onClick={onOpenCreate}
          >
            <QIcon name="plus" size={16} />
            <span>{t(locale, 'queue.createBtn')}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="aui-stagger">
            {queues.map((q) => (
              <QueueDirectoryCard
                key={q.id}
                queue={q}
                isSelected={q.id === activeQueueId}
                locale={locale}
                onSelect={onSelectQueue}
                onOpenOptions={onOpenOptions}
                onOpenQr={onOpenQr}
              />
            ))}
          </div>
          <p className="q-hint">{t(locale, 'queue.directoryHint')}</p>
          <div className="qs-save">
            <button
              type="button"
              className="btn forest aui-ripple block"
              onClick={onOpenCreate}
            >
              <QIcon name="plus" size={16} />
              <span>{t(locale, 'queue.createBtn')}</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Interactive slide-to-complete pill with full pointer drag + click + keyboard accessibility.
 */
function SlideToComplete({
  locale,
  ticketCode,
  disabled,
  onComplete,
}: {
  locale: LocaleCode;
  ticketCode: string;
  disabled: boolean;
  onComplete: () => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const dragXRef = useRef(0);
  const maxDraggedRef = useRef(0);
  const justCompletedRef = useRef(false);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const isRtl = getLocaleDirection(locale) === 'rtl';

  const maxOffset = () => {
    const w = trackRef.current?.clientWidth ?? 240;
    return Math.max(80, w - 46);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (!Number.isFinite(e.clientX)) return;
    startXRef.current = e.clientX;
    draggingRef.current = true;
    dragXRef.current = 0;
    maxDraggedRef.current = 0;
    justCompletedRef.current = false;
    setDragging(true);
    setDragX(0);
    if (typeof e.pointerId === 'number') {
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore synthetic pointers that are not active in the browser pointer table.
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || startXRef.current === null || !Number.isFinite(e.clientX)) return;
    const raw = e.clientX - startXRef.current;
    maxDraggedRef.current = Math.max(maxDraggedRef.current, Math.abs(raw));
    const effectiveDelta = isRtl ? -raw : raw;
    const clamped = Math.max(0, Math.min(maxOffset(), effectiveDelta));
    dragXRef.current = clamped;
    setDragX(clamped);
  };

  const finishDrag = (allowComplete: boolean) => {
    if (!draggingRef.current) return;
    const threshold = maxOffset() * 0.72;
    const shouldComplete = allowComplete && dragXRef.current >= threshold;
    draggingRef.current = false;
    dragXRef.current = 0;
    startXRef.current = null;
    setDragging(false);
    setDragX(0);
    if (shouldComplete && !disabled) {
      justCompletedRef.current = true;
      onComplete();
    }
  };

  return (
    <div
      ref={trackRef}
      className={`q-slide${dragging ? ' dragging' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`${SLIDE_TO_COMPLETE_LABEL[locale]} ${ticketCode}`}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => finishDrag(true)}
      onPointerCancel={() => finishDrag(false)}
      onLostPointerCapture={() => finishDrag(false)}
      onClick={() => {
        const dragged = maxDraggedRef.current;
        const justCompleted = justCompletedRef.current;
        maxDraggedRef.current = 0;
        justCompletedRef.current = false;
        if (!disabled && dragged < 8 && !justCompleted) {
          onComplete();
        }
      }}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
          e.preventDefault();
          onComplete();
        }
      }}
    >
      <span
        className="q-slide-fill"
        style={{ width: `${46 + dragX}px`, opacity: dragX > 4 ? 1 : 0 }}
      />
      <span className="q-slide-label">{SLIDE_TO_COMPLETE_LABEL[locale]}</span>
      <span
        className="q-slide-knob"
        style={{ transform: `translateX(${isRtl ? -dragX : dragX}px)` }}
      >
        <span className="a">
          <QIcon name="chevron_right" size={20} className="q-flip-rtl" />
        </span>
      </span>
    </div>
  );
}

export interface ActiveQueueLivePanelProps {
  locale: LocaleCode;
  queues?: MainQueue[];
  activeQueue: MainQueue | null;
  queueState: QueueStateResponse | null;
  specialty?: string | null;
  currency?: CurrencyCode;
  busy: boolean;
  errorMessage: string | null;
  searchQuery?: string;
  lowStockCount?: number;
  servedCount?: number;
  salesTotalMinor?: number;
  selectedOrderTicketId?: string | null;
  onOpenReports?: () => void;
  onOpenStore?: () => void;
  onSelectQueue?: (queue: MainQueue) => void;
  onOpenQueueMenu: (queue: MainQueue) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
  onCallTicket: (ticket: Ticket) => void;
  onCompleteTicket: (ticket: Ticket) => void;
  onMoveBackTicket: (ticket: Ticket) => void;
  onRequestBanTicket: (ticket: Ticket) => void;
  onOpenTicketOrder?: (ticket: Ticket) => void;
  onPrintReceipt?: (ticket: Ticket) => void;
  onApproveChange?: (ticket: Ticket) => void;
  onDeclineChange?: (ticket: Ticket) => void;
  onAddSubQueue?: () => void;
  onOpenSubQueueOptions?: (subQueue: SubQueue) => void;
  onOpenSubQueueQr?: (subQueue: SubQueue) => void;
}

export function ActiveQueueLivePanel({
  locale,
  queues,
  activeQueue,
  queueState,
  specialty = 'cafe_bakery',
  currency = 'USD',
  busy,
  errorMessage,
  searchQuery = '',
  lowStockCount = 0,
  servedCount = 0,
  salesTotalMinor = 0,
  selectedOrderTicketId = null,
  onOpenReports,
  onOpenStore,
  onSelectQueue,
  onOpenQueueMenu,
  onOpenCreate,
  onRefresh,
  onCallTicket,
  onCompleteTicket,
  onMoveBackTicket,
  onRequestBanTicket,
  onOpenTicketOrder,
  onPrintReceipt,
  onApproveChange,
  onDeclineChange,
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
}: ActiveQueueLivePanelProps) {
  const specMeta = getSpecialtyMeta(specialty);
  const isRtl = getLocaleDirection(locale) === 'rtl';
  const [subFilterId, setSubFilterId] = useState<string>('all');
  const [actionTicket, setActionTicket] = useState<Ticket | null>(null);

  useEffect(() => {
    setSubFilterId('all');
  }, [activeQueue?.id]);

  if (!activeQueue) {
    return (
      <div
        className="empty-state aui-stagger"
        style={{ marginTop: 8 }}
        data-specialty={specMeta.id}
        data-testid="operator-hero-card"
      >
        <div className="empty-art" data-specialty-art={specMeta.bizKey}>
          <QScene name="empty_queues" />
        </div>
        <div className="empty-title">{t(locale, 'operator.emptyQueueTitle')}</div>
        <div className="empty-text">{t(locale, 'operator.emptyQueueBody')}</div>
        <button
          type="button"
          className="btn forest aui-ripple"
          onClick={onOpenCreate}
        >
          <QIcon name="plus" size={16} />
          <span>{t(locale, 'queue.createBtn')}</span>
        </button>
      </div>
    );
  }

  const chipQueues = queues && queues.length > 0 ? queues : [activeQueue];
  const tickets = queueState?.tickets ?? [];
  const subQueues = queueState?.subQueues ?? [];
  const subQueueById = new Map(subQueues.map((sq) => [sq.id, sq]));
  const activeTickets = tickets.filter(
    (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
  );
  const servingTicket =
    activeTickets.find((tk) => tk.status === 'called' || tk.status === 'en_route') ?? null;
  const needle = searchQuery.trim().toLowerCase();
  const waitingList = activeTickets.filter((tk) => {
    if (subFilterId !== 'all' && tk.subQueueId !== subFilterId) return false;
    if (needle) {
      const sqName = tk.subQueueId ? (subQueueById.get(tk.subQueueId)?.name ?? '') : '';
      const hay = `${tk.code} ${tk.guestName ?? ''} ${sqName}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
  const activeSubFilter =
    subFilterId !== 'all' ? (subQueueById.get(subFilterId) ?? null) : null;
  const formatMoney = (minor: number) =>
    new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minor / 100);
  const waitingCount = queueState?.waitingCount ?? activeQueue.waitingCount ?? 0;
  const statusLabel =
    activeQueue.status === 'open'
      ? t(locale, 'queue.statusOpen')
      : activeQueue.status === 'paused'
        ? t(locale, 'queue.statusPaused')
        : t(locale, 'queue.statusClosed');
  const firstWaiting = activeTickets.find((tk) => tk.status === 'waiting') ?? null;

  return (
    <div id="screen-home">
      {/* Horizontal scrollable queue chips (1:1 renderHome .q-bar .q-chips) */}
      <div className="q-bar">
        <div className="q-chips" id="homeQueueTabs" role="tablist">
          {chipQueues.map((q) => {
            const isActive = q.id === activeQueue.id;
            const chipWaiting = isActive
              ? waitingCount
              : (q.waitingCount ?? 0);
            return (
              <button
                key={q.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`q-chip${isActive ? ' on' : ''}`}
                data-testid={isActive ? 'active-queue-chip' : `queue-chip-${q.code}`}
                onClick={() => {
                  if (isActive) onOpenQueueMenu(q);
                  else onSelectQueue?.(q);
                }}
              >
                <span>{q.name}</span>
                {isActive && (
                  <span className={`q-chip-status ${q.status}`}>{statusLabel}</span>
                )}
                {chipWaiting > 0 && <b className="num">{chipWaiting}</b>}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'queue.refreshBtn')}
          disabled={busy}
          onClick={onRefresh}
        >
          <QIcon name="refresh" size={17} />
        </button>
      </div>

      {errorMessage && (
        <div className="info-banner danger" role="alert">
          {errorMessage}
        </div>
      )}

      {/* Perforated Now Serving ticket card (1:1 renderHome .q-tk) */}
      {activeQueue.status === 'paused' ? (
        <div
          className="ticket-card"
          data-specialty={specMeta.id}
          data-specialty-art={specMeta.bizKey}
          data-testid="operator-hero-card"
        >
          <div className="tk-head">
            <div>
              <div className="tk-label">
                {t(locale, 'queue.statusPaused')} · {activeQueue.name}
              </div>
              <div className="tk-code num">
                {activeQueue.nowServingSeq > 0
                  ? formatTicketCode(activeQueue.nowServingSeq)
                  : t(locale, 'queue.statusPaused')}
              </div>
              <div className="tk-name">{activeQueue.code}</div>
            </div>
            <span className="chip warn">{t(locale, 'queue.statusPaused')}</span>
          </div>
          <div className="tk-dash" />
          <div className="tk-meta">
            <span>
              {t(locale, 'operator.waitingLabel')}{' '}
              <strong className="num">{waitingCount}</strong>
            </span>
          </div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn forest aui-ripple"
              onClick={() => onOpenQueueMenu(activeQueue)}
            >
              <QIcon name="play" size={16} />
              <span>{t(locale, 'queue.resume')}</span>
            </button>
          </div>
        </div>
      ) : servingTicket ? (
        <div
          className="q-tk"
          role="region"
          aria-label={t(locale, 'operator.servingLabel')}
          data-specialty={specMeta.id}
          data-testid="operator-hero-card"
        >
          <div className="q-tk-head" data-specialty-art={specMeta.bizKey}>
            <QTicketArt bizType={specMeta.bizKey} />
            <div className="q-tk-top">
              <span>{t(locale, 'operator.servingLabel')}</span>
              <span
                className="q-tk-pill num"
                data-testid="operator-serving-status-pill"
              >
                {servingTicket.status === 'en_route'
                  ? t(locale, 'guest.statusEnRoute')
                  : t(locale, 'guest.statusCalled')}
              </span>
            </div>
            <div className="q-tk-code">
              <RollingTicketCode code={servingTicket.code} id="homeServingNum" />
            </div>
            <div className="q-tk-name" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>{servingTicket.guestName || activeQueue.name}</span>
              {onOpenTicketOrder && (
                <button
                  type="button"
                  className="btn sm well"
                  data-testid={`open-order-${servingTicket.code}`}
                  onClick={() => onOpenTicketOrder(servingTicket)}
                >
                  <QIcon name="store" size={13} />
                  <span>{t(locale, 'order.openOrderBtn')}</span>
                </button>
              )}
            </div>
          </div>
          <div className="q-tk-tear" aria-hidden="true" />
          <div className="q-tk-body">
            {servingTicket.orderTotalMinor > 0 && (
              <div className="q-line-total" style={{ marginTop: 0, marginBottom: 12, borderTop: 'none', paddingTop: 0 }}>
                <span>{t(locale, 'order.openOrderBtn')}</span>
                <span className="num">{formatMoney(servingTicket.orderTotalMinor)}</span>
              </div>
            )}
            <div className="q-tk-actions">
              <SlideToComplete
                locale={locale}
                ticketCode={servingTicket.code}
                disabled={busy}
                onComplete={() => onCompleteTicket(servingTicket)}
              />
              <button
                type="button"
                className="q-bell"
                aria-label={t(locale, 'queue.callBtn')}
                disabled={busy}
                onClick={() => onCallTicket(servingTicket)}
              >
                <QIcon name="bell" size={20} />
              </button>
            </div>
            {servingTicket.status === 'en_route' ? (
              <div
                className="info-banner mint"
                role="status"
                data-testid="operator-en-route-banner"
                style={{ marginTop: 10, marginBottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <QIcon name="check" size={15} />
                  <span>{t(locale, 'operator.enRouteNote')}</span>
                </span>
                <span style={{ fontSize: 11.5, opacity: 0.85 }}>
                  {t(locale, 'operator.enRouteCalmHint')}
                </span>
              </div>
            ) : (
              <div className="noshow" data-testid="operator-noshow-row">
                <span className="noshow-lbl">
                  <QIcon name="clock" size={15} />
                  <span>{NOT_HERE_YET_LABEL[locale]}</span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onMoveBackTicket(servingTicket)}
                >
                  <QIcon name="refresh" size={13} /> {MOVE_TO_END_LABEL[locale]}
                </button>
              </div>
            )}
            {onApproveChange && onDeclineChange && (
              <ChangeRequestDiffCard
                locale={locale}
                currency={currency}
                ticket={servingTicket}
                busy={busy}
                onApprove={onApproveChange}
                onDecline={onDeclineChange}
              />
            )}
          </div>
        </div>
      ) : (
        <div
          className="ticket-card pass-ticket"
          data-specialty={specMeta.id}
          data-testid="operator-hero-card"
        >
          <div className="pass-biz-art" data-specialty-art={specMeta.bizKey}>
            <QTicketArt bizType={specMeta.bizKey} />
            <span className="pass-biz-lbl">{t(locale, specMeta.nameKey)}</span>
          </div>
          <div className="tk-head">
            <div>
              <div className="tk-label">
                {t(locale, 'operator.servingLabel')} · {activeQueue.name}
              </div>
              <div className="tk-code num">
                {activeQueue.nowServingSeq > 0
                  ? formatTicketCode(activeQueue.nowServingSeq)
                  : '—'}
              </div>
              <div className="tk-name">
                {activeQueue.code} · {t(locale, 'operator.waitingLabel')}: {waitingCount}
              </div>
            </div>
            <span className={`chip ${queueToneClass(activeQueue.status)}`}>
              {statusLabel}
            </span>
          </div>
          {firstWaiting && (
            <>
              <div className="tk-dash" />
              <div className="btn-row">
                <button
                  type="button"
                  className="btn forest sheet-full aui-ripple"
                  disabled={busy}
                  onClick={() => onCallTicket(firstWaiting)}
                >
                  <QIcon name="bell" size={16} />
                  <span>
                    {t(locale, 'queue.callBtn')} {firstWaiting.code}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {onAddSubQueue && onOpenSubQueueOptions && onOpenSubQueueQr && (
        <SubQueueListSection
          locale={locale}
          subQueues={subQueues}
          onAdd={onAddSubQueue}
          onOpenOptions={onOpenSubQueueOptions}
          onOpenQr={onOpenSubQueueQr}
        />
      )}

      {/* Up Next Section (1:1 renderHome .q-line-list + .swipe-row.q-swipe) */}
      <div className="section-head up-head">
        <h3 className="section-title">
          {UP_NEXT_LABEL[locale]}
          {waitingList.length > 0 && (
            <span className="up-count num">{waitingList.length}</span>
          )}
        </h3>
        {subQueues.length > 0 ? (
          <button
            type="button"
            className="qm-btn aui-ripple"
            aria-label={activeSubFilter ? activeSubFilter.name : ALL_LABEL[locale]}
            onClick={() => {
              const ids = ['all', ...subQueues.map((sq) => sq.id)];
              const idx = ids.indexOf(subFilterId);
              setSubFilterId(ids[(idx + 1) % ids.length] ?? 'all');
            }}
          >
            <span>{activeSubFilter ? activeSubFilter.name : ALL_LABEL[locale]}</span>
            <QIcon name="chevron_down" size={14} />
          </button>
        ) : (
          <span className="chip num">v{activeQueue.version}</span>
        )}
      </div>

      {waitingList.length === 0 ? (
        <div className="card empty-mini">
          <div style={{ fontWeight: 800, color: 'var(--ink)', marginBottom: 2 }}>
            {t(locale, 'queue.noTicketsTitle')}
          </div>
          <div>{t(locale, 'queue.noTicketsBody')}</div>
        </div>
      ) : (
        <>
          <div className="q-line-list aui-stagger" id="homeWaitingList" data-testid="operator-ticket-list">
            {waitingList.map((tk, idx) => {
              const statusText =
                tk.status === 'called'
                  ? t(locale, 'guest.statusCalled')
                  : tk.status === 'en_route'
                    ? t(locale, 'guest.statusEnRoute')
                    : t(locale, 'guest.statusWaiting');
              const tone = ticketToneClass(tk.status);
              const subQueue = tk.subQueueId ? subQueueById.get(tk.subQueueId) : undefined;
              const mins = waitMinutes(tk.createdAtMs);
              const isSelectedOrder = selectedOrderTicketId === tk.id;
              return (
                <div key={tk.id} data-testid={`ticket-row-${tk.code}`}>
                  <SwipeQueueRow
                    id={tk.id}
                    isRtl={isRtl}
                    disabled={busy}
                    callLabel={t(locale, 'queue.callBtn')}
                    removeLabel={t(locale, 'queue.banBtn')}
                    onTap={onOpenTicketOrder ? () => onOpenTicketOrder(tk) : () => setActionTicket(tk)}
                    onHold={() => setActionTicket(tk)}
                    onSwipeCall={() => onCallTicket(tk)}
                    onSwipeRemove={() => onRequestBanTicket(tk)}
                  >
                    <article
                      className={`row-card q-wait${idx === 0 ? ' first' : ''}${isSelectedOrder ? ' on' : ''}`}
                      data-specialty={specMeta.id}
                      data-specialty-art={specMeta.bizKey}
                    >
                      <span className="q-stub num">{tk.code.replace('#', '')}</span>
                      <span className="row-txt">
                        <span className="row-title">
                          {tk.guestName || tk.code}
                          {subQueue && (
                            <span className="subq-tag light">{subQueue.name}</span>
                          )}
                        </span>
                        <span className="q-order num q-wait-subline">
                          {tk.pendingChange ? (
                            <span className="chip warn" style={{ fontSize: 10.5, padding: '2px 7px' }}>
                              {t(locale, 'order.changeRequestLabel')}
                            </span>
                          ) : tk.orderTotalMinor > 0 ? (
                            <span>{formatMoney(tk.orderTotalMinor)}</span>
                          ) : (
                            <span>{NO_ORDER_YET_LABEL[locale]}</span>
                          )}
                        </span>
                      </span>
                      <span className={`q-time num${tk.status === 'called' ? ' is-called' : ''}`}>
                        {tk.status === 'called' || tk.status === 'en_route' ? (
                          <span className={`chip${tone ? ` ${tone}` : ''}`}>{statusText}</span>
                        ) : mins !== null ? (
                          <>
                            <b>{mins}</b>
                            <small>min</small>
                          </>
                        ) : (
                          <span className="chip">{statusText}</span>
                        )}
                      </span>
                      <button
                        type="button"
                        className="q-wait-more-btn aui-ripple"
                        aria-label={`${t(locale, 'queue.menuTitle')} ${tk.code}`}
                        data-testid={`ticket-actions-${tk.code}`}
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionTicket(tk);
                        }}
                      >
                        <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
                      </button>
                    </article>
                  </SwipeQueueRow>
                  {onApproveChange && onDeclineChange && tk.pendingChange && (
                    <ChangeRequestDiffCard
                      locale={locale}
                      currency={currency}
                      ticket={tk}
                      busy={busy}
                      onApprove={onApproveChange}
                      onDecline={onDeclineChange}
                    />
                  )}
                </div>
              );
            })}
          </div>
          <p className="q-hint">{SWIPE_HINT_LABEL[locale]}</p>
        </>
      )}

      {/* Exact 1:1 Today summary strip (qalart-app.html L7495–7500) */}
      <div className="section-head" style={{ marginTop: 18 }}>
        <h3 className="section-title">{TODAY_LABEL[locale]}</h3>
      </div>
      <div className="q-day" data-testid="operator-day-summary">
        <button type="button" className="aui-ripple" onClick={onOpenReports}>
          <b className="num">{servedCount}</b>
          <span>{SERVED_LABEL[locale]}</span>
        </button>
        <button type="button" className="aui-ripple" onClick={onOpenReports}>
          <b className="num">{formatMoney(salesTotalMinor)}</b>
          <span>{SALES_LABEL[locale]}</span>
        </button>
        <button
          type="button"
          className={`aui-ripple${lowStockCount > 0 ? ' warn' : ''}`}
          onClick={onOpenStore}
        >
          <b className="num">{lowStockCount}</b>
          <span>{LOW_STOCK_LABEL[locale]}</span>
        </button>
      </div>

      {/* Clean Ticket Actions Bottom Sheet (replaces cluttered 6-button bar) */}
      {actionTicket && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={actionTicket.code}
          data-testid="ticket-actions-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActionTicket(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title num">
                {actionTicket.code} · {actionTicket.guestName || t(locale, 'drawer.guest')}
              </h3>
            </div>
            <div className="sheet-list">
              <button
                type="button"
                className="sheet-opt aui-ripple"
                disabled={busy}
                onClick={() => {
                  const tk = actionTicket;
                  setActionTicket(null);
                  onCallTicket(tk);
                }}
              >
                <span className="row-sq bg-mint">
                  <QIcon name="bell" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'queue.callBtn')}</span>
                </span>
              </button>
              <button
                type="button"
                className="sheet-opt aui-ripple"
                disabled={busy}
                onClick={() => {
                  const tk = actionTicket;
                  setActionTicket(null);
                  onCompleteTicket(tk);
                }}
              >
                <span className="row-sq bg-mint">
                  <QIcon name="check" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'queue.completeBtn')}</span>
                </span>
              </button>
              {onOpenTicketOrder && (
                <button
                  type="button"
                  className="sheet-opt aui-ripple"
                  disabled={busy}
                  data-testid={`open-order-${actionTicket.code}`}
                  onClick={() => {
                    const tk = actionTicket;
                    setActionTicket(null);
                    onOpenTicketOrder(tk);
                  }}
                >
                  <span className="row-sq bg-butter">
                    <QIcon name="bag" size={18} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'order.openOrderBtn')}</span>
                  </span>
                </button>
              )}
              {onPrintReceipt && (
                <button
                  type="button"
                  className="sheet-opt aui-ripple"
                  disabled={busy}
                  data-testid={`print-receipt-${actionTicket.code}`}
                  onClick={() => {
                    const tk = actionTicket;
                    setActionTicket(null);
                    onPrintReceipt(tk);
                  }}
                >
                  <span className="row-sq bg-sky">
                    <QIcon name="printer" size={18} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'printer.printReceipt')}</span>
                  </span>
                </button>
              )}
              <button
                type="button"
                className="sheet-opt aui-ripple"
                disabled={busy}
                onClick={() => {
                  const tk = actionTicket;
                  setActionTicket(null);
                  onMoveBackTicket(tk);
                }}
              >
                <span className="row-sq bg-lav">
                  <QIcon name="refresh" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'queue.moveBackBtn')}</span>
                </span>
              </button>
              <button
                type="button"
                className="sheet-opt aui-ripple"
                disabled={busy}
                onClick={() => {
                  const tk = actionTicket;
                  setActionTicket(null);
                  onRequestBanTicket(tk);
                }}
              >
                <span className="row-sq bg-peach">
                  <QIcon name="trash" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title" style={{ color: 'var(--danger)' }}>
                    {t(locale, 'queue.banBtn')}
                  </span>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Operator Queue Sheets (1:1 Qalart Soft Bottom Sheets)
// ---------------------------------------------------------------------------

export function CreateQueueSheet({
  locale,
  busy,
  defaultName = '',
  onClose,
  onCreate,
}: {
  locale: LocaleCode;
  busy: boolean;
  defaultName?: string;
  onClose: () => void;
  onCreate: (input: { name: string; capacity: number | null }) => Promise<void>;
}) {
  const [name, setName] = useState(defaultName);
  const [capText, setCapText] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? Number.parseInt(capText.trim(), 10) : null;
    const capacity =
      parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onCreate({ name: trimmed, capacity });
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.createTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <h2 className="sheet-title">{t(locale, 'queue.createTitle')}</h2>
          </div>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="label" htmlFor="newQueueName">
              {t(locale, 'queue.nameLabel')}
            </label>
            <input
              id="newQueueName"
              className="input"
              maxLength={80}
              required
              placeholder={t(locale, 'queue.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="newQueueCap">
              {t(locale, 'queue.capacityLabel')}
            </label>
            <input
              id="newQueueCap"
              type="number"
              min={1}
              max={100000}
              inputMode="numeric"
              className="input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              value={capText}
              onChange={(e) => setCapText(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn forest sheet-full aui-ripple"
            disabled={busy || !name.trim()}
          >
            {t(locale, 'queue.createBtn')}
          </button>
        </form>
      </div>
    </div>
  );
}

export function QueueOptionsSheet({
  locale,
  queue,
  showAllQueuesAction,
  onClose,
  onQr,
  onTv,
  onTogglePause,
  onSettings,
  onAllQueues,
  onCloseQueue,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  showAllQueuesAction: boolean;
  onClose: () => void;
  onQr: () => void;
  onTv: () => void;
  onTogglePause: () => void;
  onSettings: () => void;
  onAllQueues: () => void;
  onCloseQueue: () => void;
}) {
  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.menuTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <div>
              <h2 className="sheet-title">{queue.name}</h2>
              <span className="code-chip num" style={{ marginTop: 4 }}>
                {queue.code}
              </span>
            </div>
          </div>
        </div>

        <div className="card-group">
          <button type="button" className="set-row" onClick={onQr}>
            <span className="row-sq bg-mint">
              <QIcon name="qr" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'queue.qrCode')}</span>
            </span>
          </button>
          <button type="button" className="set-row" onClick={onTv}>
            <span className="row-sq bg-sky">
              <QIcon name="tv" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'queue.tvDisplay')}</span>
            </span>
          </button>
          <button type="button" className="set-row" onClick={onTogglePause}>
            <span className="row-sq bg-butter">
              <QIcon name={queue.status === 'paused' ? 'play' : 'pause'} size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">
                {queue.status === 'paused'
                  ? t(locale, 'queue.resume')
                  : t(locale, 'queue.pause')}
              </span>
            </span>
          </button>
          <button type="button" className="set-row" onClick={onSettings}>
            <span className="row-sq bg-lav">
              <QIcon name="settings" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'common.settings')}</span>
            </span>
          </button>
          {showAllQueuesAction && (
            <button type="button" className="set-row" onClick={onAllQueues}>
              <span className="row-sq bg-well">
                <QIcon name="users" size={18} />
              </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'queue.allQueues')}</span>
              </span>
            </button>
          )}
          <button type="button" className="set-row" onClick={onCloseQueue}>
            <span className="row-sq" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
              <QIcon name="trash" size={18} />
            </span>
            <span className="row-txt">
              <span className="row-title" style={{ color: 'var(--danger)' }}>
                {t(locale, 'queue.closeQueue')}
              </span>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function QueueQrSheet({
  locale,
  queue,
  busy,
  rotatedNotice,
  onClose,
  onRotateInvite,
  onOpenCounterSign,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  busy: boolean;
  rotatedNotice: boolean;
  onClose: () => void;
  onRotateInvite: () => void;
  onOpenCounterSign?: () => void;
}) {
  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.qrCode')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <h2 className="sheet-title">{t(locale, 'queue.qrCode')}</h2>
          </div>
        </div>
        <div className="qr-preview-box">
          <QQrArt name="qr_badge" size={126} />
          <span className="tk-label">{t(locale, 'queue.joinCodeLabel')}</span>
          <div className="qr-big-code num">{queue.code}</div>
          <span className="tk-label" style={{ marginTop: 4 }}>
            {t(locale, 'queue.inviteTokenLabel')}
          </span>
          <code
            className="num"
            style={{ fontSize: 12, color: 'var(--muted)', wordBreak: 'break-all' }}
          >
            {queue.inviteToken}
          </code>
        </div>
        {rotatedNotice && (
          <div className="info-banner mint">{t(locale, 'queue.inviteRotated')}</div>
        )}
        {onOpenCounterSign && (
          <button
            type="button"
            className="btn forest sheet-full aui-ripple"
            style={{ marginBottom: 8 }}
            data-testid="open-counter-sign-btn"
            onClick={onOpenCounterSign}
          >
            <QIcon name="printer" size={16} />
            <span>{t(locale, 'printer.printStand')}</span>
          </button>
        )}
        <button
          type="button"
          className="btn soft sheet-full aui-ripple"
          disabled={busy}
          onClick={onRotateInvite}
        >
          <QIcon name="refresh" size={16} />
          <span>{t(locale, 'queue.rotateInvite')}</span>
        </button>
      </div>
    </div>
  );
}

export function QueueTvSheet({
  locale,
  queue,
  waitingCount,
  onClose,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  waitingCount: number;
  onClose: () => void;
}) {
  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.tvDisplay')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <h2 className="sheet-title">{t(locale, 'queue.tvDisplay')}</h2>
          </div>
        </div>
        <div className="tv-board-preview">
          <div className="tv-board-label">{queue.name}</div>
          <div className="tv-board-num num">
            {queue.nowServingSeq > 0 ? formatTicketCode(queue.nowServingSeq) : '—'}
          </div>
          <div className="num" style={{ fontSize: 13, fontWeight: 700, color: '#CFEAD9' }}>
            {waitingCount} {t(locale, 'operator.waitingLabel')} · {queue.code}
          </div>
        </div>
        <p className="dlg-text">{t(locale, 'queue.tvPreviewHint')}</p>
      </div>
    </div>
  );
}

export function QueueSettingsSheet({
  locale,
  queue,
  busy,
  onClose,
  onSave,
  onRotateInvite,
}: {
  locale: LocaleCode;
  queue: MainQueue;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: { name: string; capacity: number | null }) => Promise<void>;
  onRotateInvite: () => void;
}) {
  const [name, setName] = useState(queue.name);
  const [capText, setCapText] = useState(
    queue.capacity !== null ? String(queue.capacity) : '',
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const parsedCap = capText.trim() ? Number.parseInt(capText.trim(), 10) : null;
    const capacity =
      parsedCap && Number.isInteger(parsedCap) && parsedCap > 0 ? parsedCap : null;
    await onSave({ name: trimmed, capacity });
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'common.settings')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <h2 className="sheet-title">{queue.name}</h2>
          </div>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="label" htmlFor="editQueueName">
              {t(locale, 'queue.nameLabel')}
            </label>
            <input
              id="editQueueName"
              className="input"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="editQueueCap">
              {t(locale, 'queue.capacityLabel')}
            </label>
            <input
              id="editQueueCap"
              type="number"
              min={1}
              max={100000}
              inputMode="numeric"
              className="input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              value={capText}
              onChange={(e) => setCapText(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn forest sheet-full aui-ripple"
            disabled={busy || !name.trim()}
          >
            {t(locale, 'queue.saveChanges')}
          </button>
        </form>
        <div style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn soft sheet-full aui-ripple"
            disabled={busy}
            onClick={onRotateInvite}
          >
            <QIcon name="refresh" size={16} />
            <span>{t(locale, 'queue.rotateInvite')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmActionSheet({
  locale,
  title,
  body,
  confirmLabel,
  busy,
  onClose,
  onConfirm,
}: {
  locale: LocaleCode;
  title: string;
  body: string;
  confirmLabel: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <h2 className="sheet-title">{title}</h2>
          </div>
        </div>
        <p className="dlg-text" style={{ marginBottom: 14 }}>
          {body}
        </p>
        <div className="btn-row">
          <button
            type="button"
            className="btn well"
            disabled={busy}
            onClick={onClose}
          >
            {t(locale, 'common.cancel')}
          </button>
          <button
            type="button"
            className="btn danger aui-ripple"
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
