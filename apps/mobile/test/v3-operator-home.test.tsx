import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  t,
  type CatalogItem,
  type CatalogRepository,
  type MainQueue,
  type QueueBanRecord,
  type QueueRepository,
  type QueueStateResponse,
  type Store,
  type Ticket,
} from '@qalart/shared';
import { NO_SHOW_LATE_MS } from '@/lib/motion';
import { AppShell } from '@/components/AppShell';
import { SettingsView, THEME_CARDS } from '@/components/SettingsView';
import {
  OperatorSearchPage,
  OperatorStageHome,
  V3BlockedDevicesPage,
  V3ConfirmBanSheet,
  V3TicketOptionsSheet,
  formatStageDigits,
  isServingTicketLate,
  stageDigitScaleClass,
  waitMinutesLabel,
} from '@/v3/screens/operator';
import { V3Drawer, V3OperatorNav, V3_THEME_CLASS_MAP } from '@/v3/screens/shell';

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
    nextTicketSeq: 49,
    nowServingSeq: 42,
    createdAtMs: Date.now() - 600_000,
    closedAtMs: null,
    waitingCount: 2,
    servingCount: 1,
    ...overrides,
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

describe('v3 operator home helpers & theme mapping', () => {
  it('maps every THEME_CARDS palette to a v3 theme class', () => {
    for (const card of THEME_CARDS) {
      expect(V3_THEME_CLASS_MAP[card.id]).toBe(`th-${card.id}`);
    }
  });

  it('pads 1-2 digit codes and scales 4+ digit codes like 1204', () => {
    expect(formatStageDigits(42)).toBe('042');
    expect(formatStageDigits('#042')).toBe('042');
    expect(formatStageDigits('1204')).toBe('1204');
    expect(formatStageDigits('A-002')).toBe('A-002');
    expect(stageDigitScaleClass('042')).toBe('');
    expect(stageDigitScaleClass('1204')).toBe('v3-gh-md');
    expect(stageDigitScaleClass('12045')).toBe('v3-gh-sm');
    expect(stageDigitScaleClass('120456')).toBe('v3-gh-xs');
  });

  it('uses NO_SHOW_LATE_MS (2 min) for late guest detection', () => {
    const now = Date.now();
    const notLate = makeTicket(42, { status: 'called', calledAtMs: now - (NO_SHOW_LATE_MS - 5_000) });
    const late = makeTicket(42, { status: 'called', calledAtMs: now - NO_SHOW_LATE_MS - 1_000 });
    expect(NO_SHOW_LATE_MS).toBe(120_000);
    expect(isServingTicketLate(notLate, now)).toBe(false);
    expect(isServingTicketLate(late, now)).toBe(true);
  });

  it('formats wait minutes as long plural units in all six locales', () => {
    const now = Date.now();
    expect(waitMinutesLabel(now - 16 * 60_000, 'en')).toBe('16 minutes');
    expect(waitMinutesLabel(now - 16 * 60_000, 'ar')).toBe('16 دقيقة');
    expect(waitMinutesLabel(now - 16 * 60_000, 'fr')).toBe('16 minutes');
    expect(waitMinutesLabel(now - 16 * 60_000, 'es')).toBe('16 minutos');
    expect(waitMinutesLabel(now - 16 * 60_000, 'de')).toBe('16 Minuten');
    expect(waitMinutesLabel(now - 16 * 60_000, 'tr')).toBe('16 dakika');
    expect(waitMinutesLabel(now - 3 * 60_000, 'ar')).toBe('3 دقائق');
    expect(waitMinutesLabel(now - 1 * 60_000, 'en')).toBe('1 minute');
  });
});

describe('V3OperatorNav', () => {
  it('always has the store tab, and the round button stays still', () => {
    const { container } = render(
      <div className="v3">
        <V3OperatorNav
          locale="en"
          activeTab="home"
          arcOpen={false}
          onArcOpenChange={vi.fn()}
          onSelectTab={vi.fn()}
          onPrimaryAdd={vi.fn()}
          arcActions={[]}
        />
      </div>,
    );
    expect(screen.getByRole('button', { name: t('en', 'nav.store') })).toBeInTheDocument();
    expect(container.querySelector('.v3-nudge')).toBeNull();
  });
});

