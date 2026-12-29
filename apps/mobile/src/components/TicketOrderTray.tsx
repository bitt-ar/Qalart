'use client';

import {
  t,
  type CatalogCategory,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
  type OrderItemInput,
  type Ticket,
  type TicketOrderItem,
} from '@qalart/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { closeSubScreen } from '@/lib/motion';
import { ItemPhoto } from './ItemPhoto';
import { QFoodArt as QFood, QIcon, QScene, type QalartFoodName } from './QalartArt';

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

const TONE_CLASSES = ['bg-mint', 'bg-sky', 'bg-butter', 'bg-peach', 'bg-lav'] as const;

function resolveFoodArt(foodArt: string | null | undefined): QalartFoodName {
  if (foodArt && VALID_FOOD_ARTS.has(foodArt)) {
    return foodArt as QalartFoodName;
  }
  return 'coffee_cup';
}

function formatMoney(minorUnits: number, currency: CurrencyCode): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).format(minorUnits / 100);
  } catch {
    return `${(minorUnits / 100).toFixed(2)} ${currency}`;
  }
}

function toMinorUnits(price: number): number {
  return Math.max(0, Math.round(price * 100));
}

function effectivePrice(item: CatalogItem, variant: CatalogItem['variants'][number] | null | undefined): number {
  if (variant && variant.price > 0) return variant.price;
  return item.price;
}

function itemDisplayName(item: Pick<TicketOrderItem, 'name' | 'variantLabel'>): string {
  return item.variantLabel ? `${item.name} (${item.variantLabel})` : item.name;
}

function lineKey(itemId: string, variantId: string | null): string {
  return `${itemId}::${variantId ?? ''}`;
}

/**
 * Exact 1:1 `changeDiffHtml` from qalart-app.html (L7238-7261).
 * Shows added, modified, and removed items with delta total and circular Approve/Decline buttons.
 */
export function ChangeRequestDiffCard({
  locale,
  currency,
  ticket,
  busy = false,
  onApprove,
  onDecline,
}: {
  locale: LocaleCode;
  currency: CurrencyCode;
  ticket: Ticket;
  busy?: boolean;
  onApprove: (ticket: Ticket) => void;
  onDecline: (ticket: Ticket) => void;
}) {
  const pending = ticket.pendingChange;
  if (!pending) return null;

  const curItems = ticket.orderItems ?? [];
  const nextItems = pending.items ?? [];

  const curMap = new Map<string, number>();
  const nextMap = new Map<string, number>();
  for (const it of curItems) {
    const label = itemDisplayName(it);
    curMap.set(label, (curMap.get(label) ?? 0) + it.qty);
  }
  for (const it of nextItems) {
    const label = itemDisplayName(it);
    nextMap.set(label, (nextMap.get(label) ?? 0) + it.qty);
  }

  const diffLines: Array<{ kind: 'add' | 'rem' | 'neutral'; text: string }> = [];
  for (const [label, nxt] of nextMap.entries()) {
    const prev = curMap.get(label) ?? 0;
    if (prev === 0) {
      diffLines.push({ kind: 'add', text: `+ ${nxt}× ${label}` });
    } else if (nxt !== prev) {
      diffLines.push({ kind: 'add', text: `${label}: ${prev} → ${nxt}` });
    }
  }
  for (const [label, prev] of curMap.entries()) {
    if (!nextMap.has(label)) {
      diffLines.push({ kind: 'rem', text: `− ${prev}× ${label}` });
    }
  }
  if (diffLines.length === 0) {
    diffLines.push({ kind: 'neutral', text: t(locale, 'order.updatedQuantities') });
  }

  const deltaMinor = pending.totalMinor - ticket.orderTotalMinor;
  const deltaPrefix = deltaMinor > 0 ? '+' : '';
  const leadItem =
    nextItems.find((it) => (curMap.get(itemDisplayName(it)) ?? 0) !== (nextMap.get(itemDisplayName(it)) ?? 0)) ??
    curItems[0];

  return (
    <div
      className="chg-card"
      data-testid={`change-diff-${ticket.code}`}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="q-thumb bg-butter">
        <QFood name={resolveFoodArt(leadItem?.foodArt ?? 'croissant')} size={28} />
      </span>
      <span className="chg-txt">
        <span className="chg-diff">
          {diffLines.map((line, idx) => (
            <span
              key={idx}
              className={line.kind === 'add' ? 'add' : line.kind === 'rem' ? 'rem' : undefined}
            >
              {line.text}
            </span>
          ))}
        </span>
        <small className="num">
          {t(locale, 'order.changeRequestLabel')} · {formatMoney(pending.totalMinor, currency)}
          {deltaMinor !== 0 ? ` (${deltaPrefix}${formatMoney(deltaMinor, currency)})` : ''}
        </small>
      </span>
      <button
        type="button"
        className="chg-btn"
        aria-label={t(locale, 'order.declineChange')}
        data-testid={`decline-change-${ticket.code}`}
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          onDecline(ticket);
        }}
      >
        <QIcon name="close" size={17} />
      </button>
      <button
        type="button"
        className="chg-btn yes"
        aria-label={t(locale, 'order.approveChange')}
        data-testid={`approve-change-${ticket.code}`}
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          onApprove(ticket);
        }}
      >
        <QIcon name="check" size={18} />
      </button>
    </div>
  );
}

