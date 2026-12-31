import { describe, expect, it } from 'vitest';
import {
  LIBRARY_ENTRIES,
  buildItemLookKey,
  getLibraryEntriesByBusiness,
  looksForBands,
  type BandCatalogItem,
} from '@/v3/look';

const cafe = getLibraryEntriesByBusiness('cafe_bakery');
const imagePath = '/v1/images/op_1/0123456789abcdef0123456789abcdef';

function item(overrides: Partial<BandCatalogItem> & { id: string }): BandCatalogItem {
  return { name: 'Item', isAvailable: true, sortOrder: 0, ...overrides };
}

describe('looksForBands', () => {
  it('gives real ids without trailing digits different pictures, in a stable order', () => {
    const keys = ['sq_7Xk2', 'sq_9Qm4', 'sq_2Zz8', 'b4Tn1'];
    const looks = looksForBands(keys, [], 'cafe_bakery');
    expect(looks).toHaveLength(4);
    expect(new Set(looks.map((l) => l.cutout)).size).toBe(4);
    expect(looks.every((l) => l.business === 'cafe')).toBe(true);
    expect(looksForBands(keys, [], 'cafe_bakery')).toEqual(looks);
  });

  it('uses only available products, in sortOrder then id order, preferring pictures without background', () => {
    const items: BandCatalogItem[] = [
      item({ id: 'p_framed', name: 'Coffee', sortOrder: 0, imagePath, foodArt: 'coffee_cup' }),
      item({
        id: 'p_lib_b',
        name: 'Matcha',
        sortOrder: 2,
        foodArt: buildItemLookKey({ colorKey: 'c', prepared: false, libId: 'cafe1' }),
      }),
      item({
        id: 'p_lib_a',
        name: 'Croissant',
        sortOrder: 2,
        foodArt: buildItemLookKey({ colorKey: 'd', prepared: false, libId: 'cafe2' }),
      }),
      item({ id: 'p_gone', name: 'Hidden', sortOrder: -5, isAvailable: false }),
      item({
        id: 'p_prepared',
        name: 'Toast',
        sortOrder: 5,
        imagePath,
        foodArt: buildItemLookKey({ colorKey: 'e', prepared: true, libId: null }),
      }),
    ];
    const looks = looksForBands(['a', 'b', 'c', 'd'], items, 'cafe_bakery');
    expect(looks.map((l) => l.id)).toEqual(['cafe2', 'cafe1', 'p_prepared', 'p_framed']);
    expect(looks[0]).toMatchObject({ colorKey: 'd', cutout: cafe[2]!.cutout });
    expect(looks[1]).toMatchObject({ colorKey: 'c', cutout: cafe[1]!.cutout });
    expect(looks[2]).toMatchObject({ kind: 'uploaded', framed: false, colorKey: 'e' });
    expect(looks[3]).toMatchObject({ kind: 'uploaded', framed: true });
    expect(looks[3]!.fallbackSrc).toContain('/assets/library/c_cafe');
    expect(looks[3]!.cutout).toBe(imagePath);
    expect(looks[3]!.colorKey).not.toBe(looks[2]!.colorKey);
  });

  it('uses unused library pictures of the same trade before repeating, then still avoids touching colours', () => {
    const items = [item({ id: 'p1', name: 'Coffee' }), item({ id: 'p2', name: 'Matcha' })];
    const looks = looksForBands(['a', 'b', 'c', 'd', 'e', 'f'], items, 'cafe_bakery');
    const productPictures = new Set(
      looks.slice(0, 2).map((l) => l.cutout),
    );
    expect(productPictures.size).toBe(2);
    expect(looks.slice(0, 2).map((l) => l.id)).toEqual(['cafe0', 'cafe1']);
    const all = looks.map((l) => l.cutout);
    expect(new Set(all).size).toBe(6);
    for (let i = 1; i < looks.length; i += 1) {
      expect(looks[i]!.colorKey).not.toBe(looks[i - 1]!.colorKey);
    }
  });

  it('never lets two touching bands share a colour: tries another product first', () => {
    const items = [
      item({ id: 'p1', name: 'Coffee', sortOrder: 0 }),
      item({ id: 'p2', name: 'Matcha', sortOrder: 1 }),
      item({ id: 'p3', name: 'Croissant', sortOrder: 2 }),
    ];
    const looks = looksForBands(['a', 'b', 'c'], items, 'cafe_bakery');
    expect(looks.map((l) => l.id)).toEqual(['cafe0', 'cafe1', 'cafe2']);
    expect(looks.map((l) => l.colorKey)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the picture and takes another library colour and texture when no other product contrasts', () => {
    const sameLook = (id: string, sortOrder: number): BandCatalogItem =>
      item({
        id,
        name: 'Item',
        sortOrder,
        foodArt: buildItemLookKey({ colorKey: 'b', prepared: false, libId: 'cafe0' }),
      });
    const looks = looksForBands(['x', 'y', 'z'], [sameLook('p1', 0), sameLook('p2', 1)], 'cafe_bakery');
    expect(looks[0]!.cutout).toBe(cafe[0]!.cutout);
    expect(looks[1]!.cutout).toBe(cafe[0]!.cutout);
    expect(looks[0]!.colorKey).toBe('b');
    expect(looks[1]!.colorKey).not.toBe('b');
    expect(looks[1]!.texture).not.toBe(looks[0]!.texture);
    expect(looks[2]!.colorKey).not.toBe(looks[1]!.colorKey);
    expect(looks[2]!.texture).not.toBe(looks[1]!.texture);
  });

  it('is stable and adding a queue at the end leaves the earlier bands unchanged', () => {
    const items = [
      item({ id: 'p1', name: 'Coffee' }),
      item({ id: 'p2', name: 'Toast' }),
      item({ id: 'p3', name: 'Cake' }),
    ];
    const short = looksForBands(['a', 'b'], items, 'cafe_bakery');
    const long = looksForBands(['a', 'b', 'c', 'd'], items, 'cafe_bakery');
    expect(long.slice(0, 2)).toEqual(short);
    expect(looksForBands(['a', 'b'], items, 'cafe_bakery')).toEqual(short);
  });

  it('returns framed uploads with a library fallback and prepared uploads without a frame', () => {
    const framed = looksForBands(
      ['a'],
      [item({ id: 'u1', name: 'Coffee', imagePath, foodArt: 'coffee_cup' })],
      'cafe_bakery',
    )[0]!;
    expect(framed.kind).toBe('uploaded');
    expect(framed.cutout).toBe(imagePath);
    expect(framed.framed).toBe(true);
    expect(framed.fallbackSrc).toBe(cafe[0]!.cutout);

    const prepared = looksForBands(
      ['a'],
      [
        item({
          id: 'u2',
          name: 'Coffee',
          imagePath,
          foodArt: buildItemLookKey({ colorKey: 'f', prepared: true, libId: null }),
        }),
      ],
      'cafe_bakery',
    )[0]!;
    expect(prepared.framed).toBe(false);
    expect(prepared.colorKey).toBe('f');
    expect(prepared.fallbackSrc).toBe(cafe[0]!.cutout);
  });

  it('with no products uses all different library pictures of the trade, never repeating touching colours', () => {
    for (const specialty of [
      'cafe_bakery',
      'restaurant_dining',
      'clinic_pharmacy',
      'barber_salon',
      'bank_service',
      'retail_general',
    ]) {
      const looks = looksForBands(['a', 'b', 'c', 'd', 'e', 'f'], [], specialty);
      const entries = getLibraryEntriesByBusiness(specialty);
      expect(looks.map((l) => l.id)).toEqual(entries.slice(0, 6).map((e) => e.id));
      const twelve = looksForBands(Array.from({ length: 12 }, (_, i) => `k${i}`), [], specialty);
      expect(new Set(twelve.map((l) => l.cutout)).size).toBe(entries.length);
      for (let i = 1; i < twelve.length; i += 1) {
        expect(twelve[i]!.colorKey).not.toBe(twelve[i - 1]!.colorKey);
      }
      for (const look of looks) {
        expect(look.business).toBe(entries[0]!.business);
      }
    }
  });

  it('never repeats a product while another available product exists', () => {
    const items = LIBRARY_ENTRIES.filter((e) => e.business === 'retail').map((e, i) =>
      item({
        id: `r${i}`,
        sortOrder: i,
        foodArt: buildItemLookKey({ colorKey: e.colorKey, prepared: false, libId: e.id }),
      }),
    );
    const looks = looksForBands(['a', 'b', 'c'], items, 'retail_general');
    expect(looks.map((l) => l.cutout)).toEqual(items.slice(0, 3).map((_, i) => LIBRARY_ENTRIES.filter((e) => e.business === 'retail')[i]!.cutout));
    expect(new Set(looks.map((l) => l.cutout)).size).toBe(3);
  });
});