describe('OperatorStageHome states', () => {
  const baseHandlers = {
    onOpenDrawer: vi.fn(),
    onBack: vi.fn(),
    onOpenSubQueue: vi.fn(),
    onSubFilterChange: vi.fn(),
    onOpenSearch: vi.fn(),
    onCloseSearch: vi.fn(),
    onSearchChange: vi.fn(),
    onOpenQr: vi.fn(),
    onOpenQueueMenu: vi.fn(),
    onResumeQueue: vi.fn(),
    onRefresh: vi.fn(),
    onCallTicket: vi.fn(),
    onRingTicket: vi.fn(),
    onCompleteTicket: vi.fn(),
    onMoveBackTicket: vi.fn(),
    onOpenTicket: vi.fn(),
    onOpenTicketOptions: vi.fn(),
  };

  it('renders no-queue, paused, empty, late, en-route, standard mode, and 1204 + 40-char guest name', () => {
    const queue = makeQueue();
    const { rerender } = render(
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="en"
          storeName="Corner Coffee"
          activeQueue={null}
          queueState={null}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          subFilterId="all"
          searchOpen={false}
          searchQuery=""
          {...baseHandlers}
        />
      </div>,
    );
    expect(screen.getByText(t('en', 'operator.emptyQueueTitle'))).toBeInTheDocument();

    // Paused
    rerender(
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="en"
          storeName="Corner Coffee"
          activeQueue={makeQueue({ status: 'paused' })}
          queueState={{ queue: makeQueue({ status: 'paused' }), tickets: [], subQueues: [], waitingCount: 0, servingCount: 0 }}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          subFilterId="all"
          searchOpen={false}
          searchQuery=""
          {...baseHandlers}
        />
      </div>,
    );
    expect(screen.getByRole('button', { name: t('en', 'queue.resume') })).toBeInTheDocument();

    // Late + 40-char guest name + ticket 1204 + standard mode
    const longName = 'Alexandria Maximilian Bartholomew Foster';
    const lateTicket = makeTicket(1204, {
      code: '1204',
      status: 'called',
      guestName: longName,
      calledAtMs: Date.now() - NO_SHOW_LATE_MS - 30_000,
    });
    const state: QueueStateResponse = {
      queue: makeQueue({ nowServingSeq: 1204 }),
      tickets: [lateTicket],
      subQueues: [],
      waitingCount: 0,
      servingCount: 1,
    };
    rerender(
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="de"
          storeName="Ecke Café"
          activeQueue={state.queue}
          queueState={state}
          catalogItems={SAMPLE_ITEMS}
          currency="EUR"
          standardMode={true}
          offline={true}
          errorMessage={null}
          busy={false}
          subFilterId="all"
          searchOpen={false}
          searchQuery=""
          {...baseHandlers}
        />
      </div>,
    );
    expect(screen.getByText(t('de', 'operator.storeOffline'))).toBeInTheDocument();
    expect(screen.getByText(longName)).toBeInTheDocument();
    expect(screen.getByText(t('de', 'v3.finish'))).toBeInTheDocument();
    expect(screen.getByTestId('operator-noshow-row')).toHaveTextContent('Ans Ende setzen');
  });

  it('gives the page its own colour back when the last guest leaves the stage', async () => {
    const queue = makeQueue({ nowServingSeq: 42, nextTicketSeq: 42 });
    const serving = makeTicket(42, { status: 'called', guestName: 'Layan' });
    const stage = (tickets: Ticket[]) => (
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="en"
          storeName="Corner Coffee"
          activeQueue={queue}
          queueState={{ queue, tickets, subQueues: [], waitingCount: 0, servingCount: tickets.length }}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          subFilterId="all"
          searchOpen={false}
          searchQuery=""
          {...baseHandlers}
        />
      </div>
    );
    const { container, rerender } = render(stage([serving]));
    const surface = () => container.querySelector<HTMLElement>('.v3-stage-surface')!;
    // The stage paints this while the finger moves; jsdom has no width, so it is put here by hand.
    surface().style.setProperty('--b', '#BDE4C6');
    rerender(stage([]));
    await waitFor(() => expect(surface().style.getPropertyValue('--b')).toBe(''));
  });

  it('jumps the stage to the requested ticket index on mount', async () => {
    const queue = makeQueue({ nowServingSeq: 42, nextTicketSeq: 44 });
    const serving = makeTicket(42, { status: 'called', guestName: 'Layan' });
    const next = makeTicket(43, { status: 'waiting', guestName: 'Sami' });
    const onActiveTicketChange = vi.fn();
    render(
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="en"
          storeName="Corner Coffee"
          activeQueue={queue}
          queueState={{ queue, tickets: [serving, next], subQueues: [], waitingCount: 1, servingCount: 1 }}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          subFilterId="all"
          searchOpen={false}
          searchQuery=""
          initialStageIndex={1}
          onActiveTicketChange={onActiveTicketChange}
          {...baseHandlers}
        />
      </div>,
    );
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /^043 / })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
    expect(screen.getByRole('tab', { name: /^042 / })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(onActiveTicketChange).toHaveBeenLastCalledWith(next);
  });


  it('sub-queue chips count called guests too, and the chosen one shows only its own guests', () => {
    const queue = makeQueue({ nowServingSeq: 42, nextTicketSeq: 45, waitingCount: 99 });
    const sub = {
      id: 'sq1', queueId: queue.id, operatorId: 'op', name: 'Patio', code: 'PAT222', capacity: null,
      manualRelease: false, availability: 'open', effectiveAvailability: 'open', activeCount: 1,
      waitingCount: 0, createdAtMs: 1, updatedAtMs: 1,
    } as unknown as NonNullable<QueueStateResponse['subQueues']>[number];
    const serving = makeTicket(42, { status: 'called', guestName: 'Layan', subQueueId: 'sq1' });
    const wait1 = makeTicket(43, { status: 'waiting', guestName: 'Sami' });
    const onOpenSubQueue = vi.fn();
    const onSubFilterChange = vi.fn();
    const stage = (subFilterId: string) => (
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="en"
          storeName="Corner Coffee"
          activeQueue={queue}
          queueState={{ queue, tickets: [serving, wait1], subQueues: [sub], waitingCount: 1, servingCount: 1 }}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          searchOpen={false}
          searchQuery=""
          {...baseHandlers}
          subFilterId={subFilterId}
          onSubFilterChange={onSubFilterChange}
          onOpenSubQueue={onOpenSubQueue}
        />
      </div>
    );
    const { rerender } = render(stage('all'));
    expect(screen.getByTestId('sub-chip-all')).toHaveTextContent('2');
    expect(screen.getByTestId('sub-chip-PAT222')).toHaveTextContent('1');
    expect(screen.getByText('Sami')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sub-chip-PAT222'));
    expect(onSubFilterChange).toHaveBeenCalledWith('sq1');
    rerender(stage('sq1'));
    expect(screen.queryByText('Sami')).not.toBeInTheDocument();
    expect(screen.getByText('Layan')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('sub-chip-PAT222'));
    expect(onOpenSubQueue).toHaveBeenCalledWith(sub);
  });

  it('without a queue the header has only the menu and leaves adding to the round nav button', () => {
    const onOpenSearch = vi.fn();
    render(
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="en"
          storeName="Corner Coffee"
          activeQueue={null}
          queueState={null}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          subFilterId="all"
          searchOpen={false}
          searchQuery=""
          {...baseHandlers}
          onOpenSearch={onOpenSearch}
        />
      </div>,
    );
    const header = screen.getByRole('banner');
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(header).toHaveTextContent('Corner Coffee');
    expect(onOpenSearch).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: t('en', 'common.search') })).not.toBeInTheDocument();
  });
});

