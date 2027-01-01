import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  SUPPORTED_LOCALES,
  t,
  type CatalogRepository,
  type MainQueue,
  type QueueDeltaEvent,
  type QueueRepository,
  type QueueStateResponse,
  type Store,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { AppShell } from '@/components/AppShell';
import { CounterSignView } from '@/components/CounterSignView';
import { StoreIdentitySheet } from '@/components/StoreIdentitySheet';
import { GuestQueueView } from '@/components/GuestQueueView';
import { TvBoardView } from '@/components/TvBoardView';
import { buildReceiptOptionsFromTicket, type QalartPrinterBridge } from '@/lib/printer';
import {
  pickNowServingTicket,
  sortTvWaitingList,
  type QalartTvBoardBridge,
} from '@/lib/tv-board';
import { lookForDisplay } from '@/v3/look';

const sseHandlers: {
  onEvent?: (ev: QueueDeltaEvent) => void;
  onStateChange?: (state: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed') => void;
  close?: ReturnType<typeof vi.fn>;
} = {};

vi.mock('@/lib/config', () => ({
  getApiBaseUrl: () => 'https://api.example.test',
}));

vi.mock('@/lib/sse-client', () => ({
  createSseClient: vi.fn(
    (opts: {
      onEvent?: (ev: QueueDeltaEvent) => void;
      onStateChange?: (state: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed') => void;
    }) => {
      const close = vi.fn();
      sseHandlers.onEvent = opts.onEvent;
      sseHandlers.onStateChange = opts.onStateChange;
      sseHandlers.close = close;
      return {
        close,
        getLastSeenVersion: () => 1,
        updateLastSeenVersion: () => undefined,
      };
    },
  ),
}));

function makeStore(): Store {
  return {
    id: 'store_1',
    ownerUid: 'uid-owner',
    displayName: 'Forest Cafe',
    specialty: 'cafe_bakery',
    phone: '+201001234567',
    address: '12 Garden St',
    openingHours: '08:00 - 22:00',
    locale: 'en',
    currency: 'USD',
    queueMode: 'product_menu',
    themeMode: 'light',
    subQueuePickerEnabled: true,
    allowGuestOrders: true,
    allowJoinWithoutOrdering: true,
    printerIp: '192.168.1.50',
    printerPort: 9100,
    receiptFooter: 'Thank you!',
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
  };
}

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q_1',
    operatorId: 'uid-owner',
    teamId: 'team_9',
    name: 'Main Counter',
    code: 'FOR123',
    inviteToken: 'inv_1234567890123456',
    status: 'open',
    capacity: null,
    version: 2,
    nextTicketSeq: 4,
    nowServingSeq: 1,
    createdAtMs: 1_700_000_000_000,
    closedAtMs: null,
    waitingCount: 2,
    servingCount: 1,
    ...overrides,
  };
}

function makeSubQueues(): SubQueue[] {
  return [
    {
      id: 'sq_1',
      queueId: 'q_1',
      operatorId: 'uid-owner',
      name: 'Table 1',
      code: 'TBL001',
      capacity: 1,
      manualRelease: false,
      availability: 'open',
      effectiveAvailability: 'open',
      activeCount: 1,
      waitingCount: 1,
      deletedAtMs: null,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
    },
  ];
}

function makeTickets(): Ticket[] {
  return [
    {
      id: 'tk_1',
      queueId: 'q_1',
      subQueueId: 'sq_1',
      ticketSeq: 1,
      eventSeq: 1,
      code: '#A-001',
      status: 'called',
      guestDeviceId: 'dev_1',
      guestName: 'Sara',
      locale: 'ar',
      alarmMode: false,
      calledByIdentity: 'Counter 2',
      orderItems: [
        {
          itemId: 'item_1',
          variantId: null,
          variantLabel: null,
          name: 'Matcha Latte',
          foodArt: 'matcha_cup',
          imagePath: null,
          qty: 2,
          unitPriceMinor: 450,
          lineTotalMinor: 900,
        },
      ],
      orderTotalMinor: 900,
      pendingChange: null,
      sortOrder: 1,
      createdAtMs: 1_700_000_000_000,
      calledAtMs: 1_700_000_001_000,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    },
    {
      id: 'tk_2',
      queueId: 'q_1',
      subQueueId: 'sq_1',
      ticketSeq: 2,
      eventSeq: 1,
      code: '#A-002',
      status: 'waiting',
      guestDeviceId: 'dev_2',
      guestName: 'Omar',
      locale: 'en',
      alarmMode: false,
      calledByIdentity: null,
      orderItems: [],
      orderTotalMinor: 0,
      pendingChange: null,
      sortOrder: 2,
      createdAtMs: 1_700_000_002_000,
      calledAtMs: null,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    },
  ];
}