const PRODUCT_DETAIL_LABELS: Record<
  LocaleCode,
  {
    title: string;
    inStock: (n: number) => string;
    description: string;
    noDescription: string;
    ticketQtyAria: string;
    addToTicket: string;
    inTicketCount: (n: number) => string;
  }
> = {
  en: {
    title: 'Product Details',
    inStock: (n) => `${n} in stock`,
    description: 'Description',
    noDescription: 'No description available.',
    ticketQtyAria: 'Ticket quantity',
    addToTicket: 'Add to Ticket',
    inTicketCount: (n) => `In ticket · ${n}`,
  },
  ar: {
    title: 'تفاصيل المنتج',
    inStock: (n) => `${n} متوفر`,
    description: 'الوصف',
    noDescription: 'لا يوجد وصف متاح.',
    ticketQtyAria: 'الكمية في التذكرة',
    addToTicket: 'أضف إلى التذكرة',
    inTicketCount: (n) => `في التذكرة · ${n}`,
  },
  fr: {
    title: 'Détails du produit',
    inStock: (n) => `${n} en stock`,
    description: 'Description',
    noDescription: 'Aucune description disponible.',
    ticketQtyAria: 'Quantité du ticket',
    addToTicket: 'Ajouter au ticket',
    inTicketCount: (n) => `Dans le ticket · ${n}`,
  },
  es: {
    title: 'Detalles del producto',
    inStock: (n) => `${n} en stock`,
    description: 'Descripción',
    noDescription: 'No hay descripción disponible.',
    ticketQtyAria: 'Cantidad del turno',
    addToTicket: 'Añadir al turno',
    inTicketCount: (n) => `En el turno · ${n}`,
  },
  de: {
    title: 'Produktdetails',
    inStock: (n) => `${n} auf Lager`,
    description: 'Beschreibung',
    noDescription: 'Keine Beschreibung verfügbar.',
    ticketQtyAria: 'Ticketmenge',
    addToTicket: 'Zum Ticket hinzufügen',
    inTicketCount: (n) => `Im Ticket · ${n}`,
  },
  tr: {
    title: 'Ürün Detayları',
    inStock: (n) => `${n} stokta`,
    description: 'Açıklama',
    noDescription: 'Açıklama bulunmuyor.',
    ticketQtyAria: 'Bilet adedi',
    addToTicket: 'Bilete Ekle',
    inTicketCount: (n) => `Bilette · ${n}`,
  },
};

