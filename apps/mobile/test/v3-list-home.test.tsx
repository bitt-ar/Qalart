import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  t,
  type CatalogItem,
  type CatalogRepository,
  type CurrencyCode,
  type MainQueue,
  type QueueRepository,
  type QueueStateResponse,
  type Store,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { AppShell } from '@/components/AppShell';
import { SettingsView } from '@/components/SettingsView';
import { findDemoScenario } from '@/demo/scenarios';
import { loadPreferences, savePreference } from '@/lib/storage';
import { OperatorListHome } from '@/v3/screens/operator-list';
import { NO_GUESTS_IN_SUB, OPERATOR_LABELS, formatMoneyParts } from '@/v3/screens/operator/helpers';

function pointer(type: string, x: number, y = 20) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerId', { value: 1 });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  return ev;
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

const SAMPLE_STORE: Store = {
  id: 'store_1',
  ownerUid: 'uid-1',
  displayName: 'Corner Coffee',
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
  createdAtMs: 0,
  updatedAtMs: 0,
};

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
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
    ...overrides,
  };
}

function makeSub(overrides: Partial<SubQueue> = {}): SubQueue {
  return {
    id: 'sq1',
    queueId: 'q1',
    operatorId: 'op1',
    name: 'Patio',
    code: 'PAT222',
    capacity: null,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 1,
    waitingCount: 1,
    createdAtMs: 1,
    updatedAtMs: 1,
    ...overrides,
  } as SubQueue;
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

function makeListProps(
  overrides: Partial<Parameters<typeof OperatorListHome>[0]> = {},
): Parameters<typeof OperatorListHome>[0] {
  const queue = makeQueue();
  const tickets = [
    makeTicket(42, {
      status: 'called',
      calledAtMs: Date.now() - 20_000,
      guestName: 'Layan',
      subQueueId: 'sq1',
    }),
    makeTicket(43, { status: 'waiting', guestName: 'Sami' }),
  ];
  return {
    locale: 'en',
    storeName: 'Corner Coffee',
    activeQueue: queue,
    queueState: {
      queue,
      tickets,
      subQueues: [makeSub()],
      waitingCount: 1,
      servingCount: 1,
    },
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
    onSubFilterChange: vi.fn(),
    onOpenSubQueue: vi.fn(),
    onOpenDrawer: vi.fn(),
    onBack: vi.fn(),
    onOpenSearch: vi.fn(),
    onOpenQr: vi.fn(),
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
}

function renderList(overrides: Partial<Parameters<typeof OperatorListHome>[0]> = {}) {
  const props = makeListProps(overrides);
  const view = render(
    <div className="v3 th-clay">
      <OperatorListHome {...props} />
    </div>,
  );
  return { props, ...view };
}

describe('operator list home', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('demo scenario 32 turns the list home on', () => {
    expect(findDemoScenario('32')?.listView).toBe(true);
    expect(findDemoScenario('home-list')?.listView).toBe(true);
  });

  it('Settings has the list switch for operators, toggles it and remembers the choice', async () => {
    const onToggle = vi.fn();
    render(
      <SettingsView
        role="operator"
        locale="en"
        isDark={false}
        theme="clay"
        queueListView={false}
        onBack={vi.fn()}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleDarkMode={vi.fn()}
        onToggleQueueListView={onToggle}
        onOpenNotifications={vi.fn()}
        onOpenStoreIdentity={vi.fn()}
        onReplayWalkthrough={vi.fn()}
        onOpenLegal={vi.fn()}
      />,
    );
    const toggle = screen.getByRole('switch', { name: t('en', 'v3.qlist') });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(screen.getByTestId('settings-queue-list-row')).toBeInTheDocument();

    window.localStorage.clear();
    expect((await loadPreferences()).queueListView).toBe(false);
    await savePreference('queueListView', true);
    expect((await loadPreferences()).queueListView).toBe(true);
  });

  it('shows the list home for the hero, rows, tabs and Today numbers', () => {
    const { props } = renderList();
    const hero = screen.getByTestId('operator-hero-card');
    expect(hero).toHaveTextContent('042');
    expect(hero).toHaveTextContent('Layan');
    expect(within(hero).getByTestId('operator-serving-status-pill')).toBeInTheDocument();
    expect(within(hero).getByRole('button', { name: /Call/ })).toBeInTheDocument();

    expect(screen.getByTestId('ticket-row-043')).toHaveTextContent('Sami');

    const tabs = screen.getByRole('tablist');
    expect(within(tabs).getByTestId('sub-chip-all')).toHaveTextContent('2');
    expect(within(tabs).getByTestId('sub-chip-PAT222')).toHaveTextContent('1');
    fireEvent.click(within(tabs).getByTestId('sub-chip-PAT222'));
    expect(props.onSubFilterChange).toHaveBeenCalledWith('sq1');
    expect(props.onOpenSubQueue).not.toHaveBeenCalled();

    const summary = screen.getByTestId('operator-day-summary');
    expect(within(summary).getByText(OPERATOR_LABELS.today.en)).toBeInTheDocument();
    expect(within(summary).getByText('5')).toBeInTheDocument();
    expect(within(summary).getByText(OPERATOR_LABELS.served.en)).toBeInTheDocument();
    expect(
      within(summary).getByText(formatMoneyParts(4200, 'USD' as CurrencyCode, 'en').num),
    ).toBeInTheDocument();
    expect(within(summary).getByText(OPERATOR_LABELS.sales.en)).toBeInTheDocument();
    expect(within(summary).getByText(OPERATOR_LABELS.lowStock.en)).toBeInTheDocument();
  });

  it('tapping the chosen sub-queue tab opens its options', () => {
    const onSubFilterChange = vi.fn();
    const onOpenSubQueue = vi.fn();
    renderList({ subFilterId: 'sq1', onSubFilterChange, onOpenSubQueue });
    fireEvent.click(screen.getByTestId('sub-chip-PAT222'));
    expect(onOpenSubQueue).toHaveBeenCalledWith(expect.objectContaining({ id: 'sq1' }));
    expect(onSubFilterChange).not.toHaveBeenCalled();
  });

  it('row tap opens the order, hold opens options, and swipes call/remove the same ticket', async () => {
    const { props } = renderList();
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

  it('hero status pill follows the serving ticket state and its buttons work', () => {
    const { props, unmount } = renderList();
    fireEvent.click(screen.getByRole('button', { name: /Order/ }));
    expect(props.onOpenTicket).toHaveBeenCalledWith(expect.objectContaining({ code: '042' }));
    fireEvent.click(
      within(screen.getByTestId('operator-hero-card')).getByRole('button', { name: /Call/ }),
    );
    expect(props.onRingTicket).toHaveBeenCalledWith(expect.objectContaining({ code: '042' }));
    unmount();

    const queue = makeQueue({ nowServingSeq: 0 });
    const next = makeTicket(43, { status: 'waiting', guestName: 'Sami' });
    renderList({
      activeQueue: queue,
      queueState: { queue, tickets: [next], subQueues: [], waitingCount: 1, servingCount: 0 },
    });
    expect(screen.getByText(OPERATOR_LABELS.next.en)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Call/ })).toBeInTheDocument();
  });

  it('empty states: nobody waiting, only the hero, paused with and without a guest', () => {
    const queue = makeQueue({ waitingCount: 0, servingCount: 0 });
    const { unmount } = renderList({
      activeQueue: queue,
      queueState: { queue, tickets: [], subQueues: [], waitingCount: 0, servingCount: 0 },
    });
    expect(screen.getAllByText(OPERATOR_LABELS.noGuestAtCounter.en)).toHaveLength(1);
    expect(screen.queryByText(OPERATOR_LABELS.noOneWaiting.en)).not.toBeInTheDocument();
    unmount();

    const single = makeTicket(43, { status: 'waiting', guestName: 'Sami' });
    const open = makeQueue({ nowServingSeq: 0 });
    const onlyHero = renderList({
      activeQueue: open,
      queueState: { queue: open, tickets: [single], subQueues: [], waitingCount: 1, servingCount: 0 },
    });
    expect(screen.queryByTestId('ticket-row-043')).not.toBeInTheDocument();
    expect(screen.getByText(OPERATOR_LABELS.noOneElse.en)).toBeInTheDocument();
    onlyHero.unmount();

    const sub = makeSub();
    const emptySub = renderList({
      activeQueue: makeQueue({ nowServingSeq: 0, waitingCount: 0, servingCount: 0 }),
      queueState: {
        queue: makeQueue({ nowServingSeq: 0, waitingCount: 0, servingCount: 0 }),
        tickets: [],
        subQueues: [sub],
        waitingCount: 0,
        servingCount: 0,
      },
      subFilterId: 'sq1',
    });
    expect(screen.getByText(NO_GUESTS_IN_SUB.en(sub.name))).toBeInTheDocument();
    emptySub.unmount();

    const pausedQueue = makeQueue({ status: 'paused' });
    const called = makeTicket(42, { status: 'called', calledAtMs: Date.now() - 10_000 });
    const paused = renderList({
      activeQueue: pausedQueue,
      queueState: { queue: pausedQueue, tickets: [called], subQueues: [], waitingCount: 0, servingCount: 1 },
      onResumeQueue: vi.fn(),
    });
    const banner = screen.getByTestId('paused-banner');
    expect(banner).toBeInTheDocument();
    fireEvent.click(banner);
    expect(paused.props.onResumeQueue).toHaveBeenCalledWith(pausedQueue);
    paused.unmount();

    const pausedEmpty = renderList({
      activeQueue: pausedQueue,
      queueState: { queue: pausedQueue, tickets: [], subQueues: [], waitingCount: 0, servingCount: 0 },
      onResumeQueue: vi.fn(),
    });
    expect(screen.queryByTestId('paused-banner')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t('en', 'queue.resume') }));
    expect(pausedEmpty.props.onResumeQueue).toHaveBeenCalledWith(pausedQueue);
  });

  it('list markup uses none of the stage/search class names', () => {
    const { container } = renderList();
    const forbidden = ['pst', 'lsv', 'sts', 'str', 'tdy', 'tbs', 'tabb', 'hro', 'hrt', 'hrd', 'hri', 'hrn', 'nob'];
    const found: string[] = [];
    container.querySelectorAll('*').forEach((el) => {
      const list = el.getAttribute('class')?.split(/\s+/).filter(Boolean) ?? [];
      for (const name of forbidden) {
        if (list.includes(name)) found.push(`${el.tagName}.${name}`);
      }
    });
    expect(found).toEqual([]);
  });
});

