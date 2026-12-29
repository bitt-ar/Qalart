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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { closeSubScreen } from '@/lib/motion';
import { resolveSafeImageUrl } from '@/lib/images';
import { formatCatalogMoney, priceFontScaleClass } from '@/lib/input-utils';
import { ItemPhoto } from './ItemPhoto';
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

function formatMoney(minorUnits: number, currency: CurrencyCode, locale: LocaleCode): string {
  return formatCatalogMoney(minorUnits / 100, currency, locale);
}

function toMinorUnits(price: number): number {
  return Math.max(0, Math.round(price * 100));
}

function effectivePrice(item: PublicCatalogItem, variant: PublicCatalogItem['variants'][number] | null | undefined): number {
  if (variant && variant.price > 0) return variant.price;
  return item.price;
}

function lineKey(itemId: string, variantId: string | null): string {
  return `${itemId}::${variantId ?? ''}`;
}

function cartSignature(entries: Array<{ itemId: string; variantId?: string | null; qty: number }>): string {
  return entries
    .filter((e) => e.qty > 0)
    .map((e) => `${lineKey(e.itemId, e.variantId ?? null)}=${e.qty}`)
    .sort()
    .join('|');
}

const PRODUCT_DETAIL_LABELS: Record<
  LocaleCode,
  {
    title: string;
    inStock: (n: number) => string;
    description: string;
    noDescription: string;
    trayQtyAria: string;
    addToTray: string;
    inTrayCount: (n: number) => string;
  }
