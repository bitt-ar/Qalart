'use client';

import {
  t,
  type CurrencyCode,
  type LocaleCode,
  type OrderItemInput,
  type PublicCatalogCategory,
  type PublicCatalogItem,
  type TicketOrderItem,
} from '@qalart/shared';
import { useMemo, useState } from 'react';
import { QFoodArt as QFood, QIcon, type QalartFoodName } from './QalartArt';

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

function lineKey(itemId: string, variantId: string | null): string {
  return `${itemId}::${variantId ?? ''}`;
}

export interface GuestMenuViewProps {
  mode: 'join' | 'change_request';
  locale: LocaleCode;
  currency: CurrencyCode;
  queueName: string;
  subQueueName?: string | null;
  categories: PublicCatalogCategory[];
  items: PublicCatalogItem[];
  initialOrderItems?: TicketOrderItem[];
  allowJoinWithoutOrdering?: boolean;
  busy?: boolean;
  error?: string | null;
  onEditSubQueue?: () => void;
  onConfirm: (orderItems: OrderItemInput[]) => void;
  onJoinWithoutOrdering?: () => void;
  onBack: () => void;
}

/**
 * Guest Catalog Menu (1:1 renderGuestMenu from qalart-app.html).
 * Zero ghost tickets created while browsing; supports Item Variants, tracked-stock clamping,
 * editable Sub-Queue header badge, and quiet "Join queue without ordering" link.
 */
