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
import { useEffect, useMemo, useRef, useState } from 'react';
import { lookForItem } from '@/v3/look';
import {
  GuestMenuScreenView,
  type GuestMenuCardItem,
  type GuestMenuVariantOption,
} from '@/v3/screens/guest/GuestMenuScreenView';

function toMinorUnits(price: number): number {
  return Math.max(0, Math.round(price * 100));
}

function effectivePrice(
  item: PublicCatalogItem,
  variant: PublicCatalogItem['variants'][number] | null | undefined,
): number {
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

// shortcut: public catalog projection omits lowStockThreshold, so guest low badge uses a fixed 5 until the worker exposes it.
const GUEST_LOW_STOCK_THRESHOLD = 5;

export interface GuestMenuViewProps {
  mode: 'join' | 'change_request';
  locale: LocaleCode;
  currency: CurrencyCode;
  queueName: string;
  storeName?: string | null;
  subQueueName?: string | null;
  specialty?: string | null;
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
 * Guest Catalog Menu container wired to v3 `GuestMenuScreenView`.
 * Zero ghost tickets created while browsing; supports item variants, tracked-stock
 * clamping, editable sub-queue badge, and quiet "Join queue without ordering" link.
 */
export function GuestMenuView({
  mode,
  locale,
  currency,
  queueName,
  storeName,
  subQueueName,
  specialty,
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
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    () =>
      showCategoryTabs
        ? [{ id: 'all', label: t(locale, 'order.allCategories') }, ...categories.map((c) => ({ id: c.id, label: c.name }))]
        : [{ id: 'all', label: t(locale, 'order.allCategories') }],
    [categories, locale, showCategoryTabs],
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

  const setExactQty = (item: PublicCatalogItem, nextQty: number) => {
    const current = cart[lineKey(item.id, null)]?.qty ?? 0;
    adjustVariantCart(item, null, nextQty - current);
  };

  useEffect(() => {
    return () => {
      if (pressTimerRef.current !== null) clearTimeout(pressTimerRef.current);
    };
  }, []);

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

  const headerTitle = storeName?.trim() || queueName;

  const cardItems: GuestMenuCardItem[] = visibleItems.map((item) => {
    const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
    const isOut = item.trackStock && stock !== null && stock <= 0;
    const isLow =
      item.trackStock && stock !== null && stock > 0 && stock <= GUEST_LOW_STOCK_THRESHOLD;
    const hasVariants = item.variants.length > 0;
    const itemQty = totalQtyForItem(item.id);
    const minDisplayPrice = hasVariants
      ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
      : item.price;
    const look = lookForItem({ ...item, imagePath: null }, specialty);

    return {
      id: item.id,
      name: item.name,
      priceMajor: minDisplayPrice,
      qty: itemQty,
      colorKey: look.colorKey,
      cutoutUrl: look.cutout,
      uploadedImagePath: item.imagePath ?? null,
      disabled: isOut || busy,
      badge: isOut
        ? t(locale, 'order.outOfStock')
        : isLow
          ? t(locale, 'order.lowStock')
          : null,
      addAriaLabel: `${t(locale, 'order.addOneAria')} ${item.name}`,
      removeAriaLabel: `${t(locale, 'order.removeOneAria')} ${item.name}`,
      onAdd: () => {
        if (hasVariants) {
          setDetailItemId(item.id);
        } else {
          adjustVariantCart(item, null, 1);
        }
      },
      onRemove: () => {
        if (hasVariants) {
          const chosen = Object.values(cart).find((l) => l.itemId === item.id && l.qty > 0);
          if (chosen) adjustVariantCart(item, chosen.variantId ?? null, -1);
        } else {
          adjustVariantCart(item, null, -1);
        }
      },
      onOpenDetail: () => setDetailItemId(item.id),
    };
  });

  const detailItem = detailItemId ? itemById.get(detailItemId) ?? null : null;
  const detailLook = detailItem ? lookForItem({ ...detailItem, imagePath: null }, specialty) : null;
  const detailStock =
    detailItem && detailItem.trackStock
      ? Math.max(0, Math.floor(detailItem.stock ?? 0))
      : undefined;
  const detailQty = detailItem ? totalQtyForItem(detailItem.id) : 0;

  const detailVariants: GuestMenuVariantOption[] | undefined =
    detailItem && detailItem.variants.length > 0
      ? detailItem.variants.map((variant) => {
          const vQty = cart[lineKey(detailItem.id, variant.id)]?.qty ?? 0;
          const vMax =
            detailStock !== undefined
              ? Math.max(0, detailStock - (detailQty - vQty))
              : undefined;
          return {
            id: variant.id,
            itemId: detailItem.id,
            label: variant.label,
            priceMajor: effectivePrice(detailItem, variant),
            qty: vQty,
            maxQty: vMax,
            disabled: busy || (detailStock !== undefined && detailStock <= 0),
            addAriaLabel: `${t(locale, 'order.addOneAria')} ${variant.label}`,
            removeAriaLabel: `${t(locale, 'order.removeOneAria')} ${variant.label}`,
            onAdd: () => adjustVariantCart(detailItem, variant.id, 1),
            onRemove: () => adjustVariantCart(detailItem, variant.id, -1),
          };
        })
      : undefined;

  const handleConfirm = () => {
    const orderItems = Object.values(cart).filter((line) => line.qty > 0);
    if (orderItems.length === 0) return;
    onConfirm(orderItems);
  };

  return (
    <GuestMenuScreenView
      locale={locale}
      currency={currency}
      storeTitle={headerTitle}
      subtitle={mode === 'join' ? queueName : t(locale, 'order.requestChange')}
      backLabel={t(locale, 'common.back')}
      hint={mode === 'join' ? t(locale, 'order.menuHintJoin') : t(locale, 'order.menuHintChange')}
      subQueueName={mode === 'join' ? subQueueName : null}
      changeSubQueueLabel={t(locale, 'order.changeSubQueue')}
      onEditSubQueue={onEditSubQueue}
      categories={tabCategories}
      activeCategoryId={activeCatId}
      onCategoryChange={setActiveCatId}
      items={cardItems}
      emptyText={t(locale, 'order.noItemsHere')}
      totalLabel={
        mode === 'join'
          ? t(locale, 'order.confirmOrderLabel')
          : t(locale, 'order.newTotalLabel')
      }
      totalMajor={summary.totalMinor / 100}
      totalQty={summary.count}
      clearTrayLabel={t(locale, 'order.clearTray')}
      confirmLabel={
        mode === 'join' ? t(locale, 'order.confirmAndJoin') : t(locale, 'order.sendRequest')
      }
      joinWithoutOrderingLabel={t(locale, 'order.joinWithoutOrdering')}
      allowEmptyJoin={mode === 'join' && allowJoinWithoutOrdering && Boolean(onJoinWithoutOrdering)}
      isChangeMode={mode === 'change_request' && hasCartChanged}
      busy={busy}
      error={error}
      onClearTray={() => setCart({})}
      onConfirm={handleConfirm}
      onJoinWithoutOrdering={onJoinWithoutOrdering}
      onBack={onBack}
      detailSheet={
        detailItem && detailLook
          ? {
              open: true,
              title: t(locale, 'order.productDetailsTitle'),
              name: detailItem.name,
              priceMajor: detailItem.price,
              colorKey: detailLook.colorKey,
              cutoutUrl: detailLook.cutout,
              uploadedImagePath: detailItem.imagePath ?? null,
              descriptionLabel: t(locale, 'order.productDescriptionLabel'),
              description:
                detailItem.description?.trim() || t(locale, 'order.productNoDescription'),
              stockLabel:
                detailStock === undefined
                  ? t(locale, 'nav.menu')
                  : t(locale, 'order.productInStock').replace('{n}', String(detailStock)),
              lowLabel:
                detailStock !== undefined && detailStock <= GUEST_LOW_STOCK_THRESHOLD
                  ? t(locale, 'order.lowStock')
                  : null,
              inTrayLabel:
                detailQty > 0
                  ? t(locale, 'order.productInTrayCount').replace('{n}', String(detailQty))
                  : null,
              priceLabel: t(locale, 'catalog.priceLabel'),
              qty: detailQty,
              maxQty: detailStock,
              trayQtyAria: t(locale, 'order.productTrayQtyAria'),
              variantsLabel: t(locale, 'catalog.variantsLabel'),
              variants: detailVariants,
              decreaseLabel: t(locale, 'order.removeOneAria'),
              increaseLabel: t(locale, 'order.addOneAria'),
              addLabel: t(locale, 'order.productAddToTray'),
              doneLabel: t(locale, 'common.done'),
              onAddToTray: () => adjustVariantCart(detailItem, null, 1),
              onChangeQty: (next) => setExactQty(detailItem, next),
              onClose: () => setDetailItemId(null),
            }
          : undefined
      }
    />
  );
}
