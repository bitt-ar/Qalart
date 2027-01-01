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
import { cartSignature, effectivePrice, lineKey, useMenuCart } from '@/lib/menu-cart';
import { lookForItem } from '@/v3/look';
import {
  GuestMenuScreenView,
  type GuestMenuCardItem,
  type GuestMenuVariantOption,
} from '@/v3/screens/guest/GuestMenuScreenView';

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

  const {
    cart,
    itemById,
    adjust: adjustVariantCart,
    setExactQty,
    totalQtyForItem,
    summary,
    clearCart,
  } = useMenuCart(items, initialOrderItems);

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

  const currentCartSig = useMemo(() => cartSignature(Object.values(cart)), [cart]);
  const hasCartChanged =
    mode === 'join' ? summary.count > 0 : currentCartSig !== initialCartSig;

  const headerTitle = storeName?.trim() || queueName;

  const cardItems: GuestMenuCardItem[] = visibleItems.map((item) => {
    const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
    const isOut = item.trackStock && stock !== null && stock <= 0;
    const hasVariants = item.variants.length > 0;
    const itemQty = totalQtyForItem(item.id);
    const minDisplayPrice = hasVariants
      ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
      : item.price;
    const look = lookForItem({ ...item, imagePath: null }, specialty);
    const framed = lookForItem(item, specialty).framed === true;

    return {
      id: item.id,
      name: item.name,
      priceMajor: minDisplayPrice,
      qty: itemQty,
      colorKey: look.colorKey,
      cutoutUrl: look.cutout,
      uploadedImagePath: item.imagePath ?? null,
      framed,
      disabled: isOut || busy,
      badge: isOut ? t(locale, 'order.outOfStock') : null,
      addAriaLabel: `${t(locale, 'order.addOneAria')} ${item.name}`,
      onAdd: () => {
        if (hasVariants) {
          setDetailItemId(item.id);
        } else {
          adjustVariantCart(item, null, 1);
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
      onClearTray={clearCart}
      onConfirm={handleConfirm}
      onJoinWithoutOrdering={onJoinWithoutOrdering}
      onBack={onBack}
      detailSheet={
        detailItem && detailLook
          ? {
              name: detailItem.name,
              priceMajor:
                detailItem.variants.length > 0
                  ? Math.min(...detailItem.variants.map((v) => effectivePrice(detailItem, v)))
                  : detailItem.price,
              colorKey: detailLook.colorKey,
              cutoutUrl: detailLook.cutout,
              uploadedImagePath: detailItem.imagePath ?? null,
              framed: lookForItem(detailItem, specialty).framed === true,
              description: detailItem.description?.trim() || null,
              qty: detailQty,
              maxQty: detailStock,
              trayQtyAria: t(locale, 'order.productTrayQtyAria'),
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
