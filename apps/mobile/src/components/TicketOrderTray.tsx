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
import { useEffect, useMemo, useState } from 'react';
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

const TONE_CLASSES = ['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'] as const;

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
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(ticket?.orderItems ?? []);
    setDirty(false);
  }, [ticket?.id, ticket?.eventSeq, ticket?.orderItems]);

  const itemById = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const item of catalogItems) map.set(item.id, item);
    return map;
  }, [catalogItems]);

  const tabCategories = useMemo(
    () => [{ id: 'all', name: t(locale, 'order.allCategories') }, ...categories],
    [categories, locale],
  );

  const visibleCatalog = useMemo(
    () =>
      activeCatId === 'all'
        ? catalogItems.filter((p) => p.isAvailable)
        : catalogItems.filter((p) => p.isAvailable && p.categoryId === activeCatId),
    [activeCatId, catalogItems],
  );

  const totalMinor = useMemo(
    () => draft.reduce((sum, line) => sum + line.unitPriceMinor * line.qty, 0),
    [draft],
  );

  const totalQty = useMemo(
    () => draft.reduce((sum, line) => sum + line.qty, 0),
    [draft],
  );

  const getActiveVariant = (item: CatalogItem) => {
    if (item.variants.length === 0) return null;
    const chosenId = selectedVariants[item.id];
    return item.variants.find((v) => v.id === chosenId) ?? item.variants[0]!;
  };

  const addCatalogItem = (item: CatalogItem) => {
    const variant = getActiveVariant(item);
    const variantId = variant ? variant.id : null;
    const unitPriceMinor = toMinorUnits(variant ? variant.price : item.price);
    const targetKey = lineKey(item.id, variantId);

    setDraft((prev) => {
      const otherQty = prev
        .filter((l) => l.itemId === item.id)
        .reduce((sum, l) => sum + l.qty, 0);
      if (item.trackStock) {
        const cap = Math.max(0, Math.floor(item.stock ?? 0));
        if (otherQty >= cap) return prev;
      }
      const existingIdx = prev.findIndex((l) => lineKey(l.itemId, l.variantId) === targetKey);
      if (existingIdx >= 0) {
        const next = [...prev];
        const cur = next[existingIdx]!;
        const nextQty = Math.min(99, cur.qty + 1);
        next[existingIdx] = {
          ...cur,
          qty: nextQty,
          lineTotalMinor: cur.unitPriceMinor * nextQty,
        };
        return next;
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

  const title = ticket ? `Ticket ${ticket.code}` : t(locale, 'order.orderTrayTitle');

  return (
    <div className="screen" id="screen-ticket-order" data-testid="ticket-order-tray">
      {!embedded && (
        <div className="sub-top">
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
            <button type="button" className="btn forest q-solid-forest aui-ripple" onClick={onBack}>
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
                    style={{ width: 36, height: 36, flexBasis: 36, padding: 0, overflow: 'hidden' }}
                  >
                    <QFood name={resolveFoodArt(it.foodArt)} size={32} />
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

          {visibleCatalog.length === 0 ? (
            <div className="card empty-mini">{t(locale, 'order.noMenuItems')}</div>
          ) : (
            <div className="q-tiles aui-stagger" id="quickMenuList">
              {visibleCatalog.map((item, idx) => {
                const isOut = item.trackStock && (item.stock ?? 0) <= 0;
                const inTicketQty = draft
                  .filter((l) => l.itemId === item.id)
                  .reduce((sum, l) => sum + l.qty, 0);
                const activeVariant = getActiveVariant(item);
                const priceMinor = toMinorUnits(activeVariant ? activeVariant.price : item.price);
                return (
                  <div key={item.id} className="q-tile-wrap">
                    <button
                      type="button"
                      className={`q-tile${isOut ? ' out' : ''}${inTicketQty > 0 ? ' q-picked' : ''}`}
                      style={{ width: '100%' }}
                      aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                      disabled={isOut || busy}
                      onClick={() => addCatalogItem(item)}
                    >
                      <span className={`q-tile-art ${TONE_CLASSES[idx % TONE_CLASSES.length]}`}>
                        <QFood name={resolveFoodArt(item.foodArt)} size={42} />
                        {inTicketQty > 0 && <span className="q-qty num">{inTicketQty}</span>}
                      </span>
                      <span className="q-tile-name">{item.name}</span>
                      <span className="q-tile-sub num">
                        {isOut ? t(locale, 'order.outOfStock') : formatMoney(priceMinor, currency)}
                      </span>
                    </button>
                    {item.variants.length > 0 && (
                      <div className="q-variant-row" style={{ justifyContent: 'center' }}>
                        {item.variants.map((variant) => (
                          <button
                            key={variant.id}
                            type="button"
                            className={`q-variant-pill${activeVariant?.id === variant.id ? ' on' : ''}`}
                            onClick={() =>
                              setSelectedVariants((prev) => ({ ...prev, [item.id]: variant.id }))
                            }
                          >
                            {variant.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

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
              className="btn forest q-solid-forest q-dock-main aui-ripple"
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
