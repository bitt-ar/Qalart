import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SUPPORTED_LOCALES,
  t,
  type GuestTicketStateResponse,
  type MainQueue,
  type QueueRepository,
  type QueueStateResponse,
  type Store,
  type StoreRepository,
  type Ticket,
} from '@qalart/shared';
import { CounterSignView } from '@/components/CounterSignView';
import { GuestQueueView } from '@/components/GuestQueueView';
import { ActiveQueueLivePanel } from '@/components/OperatorQueuesView';
import { QALART_FX_COUNTER_AST } from '@/components/QalartArt';
import { QalartApp } from '@/components/QalartApp';
import type { AuthBridge } from '@/lib/auth';
import { D1Adapter, D1AdapterError } from '@/lib/d1-adapter';
import * as configModule from '@/lib/config';
import * as sseClientModule from '@/lib/sse-client';

const SAMPLE_STORE: Store = {
  id: 'store_abc',
  ownerUid: 'uid-1',
  displayName: 'Garden Bistro',
  specialty: 'cafe',
  phone: '',
  address: '',
  openingHours: '08:00 - 22:00',
  locale: 'en',
  currency: 'USD',
  queueMode: 'standard',
  themeMode: 'light',
  subQueuePickerEnabled: false,
  allowGuestOrders: false,
  allowJoinWithoutOrdering: true,
  printerIp: null,
  printerPort: 9100,
  receiptFooter: '',
  createdAtMs: 1_766_000_000_000,
  updatedAtMs: 1_766_000_000_000,
};

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q_main_1',
    operatorId: 'uid-1',
    teamId: null,
    name: 'Main Counter',
    code: 'ABC234',
    inviteToken: 'inv_initial_token_123456',
    status: 'open',
    capacity: 30,
    version: 1,
    nextTicketSeq: 5,
    nowServingSeq: 0,
    createdAtMs: 1_766_000_000_000,
    closedAtMs: null,
    waitingCount: 3,
    servingCount: 0,
    ...overrides,
  };
}

function makeTicket(seq: number, overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: `tk_${seq}`,
    queueId: 'q_main_1',
    subQueueId: null,
    ticketSeq: seq,
    eventSeq: 1,
    code: `#${String(seq).padStart(3, '0')}`,
    status: 'waiting',
    guestDeviceId: `dev_guest_${seq}`,
    guestName: `Guest ${seq}`,
    locale: 'en',
    alarmMode: false,
    calledByIdentity: null,
    orderTotalMinor: 0,
    sortOrder: seq,
    createdAtMs: 1_766_000_000_000 + seq * 1000,
    calledAtMs: null,
    enRouteAtMs: null,
    completedAtMs: null,
    cancelledAtMs: null,
    ...overrides,
  };
}

function makeAuthBridge(): AuthBridge {
  return {
    signInWithGoogle: vi.fn().mockResolvedValue({
      ok: true,
      session: { idToken: 'tok', uid: 'uid-1', email: 'op@example.test', displayName: 'Owner' },
    }),
    getIdToken: vi.fn().mockResolvedValue('tok'),
    signOut: vi.fn().mockResolvedValue(undefined),
  };
}

function makeStoreRepo(): StoreRepository {
  return {
    getMyStore: vi.fn().mockResolvedValue(SAMPLE_STORE),
    updateMyStore: vi.fn().mockResolvedValue(SAMPLE_STORE),
    deleteAccount: vi.fn(async () => {}),
  };
}

