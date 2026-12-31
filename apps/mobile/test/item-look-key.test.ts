import { describe, expect, it } from 'vitest';
import { LIBRARY_ENTRIES, buildItemLookKey, lookForItem, parseItemLookKey } from '@/v3/look';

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
});