function makeAppShellMocks() {
  const queue = makeQueue({ id: 'q1', nowServingSeq: 42, waitingCount: 1, servingCount: 1 });
  const state: QueueStateResponse = {
    queue,
    tickets: [
      makeTicket(42, { queueId: 'q1', code: '042', status: 'called', calledAtMs: Date.now() - 10_000 }),
      makeTicket(43, { queueId: 'q1', code: '043', status: 'waiting' }),
    ],
    subQueues: [],
    waitingCount: 1,
    servingCount: 1,
  };
  const queueRepository: QueueRepository = {
    createQueue: vi.fn(),
    listQueues: vi.fn(async () => [queue]),
    getQueueState: vi.fn(async () => state),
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
    lookupPublicQueueDetails: vi.fn(),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
  };
  const catalogRepository: CatalogRepository = {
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
  return { queue, queueRepository, catalogRepository };
}

function renderShell(queueListView: boolean) {
  const { queueRepository, catalogRepository } = makeAppShellMocks();
  const view = render(
    <AppShell
      role="operator"
      locale="en"
      themeMode="light"
      notificationsEnabled
      queueListView={queueListView}
      store={SAMPLE_STORE}
      storeStatus="synced"
      queueRepository={queueRepository}
      catalogRepository={catalogRepository}
      onChangeLocale={vi.fn()}
      onChangeTheme={vi.fn()}
      onToggleNotifications={vi.fn()}
      onUpdateStore={async () => undefined}
      onSwitchRole={vi.fn()}
      onReplayOnboarding={vi.fn()}
    />,
  );
  return view;
}

describe('AppShell list home wiring', () => {
  it('list setting on shows the list home, off shows the stage home', async () => {
    const on = renderShell(true);
    expect(await screen.findByTestId('operator-hero-card')).toBeInTheDocument();
    expect(on.container.querySelector('.v3-lh')).not.toBeNull();
    on.unmount();

    const off = renderShell(false);
    expect(await screen.findByTestId('operator-hero-card')).toBeInTheDocument();
    expect(off.container.querySelector('.v3-lh')).toBeNull();
    off.unmount();
  });

  it('magnifier opens the search page and closing it returns to the list home', async () => {
    const { container } = renderShell(true);
    expect(await screen.findByTestId('operator-hero-card')).toBeInTheDocument();
    expect(container.querySelector('.v3-lh')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: t('en', 'common.search') }));
    expect(await screen.findByPlaceholderText(t('en', 'nav.searchTickets'))).toBeInTheDocument();
    expect(container.querySelector('.v3-lh')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: t('en', 'nav.closeSearch') }));
    await waitFor(() => expect(container.querySelector('.v3-lh')).not.toBeNull());
    expect(screen.queryByPlaceholderText(t('en', 'nav.searchTickets'))).not.toBeInTheDocument();
    expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument();
  });
});
