import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogItem, MainQueue, Ticket } from '@qalart/shared';
import { findDemoScenario } from '@/demo/scenarios';
import { SwipeRow } from '@/v3/motion';
import { OperatorListHome } from '@/v3/screens/operator';

function pointer(type: string, x: number, y = 20) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  return ev;
}

function translateX(body: HTMLElement): number {
  const raw = body.style.transform || '';
  const match = /translate3d\((-?[\d.]+)px/.exec(raw);
  return match ? Number(match[1]) : 0;
}

async function pointerDrag(
  body: HTMLElement,
  fromX: number,
  dx: number,
  opts: { release?: boolean } = {},
) {
  await act(async () => {
    body.dispatchEvent(pointer('pointerdown', fromX));
  });
  await act(async () => {
    window.dispatchEvent(pointer('pointermove', fromX + dx));
  });
  if (opts.release !== false) {
    await act(async () => {
      window.dispatchEvent(pointer('pointerup', fromX + dx));
    });
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const SAMPLE_ITEMS: CatalogItem[] = [
  {
    id: 'it1',
    operatorId: 'op1',
    categoryId: 'cat1',
    name: 'Flat white',
    price: 1600,
    costPrice: 500,
    description: '',
    imagePath: null,
    foodArt: 'coffee_cup',
    isAvailable: true,
    trackStock: false,
    stock: null,
    lowStockThreshold: null,
    sortOrder: 0,
    variants: [],
    createdAtMs: 0,
    updatedAtMs: 0,
  },
];

function makeQueue(): MainQueue {
  return {
    id: 'q1',
    operatorId: 'op1',
    teamId: null,
    name: 'Morning line',
    code: 'RB7K42',
    inviteToken: 'inv-1',
    status: 'open',
    capacity: 30,
    version: 1,
    nextTicketSeq: 45,
    nowServingSeq: 42,
    createdAtMs: Date.now() - 600_000,
    closedAtMs: null,
    waitingCount: 1,
    servingCount: 1,
  };
}

function makeTicket(seq: number, overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: `tk-${seq}`,
    queueId: 'q1',
    subQueueId: null,
    ticketSeq: seq,
    eventSeq: 1,
    code: String(seq).padStart(3, '0'),
    status: 'waiting',
    guestDeviceId: `dev-${seq}`,
    guestName: `Guest ${seq}`,
    locale: 'en',
    alarmMode: false,
    calledByIdentity: null,
    orderTotalMinor: 0,
    sortOrder: seq,
    createdAtMs: Date.now() - 300_000 + seq * 1000,
    calledAtMs: null,
    enRouteAtMs: null,
    completedAtMs: null,
    cancelledAtMs: null,
    ...overrides,
  };
}

function renderList(overrides: Partial<Parameters<typeof OperatorListHome>[0]> = {}) {
  const queue = makeQueue();
  const tickets = [
    makeTicket(42, { status: 'called', calledAtMs: Date.now() - 20_000, guestName: 'Layan' }),
    makeTicket(43, { status: 'waiting', guestName: 'Sami' }),
  ];
  const props: Parameters<typeof OperatorListHome>[0] = {
    locale: 'en',
    storeName: 'Corner Coffee',
    queues: [queue],
    activeQueue: queue,
    queueState: { queue, tickets, subQueues: [], waitingCount: 1, servingCount: 1 },
    catalogItems: SAMPLE_ITEMS,
    currency: 'USD',
    standardMode: false,
    offline: false,
    errorMessage: null,
    busy: false,
    servedCount: 5,
    salesTotalMinor: 4200,
    lowStockCount: 1,
    subFilterId: 'all',
    searchOpen: false,
    searchQuery: '',
    onSubFilterChange: vi.fn(),
    onOpenDrawer: vi.fn(),
    onOpenDirectory: vi.fn(),
    onOpenSearch: vi.fn(),
    onCloseSearch: vi.fn(),
    onSearchChange: vi.fn(),
    onOpenQr: vi.fn(),
    onSelectQueue: vi.fn(),
    onOpenQueueMenu: vi.fn(),
    onResumeQueue: vi.fn(),
    onOpenReports: vi.fn(),
    onOpenStore: vi.fn(),
    onRefresh: vi.fn(),
    onCallTicket: vi.fn(),
    onRingTicket: vi.fn(),
    onCompleteTicket: vi.fn(),
    onMoveBackTicket: vi.fn(),
    onRemoveTicket: vi.fn(),
    onOpenTicket: vi.fn(),
    onOpenTicketOptions: vi.fn(),
    ...overrides,
  };
  render(
    <div className="v3 th-clay">
      <OperatorListHome {...props} />
    </div>,
  );
  return props;
}

describe('line 32 list view interactions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('demo scenario 32 turns the list view on', () => {
    expect(findDemoScenario('32')?.listView).toBe(true);
    expect(findDemoScenario('home-list')?.listView).toBe(true);
  });

  it('1:1 finger drag and RTL/LTR mirrored call and remove directions', async () => {
    for (const [dir, callDx, removeDx] of [
      ['ltr', 70, -70],
      ['rtl', -70, 70],
    ] as const) {
      for (const [action, dx] of [
        ['call', callDx],
        ['remove', removeDx],
      ] as const) {
        const onCall = vi.fn();
        const onRemove = vi.fn();
        const { container, unmount } = render(
          <div className="v3" dir={dir}>
            <SwipeRow
              colorKey="a"
              callLabel="Call"
              removeLabel="Remove"
              onCall={onCall}
              onRemove={onRemove}
            >
              <div>Row 43</div>
            </SwipeRow>
          </div>,
        );
        const row = container.querySelector('.swr') as HTMLElement;
        const body = container.querySelector('.swi') as HTMLElement;
        await pointerDrag(body, 200, dx, { release: false });
        expect(translateX(body), `${dir} ${action} follows finger 1:1`).toBeCloseTo(dx, 1);
        expect(row.dataset.to, `${dir} ${action} reveals matching action`).toBe(
          action === 'call' ? 'call' : 'rem',
        );
        const callBg = container.querySelector('.swb.c') as HTMLElement;
        const remBg = container.querySelector('.swb.r') as HTMLElement;
        expect(Number(callBg.style.opacity) > 0).toBe(action === 'call');
        expect(Number(remBg.style.opacity) > 0).toBe(action === 'remove');

        // Releasing below threshold springs back and fires nothing.
        await act(async () => {
          window.dispatchEvent(pointer('pointerup', 200 + dx));
        });
        await act(async () => {
          await wait(700);
        });
        expect(translateX(body)).toBe(0);
        expect(onCall).not.toHaveBeenCalled();
        expect(onRemove).not.toHaveBeenCalled();
        unmount();
      }
    }
  });

  it('catches a row mid-return and continues the same drag from its current offset', async () => {
    const onCall = vi.fn();
    const { container } = render(
      <div className="v3" dir="rtl">
        <SwipeRow colorKey="a" callLabel="Call" removeLabel="Remove" onCall={onCall}>
          <div>Row 43</div>
        </SwipeRow>
      </div>,
    );
    const body = container.querySelector('.swi') as HTMLElement;

    // Drag 60 px (below threshold 96), release and let the spring start returning.
    await pointerDrag(body, 200, -60);
    await act(async () => {
      await wait(70);
    });
    const mid = translateX(body);
    expect(mid).toBeLessThanOrEqual(-5);
    expect(mid).toBeGreaterThanOrEqual(-60);

    // Catch the returning row and drag further toward call (past threshold).
    await pointerDrag(body, 200, -100);
    const afterCatch = translateX(body);
    expect(afterCatch).toBeLessThanOrEqual(mid - 50);
    expect(Math.abs(afterCatch)).toBeGreaterThanOrEqual(96);
    expect(onCall).toHaveBeenCalledTimes(1);
  });

  it('tap opens the order, hold opens ticket options, and swipes call/remove the same ticket', async () => {
    const props = renderList();
    const row = screen.getByTestId('ticket-row-043');
    const body = row.querySelector('.swi') as HTMLElement;

    fireEvent.click(body);
    expect(props.onOpenTicket).toHaveBeenCalledWith(expect.objectContaining({ code: '043' }));
    expect(props.onOpenTicketOptions).not.toHaveBeenCalled();

    await act(async () => {
      body.dispatchEvent(pointer('pointerdown', 200));
    });
    await act(async () => {
      await wait(520);
    });
    await act(async () => {
      window.dispatchEvent(pointer('pointerup', 200));
    });
    expect(props.onOpenTicketOptions).toHaveBeenCalledWith(
      expect.objectContaining({ code: '043' }),
    );

    await pointerDrag(body, 200, 120);
    expect(props.onCallTicket).toHaveBeenCalledWith(expect.objectContaining({ code: '043' }));
    await act(async () => {
      await wait(700);
    });

    await pointerDrag(body, 200, -120);
    await act(async () => {
      await wait(1200);
    });
    expect(props.onRemoveTicket).toHaveBeenCalledWith(expect.objectContaining({ code: '043' }));
  });
});
