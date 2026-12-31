import type { GuestTicketStateResponse } from '@qalart/shared';
import { describe, expect, it } from 'vitest';
import { resolveTurnLook, turnLookForNative } from '../src/v3/turn-look';

const state = (over: Record<string, unknown> = {}, store: Record<string, unknown> = {}) =>
  ({
    ticket: {
      id: 'tk_1',
      ticketSeq: 44,
      orderItems: [
        { itemId: 'a', name: 'توست أفوكادو' },
        { itemId: 'a', name: 'توست أفوكادو' },
        { itemId: 'b', name: 'سموذي مانجو', imagePath: '/v1/images/op_1/img_2' },
        { itemId: 'c', name: 'كيكة أوبرا' },
        { itemId: 'd', name: 'لاتيه' },
      ],
      ...over,
    },
    queue: { name: 'طابور الصباح' },
    store: { displayName: 'قهوة الركن', specialty: 'cafe_bakery', queueMode: 'store', ...store },
  }) as unknown as GuestTicketStateResponse;

describe('look of the locked-phone alarm', () => {
  it('sends up to three different order pictures, the colour and the words', () => {
    const look = turnLookForNative(state(), 'ar');
    expect(look.color).toBe('#FF6A3A');
    expect(look.ink).toBe('#2A0C02');
    expect(look.texture).toMatch(/^cafe\d{1,2}$/);
    expect(look.pictures).toEqual([
      { libraryId: 'cafe3' },
      { libraryId: 'cafe5', imagePath: '/v1/images/op_1/img_2', framed: true },
      { libraryId: 'cafe4' },
    ]);
    expect(look).toMatchObject({
      standard: false,
      storeName: 'قهوة الركن',
      locale: 'ar',
      title: 'حان دورك!',
      onMyWay: 'أنا في طريقي',
    });
  });

  it('passes on every number texture, also the two-digit ones', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i += 1) {
      seen.add(turnLookForNative(state({ id: `tk_${i}`, orderItems: null }), 'en').texture);
    }
    expect([...seen].every((id) => /^cafe\d{1,2}$/.test(id))).toBe(true);
    expect(seen).toContain('cafe10');
    expect(seen).toContain('cafe11');
  });

  it('uses one library picture without an order and none in standard mode', () => {
    expect(turnLookForNative(state({ orderItems: null }), 'en').pictures).toHaveLength(1);
    const plain = turnLookForNative(state({}, { queueMode: 'standard' }), 'en');
    expect(plain.standard).toBe(true);
    expect(plain.pictures).toEqual([]);
    expect(plain.texture).toMatch(/^[a-z]+\d{1,2}$/);
  });

  it('shows the same pictures as the in-app screen', () => {
    const { pictures } = resolveTurnLook({
      ticketId: 'tk_1',
      specialty: 'cafe_bakery',
      orderItems: [{ itemId: 'a', name: 'توست أفوكادو' }],
    });
    expect(pictures.map((p) => p.src)).toEqual(['/assets/library/c_cafe3.webp']);
  });
});