export interface TicketOrderTrayProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  ticket: Ticket | null;
  queueName: string;
  subQueueName?: string | null;
  categories: CatalogCategory[];
  catalogItems: CatalogItem[];
  busy?: boolean;
  embedded?: boolean;
  onSaveOrder: (ticketId: string, items: OrderItemInput[]) => Promise<void>;
  onApproveChange: (ticket: Ticket) => void;
  onDeclineChange: (ticket: Ticket) => void;
  onPrintReceipt?: (ticket: Ticket) => void;
  onBack?: () => void;
}

/**
 * Operator Counter POS Order Tray (1:1 renderTicketOrder from qalart-app.html L8112+).
 * Works both full-screen on phones and inside the right pane of the `1100px` split-pane tablet view.
 */
export function TicketOrderTray({
  locale,
  currency,
  ticket,
  queueName,
  subQueueName,
  categories,
  catalogItems,
  busy = false,
  embedded = false,
  onSaveOrder,
  onApproveChange,
  onDeclineChange,
  onPrintReceipt,
  onBack,
}: TicketOrderTrayProps) {
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [draft, setDraft] = useState<TicketOrderItem[]>(ticket?.orderItems ?? []);
  const [variantSheetItem, setVariantSheetItem] = useState<CatalogItem | null>(null);
  const [dirty, setDirty] = useState(false);
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  useEffect(() => clearPressTimer, []);

  useEffect(() => {
    setDraft(ticket?.orderItems ?? []);
    setDirty(false);
  }, [ticket?.id, ticket?.eventSeq, ticket?.orderItems]);

  const itemById = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const item of catalogItems) map.set(item.id, item);
    return map;
  }, [catalogItems]);

  const availableCatalog = useMemo(
    () => catalogItems.filter((p) => p.isAvailable),
    [catalogItems],
  );
  const showCategoryTabs = categories.length > 1 || availableCatalog.length > 6;

  const tabCategories = useMemo(
    () => [{ id: 'all', name: t(locale, 'order.allCategories') }, ...categories],
    [categories, locale],
  );

  const visibleCatalog = useMemo(
    () =>
      activeCatId === 'all' || !showCategoryTabs
        ? availableCatalog
        : availableCatalog.filter((p) => p.categoryId === activeCatId),
    [activeCatId, availableCatalog, showCategoryTabs],
  );

  const totalMinor = useMemo(
    () => draft.reduce((sum, line) => sum + line.unitPriceMinor * line.qty, 0),
    [draft],
  );

  const totalQty = useMemo(
    () => draft.reduce((sum, line) => sum + line.qty, 0),
    [draft],
  );

  const adjustVariantDraft = (
    item: CatalogItem,
    variant: CatalogItem['variants'][number] | null,
    delta: number,
  ) => {
    const variantId = variant ? variant.id : null;
    const unitPriceMinor = toMinorUnits(effectivePrice(item, variant));
    const targetKey = lineKey(item.id, variantId);

    setDraft((prev) => {
      const existingIdx = prev.findIndex((l) => lineKey(l.itemId, l.variantId) === targetKey);
      if (existingIdx >= 0) {
        const cur = prev[existingIdx]!;
        let nextQty = cur.qty + delta;
        if (delta > 0 && item.trackStock) {
          const cap = Math.max(0, Math.floor(item.stock ?? 0));
          const otherQty = prev
            .filter((l, i) => i !== existingIdx && l.itemId === item.id)
            .reduce((sum, l) => sum + l.qty, 0);
          nextQty = Math.min(nextQty, Math.max(0, cap - otherQty));
        }
        if (nextQty <= 0) {
          return prev.filter((_, i) => i !== existingIdx);
        }
        const clamped = Math.min(99, nextQty);
        const next = [...prev];
        next[existingIdx] = {
          ...cur,
          qty: clamped,
          lineTotalMinor: cur.unitPriceMinor * clamped,
        };
        return next;
      }
      if (delta <= 0) return prev;
      if (item.trackStock) {
        const cap = Math.max(0, Math.floor(item.stock ?? 0));
        const otherQty = prev
          .filter((l) => l.itemId === item.id)
          .reduce((sum, l) => sum + l.qty, 0);
        if (otherQty >= cap) return prev;
      }
      return [
        ...prev,
        {
          itemId: item.id,
          variantId,
          variantLabel: variant ? variant.label : null,
          name: item.name,
          foodArt: item.foodArt,
          imagePath: item.imagePath,
          qty: 1,
          unitPriceMinor,
          lineTotalMinor: unitPriceMinor,
        },
      ];
    });
    setDirty(true);
  };

  const stepLineQty = (idx: number, delta: number) => {
    setDraft((prev) => {
      const target = prev[idx];
      if (!target) return prev;
      const catalogItem = itemById.get(target.itemId);
      let nextQty = target.qty + delta;
      if (delta > 0 && catalogItem?.trackStock) {
        const cap = Math.max(0, Math.floor(catalogItem.stock ?? 0));
        const otherQty = prev
          .filter((l, i) => i !== idx && l.itemId === target.itemId)
          .reduce((sum, l) => sum + l.qty, 0);
        nextQty = Math.min(nextQty, Math.max(0, cap - otherQty));
      }
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      const next = [...prev];
      next[idx] = {
        ...target,
        qty: Math.min(99, nextQty),
        lineTotalMinor: target.unitPriceMinor * Math.min(99, nextQty),
      };
      return next;
    });
    setDirty(true);
  };

  const handleSave = async () => {
    if (!ticket) return;
    const payload: OrderItemInput[] = draft.map((l) => ({
      itemId: l.itemId,
      variantId: l.variantId,
      qty: l.qty,
    }));
    await onSaveOrder(ticket.id, payload);
    setDirty(false);
  };

  const screenRef = useRef<HTMLDivElement | null>(null);
  const title = ticket ? `Ticket ${ticket.code}` : t(locale, 'order.orderTrayTitle');

  return (
    <div ref={screenRef} className="screen" id="screen-ticket-order" data-testid="ticket-order-tray">
      {!embedded && (
        <div className="sub-top">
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
          <h2 className="sub-title">{title}</h2>
          <div className="sub-act">
            <span className="sub-spacer" />
          </div>
        </div>
      )}

      {!ticket ? (
        <div className="empty-state aui-stagger" style={{ marginTop: 12 }}>
          <div className="empty-art">
            <QScene name="empty_queues" />
          </div>
          <div className="empty-title">{t(locale, 'order.noTicketSelected')}</div>
          <div className="empty-text">{t(locale, 'order.noTicketSelectedHint')}</div>
          {!embedded && onBack && (
            <button
              type="button"
              className="btn forest aui-ripple"
              onClick={() => closeSubScreen(screenRef.current, onBack)}
            >
              {t(locale, 'order.backToCounters')}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="card q-guest">
            <div className="q-guest-main">
              <div className="q-guest-name">
                {ticket.guestName || ticket.code}
                {subQueueName && <span className="subq-tag light">{subQueueName}</span>}
              </div>
              <div className="row-sub num">
                {queueName} · {ticket.code}
              </div>
            </div>
            <span
              className={`chip${
                ticket.status === 'called' || ticket.status === 'en_route'
                  ? ' mint'
                  : ticket.status === 'waiting'
                    ? ' butter'
                    : ''
              }`}
            >
              {ticket.status === 'en_route'
                ? t(locale, 'guest.statusEnRoute')
                : ticket.status === 'called'
                  ? t(locale, 'guest.statusCalled')
                  : t(locale, 'guest.statusWaiting')}
            </span>
          </div>

          <ChangeRequestDiffCard
            locale={locale}
            currency={currency}
            ticket={ticket}
            busy={busy}
            onApprove={onApproveChange}
            onDecline={onDeclineChange}
          />

          <div className="section-head">
            <h3 className="section-title">{t(locale, 'order.orderTrayTitle')}</h3>
            <span className="count-pill num">{totalQty}</span>
          </div>

          <div className="card-group aui-stagger">
            {draft.length === 0 ? (
              <div className="empty-mini">{t(locale, 'order.emptyTrayHint')}</div>
            ) : (
              draft.map((it, idx) => (
                <div
                  key={lineKey(it.itemId, it.variantId)}
                  className="row-card"
                  style={{ gap: 8, padding: '9px 11px' }}
                >
                  <span
                    className={`row-sq ${TONE_CLASSES[idx % TONE_CLASSES.length]}`}
                    style={{ position: 'relative', width: 36, height: 36, flexBasis: 36, padding: 0, overflow: 'hidden' }}
                  >
                    <ItemPhoto imagePath={it.imagePath}>
                      <QFood name={resolveFoodArt(it.foodArt)} size={32} />
                    </ItemPhoto>
                  </span>
                  <span className="row-txt">
                    <span className="row-title" style={{ fontSize: 13.5 }}>
                      {itemDisplayName(it)}
                    </span>
                    <span className="row-sub">
                      <span className="num">{formatMoney(it.unitPriceMinor, currency)}</span>{' '}
                      {t(locale, 'order.each')}
                    </span>
                  </span>
                  <span className="qty-stepper">
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={t(locale, 'order.decreaseQtyAria')}
                      disabled={busy}
                      onClick={() => stepLineQty(idx, -1)}
                    >
                      −
                    </button>
                    <span className="qty-val num">{it.qty}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label={t(locale, 'order.increaseQtyAria')}
                      disabled={busy}
                      onClick={() => stepLineQty(idx, 1)}
                    >
                      +
                    </button>
                  </span>
                  <span
                    className="num"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 800,
                      fontSize: 13.5,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatMoney(it.unitPriceMinor * it.qty, currency)}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="section-head">
            <h3 className="section-title">{t(locale, 'order.menuSectionTitle')}</h3>
          </div>

          {showCategoryTabs && (
            <div className="aui-tabs" id="ticketMenuTabs" style={{ marginBottom: 12 }}>
              {tabCategories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`aui-tab${c.id === activeCatId ? ' active' : ''}`}
                  onClick={() => setActiveCatId(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}

          {visibleCatalog.length === 0 ? (
            <div className="card empty-mini">{t(locale, 'order.noMenuItems')}</div>
          ) : (
            <div className="q-tiles aui-stagger" id="quickMenuList">
              {visibleCatalog.map((item, idx) => {
                const isOut = item.trackStock && (item.stock ?? 0) <= 0;
                const inTicketQty = draft
                  .filter((l) => l.itemId === item.id)
                  .reduce((sum, l) => sum + l.qty, 0);
                const minPrice =
                  item.variants.length > 0
                    ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
                    : item.price;
                const priceMinor = toMinorUnits(minPrice);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`q-tile${isOut ? ' out' : ''}${inTicketQty > 0 ? ' q-picked' : ''}`}
                    aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                    disabled={isOut || busy}
                    onPointerDown={() => {
                      longPressedRef.current = false;
                      clearPressTimer();
                      pressTimerRef.current = setTimeout(() => {
                        longPressedRef.current = true;
                        setVariantSheetItem(item);
                      }, 480);
                    }}
                    onPointerUp={clearPressTimer}
                    onPointerCancel={clearPressTimer}
                    onPointerLeave={clearPressTimer}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      clearPressTimer();
                      setVariantSheetItem(item);
                    }}
                    onClick={() => {
                      if (longPressedRef.current) {
                        longPressedRef.current = false;
                        return;
                      }
                      if (item.variants.length > 0) {
                        setVariantSheetItem(item);
                      } else {
                        adjustVariantDraft(item, null, 1);
                      }
                    }}
                  >
                    <span className={`q-tile-art ${TONE_CLASSES[idx % TONE_CLASSES.length]}`}>
                      <ItemPhoto imagePath={item.imagePath}>
                        <QFood name={resolveFoodArt(item.foodArt)} size={42} />
                      </ItemPhoto>
                      {inTicketQty > 0 && <span className="q-qty num">{inTicketQty}</span>}
                    </span>
                    <span className="q-tile-name">{item.name}</span>
                    <span className="q-tile-sub num">
                      {isOut ? t(locale, 'order.outOfStock') : formatMoney(priceMinor, currency)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {variantSheetItem && (() => {
            const item = variantSheetItem;
            const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
            const isOut = item.trackStock && stock !== null && stock <= 0;
            const isLow = item.trackStock && stock !== null && stock > 0 && stock <= 3;
            const itemIdx = visibleCatalog.findIndex((x) => x.id === item.id);
            const toneClass = TONE_CLASSES[Math.max(0, itemIdx) % TONE_CLASSES.length];
            const categoryName = categories.find((c) => c.id === item.categoryId)?.name ?? null;
            const totalInDraft = draft
              .filter((l) => l.itemId === item.id)
              .reduce((sum, l) => sum + l.qty, 0);
            const itemDraftTotalMinor = draft
              .filter((l) => l.itemId === item.id)
              .reduce((sum, l) => sum + l.unitPriceMinor * l.qty, 0);
            const pdLabels = PRODUCT_DETAIL_LABELS[locale];
            const footerLabel = totalInDraft > 0 ? pdLabels.inTicketCount(totalInDraft) : t(locale, 'catalog.priceLabel');
            const footerVal = totalInDraft > 0 ? itemDraftTotalMinor : toMinorUnits(item.price);

            return (
              <div
                className="q-scrim open"
                role="dialog"
                aria-modal="true"
                aria-label={pdLabels.title}
                data-testid="tray-variant-sheet"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setVariantSheetItem(null);
                }}
              >
                <div className="q-sheet open" onClick={(e) => e.stopPropagation()}>
                  <div className="sheet-grip" />
                  <div className="sheet-head">
                    <h3 className="sheet-title">{pdLabels.title}</h3>
                  </div>

                  <div className="pd-head">
                    <div className={`pd-illu ${toneClass}`}>
                      <ItemPhoto imagePath={item.imagePath}>
                        <QFood name={resolveFoodArt(item.foodArt)} size={56} />
                      </ItemPhoto>
                    </div>
                    <div className="pd-meta">
                      <div className="pd-name">{item.name}</div>
                      <div className="pd-priceline">
                        <span className="pd-price num">
                          {formatMoney(toMinorUnits(item.price), currency)}
                        </span>
                        {!item.trackStock ? (
                          <span className="stock-pill unlim">∞ {t(locale, 'catalog.unlimitedBadge')}</span>
                        ) : isOut ? (
                          <span className="stock-pill out">{t(locale, 'order.outOfStock')}</span>
                        ) : isLow ? (
                          <span className="stock-pill low num">
                            {t(locale, 'order.lowStock')} · {stock}
                          </span>
                        ) : (
                          <span className="stock-pill num">{pdLabels.inStock(stock ?? 0)}</span>
                        )}
                      </div>
                      {categoryName && (
                        <div className="pd-catrow">
                          <span className="chip">{categoryName}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pd-desc-wrap">
                    <div className="pd-sec-lbl">{pdLabels.description}</div>
                    <div className="pd-desc" id="pdDesc">
                      {item.description?.trim() || pdLabels.noDescription}
                    </div>
                  </div>

                  {item.variants.length > 0 && (
                    <div className="pd-desc-wrap">
                      <div className="pd-sec-lbl">{t(locale, 'catalog.variantsLabel')}</div>
                      <div className="card-group" style={{ marginBottom: 4 }}>
                        {item.variants.map((variant) => {
                          const vQty =
                            draft.find((l) => lineKey(l.itemId, l.variantId) === lineKey(item.id, variant.id))
                              ?.qty ?? 0;
                          const vPrice = effectivePrice(item, variant);
                          const maxCap =
                            stock !== null ? stock - (totalInDraft - vQty) : Number.POSITIVE_INFINITY;
                          return (
                            <div
                              key={variant.id}
                              className="row-card"
                              style={{ gap: 10, padding: '10px 12px' }}
                            >
                              <span className="row-txt">
                                <span className="row-title">{variant.label}</span>
                                <span className="row-sub num">
                                  {formatMoney(toMinorUnits(vPrice), currency)}
                                </span>
                              </span>
                              <span className="qty-stepper" role="group" aria-label={variant.label}>
                                <button
                                  type="button"
                                  className="qty-btn aui-ripple"
                                  aria-label={`${t(locale, 'order.removeOneAria')} ${variant.label}`}
                                  disabled={busy || vQty <= 0}
                                  onClick={() => adjustVariantDraft(item, variant, -1)}
                                >
                                  <QIcon name="minus" size={14} />
                                </button>
                                <span className="qty-val num">{vQty}</span>
                                <button
                                  type="button"
                                  className="qty-btn aui-ripple"
                                  aria-label={`${t(locale, 'order.addOneAria')} ${variant.label}`}
                                  disabled={busy || isOut || vQty >= maxCap}
                                  onClick={() => adjustVariantDraft(item, variant, 1)}
                                >
                                  <QIcon name="plus" size={14} />
                                </button>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pd-foot" id="pdFoot">
                    <div className="pd-foot-sum">
                      <span className="pd-foot-k">{footerLabel}</span>
                      <span className="pd-foot-v num">{formatMoney(footerVal, currency)}</span>
                    </div>
                    <div className="pd-foot-actions">
                      {item.variants.length > 0 ? (
                        <button
                          type="button"
                          className="btn forest aui-ripple"
                          onClick={() => setVariantSheetItem(null)}
                        >
                          {t(locale, 'common.done')}
                        </button>
                      ) : totalInDraft > 0 ? (
                        <span className="qty-stepper" role="group" aria-label={pdLabels.ticketQtyAria}>
                          <button
                            type="button"
                            className="qty-btn aui-ripple"
                            aria-label={`${t(locale, 'order.removeOneAria')} ${item.name}`}
                            disabled={busy}
                            onClick={() => adjustVariantDraft(item, null, -1)}
                          >
                            <QIcon name="minus" size={14} />
                          </button>
                          <span className="qty-val num">{totalInDraft}</span>
                          <button
                            type="button"
                            className="qty-btn aui-ripple"
                            aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                            disabled={busy || isOut || (stock !== null && totalInDraft >= stock)}
                            onClick={() => adjustVariantDraft(item, null, 1)}
                          >
                            <QIcon name="plus" size={14} />
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn forest aui-ripple"
                          disabled={busy || isOut}
                          onClick={() => adjustVariantDraft(item, null, 1)}
                        >
                          <QIcon name="plus" size={17} />
                          <span>{pdLabels.addToTicket}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="op-tray-dock q-dock">
            <button
              type="button"
              className="q-dock-x"
              aria-label={t(locale, 'order.clearTray')}
              disabled={busy || draft.length === 0}
              onClick={() => {
                setDraft([]);
                setDirty(true);
              }}
            >
              <QIcon name="trash" size={18} />
            </button>
            {onPrintReceipt && (
              <button
                type="button"
                className="q-dock-x"
                aria-label={t(locale, 'printer.printReceipt')}
                data-testid="tray-print-receipt-btn"
                disabled={busy}
                onClick={() => onPrintReceipt(ticket)}
              >
                <QIcon name="printer" size={18} />
              </button>
            )}
            <span className="q-dock-sum">
              <small>{t(locale, 'order.totalLabel')}</small>
              <strong className="aui-num num" id="trayTotal">
                {formatMoney(totalMinor, currency)}
              </strong>
            </span>
            <button
              type="button"
              className="btn forest q-dock-main aui-ripple"
              data-testid="pos-save-order-btn"
              disabled={busy || !dirty}
              onClick={() => void handleSave()}
            >
              <QIcon name="check" size={16} />
              <span>{t(locale, 'order.saveOrder')}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
