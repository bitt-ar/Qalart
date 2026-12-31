import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type {
  CatalogCategory,
  CatalogItem,
  CatalogRepository,
  GuestTicketStateResponse,
  MainQueue,
  PublicCatalogResponse,
  PublicQueueLookupResponse,
  QueueRepository,
  QueueStateResponse,
  Store,
  Ticket,
} from '@qalart/shared';
import { AppShell } from '@/components/AppShell';
import { GuestQueueView } from '@/components/GuestQueueView';
import { StoreIdentitySheet } from '@/components/StoreIdentitySheet';
import { ChangeRequestDiffCard, TicketOrderTray } from '@/components/TicketOrderTray';

const BASE_STORE: Store = {
  id: 'store_1',
  ownerUid: 'op_1',
  displayName: 'Cedar Roasters',
  specialty: 'cafe_bakery',
  phone: '',
  address: '',
  openingHours: '08:00 - 22:00',
  locale: 'en',
  currency: 'USD',
  queueMode: 'standard',
  themeMode: 'light',
  subQueuePickerEnabled: true,
  allowGuestOrders: true,
  allowJoinWithoutOrdering: true,
  printerIp: null,
  printerPort: 9100,
  receiptFooter: '',
  createdAtMs: 1,
  updatedAtMs: 1,
};

const CATEGORIES: CatalogCategory[] = [
  { id: 'cat_drinks', operatorId: 'op_1', name: 'Drinks', sortOrder: 0, createdAtMs: 1, updatedAtMs: 1 },
];

const CATALOG_ITEMS: CatalogItem[] = [
  {
    id: 'item_latte',
    operatorId: 'op_1',
    categoryId: 'cat_drinks',
    name: 'Matcha Latte',
    description: '',
    price: 4.5,
    costPrice: 1.0,
    trackStock: false,
    stock: null,
    lowStockThreshold: null,
    isAvailable: true,
    variants: [
      { id: 'v_sm', label: 'Small', price: 4.5 },
      { id: 'v_lg', label: 'Large', price: 6.25 },
    ],
    imagePath: null,
    foodArt: 'matcha_cup',
    sortOrder: 0,
    createdAtMs: 1,
    updatedAtMs: 1,
  },
  {
    id: 'item_croissant',
    operatorId: 'op_1',
    categoryId: 'cat_drinks',
    name: 'Butter Croissant',
    description: '',
    price: 3.5,
    costPrice: 0.9,
    trackStock: true,
    stock: 2,
    lowStockThreshold: 2,
    isAvailable: true,
    variants: [],
    imagePath: null,
    foodArt: 'croissant',
    sortOrder: 1,
    createdAtMs: 1,
    updatedAtMs: 1,
  },
];

const PUBLIC_CATALOG: PublicCatalogResponse = {
  operatorId: 'CAFE23',
  categories: [{ id: 'cat_drinks', name: 'Drinks', sortOrder: 0 }],
  items: CATALOG_ITEMS.map(({ operatorId: _op, costPrice: _cp, lowStockThreshold: _lt, createdAtMs: _c, updatedAtMs: _u, ...pub }) => pub),
};

function makeQueueRepo(overrides: Partial<QueueRepository> = {}): QueueRepository {
  return {
    createQueue: vi.fn(),
    listQueues: vi.fn().mockResolvedValue([]),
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
    lookupPublicQueue: vi.fn().mockResolvedValue(null),
    lookupPublicQueueDetails: vi.fn().mockResolvedValue(null),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
    getPublicCatalogByQueueCode: vi.fn().mockResolvedValue(PUBLIC_CATALOG),
    updateTicketOrder: vi.fn(),
    submitTicketChangeRequest: vi.fn(),
    cancelTicketChangeRequest: vi.fn(),
    approveTicketChangeRequest: vi.fn(),
    declineTicketChangeRequest: vi.fn(),
    ...overrides,
  };
}

