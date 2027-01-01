import { t, type LocaleCode, type OrderItemInput } from '@qalart/shared';
import { useMemo, useState } from 'react';
import { lookForItem } from '@/v3/look';

/** The parts of a Catalog item the tray needs; both the public and operator items qualify. */
export interface MenuCartItem {
  id: string;
  price: number;
  trackStock: boolean;
  stock: number | null;
  variants: readonly { id: string; price: number }[];
}

export function toMinorUnits(price: number): number {
  return Math.max(0, Math.round(price * 100));
}

export function effectivePrice(
  item: MenuCartItem,
  variant: MenuCartItem['variants'][number] | null | undefined,
): number {
  if (variant && variant.price > 0) return variant.price;
  return item.price;
}

export function lineKey(itemId: string, variantId: string | null): string {
  return `${itemId}::${variantId ?? ''}`;
}

export interface MenuProductVariantOption {
  id: string;
  itemId: string;
  label: string;
  priceMajor: number;
  qty: number;
  maxQty?: number;
  disabled: boolean;
  addAriaLabel: string;
  removeAriaLabel: string;
  onAdd: () => void;
  onRemove: () => void;
}

export interface MenuProductDetailSheet {
  name: string;
  priceMajor: number;
  colorKey: ReturnType<typeof lookForItem>['colorKey'];
  cutoutUrl: string | null;
  uploadedImagePath?: string | null;
  framed?: boolean;
  description: string | null;
  qty: number;
  maxQty?: number;
  trayQtyAria: string;
  variants?: MenuProductVariantOption[];
  decreaseLabel: string;
  increaseLabel: string;
  addLabel: string;
  doneLabel: string;
  onAddToTray: () => void;
  onChangeQty: (next: number) => void;
  onClose: () => void;
}

/**
 * Product detail sheet data (look, stock, variants) shared by the Guest menu
 * and the operator's add-a-guest sheet, so both prepare it the same way.
 */
export interface MenuProductDetailItem {
  id: string;
  name: string;
  description?: string | null;
  price: number;
  trackStock: boolean;
  stock: number | null;
  imagePath?: string | null;
  foodArt?: string | null;
  variants: readonly { id: string; label: string; price: number }[];
}

export function productDetailSheetData<T extends MenuProductDetailItem>(
  item: T | null,
  args: {
    specialty?: string | null;
    locale: LocaleCode;
    cart: Readonly<Record<string, OrderItemInput>>;
    totalQtyForItem: (itemId: string) => number;
    adjust: (item: T, variantId: string | null, delta: number) => void;
    setExactQty: (item: T, nextQty: number) => void;
    busy: boolean;
    onClose: () => void;
  },
): MenuProductDetailSheet | undefined {
  if (!item) return undefined;
  const { locale, cart, totalQtyForItem, adjust, setExactQty, busy, onClose } = args;
  const look = lookForItem({ ...item, imagePath: null }, args.specialty);
  const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : undefined;
  const qty = totalQtyForItem(item.id);
  const variants =
    item.variants.length > 0
      ? item.variants.map((variant) => {
          const vQty = cart[lineKey(item.id, variant.id)]?.qty ?? 0;
          const vMax = stock !== undefined ? Math.max(0, stock - (qty - vQty)) : undefined;
          return {
            id: variant.id,
            itemId: item.id,
            label: variant.label,
            priceMajor: effectivePrice(item, variant),
            qty: vQty,
            maxQty: vMax,
            disabled: busy || (stock !== undefined && stock <= 0),
            addAriaLabel: `${t(locale, 'order.addOneAria')} ${variant.label}`,
            removeAriaLabel: `${t(locale, 'order.removeOneAria')} ${variant.label}`,
            onAdd: () => adjust(item, variant.id, 1),
            onRemove: () => adjust(item, variant.id, -1),
          };
        })
      : undefined;
  return {
    name: item.name,
    priceMajor:
      item.variants.length > 0
        ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
        : item.price,
    colorKey: look.colorKey,
    cutoutUrl: look.cutout,
    uploadedImagePath: item.imagePath ?? null,
    framed: lookForItem(item, args.specialty).framed === true,
    description: item.description?.trim() || null,
    qty,
    maxQty: stock,
    trayQtyAria: t(locale, 'order.productTrayQtyAria'),
    variants,
    decreaseLabel: t(locale, 'order.removeOneAria'),
    increaseLabel: t(locale, 'order.addOneAria'),
    addLabel: t(locale, 'order.productAddToTray'),
    doneLabel: t(locale, 'common.done'),
    onAddToTray: () => adjust(item, null, 1),
    onChangeQty: (next) => setExactQty(item, next),
    onClose,
  };
}

/** The Guest menu shows category tabs only when the shop has several shelves or enough items to bury one. */
export function menuShowsCategoryTabs(categoryCount: number, itemCount: number): boolean {
  return categoryCount > 1 || itemCount > 6;
}

/** Items of one shelf, or every item for the "all" shelf; shared by the Guest menu and the add-guest page. */
export function filterMenuItemsByCategory<T extends { categoryId: string }>(
  items: readonly T[],
  activeCategoryId: string,
  showCategoryTabs: boolean,
): T[] {
  return activeCategoryId === 'all' || !showCategoryTabs
    ? [...items]
    : items.filter((item) => item.categoryId === activeCategoryId);
}

export function cartSignature(entries: Array<{ itemId: string; variantId?: string | null; qty: number }>): string {
  return entries
    .filter((e) => e.qty > 0)
    .map((e) => `${lineKey(e.itemId, e.variantId ?? null)}=${e.qty}`)
    .sort()
    .join('|');
}

/**
 * One tray of chosen products: quantities per item/variant line, tracked stock
 * clamped across variants, and the total. Shared by the Guest menu and the
 * operator's add-a-guest sheet so both price a tray the same way.
 */
export function useMenuCart<T extends MenuCartItem>(
  items: readonly T[],
  initialOrderItems: readonly OrderItemInput[] = [],
) {
  const [cart, setCart] = useState<Record<string, OrderItemInput>>(() => {
    const initial: Record<string, OrderItemInput> = {};
    for (const it of initialOrderItems) {
      const k = lineKey(it.itemId, it.variantId ?? null);
      initial[k] = {
        itemId: it.itemId,
        variantId: it.variantId ?? null,
        qty: it.qty,
      };
    }
    return initial;
  });

  const itemById = useMemo(() => {
    const map = new Map<string, T>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const totalQtyForItem = (itemId: string): number => {
    let total = 0;
    for (const line of Object.values(cart)) {
      if (line.itemId === itemId) total += line.qty;
    }
    return total;
  };

  const adjust = (item: T, variantId: string | null, delta: number) => {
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

  const setExactQty = (item: T, nextQty: number) => {
    const current = cart[lineKey(item.id, null)]?.qty ?? 0;
    adjust(item, null, nextQty - current);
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
      const unitMinor = toMinorUnits(effectivePrice(item, variant));
      count += line.qty;
      totalMinor += unitMinor * line.qty;
    }
    return { count, totalMinor };
  }, [cart, itemById]);

  return {
    cart,
    itemById,
    adjust,
    setExactQty,
    totalQtyForItem,
    summary,
    clearCart: () => setCart({}),
  };
}