> = {
  en: {
    title: 'Product Details',
    inStock: (n) => `${n} in stock`,
    description: 'Description',
    noDescription: 'No description available.',
    trayQtyAria: 'Tray quantity',
    addToTray: 'Add to Tray',
    inTrayCount: (n) => `In tray · ${n}`,
  },
  ar: {
    title: 'تفاصيل المنتج',
    inStock: (n) => `${n} متوفر`,
    description: 'الوصف',
    noDescription: 'لا يوجد وصف متاح.',
    trayQtyAria: 'الكمية في السلة',
    addToTray: 'أضف إلى السلة',
    inTrayCount: (n) => `في السلة · ${n}`,
  },
  fr: {
    title: 'Détails du produit',
    inStock: (n) => `${n} en stock`,
    description: 'Description',
    noDescription: 'Aucune description disponible.',
    trayQtyAria: 'Quantité du panier',
    addToTray: 'Ajouter au panier',
    inTrayCount: (n) => `Dans le panier · ${n}`,
  },
  es: {
    title: 'Detalles del producto',
    inStock: (n) => `${n} en stock`,
    description: 'Descripción',
    noDescription: 'No hay descripción disponible.',
    trayQtyAria: 'Cantidad en la bandeja',
    addToTray: 'Añadir a la bandeja',
    inTrayCount: (n) => `En la bandeja · ${n}`,
  },
  de: {
    title: 'Produktdetails',
    inStock: (n) => `${n} auf Lager`,
    description: 'Beschreibung',
    noDescription: 'Keine Beschreibung verfügbar.',
    trayQtyAria: 'Menge im Tablett',
    addToTray: 'In den Warenkorb',
    inTrayCount: (n) => `Im Tablett · ${n}`,
  },
  tr: {
    title: 'Ürün Detayları',
    inStock: (n) => `${n} stokta`,
    description: 'Açıklama',
    noDescription: 'Açıklama bulunmuyor.',
    trayQtyAria: 'Tepsi adedi',
    addToTray: 'Tepsiye Ekle',
    inTrayCount: (n) => `Tepside · ${n}`,
  },
};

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
  const [variantSheetItem, setVariantSheetItem] = useState<PublicCatalogItem | null>(null);
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressedRef = useRef(false);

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

  const initialCartSig = useMemo(
    () =>
      cartSignature(
        initialOrderItems.map((it) => ({
          itemId: it.itemId,
          variantId: it.variantId ?? null,
          qty: it.qty,
        })),
      ),
    [initialOrderItems],
  );

  const itemById = useMemo(() => {
    const map = new Map<string, PublicCatalogItem>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const showCategoryTabs = categories.length > 1 || items.length > 6;

  const tabCategories = useMemo(
    () => [{ id: 'all', name: t(locale, 'order.allCategories') }, ...categories],
    [categories, locale],
  );

  const visibleItems = useMemo(
    () =>
      activeCatId === 'all' || !showCategoryTabs
        ? items
        : items.filter((item) => item.categoryId === activeCatId),
    [activeCatId, items, showCategoryTabs],
  );

  const totalQtyForItem = (itemId: string): number => {
    let total = 0;
    for (const line of Object.values(cart)) {
      if (line.itemId === itemId) total += line.qty;
    }
    return total;
  };

  const adjustVariantCart = (item: PublicCatalogItem, variantId: string | null, delta: number) => {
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

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  useEffect(() => clearPressTimer, []);

  const summary = useMemo(() => {
    let count = 0;
    let totalMinor = 0;
    for (const line of Object.values(cart)) {
      const item = itemById.get(line.itemId);
      if (!item) continue;
      const variant = line.variantId
        ? item.variants.find((v) => v.id === line.variantId)
        : null;
      const unitMinor = toMinorUnits(effectivePrice(item, variant));
      count += line.qty;
      totalMinor += unitMinor * line.qty;
    }
    return { count, totalMinor };
  }, [cart, itemById]);

  const currentCartSig = useMemo(() => cartSignature(Object.values(cart)), [cart]);
  const hasCartChanged =
    mode === 'join' ? summary.count > 0 : currentCartSig !== initialCartSig;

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

  const screenRef = useRef<HTMLDivElement | null>(null);
  const handleBack = useCallback(() => {
    closeSubScreen(screenRef.current, onBack);
  }, [onBack]);

  return (
    <div ref={screenRef} className="guest-sub" id="screen-guest-menu" data-testid="guest-menu-view">
      <div className="sub-top">
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={handleBack}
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

        {hasCartChanged && (
          <div className="info-banner" style={{ marginBottom: 10 }}>
            <QIcon name="info" size={16} />
            <span>
              {mode === 'join'
                ? t(locale, 'order.menuHintJoin')
                : t(locale, 'order.menuHintChange')}
            </span>
          </div>
        )}

        {error && (
          <div className="info-banner danger" role="alert">
            {error}
          </div>
        )}

        {showCategoryTabs && (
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
        )}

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
              const hasVariants = item.variants.length > 0;
              const itemQty = totalQtyForItem(item.id);
              const minDisplayPrice = hasVariants
                ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
                : item.price;

              const handleCardTap = () => {
                if (isOut || busy) return;
                if (hasVariants) {
                  setVariantSheetItem(item);
                } else {
                  adjustVariantCart(item, null, 1);
                }
              };

              const handleCardMinus = () => {
                if (busy) return;
                if (hasVariants) {
                  const chosen = Object.values(cart).find(
                    (l) => l.itemId === item.id && l.qty > 0,
                  );
                  if (chosen) adjustVariantCart(item, chosen.variantId ?? null, -1);
                } else {
                  adjustVariantCart(item, null, -1);
                }
              };

              return (
                <article
                  key={item.id}
                  className={`p-card${isOut ? ' out' : ''}${itemQty > 0 ? ' q-picked' : ''}`}
                  data-testid={`menu-item-${item.id}`}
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
                >
                  <div
                    className={`p-illu${resolveSafeImageUrl(item.imagePath) ? ' has-photo' : ''}`}
                    role="button"
                    tabIndex={isOut ? -1 : 0}
                    aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                    onClick={() => {
                      if (longPressedRef.current) {
                        longPressedRef.current = false;
                        return;
                      }
                      handleCardTap();
                    }}
                    onKeyDown={(e) => {
                      if (!isOut && !busy && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        handleCardTap();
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
                    <ItemPhoto imagePath={item.imagePath}>
                      <QFood name={resolveFoodArt(item.foodArt)} size={68} />
                    </ItemPhoto>
                  </div>

                  <div className="p-name">{item.name}</div>

                  <div className="p-foot">
                    {(() => {
                      const formattedPrice = formatMoney(toMinorUnits(minDisplayPrice), currency, locale);
                      const sizeCls = priceFontScaleClass(formattedPrice);
                      return (
                        <span
                          className={`p-price num${sizeCls ? ` ${sizeCls}` : ''}`}
                          dir="ltr"
                          title={formattedPrice}
                        >
                          {formattedPrice}
                        </span>
                      );
                    })()}
                    {itemQty > 0 && (
                      <button
                        type="button"
                        className="q-minus"
                        aria-label={`${t(locale, 'order.removeOneAria')} ${item.name}`}
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCardMinus();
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

        {variantSheetItem && (() => {
          const item = variantSheetItem;
          const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
          const isOut = item.trackStock && stock !== null && stock <= 0;
          const isLow = item.trackStock && stock !== null && stock > 0 && stock <= 3;
          const itemIdx = items.findIndex((x) => x.id === item.id);
          const TONES = ['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'] as const;
          const toneClass = TONES[Math.max(0, itemIdx) % TONES.length];
          const categoryName = categories.find((c) => c.id === item.categoryId)?.name ?? null;
          const totalInCart = totalQtyForItem(item.id);
          const itemCartTotalMinor = Object.values(cart)
            .filter((l) => l.itemId === item.id)
            .reduce((sum, l) => {
              const v = l.variantId ? item.variants.find((x) => x.id === l.variantId) : null;
              return sum + toMinorUnits(effectivePrice(item, v)) * l.qty;
            }, 0);
          const pdLabels = PRODUCT_DETAIL_LABELS[locale];
          const displayFooterLabel = totalInCart > 0 ? pdLabels.inTrayCount(totalInCart) : t(locale, 'catalog.priceLabel');
          const displayFooterVal = totalInCart > 0 ? itemCartTotalMinor : toMinorUnits(item.price);

          return (
            <div
              className="q-scrim open"
              role="dialog"
              aria-modal="true"
              aria-label={pdLabels.title}
              data-testid="guest-variant-sheet"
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
                      <span className="pd-price num" dir="ltr">
                        {formatMoney(toMinorUnits(item.price), currency, locale)}
                      </span>
                      {!item.trackStock ? null : isOut ? (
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
                        const vQty = cart[lineKey(item.id, variant.id)]?.qty ?? 0;
                        const vPrice = effectivePrice(item, variant);
                        const maxCap =
                          stock !== null ? stock - (totalInCart - vQty) : Number.POSITIVE_INFINITY;
                        return (
                          <div
                            key={variant.id}
                            className="row-card"
                            style={{ gap: 10, padding: '10px 12px' }}
                            data-testid={`variant-pill-${item.id}-${variant.id}`}
                          >
                            <span className="row-txt">
                              <span className="row-title">{variant.label}</span>
                              <span className="row-sub num" dir="ltr">
                                {formatMoney(toMinorUnits(vPrice), currency, locale)}
                              </span>
                            </span>
                            <span className="qty-stepper" role="group" aria-label={variant.label}>
                              <button
                                type="button"
                                className="qty-btn aui-ripple"
                                aria-label={`${t(locale, 'order.removeOneAria')} ${variant.label}`}
                                disabled={busy || vQty <= 0}
                                onClick={() => adjustVariantCart(item, variant.id, -1)}
                              >
                                <QIcon name="minus" size={14} />
                              </button>
                              <span className="qty-val num">{vQty}</span>
                              <button
                                type="button"
                                className="qty-btn aui-ripple"
                                aria-label={`${t(locale, 'order.addOneAria')} ${variant.label}`}
                                data-testid={`variant-add-${item.id}-${variant.id}`}
                                disabled={busy || isOut || vQty >= maxCap}
                                onClick={() => adjustVariantCart(item, variant.id, 1)}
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
                    <span className="pd-foot-k">{displayFooterLabel}</span>
                    <span className="pd-foot-v num" dir="ltr">{formatMoney(displayFooterVal, currency, locale)}</span>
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
                    ) : totalInCart > 0 ? (
                      <span className="qty-stepper" role="group" aria-label={pdLabels.trayQtyAria}>
                        <button
                          type="button"
                          className="qty-btn aui-ripple"
                          aria-label={`${t(locale, 'order.removeOneAria')} ${item.name}`}
                          disabled={busy}
                          onClick={() => adjustVariantCart(item, null, -1)}
                        >
                          <QIcon name="minus" size={14} />
                        </button>
                        <span className="qty-val num">{totalInCart}</span>
                        <button
                          type="button"
                          className="qty-btn aui-ripple"
                          aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                          disabled={busy || isOut || (stock !== null && totalInCart >= stock)}
                          onClick={() => adjustVariantCart(item, null, 1)}
                        >
                          <QIcon name="plus" size={14} />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn forest aui-ripple"
                        disabled={busy || isOut}
                        onClick={() => adjustVariantCart(item, null, 1)}
                      >
                        <QIcon name="plus" size={17} />
                        <span>{pdLabels.addToTray}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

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
                {summary.count} · {formatMoney(summary.totalMinor, currency, locale)}
              </strong>
            </span>
            <button
              type="button"
              className="btn forest q-dock-main aui-ripple"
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
