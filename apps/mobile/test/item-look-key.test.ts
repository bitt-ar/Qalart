import { describe, expect, it } from 'vitest';
import type { CatalogItem, Ticket } from '@qalart/shared';
import { LIBRARY_ENTRIES, buildItemLookKey, lookForItem, parseItemLookKey } from '@/v3/look';
import { resolveTicketCutouts, resolveTicketLook } from '@/v3/screens/operator/helpers';

const imagePath = '/v1/images/op_1/0123456789abcdef0123456789abcdef';

describe('item look key', () => {
  it('round-trips every library picture inside the length and alphabet the server accepts', () => {
    for (const entry of LIBRARY_ENTRIES) {
      const look = { colorKey: entry.colorKey, prepared: true, libId: entry.id };
      const key = buildItemLookKey(look);
      expect(key).toMatch(/^[a-z0-9_]{1,40}$/);
      expect(parseItemLookKey(key)).toEqual(look);
    }
    expect(parseItemLookKey(buildItemLookKey({ colorKey: null, prepared: false, libId: null }))).toEqual({
      colorKey: null,
      prepared: false,
      libId: null,
    });
  });

  it('ignores the drawings of older versions', () => {
    expect(parseItemLookKey('coffee_cup')).toBeNull();
    expect(parseItemLookKey(null)).toBeNull();
  });

  it('gives the same colour and picture on every phone from the item data alone', () => {
    const lib = LIBRARY_ENTRIES.at(-1)!;
    const look = lookForItem(
      { id: 'a', name: 'aaa', foodArt: buildItemLookKey({ colorKey: 'f', prepared: false, libId: lib.id }) },
      'cafe',
    );
    expect(look).toMatchObject({ id: lib.id, cutout: lib.cutout, colorKey: 'f' });
  });

  it('frames an uploaded photo unless it was prepared', () => {
    const photo = lookForItem({ id: 'a', name: 'aaa', imagePath, foodArt: 'coffee_cup' }, 'cafe');
    const ready = lookForItem(
      { id: 'a', name: 'aaa', imagePath, foodArt: buildItemLookKey({ colorKey: 'c', prepared: true, libId: null }) },
      'cafe',
    );
    expect(photo.kind).toBe('uploaded');
    expect(photo.framed).toBe(true);
    expect(ready).toMatchObject({ kind: 'uploaded', framed: false, colorKey: 'c' });
  });

  it('resolves the same order line identically on the owner stage and the guest pass', () => {
    const lib = LIBRARY_ENTRIES.at(-1)!;
    const cases = [
      { name: 'framed upload', imagePath, foodArt: 'coffee_cup', framed: true },
      {
        name: 'prepared upload',
        imagePath,
        foodArt: buildItemLookKey({ colorKey: 'c', prepared: true, libId: null }),
        framed: false,
      },
      {
        name: 'library picture',
        imagePath: null,
        foodArt: buildItemLookKey({ colorKey: 'f', prepared: false, libId: lib.id }),
        framed: false,
      },
    ];
    for (const c of cases) {
      const line = { itemId: 'it1', name: 'Item', imagePath: c.imagePath, foodArt: c.foodArt };
      const item = { id: 'it1', name: 'Item', imagePath: c.imagePath, foodArt: c.foodArt };
      const ticket = { id: 't1', ticketSeq: 1, orderItems: [line] } as unknown as Ticket;
      const items = [item] as unknown as CatalogItem[];
      const ownerLook = resolveTicketLook(ticket, items, 'cafe_bakery', false);
      const ownerCut = resolveTicketCutouts(ticket, items, 'cafe_bakery', false)[0];
      const guestLook = lookForItem(
        { id: line.itemId, name: line.name, imagePath: line.imagePath, foodArt: line.foodArt },
        'cafe_bakery',
      );
      const guestFallback =
        guestLook.kind === 'uploaded'
          ? lookForItem(
              { id: line.itemId, name: line.name, imagePath: null, foodArt: line.foodArt },
              'cafe_bakery',
            ).cutout
          : undefined;
      expect(ownerCut!.framed, c.name).toBe(c.framed);
      expect(ownerCut!.src, c.name).toBe(guestLook.cutout);
      expect(ownerCut!.framed, c.name).toBe(guestLook.framed === true);
      expect(ownerCut!.fallbackSrc, c.name).toBe(guestFallback ?? undefined);
      expect(ownerLook.cutout, c.name).toBe(guestLook.cutout);
      expect(ownerLook.colorKey, c.name).toBe(guestLook.colorKey);
    }
  });
});
