import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GuestTicketStateResponse, QueueRepository, Store } from '@qalart/shared';
import { GuestQueueView } from '@/components/GuestQueueView';
import type { QalartAlertsBridge } from '@/lib/alerts';
import { lookForTicket } from '@/v3/look';
import { SURFACE_COLORS } from '@/v3/motion';
import { GuestPassBandsView, type GuestBandItem } from '@/v3/screens/guest/GuestPassBandsView';

function makeBand(overrides: Partial<GuestBandItem> = {}): GuestBandItem {
  return {
    id: 't1',
    code: '001',
    colorKey: 'a',
    textureUrl: '/assets/library/m_cafe0.webp',
    statusLine: 'Waiting',
    title: 'Corner Coffee',
    onTap: vi.fn(),
    ...overrides,
  };
}

function renderBands(
  activeBands: GuestBandItem[],
  completedBands: GuestBandItem[],
  extra: Partial<Parameters<typeof GuestPassBandsView>[0]> = {},
) {
  const { container } = render(
    <GuestPassBandsView
      locale="en"
      headerTitle="Qalart"
      headerSubtitle="Guest"
      menuLabel="Menu"
      searchBtnLabel="Search"
      closeSearchLabel="Close search"
      searchPlaceholder="Search passes"
      completedHeading="Completed"
      emptyTitle="No active passes"
      emptyBody="Scan a code to join"
      activeBands={activeBands}
      completedBands={completedBands}
      {...extra}
    />,
  );
  return container.querySelector('.gls') as HTMLElement;
}

const STORE: Store = {
  id: 's_1',
  ownerUid: 'u_1',
  displayName: 'Warm Oven',
  specialty: 'cafe_bakery',
  phone: '',
  address: '',
  openingHours: '08:00 - 22:00',
  locale: 'en',
  currency: 'USD',
  queueMode: 'product_menu',
  themeMode: 'light',
  subQueuePickerEnabled: false,
  allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
  printerIp: null,
  printerPort: 9100,
  receiptFooter: '',
  createdAtMs: 0,
  updatedAtMs: 0,
};

/** A ticket number whose random picture has this colour. */
function seqWithColour(colorKey: string): number {
  for (let seq = 0; seq < 200; seq += 1) {
    if (lookForTicket(makeGuestState('x', seq, 'completed', 1).ticket, [], 'cafe_bakery').colorKey === colorKey) {
      return seq;
    }
  }
  throw new Error(`no ticket with colour ${colorKey}`);
}

function makeGuestState(
  id: string,
  ticketSeq: number,
  status: 'waiting' | 'completed',
  completedAtMs: number | null,
): GuestTicketStateResponse {
  return {
    ticket: {
      id,
      queueId: 'q_1',
      subQueueId: null,
      ticketSeq,
      eventSeq: 1,
      code: `#00${ticketSeq}`,
      status,
      guestName: 'Sara',
      locale: 'en',
      calledByIdentity: null,
      sortOrder: ticketSeq,
      createdAtMs: 1_700_000_000_000,
      calledAtMs: null,
      enRouteAtMs: null,
      completedAtMs,
      cancelledAtMs: null,
    },
    queue: {
      id: 'q_1',
      name: 'Bakery Counter',
      code: 'BAK123',
      status: 'open',
      capacity: null,
      version: 3,
      nowServingSeq: 1,
      createdAtMs: 1_700_000_000_000,
    },
    store: STORE,
    aheadCount: 0,
    ticketToken: `tok_${id}`,
  } as GuestTicketStateResponse;
}

function renderGuestQueue(cachedTicketStates: GuestTicketStateResponse[]) {
  const onSurfaceChange = vi.fn();
  const alertsBridge = {
    getFcmToken: vi.fn(async () => null),
    onFcmTokenRefreshed: vi.fn(() => () => undefined),
    onEnRouteFromNotification: vi.fn(() => () => undefined),
    startTicketTracking: vi.fn(async () => true),
    stopTicketTracking: vi.fn(async () => true),
    syncTrackedTickets: vi.fn(async () => true),
    markEnRoute: vi.fn(async () => true),
    stopAlertFeedback: vi.fn(),
    playChimePreview: vi.fn(),
  } as unknown as QalartAlertsBridge;
  render(
    <GuestQueueView
      locale="en"
      notificationsEnabled
      queueRepository={{} as QueueRepository}
      alertsBridge={alertsBridge}
      cachedTicketStates={cachedTicketStates}
      onSurfaceChange={onSurfaceChange}
    />,
  );
  return onSurfaceChange;
}

describe('guest home is one colour from the top edge to its first ticket', () => {
  it('takes the first completed band when there are no active tickets, and the heading carries its colour', () => {
    const root = renderBands(
      [],
      [
        makeBand({ id: 'done-c', colorKey: 'c', done: true }),
        makeBand({ id: 'done-a', colorKey: 'a', done: true }),
      ],
    );
    expect(root).toHaveClass('gls', 'on', 'k-c');
    const heading = screen.getByText('Completed').parentElement as HTMLElement;
    expect(heading).toHaveClass('tabb', 'k-c');
    expect(heading.textContent).toContain('2');
  });

  it('takes the first active band when there are active tickets, while the heading keeps the first completed colour', () => {
    const root = renderBands(
      [makeBand({ id: 'act-e', colorKey: 'e' }), makeBand({ id: 'act-b', colorKey: 'b' })],
      [makeBand({ id: 'done-c', colorKey: 'c', done: true })],
    );
    expect(root).toHaveClass('gls', 'on', 'k-e');
    expect(root).not.toHaveClass('k-c');
    const heading = screen.getByText('Completed').parentElement as HTMLElement;
    expect(heading).toHaveClass('tabb', 'k-c');
  });

  it('has no colour class in the empty state', () => {
    const root = renderBands([], []);
    expect(root).not.toHaveClass('on');
    expect(root.className).not.toMatch(/\bk-/);
  });

  it('has no colour class in the search state', () => {
    const root = renderBands(
      [makeBand({ id: 'act-e', colorKey: 'e' })],
      [makeBand({ id: 'done-c', colorKey: 'c', done: true })],
      { searchOpen: true, searchQuery: 'cafe' },
    );
    expect(root).not.toHaveClass('on');
    expect(root.className).not.toMatch(/\bk-/);
  });

  it('reports a dark completed lead as light status-bar icons', async () => {
    // c is dark plum, a is light cream.
    const onSurfaceChange = renderGuestQueue([
      makeGuestState('done-light', seqWithColour('a'), 'completed', 1_000),
      makeGuestState('done-dark', seqWithColour('c'), 'completed', 2_000),
    ]);
    await waitFor(() => expect(onSurfaceChange).toHaveBeenCalled());
    expect(onSurfaceChange.mock.calls.at(-1)?.[0]).toBe('c');
    expect(SURFACE_COLORS.c.fg).toBe('#FFE9CF');
  });

  it('reports a light completed lead as dark status-bar icons', async () => {
    const onSurfaceChange = renderGuestQueue([
      makeGuestState('done-dark', seqWithColour('c'), 'completed', 1_000),
      makeGuestState('done-light', seqWithColour('a'), 'completed', 2_000),
    ]);
    await waitFor(() => expect(onSurfaceChange).toHaveBeenCalled());
    expect(onSurfaceChange.mock.calls.at(-1)?.[0]).toBe('a');
    expect(SURFACE_COLORS.a.fg).toBe('#2A1608');
  });
});
