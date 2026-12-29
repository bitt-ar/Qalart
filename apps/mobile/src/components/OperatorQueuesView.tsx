'use client';

import {
  formatTicketCode,
  getLocaleDirection,
  t,
  type CurrencyCode,
  type LocaleCode,
  type MainQueue,
  type QueueBanRecord,
  type QueueStateResponse,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getApiBaseUrl } from '@/lib/config';
import {
  ImeInput,
  formatCatalogMoney,
  formatShortDeviceTag,
  normalizeLocalizedNumber,
  parseLocalizedInt,
  priceFontScaleClass,
} from '@/lib/input-utils';
import {
  NO_SHOW_LATE_MS,
  QCallClock,
  QDropdownMenu,
  RollingTicketCode,
  SwipeQueueRow,
  closeSubScreen,
  type QMenuItem,
} from '@/lib/motion';
import { celebrateServed } from '@/lib/celebrate';
import { getSpecialtyMeta } from '@/lib/specialty';
import { filterWaitingTicketsLowestFirst, pickNowServingTicket } from '@/lib/tv-board';
import { QFoodArt, QIcon, QScene, QTicketArt, QToastArt, type QalartFoodName } from './QalartArt';
import { RealQrCode } from './RealQrCode';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import { SubQueueRowCard } from './SubQueueSheets';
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

const NO_GUEST_AT_COUNTER_LABEL: Record<LocaleCode, string> = {
  en: 'No guest at the counter',
  ar: 'لا يوجد ضيف على الشباك',
  fr: 'Aucun client au comptoir',
  es: 'Sin cliente en el mostrador',
  de: 'Kein Gast am Schalter',
  tr: 'Gişede misafir yok',
};

const NEXT_LABEL: Record<LocaleCode, string> = {
  en: 'Next',
  ar: 'التالي',
  fr: 'Suivant',
  es: 'Siguiente',
  de: 'Nächster',
  tr: 'Sıradaki',
};

const CALL_NEXT_LABEL: Record<LocaleCode, string> = {
  en: 'Call Next',
  ar: 'نداء التالي',
  fr: 'Appeler le suivant',
  es: 'Llamar siguiente',
  de: 'Nächsten rufen',
  tr: 'Sıradakini çağır',
};

const NO_ONE_WAITING_LABEL: Record<LocaleCode, string> = {
  en: 'No one is waiting yet. Share your QR code.',
  ar: 'لا يوجد أحد في الانتظار بعد. شارك رمز QR الخاص بك.',
  fr: 'Personne n’attend encore. Partagez votre code QR.',
  es: 'Nadie espera todavía. Comparte tu código QR.',
  de: 'Niemand wartet bisher. Teile deinen QR-Code.',
  tr: 'Henüz bekleyen yok. QR kodunu paylaş.',
};

const NO_GUESTS_IN_SUB_LABEL: Record<LocaleCode, (name: string) => string> = {
  en: (name) => `No guests in ${name} yet. Share its QR code.`,
  ar: (name) => `لا يوجد ضيوف في ${name} بعد. شارك رمز QR الخاص به.`,
  fr: (name) => `Aucun client dans ${name} encore. Partagez son code QR.`,
  es: (name) => `Aún no hay clientes en ${name}. Comparte su código QR.`,
  de: (name) => `Noch keine Gäste in ${name}. Teile seinen QR-Code.`,
  tr: (name) => `${name} içinde henüz misafir yok. QR kodunu paylaş.`,
};

const NEW_SUB_QUEUE_LABEL: Record<LocaleCode, string> = {
  en: 'New sub-queue',
  ar: 'طابور فرعي جديد',
  fr: 'Nouvelle sous-file',
  es: 'Nueva sub-cola',
  de: 'Neue Unterwarteschlange',
  tr: 'Yeni alt sıra',
};

const LOW_STOCK_LABEL: Record<LocaleCode, string> = {
  en: 'Low stock',
  ar: 'مخزون منخفض',
  fr: 'Stock bas',
  es: 'Stock bajo',
  de: 'Wenig Bestand',
  tr: 'Düşük stok',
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

const NO_ORDER_TAP_LABEL: Record<LocaleCode, string> = {
  en: 'No order yet · tap to add items',
  ar: 'بلا طلب بعد · اضغط لإضافة أصناف',
  fr: 'Sans commande · toucher pour ajouter',
  es: 'Sin pedido · toca para añadir',
  de: 'Keine Bestellung · tippen zum Hinzufügen',
  tr: 'Sipariş yok · ürün eklemek için dokun',
};

const MOVE_SHORT_LABEL: Record<LocaleCode, string> = {
  en: 'Move',
  ar: 'نقل',
  fr: 'Dépl.',
  es: 'Mover',
  de: 'Versch.',
  tr: 'Taşı',
};

const MINUTE_UNIT: Record<LocaleCode, string> = {
  en: 'min',
  ar: 'د',
  fr: 'min',
  es: 'min',
  de: 'min',
  tr: 'dk',
};

const VALID_FOOD_ARTS = new Set<string>([
  'matcha_cup',
  'coffee_cup',
  'tea_pot',
  'croissant',
  'bread_loaf',
  'baguette',
  'burger',
  'layer_cake',
  'juice_glass',
]);

const ORDER_TONE_CLASSES = ['bg-mint', 'bg-sky', 'bg-butter', 'bg-peach', 'bg-lav'] as const;

function resolveFoodArt(foodArt: string | null | undefined): QalartFoodName {
  if (foodArt && VALID_FOOD_ARTS.has(foodArt)) {
    return foodArt as QalartFoodName;
  }
  return 'coffee_cup';
}

function resolveOrderImageUrl(imagePath: string | null | undefined): string | null {
  if (!imagePath) return null;
  if (/^(https?:|data:|blob:)/i.test(imagePath)) return imagePath;
  const base = getApiBaseUrl();
  if (!base) return null;
  return `${base.replace(/\/$/, '')}/${imagePath.replace(/^\//, '')}`;
}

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
  subQueues = [],
  onSelect,
  onOpenOptions,
  onOpenQr,
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
}: {
  queue: MainQueue;
  isSelected: boolean;
  locale: LocaleCode;
  subQueues?: SubQueue[];
  onSelect: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenQr?: (queue: MainQueue) => void;
  onAddSubQueue?: (queueId: string) => void;
  onOpenSubQueueOptions?: (queueId: string, subQueue: SubQueue) => void;
  onOpenSubQueueQr?: (subQueue: SubQueue) => void;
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
      {subQueues.map((sq) => (
        <SubQueueRowCard
          key={sq.id}
          locale={locale}
          subQueue={sq}
          onOpenOptions={(picked) => onOpenSubQueueOptions?.(queue.id, picked)}
          onOpenQr={(picked) => onOpenSubQueueQr?.(picked)}
        />
      ))}
      {isSelected && onAddSubQueue && (
        <button
          type="button"
          className="qp-add"
          onClick={() => onAddSubQueue(queue.id)}
        >
          <QIcon name="plus" size={14} /> {t(locale, 'subq.addBtn')}
        </button>
      )}
    </div>
  );
}

