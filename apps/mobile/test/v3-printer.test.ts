import type { Ticket, TicketOrderItem } from '@qalart/shared';
import { describe, expect, it } from 'vitest';
import {
  buildKitchenTicketOptionsFromTicket,
  buildReceiptOptionsFromTicket,
  capacitorPrinterBridge,
  diffKitchenOrderItems,
  pickPrinter,
  printKitchenTicket,
} from '@/lib/printer';

function makeOrderItem(overrides: Partial<TicketOrderItem> = {}): TicketOrderItem {
  return {
    itemId: 'item-1',
    variantId: null,
    variantLabel: null,
    name: 'Iced Latte',
    foodArt: null,
    imagePath: null,
    qty: 1,
    unitPriceMinor: 1600,
    lineTotalMinor: 1600,
    ...overrides,
  };
}

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'tk-1',
    queueId: 'q-1',
    code: '045',
    status: 'waiting',
    guestName: 'Sara',
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    orderItems: [makeOrderItem()],
    orderTotalMinor: 1600,
    ...overrides,
  } as Ticket;
}

describe('printer kitchen ticket & poster helpers', () => {
  it('diffs current and proposed items into added, removed, changed, and unchanged', () => {
    const current = [
      makeOrderItem({ itemId: 'latte', variantId: 'lg', variantLabel: 'Large', name: 'Latte', qty: 1 }),
      makeOrderItem({ itemId: 'esp', name: 'Espresso', qty: 2 }),
      makeOrderItem({ itemId: 'tea', name: 'Matcha', qty: 1 }),
    ];
    const proposed = [
      makeOrderItem({ itemId: 'latte', variantId: 'lg', variantLabel: 'Large', name: 'Latte', qty: 3 }),
      makeOrderItem({ itemId: 'tea', name: 'Matcha', qty: 1 }),
      makeOrderItem({ itemId: 'cake', name: 'Croissant', qty: 2 }),
    ];

    const diff = diffKitchenOrderItems(current, proposed);
    expect(diff).toEqual([
      { name: 'Latte', qty: 3, variantLabel: 'Large', previousQty: 1, change: 'changed' },
      { name: 'Matcha', qty: 1, change: 'none' },
      { name: 'Croissant', qty: 2, previousQty: 0, change: 'added' },
      { name: 'Espresso', qty: 0, previousQty: 2, change: 'removed' },
    ]);
  });

  it('builds kitchen ticket payload with no prices', () => {
    const ticket = makeTicket({
      pendingChange: {
        items: [makeOrderItem({ qty: 2, variantLabel: 'Large' })],
        totalMinor: 3200,
        submittedAtMs: 1_700_000_001_000,
      },
    });
    const opts = buildKitchenTicketOptionsFromTicket({
      storeName: 'Jasmine Cafe',
      queueName: 'Pickup',
      subQueueName: 'Cold Bar',
      locale: 'ar',
      ticket,
      printerIp: '192.168.1.50',
      now: new Date(2026, 11, 30, 9, 41),
    });

    expect(opts.ticketCode).toBe('045');
    expect(opts.subQueueName).toBe('Cold Bar');
    expect(opts.timestamp).toBe('2026-12-30 09:41');
    expect(opts.items[0]).toEqual({
      name: 'Iced Latte',
      qty: 2,
      variantLabel: 'Large',
      previousQty: 1,
      change: 'changed',
    });
    const serialized = JSON.stringify(opts);
    expect(serialized).not.toContain('unitPrice');
    expect(serialized).not.toContain('lineTotal');
    expect(serialized).not.toContain('subtotal');
    expect(serialized).not.toContain('totalText');
  });

  it('returns web preview fallback for printKitchenTicket and themed printQrPoster', async () => {
    const kitchenRes = await printKitchenTicket({
      storeName: 'Jasmine Cafe',
      ticketCode: '045',
      items: [{ name: 'Latte', qty: 1 }],
    });
    expect(kitchenRes).toEqual({ ok: true, mode: 'pdf', fallbackReason: 'web_preview' });

    const posterRes = await capacitorPrinterBridge.printQrPoster({
      storeName: 'Jasmine Cafe',
      queueName: 'Main',
      code: 'RB7K42',
      size: 'a4',
      colorHex: '#2340E8',
      imageBase64: 'data:image/png;base64,iVBORw0KGgo=',
    });
    expect(posterRes.ok).toBe(true);
    expect(posterRes.size).toBe('a4');
  });

  it('prints receipt amounts as the app shows them and carries the queue code', () => {
    const opts = buildReceiptOptionsFromTicket({
      storeName: 'قهوة الركن',
      queueName: 'طابور الصباح',
      joinCode: 'RB7K42',
      currency: 'SAR',
      locale: 'ar',
      ticket: makeTicket(),
    });
    expect(opts.totalText).toBe('16 ر.س');
    expect(opts.items?.[0]?.lineTotalText).toBe('16 ر.س');
    expect(opts.joinCode).toBe('RB7K42');
  });

  it('uses the store printer only when this phone has none of its own', () => {
    const shared = { printerIp: '192.168.1.50', printerPort: 9101 };
    expect(pickPrinter({ printerIp: '', printerPort: 9100 }, shared)).toEqual(shared);
    const own = { printerIp: '10.0.0.7', printerPort: 9100 };
    expect(pickPrinter(own, shared)).toEqual(own);
    expect(pickPrinter({ printerIp: '', printerPort: 9100 }, null)).toEqual({ printerPort: 9100 });
  });
});