describe('Standard Queue Mode client seams (Ticket #17)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('creates a Main Queue via + arc, opens active queue chip options, pauses/resumes, rotates invite, and closes', async () => {
    let queue = makeQueue({ waitingCount: 0, version: 1 });
    const queueRepo: QueueRepository = {
      createQueue: vi.fn().mockImplementation(async (input) => {
        queue = makeQueue({ name: input.name, capacity: input.capacity ?? null, version: 1, waitingCount: 0 });
        return queue;
      }),
      listQueues: vi.fn().mockResolvedValue([]),
      getQueueState: vi.fn().mockImplementation(async () => ({
        queue,
        tickets: [],
        waitingCount: 0,
        servingCount: 0,
      })),
      updateQueue: vi.fn().mockImplementation(async (_id, patch) => {
        queue = { ...queue, ...patch, version: queue.version + 1 };
        return queue;
      }),
      rotateInviteToken: vi.fn().mockImplementation(async () => {
        queue = {
          ...queue,
          code: 'XYZ789',
          inviteToken: 'inv_rotated_token_999999',
          version: queue.version + 1,
        };
        return queue;
      }),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      lookupPublicQueue: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      switchTicketSubQueue: vi.fn(),
      joinQueueAsGuest: vi.fn(),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={makeAuthBridge()}
        storeRepository={makeStoreRepo()}
        queueRepository={queueRepo}
      />,
    );

    // No-queue top bar matches the approved prototype: Menu + inert store title + QR only.
    const header = screen.getByRole('banner');
    expect(header.querySelectorAll('button')).toHaveLength(3);
    expect(within(header).getByRole('button', { name: 'Menu' })).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: 'QR code' })).toBeInTheDocument();
    expect(within(header).queryByRole('button', { name: 'All queues' })).not.toBeInTheDocument();
    expect(within(header).queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
    expect(within(header).queryByRole('button', { name: 'Scan QR' })).not.toBeInTheDocument();

    // Create Main Queue via single tap on + FAB (long-press / right-click opens full menu).
    fireEvent.click(screen.getByRole('button', { name: 'Quick actions' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /Main Queue/i }));
    const createDialog = await screen.findByRole('dialog', { name: 'New Main Queue' });
    fireEvent.change(within(createDialog).getByLabelText('Queue Name'), {
      target: { value: 'Morning Counter' },
    });
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Create Queue' }));

    expect(await screen.findByTestId('active-queue-chip')).toHaveTextContent('Morning Counter');

    // Active queue chip opens quick options sheet.
    fireEvent.click(screen.getByTestId('active-queue-chip'));
    const optionsDialog = await screen.findByRole('dialog', { name: 'Queue Options' });
    for (const label of ['QR code', 'TV display', 'Pause', 'Settings', 'All queues', 'Close queue']) {
      expect(within(optionsDialog).getByRole('button', { name: label })).toBeInTheDocument();
    }

    // Pause queue via options sheet.
    fireEvent.click(within(optionsDialog).getByRole('button', { name: 'Pause' }));
    await waitFor(() => {
      expect(queueRepo.updateQueue).toHaveBeenCalledWith('q_main_1', { status: 'paused' });
      expect(screen.getByTestId('operator-hero-card')).toHaveTextContent('Paused');
    });

    // Open QR sheet and rotate invite token; raw inv_ token is never displayed.
    fireEvent.click(screen.getByTestId('active-queue-chip'));
    const reopenOptionsDialog = await screen.findByRole('dialog', { name: 'Queue Options' });
    fireEvent.click(within(reopenOptionsDialog).getByRole('button', { name: 'QR code' }));
    const qrDialog = await screen.findByRole('dialog', { name: 'QR code' });
    expect(within(qrDialog).getByText('ABC234')).toBeInTheDocument();
    expect(within(qrDialog).queryByText('inv_initial_token_123456')).not.toBeInTheDocument();
    expect(qrDialog.textContent).not.toContain('inv_');
    fireEvent.click(within(qrDialog).getByRole('button', { name: 'Generate New Code' }));
    expect(await within(qrDialog).findByText('XYZ789')).toBeInTheDocument();
    expect(within(qrDialog).queryByText('New code generated')).not.toBeInTheDocument();
    expect(within(qrDialog).queryByText('ABC234')).not.toBeInTheDocument();
    expect(within(qrDialog).queryByText('inv_rotated_token_999999')).not.toBeInTheDocument();
    expect(qrDialog.textContent).not.toContain('inv_');
    // Bottom sheets have no × close button; dismiss via scrim tap.
    expect(within(qrDialog).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    fireEvent.click(qrDialog);

    // Close queue with confirmation.
    fireEvent.click(screen.getByTestId('active-queue-chip'));
    fireEvent.click(screen.getByRole('button', { name: 'Close queue' }));
    const confirmDialog = await screen.findByRole('dialog', { name: 'Close this queue?' });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Close queue' }));
    await waitFor(() => {
      expect(queueRepo.updateQueue).toHaveBeenCalledWith('q_main_1', { status: 'closed' });
    });
  });

  it('opens Queues directory options via long-press and right-click with zero 3-dots buttons', async () => {
    const q1 = makeQueue({ id: 'q_1', name: 'Bakery Line', code: 'BAK123', waitingCount: 2 });
    const q2 = makeQueue({ id: 'q_2', name: 'Pickup Desk', code: 'PCK456', status: 'paused', waitingCount: 1 });
    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn().mockResolvedValue([q1, q2]),
      getQueueState: vi.fn().mockResolvedValue({ queue: q1, tickets: [], waitingCount: 2, servingCount: 0 }),
      updateQueue: vi.fn().mockResolvedValue(q1),
      rotateInviteToken: vi.fn().mockResolvedValue(q1),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      lookupPublicQueue: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      switchTicketSubQueue: vi.fn(),
      joinQueueAsGuest: vi.fn(),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
    };

    const { container } = render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={makeAuthBridge()}
        storeRepository={makeStoreRepo()}
        queueRepository={queueRepo}
      />,
    );

    // Navigate to Queues directory sub-screen via top-bar store button (.q-store).
    fireEvent.click(await screen.findByRole('button', { name: 'All queues' }));
    const card1 = await screen.findByTestId('queue-card-BAK123');
    const card2 = screen.getByTestId('queue-card-PCK456');

    // Sub-screen MUST hide shell .top-bar and .bottom-nav (v3 Page renders its own header.ph2).
    expect(container.querySelector('.top-bar')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).not.toBeInTheDocument();

    // v3 Queues Directory follows prototype SC.dir: clean card footer has QR + menu icon button (no literal ellipsis chars).
    expect(container.textContent).not.toContain('⋯');
    expect(container.textContent).not.toContain('⋮');
    expect(screen.getByTestId('queue-dir-more-BAK123')).toBeInTheDocument();

    // Long-press opens options sheet on BAK123.
    vi.useFakeTimers();
    try {
      fireEvent.pointerDown(card1);
      act(() => {
        vi.advanceTimersByTime(520);
      });
      fireEvent.pointerUp(card1);
    } finally {
      vi.useRealTimers();
    }

    const menu1 = await screen.findByRole('dialog', { name: 'Queue Options' });
    expect(within(menu1).getByText('Bakery Line')).toBeInTheDocument();
    expect(within(menu1).getByRole('button', { name: 'QR code' })).toBeInTheDocument();
    expect(within(menu1).getByRole('button', { name: 'TV display' })).toBeInTheDocument();
    expect(within(menu1).getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(within(menu1).getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(within(menu1).getByRole('button', { name: 'Close queue' })).toBeInTheDocument();
    expect(within(menu1).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    fireEvent.click(menu1);

    // Right-click opens options sheet on PCK456 (paused -> shows Resume).
    fireEvent.contextMenu(card2);
    const menu2 = await screen.findByRole('dialog', { name: 'Queue Options' });
    expect(within(menu2).getByText('Pickup Desk')).toBeInTheDocument();
    expect(within(menu2).getByRole('button', { name: 'Resume' })).toBeInTheDocument();
  });

  it('supports out-of-order Call & Complete, Move to Back, and Ban Device on Operator Home', async () => {
    let queue = makeQueue({ version: 4, nowServingSeq: 0, waitingCount: 3 });
    let tickets: Ticket[] = [makeTicket(1), makeTicket(2), makeTicket(5)];

    const getState = (): QueueStateResponse => ({
      queue: {
        ...queue,
        waitingCount: tickets.filter((tk) => tk.status === 'waiting').length,
        servingCount: tickets.filter((tk) => tk.status === 'called' || tk.status === 'en_route').length,
      },
      tickets: [...tickets],
      waitingCount: tickets.filter((tk) => tk.status === 'waiting').length,
      servingCount: tickets.filter((tk) => tk.status === 'called' || tk.status === 'en_route').length,
    });

    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn().mockImplementation(async () => [queue]),
      getQueueState: vi.fn().mockImplementation(async () => getState()),
      updateQueue: vi.fn(),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn().mockImplementation(async (_qid, tid) => {
        const target = tickets.find((tk) => tk.id === tid)!;
        tickets = tickets.map((tk) =>
          tk.id === tid ? { ...tk, status: 'called', eventSeq: tk.eventSeq + 1 } : tk,
        );
        queue = { ...queue, nowServingSeq: target.ticketSeq, version: queue.version + 1 };
        return { ticket: tickets.find((tk) => tk.id === tid)!, queue };
      }),
      completeTicket: vi.fn().mockImplementation(async (_qid, tid) => {
        tickets = tickets.map((tk) =>
          tk.id === tid ? { ...tk, status: 'completed', eventSeq: tk.eventSeq + 1 } : tk,
        );
        queue = { ...queue, version: queue.version + 1 };
        return { ticket: tickets.find((tk) => tk.id === tid)!, queue };
      }),
      moveTicketToBack: vi.fn().mockImplementation(async (_qid, tid) => {
        const maxSort = Math.max(...tickets.map((tk) => tk.sortOrder));
        tickets = tickets
          .map((tk) => (tk.id === tid ? { ...tk, status: 'waiting' as const, sortOrder: maxSort + 1 } : tk))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        queue = { ...queue, version: queue.version + 1 };
        return { ticket: tickets.find((tk) => tk.id === tid)!, queue };
      }),
      banTicketDevice: vi.fn().mockImplementation(async (_qid, tid) => {
        tickets = tickets.map((tk) => (tk.id === tid ? { ...tk, status: 'cancelled' } : tk));
        queue = { ...queue, version: queue.version + 1 };
        return { ticket: tickets.find((tk) => tk.id === tid)!, queue };
      }),
      lookupPublicQueue: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      switchTicketSubQueue: vi.fn(),
      joinQueueAsGuest: vi.fn(),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialQueueListView
        initialOnboardingDone
        initialRole="operator"
        authBridge={makeAuthBridge()}
        storeRepository={makeStoreRepo()}
        queueRepository={queueRepo}
      />,
    );

    await screen.findByTestId('ticket-row-#005');
    fireEvent.contextMenu(screen.getByTestId('ticket-row-#005').querySelector('.str')!);
    fireEvent.click(within(await screen.findByTestId('ticket-actions-sheet')).getByRole('button', { name: 'Call' }));
    await waitFor(() => {
      expect(queueRepo.callTicket).toHaveBeenCalledWith('q_main_1', 'tk_5');
    });

    // Complete #005 directly while #001 & #002 remain waiting in order.
    fireEvent.contextMenu(screen.getByTestId('operator-hero-card').querySelector('.hrt')!);
    fireEvent.click(within(await screen.findByTestId('ticket-actions-sheet')).getByRole('button', { name: 'Complete' }));
    await waitFor(() => {
      expect(queueRepo.completeTicket).toHaveBeenCalledWith('q_main_1', 'tk_5');
      expect(screen.queryByTestId('ticket-row-#005')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('operator-hero-card')).toHaveTextContent('001');
    expect(screen.getByTestId('ticket-row-#002')).toBeInTheDocument();

    // Move #001 to back.
    fireEvent.contextMenu(screen.getByTestId('operator-hero-card').querySelector('.hrt')!);
    fireEvent.click(within(await screen.findByTestId('ticket-actions-sheet')).getByRole('button', { name: 'Move to Back' }));
    await waitFor(() => {
      expect(queueRepo.moveTicketToBack).toHaveBeenCalledWith('q_main_1', 'tk_1');
    });

    // Ban #002 (now top hero after #001 moved to back) with confirmation.
    fireEvent.contextMenu(screen.getByTestId('operator-hero-card').querySelector('.hrt')!);
    fireEvent.click(within(await screen.findByTestId('ticket-actions-sheet')).getByRole('button', { name: 'Ban Device' }));
    const banDialog = await screen.findByRole('dialog', { name: 'Remove and ban device?' });
    fireEvent.click(within(banDialog).getByRole('button', { name: 'Ban Device' }));
    await waitFor(() => {
      expect(queueRepo.banTicketDevice).toHaveBeenCalledWith('q_main_1', 'tk_2');
      expect(screen.getByTestId('operator-hero-card')).not.toHaveTextContent('002');
    });
  });

  it('lets a Guest join by 6-char code, view live notched Ticket pass, refresh sliding token, and cancel', async () => {
    const initialState: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_guest_1',
        queueId: 'q_main_1',
        subQueueId: null,
        ticketSeq: 3,
        eventSeq: 1,
        code: '#003',
        status: 'waiting',
        guestName: 'Sara',
        locale: 'en',
        calledByIdentity: null,
        sortOrder: 3,
        createdAtMs: 1_766_000_000_000,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: {
        id: 'q_main_1',
        name: 'Garden Counter',
        code: 'ABC234',
        status: 'open',
        capacity: null,
        version: 4,
        nowServingSeq: 1,
        createdAtMs: 1_766_000_000_000,
      },
      aheadCount: 2,
      ticketToken: 'tok_sliding_1',
      reopened: false,
    };

    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn(),
      getQueueState: vi.fn(),
      updateQueue: vi.fn(),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      lookupPublicQueue: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      switchTicketSubQueue: vi.fn(),
      joinQueueAsGuest: vi.fn().mockResolvedValue(initialState),
      getGuestTicketState: vi.fn().mockResolvedValue({
        ...initialState,
        ticket: { ...initialState.ticket, status: 'called', eventSeq: 2 },
        aheadCount: 0,
        ticketToken: 'tok_sliding_2',
      }),
      cancelGuestTicket: vi.fn().mockResolvedValue({
        ...initialState,
        ticket: { ...initialState.ticket, status: 'cancelled', eventSeq: 3 },
        aheadCount: 0,
        ticketToken: 'tok_sliding_3',
      }),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="guest"
        queueRepository={queueRepo}
      />,
    );

    // Open Quick Join sheet from Guest Home empty state.
    fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));
    const joinDialog = await screen.findByRole('dialog', { name: 'Join a Queue' });

    // Join using lowercase 6-char code -> auto-uppercased.
    fireEvent.change(within(joinDialog).getByLabelText('6-Character Code'), {
      target: { value: 'abc234' },
    });
    fireEvent.change(within(joinDialog).getByLabelText('Your Name (optional)'), {
      target: { value: 'Sara' },
    });
    fireEvent.click(within(joinDialog).getByRole('button', { name: 'Join Queue' }));

    const pass = await screen.findByTestId('guest-ticket-card');
    // Guest pass is a sub-screen: .top-bar and .bottom-nav must be completely hidden.
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).not.toBeInTheDocument();
    expect(within(pass).getAllByText('#003').length).toBeGreaterThanOrEqual(1);
    const aheadStat = within(pass).getByText('Ahead of you').parentElement!;
    expect(within(aheadStat).getByText('2')).toBeInTheDocument();
    expect(within(pass).getByText('Wait time')).toBeInTheDocument();
    expect(within(pass).getByText('4 min')).toBeInTheDocument();
    expect(within(pass).getByText('Sound chime')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem('qalart.v2.activeTicketToken')).toBe('tok_sliding_1');
    });

    // Explicit refresh via status chip rotates sliding ticketToken and shows Called banner.
    fireEvent.click(within(pass).getByRole('button', { name: /Waiting — Refresh/i }));
    expect(await screen.findByText('It is your turn! Please head to the counter.')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem('qalart.v2.activeTicketToken')).toBe('tok_sliding_2');
    });

    // Leave queue (quiet danger button below card) with confirmation clears saved session.
    fireEvent.click(screen.getByRole('button', { name: 'Leave queue' }));
    const confirmDialog = await screen.findByRole('dialog', { name: 'Cancel your ticket?' });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Leave queue' }));

    expect((await screen.findAllByText('Cancelled')).length).toBeGreaterThanOrEqual(1);
    expect(within(pass).queryByText('Live pass')).not.toBeInTheDocument();
    expect(within(pass).queryByText('Sound chime')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem('qalart.v2.activeTicketToken')).toBeNull();
    });
  });

  it('wires D1Adapter queue and guest ticket endpoints with correct auth headers', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ queues: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const adapter = new D1Adapter({
      baseUrl: 'https://api.example.test',
      getIdToken: async () => 'op-jwt',
      fetchImpl: fetchMock,
    });

    await adapter.listQueues();
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
      'Bearer op-jwt',
    );

    await adapter.joinQueueAsGuest({ code: 'ABC234', guestDeviceId: 'dev_1234' });
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://api.example.test/api/public/queues/join');
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Authorization')).toBeNull();

    await adapter.getGuestTicketState('tk_1', 'guest-hmac-tok');
    expect(fetchMock.mock.calls[2]?.[0]).toBe('https://api.example.test/api/tickets/tk_1/state');
    expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('Authorization')).toBe(
      'Bearer guest-hmac-tok',
    );
  });

  it('closes the active queue cleanly and falls back to the next open queue (F6)', async () => {
    const q1 = makeQueue({ id: 'q_1', name: 'First Queue', code: 'FST111', waitingCount: 1 });
    const q2 = makeQueue({ id: 'q_2', name: 'Second Queue', code: 'SND222', waitingCount: 2 });
    const getQueueState = vi.fn().mockImplementation(async (id: string) => ({
      queue: id === 'q_1' ? q1 : q2,
      tickets: [],
      waitingCount: id === 'q_1' ? 1 : 2,
      servingCount: 0,
    }));
    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn().mockResolvedValue([q1, q2]),
      getQueueState,
      updateQueue: vi.fn().mockResolvedValue({ ...q1, status: 'closed', version: 2 }),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      lookupPublicQueue: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      switchTicketSubQueue: vi.fn(),
      joinQueueAsGuest: vi.fn(),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={makeAuthBridge()}
        storeRepository={makeStoreRepo()}
        queueRepository={queueRepo}
      />,
    );

    expect(await screen.findByTestId('active-queue-chip')).toHaveTextContent('First Queue');

    fireEvent.click(screen.getByTestId('active-queue-chip'));
    fireEvent.click(await screen.findByRole('button', { name: 'Close queue' }));
    const confirmDialog = await screen.findByRole('dialog', { name: 'Close this queue?' });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Close queue' }));

    await waitFor(() => {
      expect(queueRepo.updateQueue).toHaveBeenCalledWith('q_1', { status: 'closed' });
      expect(getQueueState).toHaveBeenCalledWith('q_2');
      expect(screen.getByTestId('active-queue-chip')).toHaveTextContent('Second Queue');
    });
  });

  function dispatchPointer(
    el: Element,
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
    init: { clientX?: number; pointerId?: number } = {},
  ) {
    const evt = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: init.clientX ?? 0,
    });
    Object.defineProperty(evt, 'pointerId', { value: init.pointerId ?? 1 });
    fireEvent(el, evt);
  }

  it('prevents SlideToComplete from firing on partial drag, drag-out-and-back, or lost pointer capture (D1/F1/F2)', () => {
    const queue = makeQueue({ nowServingSeq: 7, waitingCount: 1 });
    const serving = makeTicket(7, { status: 'called' });
    const onCompleteTicket = vi.fn();

    render(
      <ActiveQueueLivePanel
        locale="en"
        activeQueue={queue}
        queueState={{ queue, tickets: [serving], waitingCount: 0, servingCount: 1 }}
        busy={false}
        errorMessage={null}
        onOpenQueueMenu={vi.fn()}
        onOpenCreate={vi.fn()}
        onRefresh={vi.fn()}
        onCallTicket={vi.fn()}
        onCompleteTicket={onCompleteTicket}
        onMoveBackTicket={vi.fn()}
        onRequestBanTicket={vi.fn()}
      />,
    );

    const slider = screen.getByRole('button', { name: /Slide to complete #007/i });
    const setPointerCapture = vi.fn();
    Object.defineProperty(slider, 'setPointerCapture', { value: setPointerCapture, configurable: true });
    Object.defineProperty(slider, 'clientWidth', { value: 246, configurable: true }); // maxOffset = 200, threshold = 144

    // 1. Partial drag (40% = 80px) + release + trailing click must NOT complete.
    dispatchPointer(slider, 'pointerdown', { clientX: 10, pointerId: 1 });
    expect(setPointerCapture).toHaveBeenCalledWith(1);
    dispatchPointer(slider, 'pointermove', { clientX: 90, pointerId: 1 });
    dispatchPointer(slider, 'pointerup', { clientX: 90, pointerId: 1 });
    fireEvent.click(slider);
    expect(onCompleteTicket).not.toHaveBeenCalled();

    // 2. Drag out past 8px and return to 0 + release + trailing click must NOT complete.
    dispatchPointer(slider, 'pointerdown', { clientX: 10, pointerId: 2 });
    dispatchPointer(slider, 'pointermove', { clientX: 60, pointerId: 2 });
    dispatchPointer(slider, 'pointermove', { clientX: 10, pointerId: 2 });
    dispatchPointer(slider, 'pointerup', { clientX: 10, pointerId: 2 });
    fireEvent.click(slider);
    expect(onCompleteTicket).not.toHaveBeenCalled();

    // 3. Lost pointer capture mid-drag clears dragging class and does NOT complete.
    dispatchPointer(slider, 'pointerdown', { clientX: 10, pointerId: 3 });
    dispatchPointer(slider, 'pointermove', { clientX: 180, pointerId: 3 });
    expect(slider.className).toContain('dragging');
    dispatchPointer(slider, 'lostpointercapture', { pointerId: 3 });
    expect(slider.className).not.toContain('dragging');
    fireEvent.click(slider);
    expect(onCompleteTicket).not.toHaveBeenCalled();

    // 4. Full slide + trailing click completes EXACTLY ONCE (no double fire).
    dispatchPointer(slider, 'pointerdown', { clientX: 10, pointerId: 4 });
    dispatchPointer(slider, 'pointermove', { clientX: 170, pointerId: 4 });
    dispatchPointer(slider, 'pointerup', { clientX: 170, pointerId: 4 });
    fireEvent.click(slider);
    expect(onCompleteTicket).toHaveBeenCalledTimes(1);
    expect(onCompleteTicket).toHaveBeenCalledWith(serving);

    // 5. Clean tap (0 drag) & keyboard Enter/Space remain accessible.
    fireEvent.click(slider);
    expect(onCompleteTicket).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(slider, { key: 'Enter' });
    expect(onCompleteTicket).toHaveBeenCalledTimes(3);
    fireEvent.keyDown(slider, { key: ' ' });
    expect(onCompleteTicket).toHaveBeenCalledTimes(4);
  });

  it('supports leftward drag in Arabic RTL mode on SlideToComplete (F3)', () => {
    const queue = makeQueue({ nowServingSeq: 9, waitingCount: 1 });
    const serving = makeTicket(9, { status: 'called' });
    const onCompleteTicket = vi.fn();

    render(
      <div dir="rtl">
        <ActiveQueueLivePanel
          locale="ar"
          activeQueue={queue}
          queueState={{ queue, tickets: [serving], waitingCount: 0, servingCount: 1 }}
          busy={false}
          errorMessage={null}
          onOpenQueueMenu={vi.fn()}
          onOpenCreate={vi.fn()}
          onRefresh={vi.fn()}
          onCallTicket={vi.fn()}
          onCompleteTicket={onCompleteTicket}
          onMoveBackTicket={vi.fn()}
          onRequestBanTicket={vi.fn()}
        />
      </div>,
    );

    const slider = screen.getByRole('button', { name: /اسحب للإكمال #009/i });
    const knob = slider.querySelector('.q-slide-knob') as HTMLElement;
    Object.defineProperty(slider, 'clientWidth', { value: 246, configurable: true }); // maxOffset = 200, threshold = 144

    // Dragging RIGHT in RTL must NOT advance knob or complete.
    dispatchPointer(slider, 'pointerdown', { clientX: 20, pointerId: 1 });
    dispatchPointer(slider, 'pointermove', { clientX: 190, pointerId: 1 });
    expect(knob.style.transform).toMatch(/translateX\(-?0px\)/);
    dispatchPointer(slider, 'pointerup', { clientX: 190, pointerId: 1 });
    fireEvent.click(slider);
    expect(onCompleteTicket).not.toHaveBeenCalled();

    // Partial drag LEFT (100px < 144px) moves knob left and aborts without completing.
    dispatchPointer(slider, 'pointerdown', { clientX: 200, pointerId: 2 });
    dispatchPointer(slider, 'pointermove', { clientX: 100, pointerId: 2 });
    expect(knob.style.transform).toBe('translateX(-100px)');
    dispatchPointer(slider, 'pointerup', { clientX: 100, pointerId: 2 });
    fireEvent.click(slider);
    expect(onCompleteTicket).not.toHaveBeenCalled();

    // Full drag LEFT (170px >= 144px) completes ONCE even with trailing click.
    dispatchPointer(slider, 'pointerdown', { clientX: 200, pointerId: 3 });
    dispatchPointer(slider, 'pointermove', { clientX: 30, pointerId: 3 });
    expect(knob.style.transform).toBe('translateX(-170px)');
    dispatchPointer(slider, 'pointerup', { clientX: 30, pointerId: 3 });
    fireEvent.click(slider);
    expect(onCompleteTicket).toHaveBeenCalledTimes(1);
    expect(onCompleteTicket).toHaveBeenCalledWith(serving);
  });

  it('has clean SVG path children in QALART_FX_COUNTER_AST (F4)', () => {
    const [, , children] = QALART_FX_COUNTER_AST;
    expect(children).toHaveLength(3);
    for (const child of children) {
      expect(typeof child).not.toBe('string');
      expect(Array.isArray(child)).toBe(true);
      expect(child[0]).toBe('path');
    }
  });

  it('localizes fx-queue You badge and aria-label across all 6 locales (F5)', async () => {
    const joinedState: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_guest_ar',
        queueId: 'q_main_1',
        subQueueId: null,
        ticketSeq: 3,
        eventSeq: 1,
        code: '#003',
        status: 'waiting',
        guestName: 'Sara',
        locale: 'ar',
        calledByIdentity: null,
        sortOrder: 3,
        createdAtMs: 1_766_000_000_000,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: {
        id: 'q_main_1',
        name: 'Counter',
        code: 'ABC234',
        status: 'open',
        capacity: null,
        version: 1,
        nowServingSeq: 0,
        createdAtMs: 1_766_000_000_000,
      },
      aheadCount: 2,
      ticketToken: 'tok_loc_1',
      reopened: false,
    };

    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn(),
      getQueueState: vi.fn(),
      updateQueue: vi.fn(),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      joinQueueAsGuest: vi.fn().mockResolvedValue(joinedState),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
      switchTicketSubQueue: vi.fn(),
    };

    // Every locale provides non-empty localized guest.you and guest.peopleAheadAria.
    for (const loc of SUPPORTED_LOCALES) {
      expect(t(loc, 'guest.you').length).toBeGreaterThan(0);
      expect(t(loc, 'guest.peopleAheadAria')).toContain('{count}');
      if (loc !== 'en') {
        expect(t(loc, 'guest.you')).not.toBe('You');
        expect(t(loc, 'guest.peopleAheadAria')).not.toContain('people ahead of you');
      }
    }

    render(
      <GuestQueueView
        locale="ar"
        notificationsEnabled
        queueRepository={queueRepo}
        openJoinRequestSeq={1}
      />,
    );

    const dialog = await screen.findByRole('dialog', { name: t('ar', 'guest.joinTitle') });
    fireEvent.change(within(dialog).getByLabelText(t('ar', 'guest.codeLabel')), {
      target: { value: 'ABC234' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: t('ar', 'guest.joinBtn') }));

    const queueViz = await screen.findByRole('img', { name: '2 أشخاص أمامك' });
    expect(within(queueViz).getByText('أنت')).toBeInTheDocument();
  });

  it('stops Guest SSE, clears session and ticketState, and surfaces error on 403/401/404 during silent refresh (F2)', async () => {
    vi.spyOn(configModule, 'getApiBaseUrl').mockReturnValue('https://api.example.test');
    const closeSpy = vi.fn();
    let capturedOpts: sseClientModule.SseClientOptions | null = null;
    vi.spyOn(sseClientModule, 'createSseClient').mockImplementation((opts) => {
      capturedOpts = opts;
      return {
        close: closeSpy,
        getLastSeenVersion: () => opts.initialVersion ?? null,
        updateLastSeenVersion: vi.fn(),
      };
    });

    const joinedState: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_ban_1',
        queueId: 'q_main_1',
        subQueueId: null,
        ticketSeq: 4,
        eventSeq: 1,
        code: '#004',
        status: 'waiting',
        guestName: 'Alex',
        locale: 'en',
        calledByIdentity: null,
        sortOrder: 4,
        createdAtMs: 1_766_000_000_000,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: {
        id: 'q_main_1',
        name: 'Counter',
        code: 'ABC234',
        status: 'open',
        capacity: null,
        version: 1,
        nowServingSeq: 0,
        createdAtMs: 1_766_000_000_000,
      },
      aheadCount: 1,
      ticketToken: 'tok_ban_1',
      reopened: false,
    };

    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn(),
      getQueueState: vi.fn(),
      updateQueue: vi.fn(),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      joinQueueAsGuest: vi.fn().mockResolvedValue(joinedState),
      getGuestTicketState: vi.fn().mockRejectedValue(new D1AdapterError(403, 'Banned')),
      cancelGuestTicket: vi.fn(),
      switchTicketSubQueue: vi.fn(),
    };

    render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        queueRepository={queueRepo}
        openJoinRequestSeq={1}
      />,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.change(within(dialog).getByLabelText('6-Character Code'), {
      target: { value: 'ABC234' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Join Queue' }));

    expect(await screen.findByTestId('guest-ticket-card')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.localStorage.getItem('qalart.v2.activeTicketToken')).toBe('tok_ban_1');
      expect(capturedOpts).not.toBeNull();
    });

    // Trigger immediate sync (simulating reconnect) -> backend returns 403.
    await act(async () => {
      await capturedOpts!.onSyncRequired('reconnect');
    });

    await waitFor(() => {
      expect(closeSpy).toHaveBeenCalled();
      expect(window.localStorage.getItem('qalart.v2.activeTicketToken')).toBeNull();
      expect(screen.queryByTestId('guest-ticket-card')).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('This device cannot join this queue.');
    });

    vi.restoreAllMocks();
  });

  it('coalesces onEvent silent refreshes by 300ms while keeping onSyncRequired immediate and syncing initial queue version (F5)', async () => {
    vi.spyOn(configModule, 'getApiBaseUrl').mockReturnValue('https://api.example.test');
    const updateVersionSpy = vi.fn();
    let capturedOpts: sseClientModule.SseClientOptions | null = null;
    vi.spyOn(sseClientModule, 'createSseClient').mockImplementation((opts) => {
      capturedOpts = opts;
      return {
        close: vi.fn(),
        getLastSeenVersion: () => opts.initialVersion ?? null,
        updateLastSeenVersion: updateVersionSpy,
      };
    });

    const queue = makeQueue({ id: 'q_f5', version: 7, waitingCount: 1 });
    const getQueueState = vi.fn().mockResolvedValue({
      queue,
      tickets: [],
      waitingCount: 1,
      servingCount: 0,
    });

    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn().mockResolvedValue([queue]),
      getQueueState,
      updateQueue: vi.fn(),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
      joinQueueAsGuest: vi.fn(),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
      switchTicketSubQueue: vi.fn(),
      mintStreamToken: vi.fn().mockResolvedValue({
        streamToken: 'st_f5',
        expiresAtMs: Date.now() + 900_000,
        queueId: 'q_f5',
      }),
    };

    render(
      <QalartApp
        skipPreferencesLoad
        initialOnboardingDone
        initialRole="operator"
        authBridge={makeAuthBridge()}
        storeRepository={makeStoreRepo()}
        queueRepository={queueRepo}
      />,
    );

    await waitFor(() => {
      expect(getQueueState).toHaveBeenCalledTimes(1);
      expect(capturedOpts).not.toBeNull();
    });

    vi.useFakeTimers();
    try {
      // Rapid burst of 4 sequential SSE delta events -> coalesced into ONE refresh after 300ms.
      act(() => {
        capturedOpts!.onEvent?.({ type: 'queue_updated', queueId: 'q_f5', version: 8 });
        capturedOpts!.onEvent?.({ type: 'queue_updated', queueId: 'q_f5', version: 9 });
        capturedOpts!.onEvent?.({ type: 'queue_updated', queueId: 'q_f5', version: 10 });
        capturedOpts!.onEvent?.({ type: 'queue_updated', queueId: 'q_f5', version: 11 });
      });
      expect(getQueueState).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(299);
      });
      expect(getQueueState).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2);
      });
      expect(getQueueState).toHaveBeenCalledTimes(2);

      // onSyncRequired fires immediately (0ms delay) and cancels any pending debounced refresh.
      act(() => {
        capturedOpts!.onEvent?.({ type: 'queue_updated', queueId: 'q_f5', version: 12 });
        void capturedOpts!.onSyncRequired('version_gap');
      });
      expect(getQueueState).toHaveBeenCalledTimes(3);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      expect(getQueueState).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('dismisses the Guest Join sheet on Escape when idle and ignores Escape while busy (F1)', async () => {
    let resolveLookup!: (value: null) => void;
    const lookupPromise = new Promise<null>((resolve) => {
      resolveLookup = resolve;
    });

    const queueRepo: QueueRepository = {
      createQueue: vi.fn(),
      listQueues: vi.fn(),
      getQueueState: vi.fn(),
      updateQueue: vi.fn(),
      rotateInviteToken: vi.fn(),
      callTicket: vi.fn(),
      completeTicket: vi.fn(),
      moveTicketToBack: vi.fn(),
      banTicketDevice: vi.fn(),
      createSubQueue: vi.fn(),
      updateSubQueue: vi.fn(),
      deleteSubQueue: vi.fn(),
      restoreSubQueue: vi.fn(),
      lookupPublicQueue: vi.fn(),
      lookupPublicQueueDetails: vi.fn().mockReturnValue(lookupPromise),
      joinQueueAsGuest: vi.fn(),
      getGuestTicketState: vi.fn(),
      cancelGuestTicket: vi.fn(),
      switchTicketSubQueue: vi.fn(),
    };

    render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        queueRepository={queueRepo}
        openJoinRequestSeq={1}
      />,
    );

    await screen.findByRole('dialog', { name: 'Join a Queue' });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Join a Queue' })).not.toBeInTheDocument();
    });

    // Re-open, submit an in-flight join, and confirm Escape does not dismiss while busy.
    fireEvent.click(screen.getByRole('button', { name: 'Join Queue' }));
    const reopenedDialog = await screen.findByRole('dialog', { name: 'Join a Queue' });
    expect(reopenedDialog).toBeInTheDocument();
    fireEvent.change(within(reopenedDialog).getByLabelText('6-Character Code'), {
      target: { value: 'ABC234' },
    });
    fireEvent.click(within(reopenedDialog).getByRole('button', { name: 'Join Queue' }));

    await waitFor(() => {
      expect(queueRepo.lookupPublicQueueDetails).toHaveBeenCalledWith('ABC234');
    });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Join a Queue' })).toBeInTheDocument();

    await act(async () => {
      resolveLookup(null);
    });
  });

  it('shows dash on paused hero card with no active ticket and invokes onResumeQueue directly', () => {
    const pausedQueue = makeQueue({ id: 'q_paused', status: 'paused', nowServingSeq: 5, waitingCount: 2 });
    const completedTicket = makeTicket(5, { id: 'tk_done', queueId: 'q_paused', status: 'completed' });
    const onOpenQueueMenu = vi.fn();
    const onResumeQueue = vi.fn();

    render(
      <ActiveQueueLivePanel
        locale="en"
        activeQueue={pausedQueue}
        queueState={{
          queue: pausedQueue,
          subQueues: [],
          tickets: [completedTicket],
          waitingCount: 2,
          servingCount: 0,
        }}
        busy={false}
        errorMessage={null}
        onOpenQueueMenu={onOpenQueueMenu}
        onResumeQueue={onResumeQueue}
        onOpenCreate={vi.fn()}
        onRefresh={vi.fn()}
        onCallTicket={vi.fn()}
        onCompleteTicket={vi.fn()}
        onMoveBackTicket={vi.fn()}
        onRequestBanTicket={vi.fn()}
      />,
    );

    const hero = screen.getByTestId('operator-hero-card');
    expect(hero).toHaveTextContent('—');
    expect(hero).not.toHaveTextContent('#005');
    fireEvent.click(within(hero).getByRole('button', { name: 'Resume' }));
    expect(onResumeQueue).toHaveBeenCalledWith(pausedQueue);
    expect(onOpenQueueMenu).not.toHaveBeenCalled();
  });

  it('intercepts Android Hardware Back inside CounterSignView picture picker overlay', async () => {
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const parentBack = vi.fn(() => true);
    win.__QALART_HANDLE_BACK__ = parentBack;
    const onBack = vi.fn();

    try {
      render(
        <CounterSignView
          locale="en"
          storeName="Forest Cafe"
          queue={makeQueue({ id: 'q_cs', name: 'Main Bar', code: 'ABC234' })}
          onBack={onBack}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Change picture' }));
      expect(await screen.findByTestId('v3-picture-picker')).toBeInTheDocument();

      let handled = false;
      act(() => {
        handled = win.__QALART_HANDLE_BACK__?.() ?? false;
      });
      expect(handled).toBe(true);
      expect(parentBack).not.toHaveBeenCalled();
      expect(onBack).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.queryByTestId('v3-picture-picker')).not.toBeInTheDocument();
      });
      expect(screen.getByTestId('counter-sign-screen')).toBeInTheDocument();
      expect(win.__QALART_HANDLE_BACK__).toBe(parentBack);
    } finally {
      delete win.__QALART_HANDLE_BACK__;
    }
  });
});