function makeQueueRepo(state: QueueStateResponse): QueueRepository {
  return {
    createQueue: vi.fn(),
    listQueues: vi.fn(async () => [state.queue]),
    getQueueState: vi.fn(async () => state),
    updateQueue: vi.fn(),
    rotateInviteToken: vi.fn(),
    callTicket: vi.fn(async (_qId: string, tId: string) => {
      const target = state.tickets.find((tk) => tk.id === tId) ?? state.tickets[0]!;
      return {
        ticket: { ...target, status: 'called' as const, calledByIdentity: 'Barista Ali' },
        queue: { ...state.queue, version: state.queue.version + 1 },
      };
    }),
    completeTicket: vi.fn(),
    moveTicketToBack: vi.fn(),
    banTicketDevice: vi.fn(),
    createSubQueue: vi.fn(),
    updateSubQueue: vi.fn(),
    deleteSubQueue: vi.fn(),
    restoreSubQueue: vi.fn(),
    lookupPublicQueue: vi.fn(),
    lookupPublicQueueDetails: vi.fn(),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
    mintStreamToken: vi.fn(async (queueId: string) => ({
      streamToken: 'str_tok_test',
      expiresAtMs: Date.now() + 60_000,
      queueId,
    })),
  };
}

function makeCatalogRepo(): CatalogRepository {
  return {
    getCatalog: vi.fn(async () => ({ categories: [], items: [] })),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    deleteItem: vi.fn(),
    bulkItems: vi.fn(),
    importCsvRows: vi.fn(),
    mintImageUploadToken: vi.fn(),
  };
}

function makeMockPrinterBridge(): QalartPrinterBridge {
  return {
    printReceipt: vi.fn(async () => ({ ok: true, mode: 'thermal' as const, ip: '192.168.1.50', port: 9100 })),
    testPrint: vi.fn(async () => ({ ok: true, mode: 'pdf' as const, fallbackReason: 'unreachable' })),
    printKitchenTicket: vi.fn(async () => ({ ok: true, mode: 'thermal' as const, ip: '192.168.1.50', port: 9100 })),
    printQrPoster: vi.fn(async (opts) => ({
      ok: true,
      mode: 'pdf' as const,
      size: opts.size,
      joinPayload: `https://qalart.quantomatter.uk/j/${opts.code.toUpperCase()}`,
    })),
  };
}

function makeMockTvBoardBridge(): QalartTvBoardBridge {
  return {
    start: vi.fn(async () => ({
      ok: true,
      ip: '192.168.1.24',
      port: 2000,
      token: 'sess_tok_abc123',
      url: 'http://192.168.1.24:2000/board/sess_tok_abc123/',
      detectedIps: ['192.168.1.24', '10.0.0.14'],
      setupQrSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>',
    })),
    stop: vi.fn(async () => ({ ok: true })),
    pushState: vi.fn(async () => ({ ok: true, clients: 2 })),
    announceCall: vi.fn(async () => ({ ok: true, expiresAtMs: Date.now() + 10_000, clients: 2 })),
  };
}

async function openHeroOptions() {
  const tap = screen.getByTestId('operator-hero-card').querySelector('.tap');
  if (!tap) throw new Error('Missing hero tap button');
  fireEvent.pointerDown(tap);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 520));
  });
  fireEvent.pointerUp(tap);
}