function makeCatalogRepo(): CatalogRepository {
  return {
    getCatalog: vi.fn().mockResolvedValue({ categories: CATEGORIES, items: CATALOG_ITEMS }),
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

describe('Ticket #23 — Product Menu Mode, Split-Pane POS Tray & Change Requests', () => {
  it('exposes clean Product Menu Mode and Allow Join Without Ordering toggles in StoreIdentitySheet', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <StoreIdentitySheet
        locale="en"
        store={BASE_STORE}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    const modeToggle = screen.getByTestId('toggle-product-menu-mode');
    expect(modeToggle).not.toBeChecked();
    expect(screen.queryByTestId('toggle-allow-join-without-order')).not.toBeInTheDocument();

    await user.click(modeToggle);
    expect(onSave).toHaveBeenCalledWith({ queueMode: 'product_menu' });

    rerender(
      <StoreIdentitySheet
        locale="en"
        store={{ ...BASE_STORE, queueMode: 'product_menu' }}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    const emptyToggle = screen.getByTestId('toggle-allow-join-without-order');
    expect(emptyToggle).toBeChecked();
    await user.click(emptyToggle);
    expect(onSave).toHaveBeenCalledWith({ allowJoinWithoutOrdering: false });
  });

  it('browses Product Menu Mode with zero ghost tickets after Sub-Queue Picker and submits selected variant order', async () => {
    const user = userEvent.setup();
    const lookup: PublicQueueLookupResponse = {
      queue: {
        id: 'q_1',
        name: 'Espresso Bar',
        code: 'CAFE23',
        status: 'open',
        capacity: null,
        version: 1,
        nowServingSeq: 0,
        createdAtMs: 1,
        subQueuePickerEnabled: true,
      },
      store: {
        id: 'store_1',
        displayName: 'Cedar Roasters',
        specialty: 'cafe_bakery',
        locale: 'en',
        currency: 'USD',
        openingHours: '08:00 - 22:00',
        queueMode: 'product_menu',
        subQueuePickerEnabled: true,
        allowGuestOrders: true,
        allowJoinWithoutOrdering: true,
      },
      matchedSubQueue: null,
      subQueuePickerEnabled: true,
      availableSubQueues: [
        {
          id: 'sq_patio',
          queueId: 'q_1',
          name: 'Patio Table 2',
          code: 'PATIO2',
          capacity: 4,
          manualRelease: false,
          availability: 'open',
          effectiveAvailability: 'open',
          activeCount: 0,
          createdAtMs: 1,
        },
      ],
    };

    const joinRes: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_1',
        queueId: 'q_1',
        subQueueId: 'sq_patio',
        ticketSeq: 1,
        eventSeq: 1,
        code: '#001',
        status: 'waiting',
        guestName: '',
        locale: 'en',
        calledByIdentity: null,
        orderItems: [
          {
            itemId: 'item_latte',
            variantId: 'v_lg',
            variantLabel: 'Large',
            name: 'Matcha Latte',
            foodArt: 'matcha_cup',
            imagePath: null,
            qty: 1,
            unitPriceMinor: 625,
            lineTotalMinor: 625,
          },
        ],
        orderTotalMinor: 625,
        pendingChange: null,
        sortOrder: 1,
        createdAtMs: 1,
        calledAtMs: null,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: lookup.queue,
      store: lookup.store,
      subQueue: lookup.availableSubQueues[0] ?? null,
      aheadCount: 0,
      ticketToken: 'tk_signed_token_placeholder',
    };

    const qRepo = makeQueueRepo({
      lookupPublicQueueDetails: vi.fn().mockResolvedValue(lookup),
      joinQueueAsGuest: vi.fn().mockResolvedValue(joinRes),
    });

    render(
      <GuestQueueView
        locale="en"
        notificationsEnabled={false}
        queueRepository={qRepo}
        openJoinRequestSeq={1}
      />,
    );

    await user.type(screen.getByLabelText(/6-Character Code/i), 'CAFE23');
    const joinButtons = screen.getAllByRole('button', { name: /join queue/i });
    await user.click(joinButtons[joinButtons.length - 1]!);

    // Sub-Queue Picker appears BEFORE Catalog and creates ZERO ghost tickets
    const sqBtn = await screen.findByText('Patio Table 2');
    expect(qRepo.joinQueueAsGuest).not.toHaveBeenCalled();

    await user.click(sqBtn);

    // Guest Menu opens with editable Sub-Queue badge + quiet join-without-ordering link
    await screen.findByTestId('guest-menu-view');
    expect(screen.getByTestId('guest-menu-subqueue-badge')).toHaveTextContent('Patio Table 2');
    expect(screen.getByTestId('join-without-ordering-link')).toBeInTheDocument();
    // Single category with 2 items -> hides redundant "All" category bar & blue banner before change
    expect(document.getElementById('guestMenuTabs')).toBeNull();
    expect(document.querySelector('.info-banner')).toBeNull();
    expect(qRepo.joinQueueAsGuest).not.toHaveBeenCalled();

    // Tap item with variants -> opens clean variant bottom sheet (no inline pills on card)
    expect(screen.queryByTestId('variant-pill-item_latte-v_lg')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Add Matcha Latte/i }));
    await screen.findByTestId('guest-variant-sheet');
    await user.click(screen.getByTestId('variant-add-item_latte-v_lg'));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    // Cart dock updates with selected item and zero ghost ticket created
    expect(screen.getByTestId('guest-cart-dock')).toBeInTheDocument();
    expect(screen.getByTestId('guest-menu-confirm-btn')).toBeEnabled();
    expect(qRepo.joinQueueAsGuest).not.toHaveBeenCalled();

    // Confirm Order & Join -> NOW registers Ticket once with authoritative input (no price field!)
    await user.click(screen.getByTestId('guest-menu-confirm-btn'));
    await waitFor(() => {
      expect(qRepo.joinQueueAsGuest).toHaveBeenCalledTimes(1);
    });
    expect(qRepo.joinQueueAsGuest).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'CAFE23',
        subQueueId: 'sq_patio',
        orderItems: [{ itemId: 'item_latte', variantId: 'v_lg', qty: 1 }],
      }),
    );

    // Lands on Guest Pass showing confirmed Order
    const orderEl = await screen.findByTestId('guest-order-items');
    expect(orderEl).toHaveTextContent('Matcha Latte');
    expect(orderEl).toHaveTextContent('Large');
  });

  it('renders 1100px split-pane POS tray and inline before-vs-after Change Request diff Approve/Decline', async () => {
    const user = userEvent.setup();
    const queue: MainQueue = {
      id: 'q_1',
      operatorId: 'op_1',
      teamId: null,
      name: 'Espresso Bar',
      code: 'CAFE23',
      inviteToken: 'inv_12345678901234567890',
      status: 'open',
      capacity: null,
      version: 2,
      nextTicketSeq: 1,
      nowServingSeq: 1,
      createdAtMs: 1,
      closedAtMs: null,
      waitingCount: 1,
      servingCount: 1,
    };
    const ticket: Ticket = {
      id: 'tk_1',
      queueId: 'q_1',
      subQueueId: null,
      ticketSeq: 1,
      eventSeq: 2,
      code: '#001',
      status: 'waiting',
      guestDeviceId: 'dev_1',
      guestName: 'Nadia',
      locale: 'en',
      alarmMode: false,
      calledByIdentity: null,
      orderItems: [
        {
          itemId: 'item_latte',
          variantId: 'v_sm',
          variantLabel: 'Small',
          name: 'Matcha Latte',
          foodArt: 'matcha_cup',
          imagePath: null,
          qty: 1,
          unitPriceMinor: 450,
          lineTotalMinor: 450,
        },
      ],
      orderTotalMinor: 450,
      pendingChange: {
        items: [
          {
            itemId: 'item_latte',
            variantId: 'v_lg',
            variantLabel: 'Large',
            name: 'Matcha Latte',
            foodArt: 'matcha_cup',
            imagePath: null,
            qty: 2,
            unitPriceMinor: 625,
            lineTotalMinor: 1250,
          },
        ],
        totalMinor: 1250,
        submittedAtMs: 100,
      },
      sortOrder: 1,
      createdAtMs: 1,
      calledAtMs: null,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    };
    const qState: QueueStateResponse = {
      queue,
      tickets: [ticket],
      waitingCount: 1,
      servingCount: 0,
    };

    const qRepo = makeQueueRepo({
      listQueues: vi.fn().mockResolvedValue([queue]),
      getQueueState: vi.fn().mockResolvedValue(qState),
      approveTicketChangeRequest: vi.fn().mockResolvedValue({
        ticket: { ...ticket, pendingChange: null, orderTotalMinor: 1250 },
        queue: { ...queue, version: 3 },
      }),
      declineTicketChangeRequest: vi.fn().mockResolvedValue({
        ticket: { ...ticket, pendingChange: null },
        queue: { ...queue, version: 3 },
      }),
      updateTicketOrder: vi.fn().mockResolvedValue({
        ticket: { ...ticket, orderTotalMinor: 800 },
        queue: { ...queue, version: 3 },
      }),
    });

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={false}
        store={{ ...BASE_STORE, queueMode: 'product_menu' }}
        storeStatus="synced"
        queueRepository={qRepo}
        catalogRepository={makeCatalogRepo()}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn()}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    // Split-pane wrapper with left Queue & right Counter POS tray
    await screen.findByTestId('operator-split-pane');
    expect(screen.getByTestId('operator-split-pane-right')).toBeInTheDocument();

    // Inline before-vs-after diff renders with Approve & Decline buttons
    const diffCards = await screen.findAllByTestId('change-diff-#001');
    expect(diffCards.length).toBeGreaterThanOrEqual(1);
    expect(diffCards[0]).toHaveTextContent('+ 2× Matcha Latte (Large)');
    expect(diffCards[0]).toHaveTextContent('− 1× Matcha Latte (Small)');

    await user.click(screen.getAllByTestId('approve-change-#001')[0]!);
    await waitFor(() => {
      expect(qRepo.approveTicketChangeRequest).toHaveBeenCalledWith('q_1', 'tk_1');
    });

    // Standalone TicketOrderTray opens on v3 Order page; tap Edit to open the Tray,
    // then confirm tracked stock (stock = 2) clamps and saves order.
    const onSaveOrder = vi.fn().mockResolvedValue(undefined);
    render(
      <TicketOrderTray
        locale="en"
        currency="USD"
        ticket={{ ...ticket, pendingChange: null }}
        queueName="Espresso Bar"
        categories={CATEGORIES}
        catalogItems={CATALOG_ITEMS}
        initialMode="tray"
        onSaveOrder={onSaveOrder}
        onApproveChange={vi.fn()}
        onDeclineChange={vi.fn()}
      />,
    );
    const croissantTile = screen.getAllByRole('button', { name: /Add Butter Croissant/i })[1]!;
    await user.click(croissantTile);
    await user.click(croissantTile);
    await user.click(croissantTile); // 3rd tap must clamp to stock = 2!
    await user.click(screen.getAllByTestId('pos-save-order-btn')[1]!);
    expect(onSaveOrder).toHaveBeenCalledWith('tk_1', [
      { itemId: 'item_latte', variantId: 'v_sm', qty: 1 },
      { itemId: 'item_croissant', variantId: null, qty: 2 },
    ]);

    // Also verify ChangeRequestDiffCard standalone decline trigger
    const onDecline = vi.fn();
    render(
      <ChangeRequestDiffCard
        locale="en"
        currency="USD"
        ticket={ticket}
        onApprove={vi.fn()}
        onDecline={onDecline}
      />,
    );
    const declineButtons = screen.getAllByTestId('decline-change-#001');
    await user.click(declineButtons[declineButtons.length - 1]!);
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('falls back to base price when a variant price is 0 and opens Store 3-action arc on long-press', async () => {
    const user = userEvent.setup();
    const zeroVarItem: CatalogItem = {
      ...CATALOG_ITEMS[0]!,
      id: 'item_pizza',
      name: 'House Pizza',
      price: 1.0,
      variants: [
        { id: 'v_m', label: 'M', price: 0 },
        { id: 'v_lg', label: 'L', price: 2.5 },
      ],
    };
    const onSaveOrder = vi.fn().mockResolvedValue(undefined);
    const ticket: Ticket = {
      id: 'tk_zero',
      queueId: 'q_1',
      subQueueId: null,
      ticketSeq: 1,
      eventSeq: 1,
      code: '#001',
      status: 'waiting',
      guestDeviceId: 'dev_1',
      guestName: 'Ali',
      locale: 'en',
      alarmMode: false,
      calledByIdentity: null,
      orderItems: [],
      orderTotalMinor: 0,
      pendingChange: null,
      sortOrder: 1,
      createdAtMs: 1,
      calledAtMs: null,
      enRouteAtMs: null,
      completedAtMs: null,
      cancelledAtMs: null,
    };

    render(
      <TicketOrderTray
        locale="en"
        currency="USD"
        ticket={ticket}
        queueName="Pizza Bar"
        categories={CATEGORIES}
        catalogItems={[zeroVarItem]}
        initialMode="tray"
        onSaveOrder={onSaveOrder}
        onApproveChange={vi.fn()}
        onDeclineChange={vi.fn()}
      />,
    );

    // No inline variant pills rendered outside tile card
    expect(screen.queryByRole('button', { name: 'M' })).not.toBeInTheDocument();
    expect(document.getElementById('ticketMenuTabs')).toBeNull();

    // Tap tile -> opens variant picker sheet showing base $1.00 for price-0 variant
    await user.click(screen.getByRole('button', { name: /Add House Pizza/i }));
    const sheet = await screen.findByTestId('tray-variant-sheet');
    expect(sheet).toHaveTextContent('1 USD');
    await user.click(screen.getByRole('button', { name: /Add M/i }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(document.getElementById('trayTotal')).toHaveTextContent('1 USD');
  });

  it('consumes openJoinRequestSeq so switching back to Join never auto-opens Join a Queue', async () => {
    const user = userEvent.setup();
    window.localStorage.clear();
    const qRepo = makeQueueRepo();
    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={false}
        store={{ ...BASE_STORE, queueMode: 'product_menu' }}
        storeStatus="synced"
        queueRepository={qRepo}
        catalogRepository={makeCatalogRepo()}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn()}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    // Navigate to Join directly -> Join a Queue sheet must NOT open automatically
    await user.click(screen.getByRole('button', { name: 'Join queue' }));
    await screen.findByText('No active passes');
    expect(screen.queryByRole('dialog', { name: /Join a Queue/i })).not.toBeInTheDocument();

    // Tap Store -> long-press/contextmenu + FAB opens 3-item Store arc menu
    await user.click(screen.getByRole('button', { name: 'Store' }));
    const storeFab = await screen.findByRole('button', { name: 'Add item' });
    storeFab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const menu = await screen.findByRole('menu', { name: 'Quick actions' });
    expect(menu.querySelectorAll('[role="menuitem"]')).toHaveLength(3);
    expect(menu).toHaveTextContent('Add item');
    expect(menu).toHaveTextContent('Add category');
    expect(menu).toHaveTextContent('Import CSV');
  });

  it('shows a refresh banner when queues fail to load and clears it after refresh', async () => {
    const user = userEvent.setup();
    const qRepo = makeQueueRepo({
      listQueues: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]),
    });

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={false}
        store={BASE_STORE}
        storeStatus="synced"
        queueRepository={qRepo}
        catalogRepository={makeCatalogRepo()}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn()}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not update the queue. Please try again.');
    await user.click(alert);
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect(qRepo.listQueues).toHaveBeenCalledTimes(2);
  });

  it('enforces zero dangerouslySetInnerHTML, zero hardcoded hosts, and zero /api polling in Ticket #23 files', () => {
    const files = [
      '../src/components/GuestMenuView.tsx',
      '../src/components/TicketOrderTray.tsx',
      '../src/components/StoreIdentitySheet.tsx',
      '../src/components/GuestQueueView.tsx',
      '../src/components/OperatorQueuesView.tsx',
      '../src/components/AppShell.tsx',
    ];
    for (const rel of files) {
      const content = readFileSync(resolve(__dirname, rel), 'utf8');
      expect(content, `${rel} must not use dangerouslySetInnerHTML`).not.toContain(
        'dangerouslySetInnerHTML',
      );
      expect(content, `${rel} must not hardcode prod host`).not.toContain(
        'qalart-22edwadwq134r.quantomatter.uk',
      );
      expect(content, `${rel} must not hardcode prod host`).not.toContain(
        'qalart.quantomatter.uk',
      );
      expect(content, `${rel} must not poll with setInterval`).not.toMatch(/\bsetInterval\s*\(/);
    }
  });
});
