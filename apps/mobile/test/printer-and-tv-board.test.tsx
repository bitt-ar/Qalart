import { render, screen, waitFor, within } from '@testing-library/react';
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
import { buildReceiptOptionsFromTicket, type QalartPrinterBridge } from '@/lib/printer';
import type { QalartTvBoardBridge } from '@/lib/tv-board';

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
    printQrPoster: vi.fn(async (opts) => ({
      ok: true,
      mode: 'pdf' as const,
      size: opts.size,
      joinPayload: `qalart://join?code=${opts.code}`,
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
    expect(screen.getAllByText('TBL001').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('{{CODE}}')).toBeNull();

    await user.click(screen.getByTestId('open-poster-dialog-btn'));
    const dialog = screen.getByRole('dialog');
    // Strict qalart-app.html invariant: ZERO website × close buttons on bottom sheets!
    expect(dialog.querySelector('button[aria-label="Close"]')).toBeNull();

    await user.click(screen.getByTestId('poster-size-table_tent'));
    await user.click(screen.getByTestId('confirm-print-poster-btn'));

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

    await waitFor(() => expect(screen.getByTestId('ticket-row-#A-002')).toBeInTheDocument());

    // Print receipt from clean Ticket Actions sheet
    await user.click(screen.getByTestId('ticket-actions-#A-001'));
    await user.click(await screen.findByTestId('print-receipt-#A-001'));
    await waitFor(() => {
      expect(printer.printReceipt).toHaveBeenCalledWith(
        expect.objectContaining({ ticketCode: '#A-001', subQueueName: 'Table 1' }),
      );
    });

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

    // Go back home and call ticket -> announceCall invoked with Caller Identity & 10s duration
    await user.click(screen.getByRole('button', { name: /back/i }));
    await waitFor(() => expect(screen.getByTestId('ticket-row-#A-002')).toBeInTheDocument());
    await user.click(screen.getByTestId('ticket-actions-#A-002'));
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

    await waitFor(() => expect(screen.getByTestId('ticket-row-#A-002')).toBeInTheDocument());

    // Start TV Board while on Personal queue (teamId: null)
    await user.click(screen.getByRole('button', { name: /menu/i }));
    await user.click(screen.getByTestId('drawer-tv-board-item'));
    await user.click(screen.getByTestId('tv-broadcast-toggle'));
    await waitFor(() => expect(tvBoard.start).toHaveBeenCalledTimes(1));

    // Switch active queue to Team B mid-broadcast
    await user.click(screen.getByRole('button', { name: /back/i }));
    await waitFor(() => expect(screen.getByTestId('ticket-row-#A-002')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /all queues/i }));
    await user.click(screen.getByText('Team B Bar'));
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
    await waitFor(() => expect(screen.getByTestId('ticket-row-#A-002')).toBeInTheDocument());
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
    await waitFor(() => expect(screen.getByTestId('ticket-row-#A-002')).toBeInTheDocument());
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
});
