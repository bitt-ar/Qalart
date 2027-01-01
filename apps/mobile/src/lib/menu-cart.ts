import type { OrderItemInput } from '@qalart/shared';
import { useMemo, useState } from 'react';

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
