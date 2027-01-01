import { describe, expect, it } from 'vitest';
import {
  LIBRARY_COLORS,
  LIBRARY_ENTRIES,
  decorLook,
  getLibraryEntriesByBusiness,
  lookForDisplay,
  lookForTicket,
  looksForBands,
  type LibraryColorKey,
} from '@/v3/look';
import { textureReadsOn } from '@/v3/look/texture-colours';

const TRADES = [
  'cafe_bakery',
  'restaurant_dining',
  'clinic_pharmacy',
  'barber_salon',
  'bank_service',
  'retail_general',
];
const keysOf = (n: number) => Array.from({ length: n }, (_, i) => `queue_${i}`);

describe('looksForBands', () => {
  it('uses only pictures of the trade, all of them before one comes back, and touching bands differ', () => {
    for (const trade of TRADES) {
      const own = new Set(getLibraryEntriesByBusiness(trade).map((e) => e.id));
      for (let s = 0; s < 60; s += 1) {
        const looks = looksForBands(keysOf(30), trade, `seed${s}`);
        expect(looks).toHaveLength(30);
        expect(looks.every((l) => own.has(l.id))).toBe(true);
        expect(new Set(looks.slice(0, 6).map((l) => l.id)).size).toBe(6);
        for (let i = 1; i < looks.length; i += 1) {
          expect(looks[i]!.colorKey).not.toBe(looks[i - 1]!.colorKey);
        }
      }
    }
  });

  it('changes from one start of the app to the next, but not while it is open', () => {
    const ids = (seed?: string) => looksForBands(keysOf(4), 'cafe_bakery', seed).map((l) => l.id);
    expect(ids()).toEqual(ids());
    expect(ids('one')).toEqual(ids('one'));
    const seen = new Set(Array.from({ length: 60 }, (_, i) => ids(`s${i}`)[0]));
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });

  it('a queue added at the end leaves the earlier bands as they are', () => {
    const short = looksForBands(keysOf(3), 'cafe_bakery', 'x');
    expect(looksForBands(keysOf(5), 'cafe_bakery', 'x').slice(0, 3)).toEqual(short);
  });
});

describe('random looks of tickets', () => {
  it('tickets that follow each other in a queue never look the same, and the order is new every day', () => {
    const day = (d: number) =>
      Array.from({ length: 48 }, (_, seq) =>
        lookForTicket(
          { id: `tk_${d}_${seq}`, queueId: 'q_1', ticketSeq: seq, createdAtMs: d * 86_400_000 + seq * 1000 },
          [],
          'cafe_bakery',
        ),
      );
    const today = day(20_000);
    for (let start = 0; start < 48; start += 12) {
      const round = today.slice(start, start + 12);
      expect(new Set(round.map((l) => l.id)).size).toBeGreaterThanOrEqual(11);
      for (let i = 1; i < round.length; i += 1) {
        expect(round[i]!.colorKey).not.toBe(round[i - 1]!.colorKey);
      }
    }
    expect(day(20_001).map((l) => l.id)).not.toEqual(today.map((l) => l.id));
    const ordered = Array.from({ length: 24 }, (_, seq) =>
      lookForTicket(
        { id: `o_${seq}`, queueId: 'q_1', ticketSeq: seq, createdAtMs: 5, orderItems: [{ name: 'كرواسون' }] },
        [],
        'cafe_bakery',
      ).texture,
    );
    for (let i = 1; i < ordered.length; i += 1) expect(ordered[i]).not.toBe(ordered[i - 1]);
  });

  it('a ticket without an order takes any picture of the trade, the same on every phone', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i += 1) {
      const ticket = { id: `tk_${i}`, ticketSeq: i };
      const look = lookForTicket(ticket, [], 'clinic_pharmacy');
      expect(look.business).toBe('clinic');
      // The turn alarm does not know the sub-queue: it must still agree.
      expect(lookForTicket({ ...ticket, subQueueId: 'sq_3' }, [], 'clinic_pharmacy')).toEqual(look);
      seen.add(look.id);
    }
    expect(seen.size).toBe(12);
  });

  it('an order keeps its product picture and colour; only the number texture varies, inside the trade', () => {
    const textures = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const look = lookForTicket(
        { id: `tk_${i}`, orderItems: [{ itemId: 'i1', name: 'كرواسون' }] },
        [],
        'cafe_bakery',
      );
      expect(look.id).toBe('cafe2');
      expect(look.colorKey).toBe('c');
      expect(look.texture).toMatch(/\/m_cafe\d{1,2}\.webp$/);
      textures.add(look.texture);
    }
    expect(textures.size).toBeGreaterThanOrEqual(6);
  });

  it('every number texture stays readable on the card colour', () => {
    const colours = Object.keys(LIBRARY_COLORS) as LibraryColorKey[];
    for (const trade of TRADES) {
      for (const colorKey of colours) {
        for (let i = 0; i < 40; i += 1) {
          const look = lookForTicket(
            { id: `t${i}`, orderItems: [{ itemId: 'x', name: 'x', foodArt: `v3_${colorKey}_n_cafe0` }] },
            [],
            trade,
          );
          const entry = LIBRARY_ENTRIES.find((e) => e.texture === look.texture)!;
          expect(look.colorKey).toBe(colorKey);
          expect(entry.colorKey === colorKey || textureReadsOn(entry.id, colorKey)).toBe(true);
        }
      }
    }
  });

  it('decorative pages take a picture of the trade and keep it while the app is open', () => {
    const look = decorLook('settings', 'retail_general');
    expect(look.business).toBe('retail');
    expect(decorLook('settings', 'retail_general')).toEqual(look);
  });

  it('the display look ignores ordered products, stays the same for the ticket, and has no picture in standard mode', () => {
    const ticket = {
      id: 'tk_1',
      queueId: 'q_1',
      ticketSeq: 1,
      createdAtMs: 1_700_000_000_000,
      orderItems: [
        { itemId: 'i1', name: 'Matcha Latte', imagePath: 'https://cdn.example/ordered.png' },
      ],
    };
    const look = lookForDisplay(ticket, 'cafe_bakery');
    expect(look.kind).toBe('library');
    expect(look.business).toBe('cafe');
    expect(look.cutout).toMatch(/^\/assets\/library\//);
    expect(look.cutout).not.toBe('https://cdn.example/ordered.png');
    expect(lookForDisplay(ticket, 'cafe_bakery')).toEqual(look);
    expect(lookForDisplay({ ...ticket, orderItems: undefined }, 'cafe_bakery')).toEqual(look);
    const standard = lookForDisplay(ticket, 'cafe_bakery', { standard: true });
    expect(standard.kind).toBe('abstract');
    expect(standard.cutout).toBeNull();
  });
});