describe('Ticket #26: QalartPrinter & QalartTvBoard', () => {
  it('populates printer and tv i18n keys across all 6 locales', () => {
    const keys = [
      'printer.sectionTitle',
      'printer.testPrint',
      'printer.printReceipt',
      'printer.printStand',
      'printer.sizeA4',
      'printer.sizeA5',
      'printer.sizeTableTent',
      'tv.title',
      'tv.broadcast',
      'tv.offlineBanner',
      'tv.otherIps',
    ] as const;
    for (const locale of SUPPORTED_LOCALES) {
      for (const key of keys) {
        const value = t(locale, key);
        expect(value, `Missing ${key} for ${locale}`).toBeTruthy();
        expect(value).not.toBe(key);
      }
    }
  });

  it('builds localized 80mm receipt payload from a Ticket with local wall-clock timestamp', () => {
    const ticket = makeTickets()[0]!;
    const sampleDate = new Date(2026, 4, 15, 9, 7); // 2026-05-15 09:07 local time
    const opts = buildReceiptOptionsFromTicket({
      storeName: 'Forest Cafe',
      receiptFooter: 'Thanks!',
      queueName: 'Main Counter',
      subQueueName: 'Table 1',
      currency: 'USD',
      locale: 'ar',
      ticket,
      printerIp: '192.168.1.50',
      printerPort: 9100,
      now: sampleDate,
    });
    expect(opts.ticketCode).toBe('#A-001');
    expect(opts.subQueueName).toBe('Table 1');
    expect(opts.locale).toBe('ar');
    expect(opts.timestamp).toBe('2026-05-15 09:07');
    expect(opts.items).toHaveLength(1);
    expect(opts.items?.[0]?.qty).toBe(2);
    expect(opts.printerIp).toBe('192.168.1.50');
    expect(opts.printerPort).toBe(9100);
  });

  it('runs printer testPrint from StoreIdentitySheet and reports PDF fallback', async () => {
    const user = userEvent.setup();
    const printer = makeMockPrinterBridge();
    render(
      <StoreIdentitySheet
        locale="en"
        store={makeStore()}
        printerBridge={printer}
        onClose={() => undefined}
        onSave={async () => undefined}
      />,
    );

    const ipInput = screen.getByTestId('printer-ip-input');
    await user.clear(ipInput);
    await user.type(ipInput, '192.168.1.77');
    await user.click(screen.getByTestId('printer-test-btn'));

    await waitFor(() => {
      expect(printer.testPrint).toHaveBeenCalledWith(
        expect.objectContaining({
          storeName: 'Forest Cafe',
          printerIp: '192.168.1.77',
          printerPort: 9100,
        }),
      );
    });
    expect(screen.getByTestId('printer-test-status')).toHaveTextContent(/80mm PDF/i);
  });

  it('renders CounterSignView 1:1 with Sub-Queue selector and prints A4/A5/Table Tent posters with zero × button on bottom sheet', async () => {
    const user = userEvent.setup();
    const printer = makeMockPrinterBridge();
    render(
      <CounterSignView
        locale="en"
        storeName="Forest Cafe"
        queue={makeQueue()}
        subQueues={makeSubQueues()}
        printerBridge={printer}
        onBack={() => undefined}
      />,
    );

    await user.click(screen.getByTestId('counter-sign-subq-TBL001'));
    expect(screen.getByRole('button', { name: /Copy code/i })).toHaveTextContent('TBL001');
    expect(screen.getByRole('img', { name: /Table 1/i })).toHaveAttribute(
      'data-qr-payload',
      'https://qalart.quantomatter.uk/j/TBL001',
    );
    expect(screen.queryByText('{{CODE}}')).toBeNull();

    // v3 SC.sign keeps A4 / A5 / Table Tent selector inline with zero × close buttons
    const signScreen = screen.getByTestId('counter-sign-screen');
    expect(signScreen.querySelector('button[aria-label="Close"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Table Tent' }));
    await user.click(screen.getByTestId('open-poster-dialog-btn'));

    await waitFor(() => {
      expect(printer.printQrPoster).toHaveBeenCalledWith(
        expect.objectContaining({
          storeName: 'Forest Cafe',
          code: 'TBL001',
          size: 'table_tent',
        }),
      );
    });
  });

  it('starts TV Board from drawer, hides top-bar/bottom-nav, announces calls, shows offline banner, and stops immediately on team_kicked', async () => {
    const user = userEvent.setup();
    const queue = makeQueue();
    const state: QueueStateResponse = {
      queue,
      tickets: makeTickets(),
      subQueues: makeSubQueues(),
      waitingCount: 1,
      servingCount: 1,
    };
    const queueRepo = makeQueueRepo(state);
    const printer = makeMockPrinterBridge();
    const tvBoard = makeMockTvBoardBridge();

    const { container } = render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeCatalogRepo()}
        printerBridge={printer}
        tvBoardBridge={tvBoard}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument());

    // Print receipt from clean Ticket Actions sheet (long-press on hero)
    await openHeroOptions();
    await user.click(within(await screen.findByTestId('ticket-actions-sheet')).getByRole('button', { name: /Print receipt/i }));
    await waitFor(() => {
      expect(printer.printReceipt).toHaveBeenCalledWith(
        expect.objectContaining({ ticketCode: '#A-001', subQueueName: 'Table 1' }),
      );
    });

    // Print order prints the kitchen ticket, never a second receipt
    await openHeroOptions();
    await user.click(within(await screen.findByTestId('ticket-actions-sheet')).getByRole('button', { name: /Print order/i }));
    await waitFor(() => {
      expect(printer.printKitchenTicket).toHaveBeenCalledWith(
        expect.objectContaining({ ticketCode: '#A-001', subQueueName: 'Table 1' }),
      );
    });
    expect(printer.printReceipt).toHaveBeenCalledTimes(1);

    // Open drawer -> Fullscreen Display (TV Board sub-screen)
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));

    expect(screen.getByTestId('tv-board-screen')).toBeInTheDocument();
    // Strict shell rule: sub-screen hides .top-bar and .bottom-nav!
    expect(container.querySelector('.top-bar')).toBeNull();
    expect(container.querySelector('.bottom-nav')).toBeNull();

    // Start local Wi-Fi broadcast
    await user.click(screen.getByTestId('tv-broadcast-toggle'));
    await waitFor(() => {
      expect(tvBoard.start).toHaveBeenCalled();
      expect(screen.getByTestId('tv-lan-url')).toHaveTextContent('192.168.1.24:2000/board/sess_tok_abc123/');
    });
    await waitFor(() => {
      expect(tvBoard.pushState).toHaveBeenCalledWith(
        expect.objectContaining({
          storeName: 'Forest Cafe',
          queueCode: 'FOR123',
          nowServingCode: '#A-001',
        }),
      );
    });

    // Trigger cloud SSE disconnect -> offline banner appears & pushed to TV Board
    sseHandlers.onStateChange?.('reconnecting');
    await waitFor(() => {
      expect(screen.getByTestId('tv-offline-banner')).toBeInTheDocument();
      expect(tvBoard.pushState).toHaveBeenCalledWith(expect.objectContaining({ isOffline: true }));
    });

    // Go back home, open search and call ticket -> announceCall invoked with Caller Identity & 10s duration
    await user.click(screen.getByRole('button', { name: /back/i }));
    await waitFor(() => expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(screen.getByTestId('ticket-row-#A-002')).toBeInTheDocument());
    fireEvent.contextMenu(screen.getByTestId('ticket-row-#A-002').querySelector('.str')!);
    await user.click(within(await screen.findByTestId('ticket-actions-sheet')).getByRole('button', { name: 'Call' }));

    await waitFor(() => {
      expect(tvBoard.announceCall).toHaveBeenCalledWith(
        expect.objectContaining({
          ticketCode: '#A-002',
          subQueueName: 'Table 1',
          calledByIdentity: 'Barista Ali',
          durationMs: 10_000,
        }),
      );
    });

    // Simulate team_kicked SSE event -> stopLocalTvBoardIfHosting stops QalartTvBoard immediately!
    sseHandlers.onEvent?.({
      type: 'team_kicked',
      queueId: 'q_1',
      teamId: 'team_9',
      version: 9,
    });

    await waitFor(() => {
      expect(tvBoard.stop).toHaveBeenCalledTimes(1);
    });
  });

  it('D1: tracks hosted teamId across personal -> Team B switch, ignores unrelated Team A eviction, and stops on Team B kick', async () => {
    const user = userEvent.setup();
    const personalQueue = makeQueue({ id: 'q_personal', teamId: null, name: 'Personal Bar', code: 'PRS001' });
    const teamBQueue = makeQueue({ id: 'q_team_b', teamId: 'team_B', name: 'Team B Bar', code: 'TMB002' });
    const stateById: Record<string, QueueStateResponse> = {
      q_personal: {
        queue: personalQueue,
        tickets: makeTickets().map((tk) => ({ ...tk, queueId: 'q_personal' })),
        subQueues: [],
        waitingCount: 1,
        servingCount: 1,
      },
      q_team_b: {
        queue: teamBQueue,
        tickets: makeTickets().map((tk) => ({ ...tk, queueId: 'q_team_b' })),
        subQueues: [],
        waitingCount: 1,
        servingCount: 1,
      },
    };
    const queueRepo: QueueRepository = {
      ...makeQueueRepo(stateById.q_personal!),
      listQueues: vi.fn(async () => [personalQueue, teamBQueue]),
      getQueueState: vi.fn(async (id: string) => stateById[id] ?? stateById.q_personal!),
    };
    const tvBoard = makeMockTvBoardBridge();

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={tvBoard}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );

    await screen.findByText('Team B Bar');

    // Start TV Board while on Personal queue (teamId: null)
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    await user.click(screen.getByTestId('tv-broadcast-toggle'));
    await waitFor(() => expect(tvBoard.start).toHaveBeenCalledTimes(1));

    // Switch active queue to Team B mid-broadcast
    await user.click(screen.getByRole('button', { name: /back/i }));
    await user.click(await screen.findByText('Team B Bar'));
    await waitFor(() => {
      expect(tvBoard.pushState).toHaveBeenCalledWith(expect.objectContaining({ queueCode: 'TMB002' }));
    });

    // Eviction from unrelated Team A MUST NOT stop Team B's broadcast or clear UI!
    sseHandlers.onEvent?.({
      type: 'team_kicked',
      queueId: 'q_team_a',
      teamId: 'team_A',
      version: 10,
    });
    expect(tvBoard.stop).not.toHaveBeenCalled();

    // Eviction from Team B MUST stop QalartTvBoard AND show stopped toggle in UI!
    sseHandlers.onEvent?.({
      type: 'team_kicked',
      queueId: 'q_team_b',
      teamId: 'team_B',
      version: 11,
    });
    await waitFor(() => expect(tvBoard.stop).toHaveBeenCalledTimes(1));

    // Eviction from Team B navigates to Teams sub-screen; go back home to open Drawer -> TV Board and verify stopped UI
    await user.click(screen.getByRole('button', { name: /back/i }));
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    expect(screen.getByTestId('tv-broadcast-toggle')).not.toBeChecked();
  });

  it('D3: stops active TV Board on AppShell unmount and when switching role away from operator', async () => {
    const user = userEvent.setup();
    const state: QueueStateResponse = {
      queue: makeQueue({ teamId: null }),
      tickets: makeTickets(),
      subQueues: [],
      waitingCount: 1,
      servingCount: 1,
    };
    const queueRepo = makeQueueRepo(state);
    const tvBoard = makeMockTvBoardBridge();

    // Case 1: unmount while broadcasting
    const first = render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={tvBoard}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    await user.click(screen.getByTestId('tv-broadcast-toggle'));
    await waitFor(() => expect(tvBoard.start).toHaveBeenCalledTimes(1));

    first.unmount();
    expect(tvBoard.stop).toHaveBeenCalledTimes(1);

    // Case 2: role switches from operator -> guest while broadcasting
    const tvBoard2 = makeMockTvBoardBridge();
    const second = render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={tvBoard2}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    await user.click(screen.getByTestId('tv-broadcast-toggle'));
    await waitFor(() => expect(tvBoard2.start).toHaveBeenCalledTimes(1));

    second.rerender(
      <AppShell
        role="guest"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={tvBoard2}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );
    await waitFor(() => expect(tvBoard2.stop).toHaveBeenCalledTimes(1));
  });

  it('handles all serving/next rules: initial -> call #1 -> #1 confirms (en_route) + call #5 -> #5 serving, #2 next; #2 called + call #5 -> #2 stays serving, #5 marked Called', () => {
    const base = makeTickets()[0]!;
    const mk = (seq: number, status: Ticket['status'], calledAtMs: number | null = null): Ticket => ({
      ...base,
      id: `t${seq}`,
      ticketSeq: seq,
      code: `#${String(seq).padStart(3, '0')}`,
      status,
      sortOrder: seq,
      calledAtMs,
    });

    // 1. All waiting: 1, 2, 3, 4, 5, 6 -> serving = none, next = #001
    const allWaiting = [mk(3, 'waiting'), mk(1, 'waiting'), mk(2, 'waiting'), mk(4, 'waiting'), mk(5, 'waiting'), mk(6, 'waiting')];
    expect(pickNowServingTicket(allWaiting, 0)).toBeNull();
    expect(sortTvWaitingList(allWaiting, null).map((tk) => tk.code)).toEqual([
      '#001', '#002', '#003', '#004', '#005', '#006',
    ]);

    // 2. Call #1 -> serving = #001, next = #002
    const called1 = [mk(1, 'called', 1000), mk(2, 'waiting'), mk(3, 'waiting'), mk(4, 'waiting'), mk(5, 'waiting'), mk(6, 'waiting')];
    expect(pickNowServingTicket(called1, 1)?.code).toBe('#001');
    expect(sortTvWaitingList(called1, 't1').map((tk) => tk.code)).toEqual([
      '#002', '#003', '#004', '#005', '#006',
    ]);

    // 3. #1 confirmed (en_route), then operator calls #5 -> serving = #005, next = #002, #001 shown En Route
    const enRoute1Called5 = [
      mk(1, 'en_route', 1000),
      mk(2, 'waiting'),
      mk(3, 'waiting'),
      mk(4, 'waiting'),
      mk(5, 'called', 5000),
      mk(6, 'waiting'),
    ];
    const servingA = pickNowServingTicket(enRoute1Called5, 5);
    expect(servingA?.code).toBe('#005');
    expect(sortTvWaitingList(enRoute1Called5, servingA?.id).map((tk) => tk.code)).toEqual([
      '#002', '#003', '#004', '#006', '#001',
    ]);

    // Render TvBoardView for enRoute1Called5
    const viewA = render(
      <TvBoardView
        locale="en"
        storeName="Forest Cafe"
        queue={makeQueue({ nowServingSeq: 5 })}
        tickets={enRoute1Called5}
        lastAnnouncement={{ ticketCode: '#005', calledByIdentity: 'Counter 1' }}
        session={{
          broadcasting: false,
          url: null,
          ip: null,
          port: null,
          detectedIps: [],
          setupQrSvg: null,
          clients: 0,
          error: null,
        }}
        onBack={() => undefined}
        onToggleBroadcast={() => undefined}
      />,
    );
    expect(viewA.container.querySelector('.tvs .tva .dg')).toHaveTextContent('005');
    expect(
      Array.from(viewA.container.querySelectorAll('.tvs .tvb b')).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(['002', '003', '004', '006', '001 · En Route']);
    viewA.unmount();

    // 4. #2 still called (NOT confirmed yet), operator also calls #5 -> #002 stays serving, #005 marked Called first in UP NEXT
    const called2Called5 = [mk(5, 'called', 5000), mk(3, 'waiting'), mk(2, 'called', 1000), mk(4, 'waiting')];
    const servingB = pickNowServingTicket(called2Called5, 5);
    expect(servingB?.code).toBe('#002');
    const viewB = render(
      <TvBoardView
        locale="en"
        storeName="Forest Cafe"
        queue={makeQueue({ nowServingSeq: 5 })}
        tickets={called2Called5}
        lastAnnouncement={{ ticketCode: '#005', calledByIdentity: 'Counter 1' }}
        session={{
          broadcasting: false,
          url: null,
          ip: null,
          port: null,
          detectedIps: [],
          setupQrSvg: null,
          clients: 0,
          error: null,
        }}
        onBack={() => undefined}
        onToggleBroadcast={() => undefined}
      />,
    );
    expect(viewB.container.querySelector('.tvs .tva .dg')).toHaveTextContent('002');
    expect(viewB.getByTestId('tv-call-banner')).toHaveTextContent('005');
    expect(
      Array.from(viewB.container.querySelectorAll('.tvs .tvb b')).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(['005 · Called', '003', '004']);
  });

  it('caps .svn at 6 dots and shows +94 pill, 100 ahead, and 200 minutes when aheadCount = 100', () => {
    const queue = makeQueue({ code: 'HND100', name: 'Busy Line' });
    const { container } = render(
      <GuestQueueView
        locale="en"
        notificationsEnabled
        queueRepository={makeQueueRepo({
          queue,
          tickets: [],
          subQueues: [],
          waitingCount: 100,
          servingCount: 0,
        })}
        initialTicketState={{
          ticket: {
            ...makeTickets()[1]!,
            id: 'tk_101',
            code: '#101',
            ticketSeq: 101,
            sortOrder: 101,
            status: 'waiting',
          },
          queue: {
            id: queue.id,
            name: queue.name,
            code: queue.code,
            status: 'open',
            capacity: null,
            version: 1,
            nowServingSeq: 42,
            createdAtMs: 1_700_000_000_000,
          },
          store: {
            id: 'store_1',
            displayName: 'Forest Cafe',
            specialty: 'cafe_bakery',
            openingHours: '08:00 - 22:00',
            locale: 'en',
            currency: 'USD',
            queueMode: 'standard',
            subQueuePickerEnabled: false,
            allowGuestOrders: false,
            allowJoinWithoutOrdering: true,
          },
          aheadCount: 100,
          ticketToken: 'tok_100',
          reopened: false,
        }}
      />,
    );
    const rail = container.querySelector('.svn');
    expect(rail).not.toBeNull();
    expect(rail!.querySelectorAll('i')).toHaveLength(6);
    expect(rail!.querySelector('u')?.textContent).toBe('+94');
    expect(container.querySelector('.hro')?.textContent).toContain('100');
    expect(container.querySelector('.hro')?.textContent).toContain('200 minutes');
  });

  it('opens the standalone info guide page in TvBoardView with zero modal/green borders and exposes Voice/Chime controls', async () => {
    const user = userEvent.setup();
    const onToggleVoice = vi.fn();
    render(
      <TvBoardView
        locale="en"
        storeName="Forest Cafe"
        queue={makeQueue()}
        tickets={[]}
        voiceEnabled
        onToggleVoice={onToggleVoice}
        session={{
          broadcasting: false,
          url: null,
          ip: null,
          port: null,
          detectedIps: [],
          setupQrSvg: null,
          clients: 0,
          error: null,
        }}
        onBack={() => undefined}
        onToggleBroadcast={() => undefined}
      />,
    );

    const voiceToggle = screen.getByTestId('tv-voice-toggle');
    expect(voiceToggle).toBeChecked();
    await user.click(voiceToggle);
    expect(onToggleVoice).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('tv-chime-preview-btn')).toHaveTextContent(/Always on/i);

    const infoBtn = screen.getByTestId('tv-info-btn');
    expect(infoBtn.className).not.toContain('flat');
    await user.click(infoBtn);
    const page = screen.getByTestId('tv-info-page');
    expect(page).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(page.querySelector('.chip.mint')).toBeNull();
    expect(page).toHaveTextContent(/Unrestricted/i);
    expect(page).toHaveTextContent(/background/i);
    await user.click(page.querySelector('button[aria-label="Back"]') as HTMLElement);
    await waitFor(() => expect(screen.queryByTestId('tv-info-page')).toBeNull());
    const boardScreen = screen.getByTestId('tv-board-screen');
    expect(boardScreen).toBeInTheDocument();
    expect(boardScreen.classList.contains('q-screen-exit')).toBe(false);
  });

  it('hides Other Detected IPs when broadcasting is false and resets TV session when native onStopped fires', async () => {
    const user = userEvent.setup();
    const otherIpsLabel = t('en', 'tv.otherIps');
    const view = render(
      <TvBoardView
        locale="en"
        storeName="Forest Cafe"
        queue={makeQueue()}
        tickets={[]}
        session={{
          broadcasting: false,
          url: null,
          ip: null,
          port: null,
          detectedIps: ['192.168.1.24', '10.0.0.14'],
          setupQrSvg: null,
          clients: 0,
          error: null,
        }}
        onBack={() => undefined}
        onToggleBroadcast={() => undefined}
      />,
    );
    expect(view.queryByText(otherIpsLabel)).toBeNull();
    view.unmount();

    let stoppedCb: (() => void) | null = null;
    const unsubscribe = vi.fn();
    const tvBoard: QalartTvBoardBridge = {
      ...makeMockTvBoardBridge(),
      onStopped: vi.fn((cb) => {
        stoppedCb = cb;
        return unsubscribe;
      }),
    };
    const state: QueueStateResponse = {
      queue: makeQueue({ teamId: null }),
      tickets: makeTickets(),
      subQueues: [],
      waitingCount: 1,
      servingCount: 1,
    };

    const app = render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={makeQueueRepo(state)}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={tvBoard}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    await user.click(screen.getByTestId('tv-broadcast-toggle'));

    await waitFor(() => {
      expect(screen.getByTestId('tv-lan-url')).toBeInTheDocument();
      expect(screen.getByText(otherIpsLabel)).toBeInTheDocument();
    });

    // Simulate user tapping Stop in the Android foreground notification.
    expect(stoppedCb).not.toBeNull();
    stoppedCb!();

    await waitFor(() => {
      expect(screen.getByTestId('tv-broadcast-toggle')).not.toBeChecked();
      expect(screen.queryByTestId('tv-lan-url')).toBeNull();
      expect(screen.queryByText(otherIpsLabel)).toBeNull();
    });
    expect(tvBoard.stop).not.toHaveBeenCalled();

    app.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('closes TvBoardView info page on first hardware back without popping tv-board-screen', async () => {
    const user = userEvent.setup();
    const state: QueueStateResponse = {
      queue: makeQueue({ teamId: null }),
      tickets: makeTickets(),
      subQueues: [],
      waitingCount: 1,
      servingCount: 1,
    };

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={makeQueueRepo(state)}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={makeMockTvBoardBridge()}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    await user.click(screen.getByTestId('tv-info-btn'));
    expect(screen.getByTestId('tv-info-page')).toBeInTheDocument();

    const handleBack = (window as Window & { __QALART_HANDLE_BACK__?: () => boolean })
      .__QALART_HANDLE_BACK__;
    act(() => {
      expect(handleBack?.()).toBe(true);
    });
    await waitFor(() => expect(screen.queryByTestId('tv-info-page')).toBeNull());
    expect(screen.getByTestId('tv-board-screen')).toBeInTheDocument();

    act(() => {
      expect(handleBack?.()).toBe(true);
    });
    await waitFor(() => expect(screen.queryByTestId('tv-board-screen')).toBeNull());
    expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument();
  });

  it('bounds Home Today served count strictly to today local calendar day', async () => {
    const now = new Date();
    const todayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0).getTime();
    const yesterdayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0).getTime();
    const tomorrowNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0).getTime();
    const base = makeTickets()[0]!;
    const completed = (id: string, code: string, completedAtMs: number): Ticket => ({
      ...base,
      id,
      code,
      status: 'completed',
      completedAtMs,
      createdAtMs: completedAtMs - 10_000,
    });
    const state: QueueStateResponse = {
      queue: makeQueue({ teamId: null }),
      tickets: [
        completed('tk_today', '#C-1', todayNoon),
        completed('tk_yesterday', '#C-2', yesterdayNoon),
        completed('tk_tomorrow', '#C-3', tomorrowNoon),
      ],
      subQueues: [],
      waitingCount: 0,
      servingCount: 0,
    };

    render(
      <AppShell
        queueListView
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={makeQueueRepo(state)}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={makeMockTvBoardBridge()}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );

    await waitFor(() => {
      const daySummary = screen.getByTestId('operator-day-summary');
      const servedButton = within(daySummary).getByText('Served').closest('button');
      expect(servedButton?.querySelector('b')?.textContent).toBe('1');
    });
  });

  it('shows a trade picture instead of the ordered product on the TV board and pushes the same cutout to the screen', async () => {
    const user = userEvent.setup();
    const ordered: Ticket = {
      ...makeTickets()[0]!,
      orderItems: [
        {
          itemId: 'item_1',
          variantId: null,
          variantLabel: null,
          name: 'Matcha Latte',
          foodArt: 'matcha_cup',
          imagePath: 'https://cdn.example/ordered-product.png',
          qty: 1,
          unitPriceMinor: 450,
          lineTotalMinor: 450,
        },
      ],
    };
    const state: QueueStateResponse = {
      queue: makeQueue({ teamId: null }),
      tickets: [ordered],
      subQueues: [],
      waitingCount: 0,
      servingCount: 1,
    };
    const tvBoard = makeMockTvBoardBridge();

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
        store={makeStore()}
        storeStatus="synced"
        queueRepository={makeQueueRepo(state)}
        catalogRepository={makeCatalogRepo()}
        tvBoardBridge={tvBoard}
        onChangeLocale={() => undefined}
        onChangeTheme={() => undefined}
        onToggleNotifications={() => undefined}
        onUpdateStore={async () => undefined}
        onSwitchRole={() => undefined}
        onReplayOnboarding={() => undefined}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    await user.click(screen.getByTestId('tv-broadcast-toggle'));

    const expected = lookForDisplay(ordered, 'cafe_bakery', { standard: false });
    expect(expected.cutout).toMatch(/^\/assets\/library\//);
    expect(expected.cutout).not.toContain('cdn.example');

    await waitFor(() => {
      const calls = vi.mocked(tvBoard.pushState).mock.calls;
      const payload = calls[calls.length - 1]?.[0];
      expect(payload?.nowServingCutout).toBe(expected.cutout);
      expect(payload?.nowServingFramed).toBe(false);
      expect(payload?.nowServingFallbackCutout).toBeNull();
    });

    const cut = screen.getByTestId('tv-board-screen').querySelector('.tvs img.cut');
    expect(cut?.getAttribute('src')).toBe(expected.cutout);
    expect(cut?.className).not.toContain('v3-own-crop');
  });
});