describe('OperatorSearchPage row discipline', () => {
  it('renders NO buttons inside queue rows (.str)', () => {
    const queue = makeQueue({ nowServingSeq: 42 });
    const tickets = [
      makeTicket(42, { status: 'called', calledAtMs: Date.now() - 20_000, guestName: 'Layan' }),
      makeTicket(43, { status: 'waiting', guestName: 'Sami' }),
    ];
    render(
      <div className="v3 th-clay">
        <OperatorSearchPage
          locale="en"
          queueState={{ queue, tickets, subQueues: [], waitingCount: 1, servingCount: 1 }}
          catalogItems={SAMPLE_ITEMS}
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          searchQuery=""
          onCloseSearch={vi.fn()}
          onSearchChange={vi.fn()}
          onRefresh={vi.fn()}
          onCallTicket={vi.fn()}
          onRemoveTicket={vi.fn()}
          onOpenTicket={vi.fn()}
          onOpenTicketOptions={vi.fn()}
        />
      </div>,
    );
    const row = screen.getByTestId('ticket-row-043');
    expect(row.querySelector('.str button')).toBeNull();
  });
});

describe('Settings and home search', () => {
  it('has no queue list switch in Settings, and search opens from the stage home and closes back to it', async () => {
    const settings = render(
      <SettingsView
        role="operator"
        locale="en"
        isDark={false}
        theme="clay"
        onBack={vi.fn()}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleDarkMode={vi.fn()}
        onOpenNotifications={vi.fn()}
        onOpenStoreIdentity={vi.fn()}
        onReplayWalkthrough={vi.fn()}
        onOpenLegal={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(screen.getByRole('switch', { name: t('en', 'settings.darkMode') })).toBeInTheDocument();
    settings.unmount();

    const queue = makeQueue({ id: 'q1', nowServingSeq: 0, waitingCount: 1, servingCount: 0 });
    const state: QueueStateResponse = {
      queue,
      tickets: [makeTicket(43, { queueId: 'q1', code: '#043' })],
      subQueues: [],
      waitingCount: 1,
      servingCount: 0,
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
    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled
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

    expect(await screen.findByTestId('operator-hero-card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t('en', 'common.search') }));
    expect(await screen.findByTestId('ticket-row-#043')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t('en', 'nav.closeSearch') }));
    expect(await screen.findByTestId('operator-hero-card')).toBeInTheDocument();
    expect(screen.queryByTestId('ticket-row-#043')).not.toBeInTheDocument();
  });
});

describe('V3TicketOptionsSheet, V3ConfirmBanSheet, V3BlockedDevicesPage', () => {
  it('hides order and print-order rows in standard mode', () => {
    const tk = makeTicket(43);
    render(
      <div className="v3 th-clay">
        <V3TicketOptionsSheet
          open
          onClose={vi.fn()}
          locale="en"
          ticket={tk}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={true}
          onCall={vi.fn()}
          onComplete={vi.fn()}
          onOpenOrder={vi.fn()}
          onPrintOrder={vi.fn()}
          onMoveBack={vi.fn()}
          onBan={vi.fn()}
        />
      </div>,
    );
    const sheet = screen.getByTestId('ticket-actions-sheet');
    expect(within(sheet).queryByText(t('en', 'order.openOrderBtn'))).not.toBeInTheDocument();
    expect(within(sheet).queryByText(t('en', 'v3.kprint'))).not.toBeInTheDocument();
    expect(within(sheet).getByText(t('en', 'queue.banBtn'))).toBeInTheDocument();
  });

  it('requires a second step before removing a ticket from the options sheet', () => {
    const tk = makeTicket(43);
    const onRemove = vi.fn();
    const onClose = vi.fn();
    render(
      <div className="v3 th-clay">
        <V3TicketOptionsSheet
          open
          onClose={onClose}
          locale="en"
          ticket={tk}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          onCall={vi.fn()}
          onComplete={vi.fn()}
          onMoveBack={vi.fn()}
          onRemove={onRemove}
          onBan={vi.fn()}
        />
      </div>,
    );
    const sheet = screen.getByTestId('ticket-actions-sheet');
    fireEvent.click(within(sheet).getByRole('button', { name: t('en', 'queue.removeBtn') }));
    expect(onRemove).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('ticket-remove-confirm')).toHaveTextContent(
      t('en', 'queue.removeConfirmTitle'),
    );
    fireEvent.click(screen.getByTestId('confirm-remove-cancel'));
    expect(onRemove).not.toHaveBeenCalled();
    expect(screen.getByTestId('ticket-actions-sheet')).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId('ticket-actions-sheet')).getByRole('button', {
        name: t('en', 'queue.removeBtn'),
      }),
    );
    fireEvent.click(screen.getByTestId('confirm-remove-submit'));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledWith(tk);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows v3.banNote input and anonymous label in V3ConfirmBanSheet', () => {
    const tk = makeTicket(43, { guestName: '' });
    const onConfirm = vi.fn();
    render(
      <div className="v3 th-clay">
        <V3ConfirmBanSheet open onClose={vi.fn()} locale="en" ticket={tk} onConfirm={onConfirm} />
      </div>,
    );
    expect(screen.getByTestId('ban-identity-card')).toHaveTextContent(t('en', 'queue.banAnonymousGuest'));
    const input = screen.getByTestId('ban-reason-input');
    expect(input).toHaveAttribute('placeholder', t('en', 'v3.banNote'));
    fireEvent.change(input, { target: { value: 'Spam' } });
    fireEvent.click(screen.getByTestId('confirm-ban-submit'));
    expect(onConfirm).toHaveBeenCalledWith('Spam');
  });

  it('filters blocked devices by search and unbans cleanly', async () => {
    const bans: QueueBanRecord[] = [
      { queueId: 'q1', guestDeviceId: 'dev-1', deviceTag: 'aaaa', guestName: 'Omar', ticketCode: '012', reason: 'No show', bannedByUid: 'op1', bannedAtMs: Date.now() },
      { queueId: 'q1', guestDeviceId: 'dev-2', deviceTag: 'bbbb', guestName: 'Sara', ticketCode: '019', reason: '', bannedByUid: 'op1', bannedAtMs: Date.now() },
    ];
    const onUnban = vi.fn();
    render(
      <div className="v3 th-clay">
        <V3BlockedDevicesPage
          locale="en"
          queueName="Morning line"
          bans={bans}
          loading={false}
          error={null}
          busyDeviceId={null}
          onBack={vi.fn()}
          onUnban={onUnban}
        />
      </div>,
    );
    fireEvent.change(screen.getByTestId('blocked-devices-search'), { target: { value: 'omar' } });
    await waitFor(() => {
      expect(screen.queryByTestId('blocked-device-row-dev-2')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('blocked-device-row-dev-1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('unban-device-dev-1'));
    expect(onUnban).toHaveBeenCalledWith(bans[0]);
  });

  it('renders a closed queue as the live stage instead of skipping to the next queue', () => {
    const closed = makeQueue({ status: 'closed' });
    const called = makeTicket(42, { status: 'called', guestName: 'Layan' });
    render(
      <div className="v3 th-clay">
        <OperatorStageHome
          locale="en"
          storeName="Corner Coffee"
          activeQueue={closed}
          queueState={{ queue: closed, tickets: [called], subQueues: [], waitingCount: 0, servingCount: 1 }}
          catalogItems={SAMPLE_ITEMS}
          currency="USD"
          standardMode={false}
          offline={false}
          errorMessage={null}
          busy={false}
          subFilterId="all"
          searchOpen={false}
          searchQuery=""
          onOpenDrawer={vi.fn()}
          onBack={vi.fn()}
          onOpenSubQueue={vi.fn()}
          onSubFilterChange={vi.fn()}
          onOpenSearch={vi.fn()}
          onCloseSearch={vi.fn()}
          onSearchChange={vi.fn()}
          onOpenQr={vi.fn()}
          onOpenQueueMenu={vi.fn()}
          onResumeQueue={vi.fn()}
          onRefresh={vi.fn()}
          onCallTicket={vi.fn()}
          onRingTicket={vi.fn()}
          onCompleteTicket={vi.fn()}
          onMoveBackTicket={vi.fn()}
          onOpenTicket={vi.fn()}
          onOpenTicketOptions={vi.fn()}
        />
      </div>,
    );
    expect(screen.getByRole('button', { name: /^Queue Options/ })).toHaveTextContent(
      t('en', 'queue.statusClosed'),
    );
    expect(screen.getByText('Layan')).toBeInTheDocument();
  });

  it('renders the drawer contact action as a button opening the site', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const noop = vi.fn();
    render(
      <V3Drawer
        open
        onClose={noop}
        role="operator"
        locale="en"
        storeName="Corner Coffee"
        specialty="cafe"
        hasStore
        ownerDisplayName="Yusuf Ali"
        queuesCount={1}
        teamsCount={2}
        invitationsCount={0}
        colorKey="a"
        onOpenQueues={noop}
        onOpenArchive={noop}
        onOpenTeams={noop}
        onOpenTvBoard={noop}
        onOpenSettings={noop}
        onAuthAction={noop}
        onOpenLegal={noop}
      />,
    );
    expect(screen.getByTestId('app-drawer')).toHaveTextContent('Hello, Yusuf Ali');
    const contact = screen.getByRole('button', { name: 'Contact Us' });
    fireEvent.click(contact);
    expect(openSpy).toHaveBeenCalledWith(
      'https://www.quantomatter.uk/',
      '_blank',
      'noopener,noreferrer',
    );
    openSpy.mockRestore();
  });
});