export function GuestMenuView({
  mode,
  locale,
  currency,
  queueName,
  subQueueName,
  categories,
  items,
  initialOrderItems = [],
  allowJoinWithoutOrdering = true,
  busy = false,
  error = null,
  onEditSubQueue,
  onConfirm,
  onJoinWithoutOrdering,
  onBack,
}: GuestMenuViewProps) {
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const item of items) {
      if (item.variants.length > 0) {
        map[item.id] = item.variants[0]!.id;
      }
    }
    return map;
  });

  const [cart, setCart] = useState<Record<string, OrderItemInput>>(() => {
    const initial: Record<string, OrderItemInput> = {};
    for (const it of initialOrderItems) {
      const k = lineKey(it.itemId, it.variantId);
      initial[k] = {
        itemId: it.itemId,
        variantId: it.variantId ?? null,
        qty: it.qty,
      };
    }
    return initial;
  });

  const itemById = useMemo(() => {
    const map = new Map<string, PublicCatalogItem>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const tabCategories = useMemo(
    () => [{ id: 'all', name: t(locale, 'order.allCategories') }, ...categories],
    [categories, locale],
  );

  const visibleItems = useMemo(
    () =>
      activeCatId === 'all'
        ? items
        : items.filter((item) => item.categoryId === activeCatId),
    [activeCatId, items],
  );

  const totalQtyForItem = (itemId: string): number => {
    let total = 0;
    for (const line of Object.values(cart)) {
      if (line.itemId === itemId) total += line.qty;
    }
    return total;
  };

  const getActiveVariant = (item: PublicCatalogItem) => {
    if (item.variants.length === 0) return null;
    const chosenId = selectedVariants[item.id];
    return item.variants.find((v) => v.id === chosenId) ?? item.variants[0]!;
  };

  const adjustCart = (item: PublicCatalogItem, delta: number) => {
    const chosenVariant = getActiveVariant(item);
    const variantId = chosenVariant ? chosenVariant.id : null;
    const key = lineKey(item.id, variantId);

    setCart((prev) => {
      const next = { ...prev };
      const current = next[key]?.qty ?? 0;
      const otherVariantsQty = Object.values(prev)
        .filter((line) => line.itemId === item.id && line.variantId !== variantId)
        .reduce((sum, line) => sum + line.qty, 0);

      let nextQty = current + delta;
      if (item.trackStock) {
        const stockCap = Math.max(0, Math.floor(item.stock ?? 0));
        const maxForLine = Math.max(0, stockCap - otherVariantsQty);
        nextQty = Math.min(nextQty, maxForLine);
      }
      if (nextQty <= 0) {
        delete next[key];
      } else {
        next[key] = {
          itemId: item.id,
          variantId,
          qty: Math.min(99, nextQty),
        };
      }
      return next;
    });
  };

  const summary = useMemo(() => {
    let count = 0;
    let totalMinor = 0;
    for (const line of Object.values(cart)) {
      const item = itemById.get(line.itemId);
      if (!item) continue;
      const variant = line.variantId
        ? item.variants.find((v) => v.id === line.variantId)
        : null;
      const unitMinor = toMinorUnits(variant ? variant.price : item.price);
      count += line.qty;
      totalMinor += unitMinor * line.qty;
    }
    return { count, totalMinor };
  }, [cart, itemById]);

  const title =
    mode === 'join'
      ? subQueueName
        ? `${queueName} · ${subQueueName}`
        : queueName
      : t(locale, 'order.requestChange');

  const handleConfirm = () => {
    const orderItems = Object.values(cart).filter((line) => line.qty > 0);
    if (orderItems.length === 0) return;
    onConfirm(orderItems);
  };

  return (
    <div className="guest-sub" id="screen-guest-menu" data-testid="guest-menu-view">
      <div className="sub-top">
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={onBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <div className="sub-title">{title}</div>
        <div className="sub-act">
          <span className="sub-spacer" />
        </div>
      </div>

      <div className="screen">
        {mode === 'join' && subQueueName && (
          <div>
            <button
              type="button"
              className="guest-menu-subq-badge"
              data-testid="guest-menu-subqueue-badge"
              onClick={onEditSubQueue}
            >
              <QIcon name="users" size={13} />
              <span>{subQueueName}</span>
              {onEditSubQueue && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{t(locale, 'order.changeSubQueue')}</span>
                </>
              )}
            </button>
          </div>
        )}

        <div className="info-banner" style={{ marginBottom: 10 }}>
          <QIcon name="info" size={16} />
          <span>
            {mode === 'join'
              ? t(locale, 'order.menuHintJoin')
              : t(locale, 'order.menuHintChange')}
          </span>
        </div>

        {error && (
          <div className="info-banner danger" role="alert">
            {error}
          </div>
        )}

        <div className="aui-tabs guest-menu-tabs" id="guestMenuTabs" role="tablist">
          {tabCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`aui-tab${cat.id === activeCatId ? ' active' : ''}`}
              role="tab"
              aria-selected={cat.id === activeCatId}
              onClick={() => setActiveCatId(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="grid-2 guest-menu-grid aui-stagger">
          {visibleItems.length === 0 ? (
            <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
              <div className="empty-title">{t(locale, 'order.noItemsHere')}</div>
            </div>
          ) : (
            visibleItems.map((item) => {
              const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
              const isOut = item.trackStock && stock !== null && stock <= 0;
              const isLow = item.trackStock && stock !== null && stock > 0 && stock <= 3;
              const activeVariant = getActiveVariant(item);
              const displayPrice = activeVariant ? activeVariant.price : item.price;
              const itemQty = totalQtyForItem(item.id);
              const selectedLineQty =
                cart[lineKey(item.id, activeVariant ? activeVariant.id : null)]?.qty ?? 0;

              return (
                <article
                  key={item.id}
                  className={`p-card${isOut ? ' out' : ''}${itemQty > 0 ? ' q-picked' : ''}`}
                  data-testid={`menu-item-${item.id}`}
                >
                  <div
                    className="p-illu"
                    role="button"
                    tabIndex={isOut ? -1 : 0}
                    aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                    onClick={() => {
                      if (!isOut && !busy) adjustCart(item, 1);
                    }}
                    onKeyDown={(e) => {
                      if (!isOut && !busy && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        adjustCart(item, 1);
                      }
                    }}
                  >
                    {isOut ? (
                      <span className="stock-pill out">{t(locale, 'order.outOfStock')}</span>
                    ) : isLow ? (
                      <span className="stock-pill low num">
                        {t(locale, 'order.lowStock')} · {stock}
                      </span>
                    ) : null}
                    {itemQty > 0 && <span className="q-qty num">{itemQty}</span>}
                    <QFood name={resolveFoodArt(item.foodArt)} size={68} />
                  </div>

                  <div className="p-name">{item.name}</div>

                  {item.variants.length > 0 && (
                    <div className="q-variant-row" role="group" aria-label={t(locale, 'order.pickVariant')}>
                      {item.variants.map((variant) => {
                        const active = activeVariant?.id === variant.id;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            className={`q-variant-pill${active ? ' on' : ''}`}
                            data-testid={`variant-pill-${item.id}-${variant.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedVariants((prev) => ({ ...prev, [item.id]: variant.id }));
                            }}
                          >
                            {variant.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="p-foot">
                    <span className="p-price num">
                      {formatMoney(toMinorUnits(displayPrice), currency)}
                    </span>
                    {selectedLineQty > 0 && (
                      <button
                        type="button"
                        className="q-minus"
                        aria-label={`${t(locale, 'order.removeOneAria')} ${item.name}`}
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          adjustCart(item, -1);
                        }}
                      >
                        <QIcon name="minus" size={14} />
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {mode === 'join' && allowJoinWithoutOrdering && onJoinWithoutOrdering && (
          <div className="guest-menu-quiet-wrap">
            <button
              type="button"
              className="qs-link muted"
              data-testid="join-without-ordering-link"
              disabled={busy}
              onClick={onJoinWithoutOrdering}
            >
              {t(locale, 'order.joinWithoutOrdering')}
            </button>
          </div>
        )}

        {summary.count > 0 && (
          <div className="guest-cart-dock q-dock" data-testid="guest-cart-dock">
            <button
              type="button"
              className="q-dock-x"
              aria-label={t(locale, 'order.clearTray')}
              disabled={busy}
              onClick={() => setCart({})}
            >
              <QIcon name="close" size={18} />
            </button>
            <span className="q-dock-sum">
              <small>
                {mode === 'join'
                  ? t(locale, 'order.confirmOrderLabel')
                  : t(locale, 'order.newTotalLabel')}
              </small>
              <strong className="num" id="guestCartSummary">
                {summary.count} · {formatMoney(summary.totalMinor, currency)}
              </strong>
            </span>
            <button
              type="button"
              className="btn forest q-solid-forest q-dock-main aui-ripple"
              data-testid="guest-menu-confirm-btn"
              disabled={busy}
              onClick={handleConfirm}
            >
              {mode === 'join'
                ? t(locale, 'order.confirmAndJoin')
                : t(locale, 'order.sendRequest')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