export interface QueuesDirectoryProps {
  locale: LocaleCode;
  queues: MainQueue[];
  activeQueueId: string | null;
  subQueuesByQueueId?: Record<string, SubQueue[]>;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenOptions: (queue: MainQueue) => void;
  onOpenQr?: (queue: MainQueue) => void;
  onAddSubQueue?: (queueId: string) => void;
  onOpenSubQueueOptions?: (queueId: string, subQueue: SubQueue) => void;
  onOpenSubQueueQr?: (subQueue: SubQueue) => void;
  onOpenCreate: () => void;
  onBack?: () => void;
}

export function QueuesDirectory({
  locale,
  queues,
  activeQueueId,
  subQueuesByQueueId,
  onSelectQueue,
  onOpenOptions,
  onOpenQr,
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
  onOpenCreate,
  onBack,
}: QueuesDirectoryProps) {
  const screenRef = useRef<HTMLElement | null>(null);
  return (
    <section ref={screenRef} className="screen" id="screen-queues" aria-label={t(locale, 'queue.directoryTitle')}>
      <div className="sub-top" style={{ paddingInline: 0 }}>
        {onBack ? (
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={() => closeSubScreen(screenRef.current, onBack)}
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
                subQueues={subQueuesByQueueId?.[q.id] ?? []}
                onSelect={onSelectQueue}
                onOpenOptions={onOpenOptions}
                onOpenQr={onOpenQr}
                onAddSubQueue={onAddSubQueue}
                onOpenSubQueueOptions={onOpenSubQueueOptions}
                onOpenSubQueueQr={onOpenSubQueueQr}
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
  const [doneFlash, setDoneFlash] = useState(false);
  const doneTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    },
    [],
  );

  const isRtl = getLocaleDirection(locale) === 'rtl';

  const triggerComplete = () => {
    setDoneFlash(true);
    if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    doneTimerRef.current = window.setTimeout(() => {
      setDoneFlash(false);
      doneTimerRef.current = null;
    }, 360);
    onComplete();
  };

  const maxOffset = () => {
    const w = trackRef.current?.clientWidth ?? 240;
    return Math.max(80, w - 46);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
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
      triggerComplete();
    }
  };

  return (
    <div
      ref={trackRef}
      className={`q-slide${dragging ? ' dragging' : ''}${doneFlash ? ' done' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`${SLIDE_TO_COMPLETE_LABEL[locale]} ${ticketCode}`}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => finishDrag(true)}
      onPointerCancel={() => finishDrag(false)}
      onLostPointerCapture={() => finishDrag(false)}
      onClick={(e) => {
        e.stopPropagation();
        const dragged = maxDraggedRef.current;
        const justCompleted = justCompletedRef.current;
        maxDraggedRef.current = 0;
        justCompletedRef.current = false;
        if (!disabled && dragged < 8 && !justCompleted) {
          triggerComplete();
        }
      }}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
          e.preventDefault();
          e.stopPropagation();
          triggerComplete();
        }
      }}
    >
      <span
        className="q-slide-fill"
        style={{ width: `${46 + dragX}px`, opacity: dragX > 4 || doneFlash ? 1 : 0 }}
      />
      <span className="q-slide-label">{SLIDE_TO_COMPLETE_LABEL[locale]}</span>
      <span
        className="q-slide-knob"
        style={{ transform: `translateX(${isRtl ? -dragX : dragX}px)` }}
      >
        <span className="a">
          <QIcon name="chevron_right" size={20} className="q-flip-rtl" />
        </span>
        <span className="b">
          <QIcon name="check" size={20} />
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
  onResumeQueue?: (queue: MainQueue) => void;
  onOpenCreate: () => void;
  onRefresh: () => void;
  onCallTicket: (ticket: Ticket) => void;
  onCompleteTicket: (ticket: Ticket) => void;
  onMoveBackTicket: (ticket: Ticket) => void;
  onRemoveTicket?: (ticket: Ticket) => void;
  onRequestBanTicket: (ticket: Ticket) => void;
  onOpenBlockedDevices?: (ticket: Ticket) => void;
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
  onResumeQueue,
  onOpenCreate,
  onRefresh,
  onCallTicket,
  onCompleteTicket,
  onMoveBackTicket,
  onRemoveTicket,
  onRequestBanTicket,
  onOpenBlockedDevices,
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
  const [subMenuAnchor, setSubMenuAnchor] = useState<HTMLElement | null>(null);
  const subMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const queueTabsRef = useRef<HTMLDivElement | null>(null);
  const [actionTicket, setActionTicket] = useState<Ticket | null>(null);

  useEffect(() => {
    setSubFilterId('all');
    setSubMenuAnchor(null);
    const row = queueTabsRef.current;
    const on = row?.querySelector('.on') as HTMLElement | null;
    if (row && on) {
      row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - 24);
    }
  }, [activeQueue?.id]);

  if (!activeQueue) {
    return (
      <div
        key="home-empty"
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
  const servingTicket = pickNowServingTicket(activeTickets, activeQueue.nowServingSeq);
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
  const formatMoney = (minor: number) => formatCatalogMoney(minor / 100, currency, locale);
  const waitingCount = queueState?.waitingCount ?? activeQueue.waitingCount ?? 0;
  const statusLabel =
    activeQueue.status === 'open'
      ? t(locale, 'queue.statusOpen')
      : activeQueue.status === 'paused'
        ? t(locale, 'queue.statusPaused')
        : t(locale, 'queue.statusClosed');
  const firstWaiting = filterWaitingTicketsLowestFirst(activeTickets)[0] ?? null;

  return (
    <div key="home-active" id="screen-home" data-tour="operator-stage">
      {/* Horizontal scrollable queue chips (1:1 renderHome .q-bar .q-chips) */}
      <div className="q-bar">
        <div ref={queueTabsRef} className="q-chips" id="homeQueueTabs" role="tablist">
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
                {chipWaiting > 0 && <b className="num">{chipWaiting}</b>}
              </button>
            );
          })}
        </div>
      </div>

      {errorMessage && (
        <div className="info-banner danger" role="alert">
          {errorMessage}
        </div>
      )}

      {/* Perforated Now Serving ticket card (.q-tk green hero style in all states) */}
      {activeQueue.status === 'paused' ? (
        <div
          className="q-tk"
          style={{ cursor: 'default' }}
          role="region"
          aria-label={t(locale, 'queue.statusPaused')}
          data-specialty={specMeta.id}
          data-testid="operator-hero-card"
        >
          <div className="q-tk-head" data-specialty-art={specMeta.bizKey}>
            <QTicketArt bizType={specMeta.bizKey} />
            <div className="q-tk-top">
              <span>
                <span>{t(locale, 'queue.statusPaused')} · {activeQueue.name}</span>
              </span>
              <span className="q-tk-pill num">{t(locale, 'queue.statusPaused')}</span>
            </div>
            <div className="q-tk-code">
              <span className="aui-num num">
                {servingTicket ? servingTicket.code : '—'}
              </span>
            </div>
            <div className="q-tk-name">{activeQueue.code}</div>
          </div>
          <div className="q-tk-tear" aria-hidden="true" />
          <div className="q-tk-body">
            <div className="tk-meta" style={{ paddingTop: 6 }}>
              <span>
                {t(locale, 'operator.waitingLabel')}{' '}
                <strong className="num">{waitingCount}</strong>
              </span>
            </div>
            <div className="q-tk-actions">
              <button
                type="button"
                className="btn forest lg aui-ripple"
                style={{ flex: 1, height: 46, borderRadius: 999 }}
                onClick={() => (onResumeQueue ? onResumeQueue(activeQueue) : onOpenQueueMenu(activeQueue))}
              >
                <QIcon name="play" size={16} />
                <span>{t(locale, 'queue.resume')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : servingTicket ? (() => {
        const servingSubQueue = servingTicket.subQueueId
          ? subQueueById.get(servingTicket.subQueueId)
          : undefined;
        const servingLines = servingTicket.orderItems ?? [];
        const servingCalledMs =
          servingTicket.status === 'called' &&
          typeof servingTicket.calledAtMs === 'number' &&
          servingTicket.calledAtMs > 0
            ? servingTicket.calledAtMs
            : null;
        const servingIsLate =
          servingCalledMs !== null && Date.now() - servingCalledMs >= NO_SHOW_LATE_MS;
        const servingTotalMinor =
          servingTicket.orderTotalMinor > 0
            ? servingTicket.orderTotalMinor
            : servingLines.reduce((sum, l) => sum + l.lineTotalMinor, 0);
        return (
        <div
          className="q-tk"
          role={onOpenTicketOrder ? 'button' : 'region'}
          tabIndex={onOpenTicketOrder ? 0 : undefined}
          aria-label={t(locale, 'operator.servingLabel')}
          data-specialty={specMeta.id}
          data-testid="operator-hero-card"
          onClick={onOpenTicketOrder ? () => onOpenTicketOrder(servingTicket) : undefined}
          onKeyDown={
            onOpenTicketOrder
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenTicketOrder(servingTicket);
                  }
                }
              : undefined
          }
        >
          <div className="q-tk-head" data-specialty-art={specMeta.bizKey}>
            <QTicketArt bizType={specMeta.bizKey} />
            <div className="q-tk-top">
              <span>
                <span>{t(locale, 'operator.servingLabel')}</span>
                {servingSubQueue && <span className="subq-tag">{servingSubQueue.name}</span>}
              </span>
              <span
                className="q-tk-pill num"
                data-testid="operator-serving-status-pill"
              >
                {servingTicket.status === 'en_route'
                  ? t(locale, 'guest.statusEnRoute')
                  : t(locale, 'guest.statusCalled')}
                {servingCalledMs !== null && (
                  <>
                    {' · '}
                    <QCallClock sinceMs={servingCalledMs} />
                  </>
                )}
              </span>
            </div>
            <div className="q-tk-code">
              <RollingTicketCode code={servingTicket.code} id="homeServingNum" />
            </div>
            <div className="q-tk-name">
              {servingTicket.guestName || activeQueue.name}
            </div>
          </div>
          <div className="q-tk-tear" aria-hidden="true" />
          <div className="q-tk-body">
            {servingLines.length > 0 ? (
              <>
                {servingLines.slice(0, 3).map((it, idx) => {
                  const thumbSrc = resolveOrderImageUrl(it.imagePath);
                  const tone = ORDER_TONE_CLASSES[idx % ORDER_TONE_CLASSES.length];
                  const lineLabel = it.variantLabel ? `${it.name} (${it.variantLabel})` : it.name;
                  return (
                    <div key={`${it.itemId}-${it.variantId ?? idx}`} className="q-line">
                      <span className={`q-thumb ${tone}`}>
                        {thumbSrc ? (
                          <img src={thumbSrc} alt="" />
                        ) : (
                          <QFoodArt name={resolveFoodArt(it.foodArt)} size={28} />
                        )}
                      </span>
                      <span className="q-line-name">
                        <b className="num">{it.qty}×</b> {lineLabel}
                      </span>
                      <span className="num">
                        <bdi dir="ltr">{formatMoney(it.lineTotalMinor)}</bdi>
                      </span>
                    </div>
                  );
                })}
                {servingLines.length > 3 && (
                  <div className="q-line-more num">+{servingLines.length - 3} more</div>
                )}
                <div className="q-line-total">
                  <span>{t(locale, 'order.totalLabel')}</span>
                  {(() => {
                    const txt = formatMoney(servingTotalMinor);
                    const cls = priceFontScaleClass(txt);
                    return (
                      <span className={`num q-line-total-val${cls ? ` ${cls}` : ''}`} title={txt}>
                        <bdi dir="ltr">{txt}</bdi>
                      </span>
                    );
                  })()}
                </div>
              </>
            ) : servingTotalMinor > 0 ? (
              <div className="q-line-total" style={{ marginTop: 0, marginBottom: 12, borderTop: 'none', paddingTop: 0 }}>
                <span>{t(locale, 'order.totalLabel')}</span>
                {(() => {
                  const txt = formatMoney(servingTotalMinor);
                  const cls = priceFontScaleClass(txt);
                  return (
                    <span className={`num q-line-total-val${cls ? ` ${cls}` : ''}`} title={txt}>
                      <bdi dir="ltr">{txt}</bdi>
                    </span>
                  );
                })()}
              </div>
            ) : (
              <div className="q-line-empty">{NO_ORDER_TAP_LABEL[locale]}</div>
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
            <div className="q-tk-actions">
              <SlideToComplete
                locale={locale}
                ticketCode={servingTicket.code}
                disabled={busy}
                onComplete={() => {
                  const card = document.querySelector('#screen-home [data-testid="operator-hero-card"]');
                  celebrateServed(card, servingTicket.code, SERVED_LABEL[locale]);
                  onCompleteTicket(servingTicket);
                }}
              />
              <button
                type="button"
                className="q-bell aui-ripple"
                aria-label={t(locale, 'queue.callBtn')}
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  onCallTicket(servingTicket);
                }}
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
                onClick={(e) => e.stopPropagation()}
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
              <div
                className={`noshow${servingIsLate ? ' late' : ''}`}
                data-testid="operator-noshow-row"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="noshow-lbl">
                  <QIcon name="clock" size={15} />
                  <span>{NOT_HERE_YET_LABEL[locale]}</span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    onMoveBackTicket(servingTicket);
                  }}
                >
                  <QIcon name="refresh" size={13} /> {MOVE_TO_END_LABEL[locale]}
                </button>
              </div>
            )}
          </div>
        </div>
        );
      })() : (
        <div
          className="q-tk"
          style={{ cursor: 'default' }}
          role="region"
          aria-label={t(locale, 'operator.servingLabel')}
          data-specialty={specMeta.id}
          data-testid="operator-hero-card"
        >
          <div className="q-tk-head" data-specialty-art={specMeta.bizKey}>
            <QTicketArt bizType={specMeta.bizKey} />
            <div className="q-tk-top">
              <span>
                <span>{t(locale, 'operator.servingLabel')} · {activeQueue.name}</span>
              </span>
              <span className="q-tk-pill num">{statusLabel}</span>
            </div>
            <div className="q-tk-code">
              <span className="aui-num num">—</span>
            </div>
            <div
              className="q-tk-name"
              style={{ maxWidth: '50%', whiteSpace: 'normal', lineHeight: 1.25 }}
            >
              {NO_GUEST_AT_COUNTER_LABEL[locale]}
            </div>
          </div>
          <div className="q-tk-tear" aria-hidden="true" />
          <div className="q-tk-body">
            <div className="tk-meta" style={{ paddingTop: 6 }}>
              <span>
                {t(locale, 'operator.waitingLabel')}{' '}
                <strong className="num">{waitingCount}</strong>
              </span>
              <span>·</span>
              <span>
                {NEXT_LABEL[locale]}{' '}
                <strong className="num">{firstWaiting ? firstWaiting.code : '—'}</strong>
              </span>
            </div>
            <div className="q-tk-actions">
              <button
                type="button"
                className="btn forest lg aui-ripple"
                style={{ flex: 1, height: 46, borderRadius: 999 }}
                disabled={busy || !firstWaiting}
                onClick={() => {
                  if (firstWaiting) onCallTicket(firstWaiting);
                }}
              >
                {firstWaiting ? `${t(locale, 'queue.callBtn')} ${firstWaiting.code}` : CALL_NEXT_LABEL[locale]}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Up Next Section (1:1 renderHome .q-line-list + .swipe-row.q-swipe) */}
      <div className="section-head up-head">
        <h3 className="section-title">
          {UP_NEXT_LABEL[locale]}
          {waitingList.length > 0 && (
            <span className="up-count num">{waitingList.length}</span>
          )}
        </h3>
        {subQueues.length > 0 && (
          <>
            <button
              ref={subMenuBtnRef}
              type="button"
              className="qm-btn aui-ripple"
              style={{ maxWidth: '58%' }}
              aria-haspopup="menu"
              aria-expanded={Boolean(subMenuAnchor)}
              aria-label={activeSubFilter ? activeSubFilter.name : ALL_LABEL[locale]}
              onClick={() => {
                setSubMenuAnchor((prev) => (prev ? null : subMenuBtnRef.current));
              }}
            >
              <span>{activeSubFilter ? activeSubFilter.name : ALL_LABEL[locale]}</span>
              <QIcon name="chevron_down" size={14} />
            </button>
            <QDropdownMenu
              anchorEl={subMenuAnchor}
              onClose={() => setSubMenuAnchor(null)}
              items={[
                {
                  id: 'all',
                  label: ALL_LABEL[locale],
                  checked: subFilterId === 'all',
                  onPick: () => setSubFilterId('all'),
                },
                ...subQueues.map((sq): QMenuItem => ({
                  id: sq.id,
                  label: sq.name,
                  count: activeTickets.filter((tk) => tk.subQueueId === sq.id).length,
                  checked: subFilterId === sq.id,
                  onPick: () => setSubFilterId(sq.id),
                })),
                ...(onAddSubQueue
                  ? [
                      { sep: true as const },
                      {
                        id: 'add-sub-queue',
                        label: NEW_SUB_QUEUE_LABEL[locale],
                        icon: <QIcon name="plus" size={16} />,
                        onPick: onAddSubQueue,
                      },
                    ]
                  : []),
              ]}
            />
          </>
        )}
      </div>

      {waitingList.length === 0 ? (
        <div className="card empty-mini">
          {activeSubFilter
            ? NO_GUESTS_IN_SUB_LABEL[locale](activeSubFilter.name)
            : NO_ONE_WAITING_LABEL[locale]}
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
                    removeLabel={t(locale, 'queue.removeBtn')}
                    onTap={onOpenTicketOrder ? () => onOpenTicketOrder(tk) : () => setActionTicket(tk)}
                    onHold={() => setActionTicket(tk)}
                    onSwipeCall={() => onCallTicket(tk)}
                    onSwipeRemove={onRemoveTicket ? () => onRemoveTicket(tk) : undefined}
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
                          ) : (tk.orderItems?.length ?? 0) > 0 ? (
                            <>
                              <span className="q-art" aria-hidden="true">
                                {(tk.orderItems ?? []).slice(0, 3).map((it, i) => {
                                  const thumbSrc = resolveOrderImageUrl(it.imagePath);
                                  const artTone = ORDER_TONE_CLASSES[i % ORDER_TONE_CLASSES.length];
                                  return (
                                    <i key={`${it.itemId}-${it.variantId ?? i}`} className={artTone}>
                                      {thumbSrc ? (
                                        <img src={thumbSrc} alt="" />
                                      ) : (
                                        <QFoodArt name={resolveFoodArt(it.foodArt)} size={18} />
                                      )}
                                    </i>
                                  );
                                })}
                              </span>
                              <span>
                                <bdi dir="ltr">{formatMoney(tk.orderTotalMinor)}</bdi>
                              </span>
                            </>
                          ) : tk.orderTotalMinor > 0 ? (
                            <span>
                              <bdi dir="ltr">{formatMoney(tk.orderTotalMinor)}</bdi>
                            </span>
                          ) : (
                            <span>{NO_ORDER_YET_LABEL[locale]}</span>
                          )}
                        </span>
                      </span>
                      <span
                        className={`q-time num${
                          tk.status === 'called'
                            ? ` is-called${
                                typeof tk.calledAtMs === 'number' &&
                                tk.calledAtMs > 0 &&
                                Date.now() - tk.calledAtMs >= NO_SHOW_LATE_MS
                                  ? ' late'
                                  : ''
                              }`
                            : ''
                        }`}
                      >
                        {tk.status === 'called' || tk.status === 'en_route' ? (
                          <>
                            <span className={`chip${tone ? ` ${tone}` : ''}`}>
                              {statusText}
                              {tk.status === 'called' &&
                                typeof tk.calledAtMs === 'number' &&
                                tk.calledAtMs > 0 && (
                                  <>
                                    {' '}
                                    <QCallClock sinceMs={tk.calledAtMs} />
                                  </>
                                )}
                            </span>
                            {tk.status === 'called' && (
                              <button
                                type="button"
                                className="noshow-btn"
                                disabled={busy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMoveBackTicket(tk);
                                }}
                              >
                                <QIcon name="refresh" size={13} /> {MOVE_SHORT_LABEL[locale]}
                              </button>
                            )}
                          </>
                        ) : mins !== null ? (
                          <>
                            <b>{mins}</b>
                            <small>{MINUTE_UNIT[locale]}</small>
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
      <div className="section-head">
        <h3 className="section-title">{TODAY_LABEL[locale]}</h3>
      </div>
      <div className="q-day" data-testid="operator-day-summary">
        <button type="button" className="aui-ripple" onClick={onOpenReports}>
          <b className="num">{servedCount}</b>
          <span>{SERVED_LABEL[locale]}</span>
        </button>
        <button type="button" className="aui-ripple" onClick={onOpenReports}>
          {(() => {
            const txt = formatMoney(salesTotalMinor);
            const cls = priceFontScaleClass(txt);
            return (
              <b className={`num q-day-val${cls ? ` ${cls}` : ''}`} title={txt}>
                <bdi dir="ltr">{txt}</bdi>
              </b>
            );
          })()}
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
                  const row = document.querySelector(`[data-testid="ticket-row-${tk.code}"]`);
                  celebrateServed(row, tk.code, SERVED_LABEL[locale]);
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
              {onRemoveTicket && (
                <button
                  type="button"
                  className="sheet-opt aui-ripple"
                  disabled={busy}
                  data-testid="ticket-opt-remove"
                  onClick={() => {
                    const tk = actionTicket;
                    setActionTicket(null);
                    onRemoveTicket(tk);
                  }}
                >
                  <span className="row-ico-plain danger" aria-hidden="true">
                    <QToastArt kind="delete" size={20} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title" style={{ color: 'var(--danger)' }}>
                      {t(locale, 'queue.removeBtn')}
                    </span>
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
                  onRequestBanTicket(tk);
                }}
              >
                <span className="row-ico-plain danger" aria-hidden="true">
                  <QToastArt kind="ban" size={20} />
                </span>
                <span className="row-txt">
                  <span className="row-title" style={{ color: 'var(--danger)' }}>
                    {t(locale, 'queue.banBtn')}
                  </span>
                </span>
              </button>
              {onOpenBlockedDevices && (
                <button
                  type="button"
                  className="sheet-opt aui-ripple"
                  disabled={busy}
                  data-testid="ticket-opt-blocked-devices"
                  onClick={() => {
                    const tk = actionTicket;
                    setActionTicket(null);
                    onOpenBlockedDevices(tk);
                  }}
                >
                  <span className="row-ico-plain" aria-hidden="true">
                    <QToastArt kind="ban" size={20} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'queue.bannedDevices')}</span>
                  </span>
                </button>
              )}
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
    const parsedCap = capText.trim() ? parseLocalizedInt(capText) : null;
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
            <ImeInput
              id="newQueueName"
              className="input"
              maxLength={80}
              required
              placeholder={t(locale, 'queue.namePlaceholder')}
              value={name}
              onValueChange={(next) => setName(next)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="newQueueCap">
              {t(locale, 'queue.capacityLabel')}
            </label>
            <input
              id="newQueueCap"
              type="text"
              dir="ltr"
              inputMode="numeric"
              className="input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              value={capText}
              onChange={(e) =>
                setCapText(normalizeLocalizedNumber(e.target.value, { allowDecimal: false }))
              }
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
  onBlockedDevices,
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
  onBlockedDevices?: () => void;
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
          {onBlockedDevices && (
            <button
              type="button"
              className="set-row"
              data-testid="queue-opt-blocked-devices"
              onClick={onBlockedDevices}
            >
              <span className="row-ico-plain danger" aria-hidden="true">
                <QToastArt kind="ban" size={20} />
              </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'queue.bannedDevices')}</span>
              </span>
            </button>
          )}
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
  rotatedNotice: _rotatedNotice,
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
          <RealQrCode
            payload={buildJoinQrPayload(queue.code, queue.inviteToken)}
            size={184}
            label={t(locale, 'queue.qrCode')}
          />
          <span className="tk-label">{t(locale, 'queue.joinCodeLabel')}</span>
          <div className="qr-big-code num">{queue.code}</div>
        </div>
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
    const parsedCap = capText.trim() ? parseLocalizedInt(capText) : null;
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
            <ImeInput
              id="editQueueName"
              className="input"
              maxLength={80}
              required
              value={name}
              onValueChange={(next) => setName(next)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="editQueueCap">
              {t(locale, 'queue.capacityLabel')}
            </label>
            <input
              id="editQueueCap"
              type="text"
              dir="ltr"
              inputMode="numeric"
              className="input num"
              placeholder={t(locale, 'queue.capacityPlaceholder')}
              value={capText}
              onChange={(e) =>
                setCapText(normalizeLocalizedNumber(e.target.value, { allowDecimal: false }))
              }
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

export function ConfirmBanSheet({
  locale,
  ticket,
  busy,
  onClose,
  onConfirm,
}: {
  locale: LocaleCode;
  ticket: Ticket;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const guestLabel = ticket.guestName?.trim() || t(locale, 'queue.banAnonymousGuest');
  const deviceTag = formatShortDeviceTag(ticket.guestDeviceId);

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'queue.banConfirmTitle')}
      data-testid="confirm-ban-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <h2 className="sheet-title">{t(locale, 'queue.banConfirmTitle')}</h2>
          </div>
        </div>

        <div className="ban-id-card" data-testid="ban-identity-card">
          <div className="ban-id-main">
            <span className="ban-code num">{ticket.code}</span>
            <strong className="ban-name">{guestLabel}</strong>
          </div>
          <span className="ban-tag num" dir="ltr">
            {deviceTag}
          </span>
        </div>

        <p className="dlg-text" style={{ marginBottom: 12 }}>
          {t(locale, 'queue.banConfirmBody')}
        </p>

        <div className="field" style={{ marginBottom: 14 }}>
          <ImeInput
            id="banReasonInput"
            data-testid="ban-reason-input"
            className="input"
            maxLength={120}
            placeholder={t(locale, 'queue.banReasonPlaceholder')}
            aria-label={t(locale, 'queue.banReasonPlaceholder')}
            value={reason}
            onValueChange={(next) => setReason(next)}
          />
        </div>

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
            data-testid="confirm-ban-submit"
            disabled={busy}
            onClick={() => onConfirm(reason.trim())}
          >
            {t(locale, 'queue.banBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}

function formatBanTimestamp(ms: number, locale: LocaleCode): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
}

type ExtendedQueueBanRecord = QueueBanRecord & {
  subQueueId?: string | null;
  subQueueName?: string;
};

const BLOCKED_ALL_FALLBACK: Record<LocaleCode, string> = {
  en: 'All',
  ar: 'الكل',
  fr: 'Tous',
  es: 'Todos',
  de: 'Alle',
  tr: 'Tümü',
};

const BLOCKED_MAIN_FALLBACK: Record<LocaleCode, string> = {
  en: 'Main Queue',
  ar: 'الطابور الرئيسي',
  fr: 'File principale',
  es: 'Cola principal',
  de: 'Hauptwarteschlange',
  tr: 'Ana sıra',
};

const BLOCKED_HINT_FALLBACK: Record<LocaleCode, string> = {
  en: 'Blocked devices cannot rejoin this queue or any of its sub-queues.',
  ar: 'لا يمكن للأجهزة المحظورة الانضمام مجددًا إلى هذا الطابور أو أي من طوابيره الفرعية.',
  fr: 'Les appareils bloqués ne peuvent pas rejoindre cette file ni ses sous-files.',
  es: 'Los dispositivos bloqueados no pueden volver a unirse a esta cola ni a sus subcolas.',
  de: 'Gesperrte Geräte können dieser Warteschlange oder ihren Unterwarteschlangen nicht erneut beitreten.',
  tr: 'Engellenen cihazlar bu sıraya veya alt sıralarına tekrar katılamaz.',
};

function safeBlockedText(
  locale: LocaleCode,
  key: 'queue.blockedAllScope' | 'queue.blockedMainOnly' | 'queue.blockedHint',
  fallback: Record<LocaleCode, string>,
): string {
  const translated = t(locale, key as never);
  return translated && translated !== key ? translated : fallback[locale];
}

export interface BlockedDevicesScreenProps {
  locale: LocaleCode;
  queueName: string;
  subQueues?: SubQueue[];
  initialSubQueueId?: string | null;
  bans: QueueBanRecord[];
  loading: boolean;
  error: string | null;
  truncated?: boolean;
  busyDeviceId: string | null;
  onBack?: () => void;
  onClose?: () => void;
  onUnban: (ban: QueueBanRecord) => void;
}

export function BlockedDevicesScreen({
  locale,
  queueName,
  subQueues = [],
  initialSubQueueId = null,
  bans,
  loading,
  error,
  truncated = false,
  busyDeviceId,
  onBack,
  onClose,
  onUnban,
}: BlockedDevicesScreenProps) {
  const screenRef = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<string>('all');
  const userPickedScopeRef = useRef(false);
  const autoSelectedForRef = useRef<string | null>(null);

  const extendedBans = bans as ExtendedQueueBanRecord[];

  // Build unique sub-queue filter pills from active subQueues + historical ban subQueueIds
  const subQueueOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const sq of subQueues) {
      map.set(sq.id, sq.name);
    }
    for (const b of extendedBans) {
      if (b.subQueueId && !map.has(b.subQueueId)) {
        map.set(b.subQueueId, b.subQueueName?.trim() || b.subQueueId);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [extendedBans, subQueues]);

  const showScopePills =
    subQueues.length > 0 || extendedBans.some((b) => Boolean(b.subQueueId));

  // Only pre-select initialSubQueueId once data finishes loading and at least 1 ban matches it
  useEffect(() => {
    if (loading || userPickedScopeRef.current) return;
    const key = initialSubQueueId ?? '';
    if (!initialSubQueueId || autoSelectedForRef.current === key) return;
    autoSelectedForRef.current = key;
    const hasMatchingBan = extendedBans.some((b) => b.subQueueId === initialSubQueueId);
    setScope(hasMatchingBan ? initialSubQueueId : 'all');
  }, [extendedBans, initialSubQueueId, loading]);

  const subQueueNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of subQueueOptions) {
      map.set(opt.id, opt.name);
    }
    return map;
  }, [subQueueOptions]);

  const countByScope = useMemo(() => {
    const counts = new Map<string, number>();
    let mainCount = 0;
    for (const b of extendedBans) {
      if (b.subQueueId) {
        counts.set(b.subQueueId, (counts.get(b.subQueueId) ?? 0) + 1);
      } else {
        mainCount += 1;
      }
    }
    return { mainCount, counts };
  }, [extendedBans]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return extendedBans.filter((b) => {
      if (scope === 'main' && b.subQueueId) return false;
      if (scope !== 'all' && scope !== 'main' && b.subQueueId !== scope) return false;
      if (!needle) return true;
      const resolvedSubName =
        b.subQueueName?.trim() || (b.subQueueId ? (subQueueNameById.get(b.subQueueId) ?? '') : '');
      return `${b.guestName} ${b.ticketCode} ${resolvedSubName} ${b.reason} ${b.deviceTag} ${b.guestDeviceId}`
        .toLowerCase()
        .includes(needle);
    });
  }, [extendedBans, query, scope, subQueueNameById]);

  const handleBack = () => {
    const cb = onBack ?? onClose;
    if (!cb) return;
    closeSubScreen(screenRef.current, cb);
  };

  return (
    <section
      ref={screenRef}
      className="screen ban-screen"
      id="screen-blocked-devices"
      data-testid="blocked-devices-screen"
      aria-label={t(locale, 'queue.bannedDevices')}
    >
      <header className="top-bar ban-top-bar">
        <button
          type="button"
          className="icon-btn flat aui-ripple"
          aria-label={t(locale, 'common.back')}
          data-testid="blocked-devices-back"
          onClick={handleBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <div className="ban-top-titles">
          <h2 className="ban-top-title">{t(locale, 'queue.bannedDevices')}</h2>
          <span className="ban-top-sub">{queueName}</span>
        </div>
        <span className="code-chip num" data-testid="blocked-devices-count">
          {bans.length}
        </span>
      </header>

      <div className="ban-hint-strip" role="note" data-testid="blocked-devices-hint">
        <QIcon name="info" size={16} />
        <span>{safeBlockedText(locale, 'queue.blockedHint', BLOCKED_HINT_FALLBACK)}</span>
      </div>

      <div className="search-pill" style={{ marginBottom: showScopePills ? 10 : 12 }}>
        <QIcon name="search" size={18} />
        <ImeInput
          type="search"
          data-testid="blocked-devices-search"
          autoComplete="off"
          placeholder={t(locale, 'queue.bannedSearchPlaceholder')}
          aria-label={t(locale, 'queue.bannedSearchPlaceholder')}
          value={query}
          onValueChange={(next) => setQuery(next)}
        />
      </div>

      {showScopePills && (
        <div
          className="ban-scope-pills"
          role="tablist"
          aria-label={t(locale, 'queue.bannedDevices')}
          data-testid="blocked-scope-pills"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'all'}
            className={`ban-scope-pill aui-ripple${scope === 'all' ? ' on' : ''}`}
            data-testid="blocked-scope-all"
            onClick={() => {
              userPickedScopeRef.current = true;
              setScope('all');
            }}
          >
            <span>{safeBlockedText(locale, 'queue.blockedAllScope', BLOCKED_ALL_FALLBACK)}</span>
            <span className="ban-scope-count num">{bans.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'main'}
            className={`ban-scope-pill aui-ripple${scope === 'main' ? ' on' : ''}`}
            data-testid="blocked-scope-main"
            onClick={() => {
              userPickedScopeRef.current = true;
              setScope('main');
            }}
          >
            <span>{safeBlockedText(locale, 'queue.blockedMainOnly', BLOCKED_MAIN_FALLBACK)}</span>
            <span className="ban-scope-count num">{countByScope.mainCount}</span>
          </button>
          {subQueueOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={scope === opt.id}
              className={`ban-scope-pill aui-ripple${scope === opt.id ? ' on' : ''}`}
              data-testid={`blocked-scope-${opt.id}`}
              onClick={() => {
                userPickedScopeRef.current = true;
                setScope(opt.id);
              }}
            >
              <span>{opt.name}</span>
              <span className="ban-scope-count num">{countByScope.counts.get(opt.id) ?? 0}</span>
            </button>
          ))}
        </div>
      )}

      {truncated && (
        <div className="info-banner warn" role="status" style={{ marginBottom: 10 }}>
          {t(locale, 'archive.truncatedBanner' as never) !== 'archive.truncatedBanner'
            ? t(locale, 'archive.truncatedBanner' as never)
            : `${bans.length}+`}
        </div>
      )}

      {error && (
        <div className="info-banner danger" role="alert" style={{ marginBottom: 10 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="empty-mini">...</div>
      ) : filtered.length === 0 ? (
        <div className="empty-mini" data-testid="blocked-devices-empty">
          {t(locale, 'queue.bannedEmpty')}
        </div>
      ) : (
        <div className="ban-list" data-testid="blocked-devices-list">
          {filtered.map((ban) => {
            const displayName = ban.guestName?.trim() || t(locale, 'queue.banAnonymousGuest');
            const tag = formatShortDeviceTag(ban.guestDeviceId, ban.deviceTag);
            const dateLabel = formatBanTimestamp(ban.bannedAtMs, locale);
            const subQueueLabel =
              ban.subQueueName?.trim() ||
              (ban.subQueueId ? (subQueueNameById.get(ban.subQueueId) ?? '') : '');
            const isBusy = busyDeviceId === ban.guestDeviceId;
            return (
              <div
                key={ban.guestDeviceId}
                className="ban-card"
                data-testid={`blocked-device-row-${ban.guestDeviceId}`}
              >
                <span className="ban-row-sq" aria-hidden="true">
                  <QToastArt kind="ban" size={21} />
                </span>
                <div className="ban-row-body">
                  <div className="ban-row-top">
                    <strong className="ban-name">{displayName}</strong>
                    {ban.ticketCode && <span className="ban-code num">{ban.ticketCode}</span>}
                    {subQueueLabel && (
                      <span
                        className="ban-subqueue-pill"
                        data-testid={`blocked-device-subqueue-${ban.guestDeviceId}`}
                      >
                        {subQueueLabel}
                      </span>
                    )}
                    <span className="ban-tag num" dir="ltr">
                      {tag}
                    </span>
                  </div>
                  {ban.reason?.trim() && <div className="ban-reason">{ban.reason.trim()}</div>}
                  {dateLabel && <div className="ban-meta num">{dateLabel}</div>}
                </div>
                <button
                  type="button"
                  className="btn soft sm ban-unban-btn aui-ripple"
                  data-testid={`unban-device-${ban.guestDeviceId}`}
                  disabled={isBusy}
                  onClick={() => onUnban(ban)}
                >
                  {t(locale, 'queue.unbanBtn')}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export const BlockedDevicesSheet = BlockedDevicesScreen;
