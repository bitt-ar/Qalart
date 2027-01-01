import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '@qalart/shared';
import { productDetailSheetData } from '../src/lib/menu-cart';

const item = {
  id: 'item1',
  name: 'Latte',
  description: '  Milky coffee  ',
  price: 5,
  trackStock: true,
  stock: 4,
  imagePath: null,
  foodArt: null,
  variants: [
    { id: 'v1', label: 'Small', price: 0 },
    { id: 'v2', label: 'Large', price: 6 },
  ],
} as unknown as CatalogItem;

describe('productDetailSheetData', () => {
  it('prepares look, stock and variant quantities for the detail sheet', () => {
    const adjust = vi.fn();
    const setExactQty = vi.fn();
    const onClose = vi.fn();
    const sheet = productDetailSheetData(item, {
      specialty: 'cafe_bakery',
      locale: 'en',
      cart: { 'item1::v1': { itemId: 'item1', variantId: 'v1', qty: 2 } },
      totalQtyForItem: () => 3,
      adjust,
      setExactQty,
      busy: false,
      onClose,
    });

    expect(sheet?.name).toBe('Latte');
    expect(sheet?.description).toBe('Milky coffee');
    expect(sheet?.priceMajor).toBe(5);
    expect(sheet?.qty).toBe(3);
    expect(sheet?.maxQty).toBe(4);
    expect(sheet?.variants).toHaveLength(2);
    expect(sheet?.variants?.[0]).toMatchObject({ label: 'Small', priceMajor: 5, qty: 2, maxQty: 3 });
    expect(sheet?.variants?.[1]).toMatchObject({ label: 'Large', priceMajor: 6, qty: 0, maxQty: 1 });

    sheet?.variants?.[1]?.onAdd();
    expect(adjust).toHaveBeenCalledWith(item, 'v2', 1);
    sheet?.onAddToTray();
    expect(adjust).toHaveBeenCalledWith(item, null, 1);
    sheet?.onChangeQty(2);
    expect(setExactQty).toHaveBeenCalledWith(item, 2);
    sheet?.onClose();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('returns undefined without an item', () => {
    expect(
      productDetailSheetData(null, {
        locale: 'en',
        cart: {},
        totalQtyForItem: () => 0,
        adjust: vi.fn(),
        setExactQty: vi.fn(),
        busy: false,
        onClose: vi.fn(),
      }),
    ).toBeUndefined();
  });
});
