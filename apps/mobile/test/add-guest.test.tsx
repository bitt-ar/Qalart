import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TEAM_PERMISSION_DENIED_CODE,
  t,
  type CatalogCategory,
  type CatalogItem,
  type CatalogRepository,
  type MainQueue,
  type QueueRepository,
  type QueueStateResponse,
  type Store,
  type SubQueue,
  type Team,
  type TeamDetailResponse,
  type TeamMember,
  type TeamMemberPermissions,
  type TeamRepository,
  type Ticket,
  type WalkInTicketInput,
} from '@qalart/shared';
import { AppShell } from '../src/components/AppShell';
import { createDemoHarness } from '../src/demo/repositories';
import { DEMO_MAIN_QUEUE_ID } from '../src/demo/seed';
import { DemoWorld } from '../src/demo/world';
import { D1AdapterError } from '../src/lib/d1-adapter';
import { dispatchBackHandler } from '../src/lib/motion';
import type { QalartPrinterBridge } from '../src/lib/printer';
import { V3AddGuestPage } from '../src/v3/screens/operator/V3AddGuestPage';
import { V3GuestAddedSheet } from '../src/v3/screens/operator/V3GuestAddedSheet';
import { V3TicketOptionsSheet } from '../src/v3/screens/operator/TicketSheets';
import { V3MemberProfileSheet } from '../src/v3/screens/teams/V3TeamSheets';

vi.mock('@/lib/config', () => ({
  getApiBaseUrl: () => 'https://api.example.test',
}));

vi.mock('@/lib/sse-client', () => ({
  createSseClient: vi.fn(() => ({
    close: vi.fn(),
    getLastSeenVersion: () => 1,
    updateLastSeenVersion: () => undefined,
  })),
}));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'item-flat',
    operatorId: 'op-1',
    categoryId: 'cat-1',
    name: 'Flat white',
    description: '',
    price: 16,
    costPrice: null,
    trackStock: false,
    stock: null,
    lowStockThreshold: null,
    isAvailable: true,
    variants: [],
    imagePath: null,
    foodArt: null,
    sortOrder: 0,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

function makeCategory(overrides: Partial<CatalogCategory> = {}): CatalogCategory {
  return {
    id: 'cat-1',
    operatorId: 'op-1',
    name: 'Coffee',
    sortOrder: 0,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

function makeSubQueue(overrides: Partial<SubQueue> = {}): SubQueue {
  return {
    id: 'sub-seating',
    queueId: 'q1',
    operatorId: 'op-1',
    name: 'Seating',
    code: 'SEAT01',
    capacity: null,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 0,
    waitingCount: 0,
    deletedAtMs: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'tk-walkin',
    queueId: 'q1',
    subQueueId: 'sub-seating',
    ticketSeq: 45,
    eventSeq: 1,
    code: '045',
    status: 'waiting',
    guestDeviceId: 'walkin_abc',
    guestName: 'Layan Ahmed',
    locale: 'en',
    alarmMode: false,
    calledByIdentity: null,
    orderTotalMinor: 4400,
    sortOrder: 450,
    createdAtMs: 1_700_000_000_000,
    calledAtMs: null,
    enRouteAtMs: null,
    completedAtMs: null,
    cancelledAtMs: null,
    walkIn: true,
    ...overrides,
  };
}

const FLAT = makeItem();
const MATCHA = makeItem({ id: 'item-matcha', name: 'Iced matcha', price: 18, trackStock: true, stock: 0 });
const TOAST = makeItem({ id: 'item-toast', name: 'Avocado toast', price: 12, isAvailable: false });
const OPERA = makeItem({
  id: 'item-opera',
  name: 'Pistachio opera',
  price: 20,
  variants: [
    { id: 'v-small', label: 'Small', price: 10 },
    { id: 'v-large', label: 'Large', price: 14 },
  ],
});

function renderAddPage(
  overrides: Partial<React.ComponentProps<typeof V3AddGuestPage>> = {},
) {
  const onSubmit = overrides.onSubmit ?? (vi.fn(async () => undefined) as never);
  const onClose = overrides.onClose ?? vi.fn();
  const utils = render(
    <div className="v3 th-clay">
      <V3AddGuestPage
        onClose={onClose}
        locale="en"
        currency="USD"
        specialty="cafe"
        subQueues={[makeSubQueue(), makeSubQueue({ id: 'sub-car', name: 'Car', code: 'CAR001' })]}
        catalogItems={[FLAT, MATCHA, TOAST, OPERA]}
        categories={[makeCategory()]}
        showProducts
        printerReady
        onSubmit={onSubmit}
        {...overrides}
      />
    </div>,
  );
  return { ...utils, onSubmit, onClose };
}

describe('V3AddGuestPage', () => {
  it('taps add products, shows counts and the total, and blocks out-of-stock and unavailable items', async () => {
    const user = userEvent.setup();
    renderAddPage();
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    expect(within(dialog).getByLabelText('Name (optional)')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Seating' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Car' })).toHaveAttribute('aria-pressed', 'false');

    const flat = within(dialog).getByTestId('menu-item-item-flat');
    expect(flat).toBeEnabled();
    await user.click(flat);
    await user.click(flat);
    expect(flat.querySelector('.itc')).toHaveTextContent('2');

    expect(within(dialog).getByTestId('menu-item-item-matcha')).toBeDisabled();
    expect(within(dialog).getByTestId('menu-item-item-toast')).toBeDisabled();

    expect(within(dialog).getByText('Total')).toBeInTheDocument();
    expect(within(dialog).getByText('32')).toBeInTheDocument();
  });

  it('opens the choices for a variant product and a second tap reopens them', async () => {
    const user = userEvent.setup();
    renderAddPage();
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    await user.click(within(dialog).getByTestId('menu-item-item-opera'));
    expect(await screen.findByTestId('guest-variant-sheet')).toBeInTheDocument();
    await user.click(screen.getByTestId('variant-add-item-opera-v-small'));
    await user.click(screen.getByTestId('variant-add-item-opera-v-small'));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() =>
      expect(within(dialog).getByTestId('menu-item-item-opera').querySelector('.itc')).toHaveTextContent('2'),
    );
    expect(within(dialog).getByText('20')).toBeInTheDocument();

    await user.click(within(dialog).getByTestId('menu-item-item-opera'));
    expect(await screen.findByTestId('guest-variant-sheet')).toBeInTheDocument();
  });

  it('a long press opens the quantity choices so the product can be taken away again', async () => {
    renderAddPage();
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    const flat = within(dialog).getByTestId('menu-item-item-flat');

    fireEvent.click(flat);
    expect(flat.querySelector('.itc')).toHaveTextContent('1');

    fireEvent.contextMenu(flat);
    expect(await screen.findByTestId('guest-variant-sheet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove one' }));

    await waitFor(() => expect(flat.querySelector('.itc')).not.toBeInTheDocument());
    expect(within(dialog).getByText('0')).toBeInTheDocument();
  });

  it('sends once on a double tap with name, sub-queue, products and one UUID', async () => {
    const user = userEvent.setup();
    const gate: { release: (() => void) | null } = { release: null };
    const onSubmit = vi.fn(
      (_input: WalkInTicketInput) =>
        new Promise<void>((resolve) => {
          gate.release = resolve;
        }),
    );
    renderAddPage({ onSubmit: onSubmit as never });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    await user.type(within(dialog).getByLabelText('Name (optional)'), 'Layan Ahmed');
    await user.click(within(dialog).getByTestId('menu-item-item-flat'));
    const submit = within(dialog).getByRole('button', { name: 'Add and print' });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const input = onSubmit.mock.calls[0]![0] as WalkInTicketInput;
    expect(input.clientRequestId).toMatch(UUID_RE);
    expect(input.guestName).toBe('Layan Ahmed');
    expect(input.subQueueId).toBe('sub-seating');
    expect(input.orderItems).toEqual([{ itemId: 'item-flat', variantId: null, qty: 1 }]);

    gate.release?.();
  });

  it('keeps everything typed after a failure, shows the paused message, and retries with the same clientRequestId', async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn(async (_input: WalkInTicketInput) => undefined)
      .mockRejectedValueOnce(new D1AdapterError(409, 'This queue is currently paused.', 'queue_paused'))
      .mockResolvedValueOnce(undefined);
    renderAddPage({ onSubmit: onSubmit as never });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    await user.type(within(dialog).getByLabelText('Name (optional)'), 'Sara');
    await user.click(within(dialog).getByTestId('menu-item-item-flat'));
    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This queue is paused right now.');
    expect(within(dialog).getByLabelText('Name (optional)')).toHaveValue('Sara');
    expect(within(dialog).getByTestId('menu-item-item-flat').querySelector('.itc')).toHaveTextContent('1');

    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    const first = onSubmit.mock.calls[0]![0] as WalkInTicketInput;
    const second = onSubmit.mock.calls[1]![0] as WalkInTicketInput;
    expect(second.clientRequestId).toBe(first.clientRequestId);
  });

  it('shows its own message for a 429 and for a refused permission', async () => {
    const user = userEvent.setup();
    const onSubmit = vi
      .fn(async (_input: WalkInTicketInput) => undefined)
      .mockRejectedValueOnce(new D1AdapterError(429, 'Too many requests.'))
      .mockRejectedValueOnce(
        new D1AdapterError(403, 'Missing permission.', TEAM_PERMISSION_DENIED_CODE),
      );
    renderAddPage({ onSubmit: onSubmit as never });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Too many requests. Please try again shortly.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'The team owner has not given you this permission.',
      ),
    );
  });

  it('a second tap on the chosen Sub-Queue adds the guest to the Main Queue only', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async (_input: WalkInTicketInput) => undefined);
    renderAddPage({ onSubmit: onSubmit as never });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    await user.click(within(dialog).getByRole('button', { name: 'Seating' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty('subQueueId');
  });

  it.each([
    ['This sub-queue is not accepting new tickets.', 'This Sub-Queue is currently hidden.'],
    ['This queue is not accepting new tickets.', 'This queue is closed.'],
  ])('turns the refusal "%s" into its own text', async (server, shown) => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async (_input: WalkInTicketInput) => undefined)
      .mockRejectedValueOnce(new D1AdapterError(409, server));
    renderAddPage({ onSubmit: onSubmit as never });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(shown);
  });

  it('sends a valid UUID on an old WebView without crypto.randomUUID', async () => {
    const user = userEvent.setup();
    const real = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const onSubmit = vi.fn(async (_input: WalkInTicketInput) => undefined);
      renderAddPage({ onSubmit: onSubmit as never });
      const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
      await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect((onSubmit.mock.calls[0]![0] as WalkInTicketInput).clientRequestId).toMatch(UUID_RE);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true });
    }
  });

  it('uses one clientRequestId per opened sheet', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async (_input: WalkInTicketInput) => undefined);
    const first = renderAddPage({ onSubmit: onSubmit as never });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    first.unmount();

    renderAddPage({ onSubmit: onSubmit as never });
    const dialog2 = await screen.findByRole('dialog', { name: 'Add a guest' });
    await user.click(within(dialog2).getByRole('button', { name: 'Add and print' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    const a = onSubmit.mock.calls[0]![0] as WalkInTicketInput;
    const b = onSubmit.mock.calls[1]![0] as WalkInTicketInput;
    expect(b.clientRequestId).not.toBe(a.clientRequestId);
  });

  it('without products and without a printer it only asks for name and says Add', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async (_input: WalkInTicketInput) => undefined);
    renderAddPage({ onSubmit: onSubmit as never, showProducts: false, printerReady: false, subQueues: [] });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    expect(within(dialog).queryByTestId('menu-item-item-flat')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Seating' })).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Name (optional)'), 'Omar');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const input = onSubmit.mock.calls[0]![0] as WalkInTicketInput;
    expect(input.guestName).toBe('Omar');
    expect(input.subQueueId).toBeUndefined();
    expect(input.orderItems).toBeUndefined();
  });

  it('the back arrow closes the page', async () => {
    const user = userEvent.setup();
    const { onClose } = renderAddPage();
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    await user.click(within(dialog).getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('the hardware back closes the page', async () => {
    const { onClose } = renderAddPage();
    await screen.findByRole('dialog', { name: 'Add a guest' });
    expect(dispatchBackHandler()).toBe(true);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('minus on a chosen product without choices takes one away, clear empties the tray', async () => {
    const user = userEvent.setup();
    renderAddPage();
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    const flat = within(dialog).getByTestId('menu-item-item-flat');

    expect(within(dialog).queryByRole('button', { name: 'Remove one Flat white' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Clear tray' })).not.toBeInTheDocument();
    await user.click(flat);
    await user.click(flat);
    expect(flat.querySelector('.itc')).toHaveTextContent('2');

    await user.click(within(dialog).getByRole('button', { name: 'Remove one Flat white' }));
    // The minus tap took one away and did not also add one through the card.
    expect(flat.querySelector('.itc')).toHaveTextContent('1');

    await user.click(within(dialog).getByRole('button', { name: 'Clear tray' }));
    await waitFor(() => expect(flat.querySelector('.itc')).not.toBeInTheDocument());
    expect(within(dialog).queryByRole('button', { name: 'Clear tray' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('0')).toBeInTheDocument();
  });

  it('60 products in 8 categories: chips skip empty categories, filter and Arabic search keep the tray', async () => {
    const user = userEvent.setup();
    const categories = [
      ...Array.from({ length: 8 }, (_, i) =>
        makeCategory({ id: `big-cat-${i + 1}`, name: `Shelf ${i + 1}`, sortOrder: i }),
      ),
      makeCategory({ id: 'big-cat-empty', name: 'Empty shelf', sortOrder: 8 }),
    ];
    const items: CatalogItem[] = [];
    for (let c = 0; c < 8; c += 1) {
      for (let n = 0; n < 7; n += 1) {
        items.push(
          makeItem({
            id: `big-${c}-${n}`,
            categoryId: `big-cat-${c + 1}`,
            name: c === 1 && n === 0 ? 'قهوة عربية' : `Drink ${c + 1}-${n}`,
            price: 10,
          }),
        );
      }
    }
    items.push(
      makeItem({ id: 'big-extra-1', categoryId: 'big-cat-1', name: 'Extra one', price: 10 }),
      makeItem({ id: 'big-extra-2', categoryId: 'big-cat-1', name: 'Extra two', price: 10 }),
      makeItem({ id: 'big-extra-3', categoryId: 'big-cat-1', name: 'Extra three', price: 10 }),
      makeItem({ id: 'big-extra-4', categoryId: 'big-cat-1', name: 'Extra four', price: 10 }),
    );
    expect(items).toHaveLength(60);

    const onSubmit = vi.fn(async (_input: WalkInTicketInput) => undefined);
    renderAddPage({ catalogItems: items, categories, onSubmit: onSubmit as never });
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });

    // All first, then the shop categories that have products, in order.
    const chipNames = within(dialog)
      .getAllByRole('button')
      .map((b) => b.textContent?.trim())
      .filter((label) => label === 'All' || label?.startsWith('Shelf ') || label === 'Empty shelf');
    expect(chipNames).toEqual(['All', ...Array.from({ length: 8 }, (_, i) => `Shelf ${i + 1}`)]);

    const search = within(dialog).getByPlaceholderText('Search');
    await user.click(within(dialog).getByTestId('menu-item-big-0-0'));
    await user.click(within(dialog).getByRole('button', { name: 'Shelf 2' }));
    expect(within(dialog).queryByTestId('menu-item-big-0-0')).not.toBeInTheDocument();
    expect(within(dialog).getByTestId('menu-item-big-1-0')).toBeInTheDocument();
    await user.click(within(dialog).getByTestId('menu-item-big-1-0'));

    // Search ignores hamza/ta-marbuta forms: قهوه finds قهوة, across categories.
    await user.type(search, 'قهوه');
    expect(within(dialog).getByTestId('menu-item-big-1-0')).toBeInTheDocument();
    expect(within(dialog).queryByTestId('menu-item-big-0-0')).not.toBeInTheDocument();
    expect(within(dialog).queryByTestId('menu-item-big-2-0')).not.toBeInTheDocument();

    await user.clear(search);
    await user.click(within(dialog).getByRole('button', { name: 'All' }));
    expect(
      within(dialog).getByTestId('menu-item-big-0-0').querySelector('.itc'),
    ).toHaveTextContent('1');
    expect(
      within(dialog).getByTestId('menu-item-big-1-0').querySelector('.itc'),
    ).toHaveTextContent('1');

    await user.click(within(dialog).getByRole('button', { name: 'Add and print' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      orderItems: [
        { itemId: 'big-0-0', variantId: null, qty: 1 },
        { itemId: 'big-1-0', variantId: null, qty: 1 },
      ],
    });
  });

  it('no search field with few products, and a live queue update keeps the half-filled page', async () => {
    const user = userEvent.setup();
    const utils = renderAddPage();
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    expect(within(dialog).queryByPlaceholderText('Search')).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Name (optional)'), 'Sara');
    await user.click(within(dialog).getByTestId('menu-item-item-flat'));
    await user.click(within(dialog).getByRole('button', { name: 'Car' }));

    utils.rerender(
      <div className="v3 th-clay">
        <V3AddGuestPage
          onClose={vi.fn()}
          locale="en"
          currency="USD"
          specialty="cafe"
          subQueues={[
            makeSubQueue({ effectiveAvailability: 'full' }),
            makeSubQueue({ id: 'sub-car', name: 'Car', code: 'CAR001' }),
          ]}
          catalogItems={[
            ...[FLAT, MATCHA, TOAST, OPERA],
            makeItem({ id: 'item-new', name: 'New soup', price: 9 }),
          ]}
          categories={[makeCategory()]}
          showProducts
          printerReady
          onSubmit={vi.fn(async () => undefined)}
        />
      </div>,
    );

    const dialog2 = await screen.findByRole('dialog', { name: 'Add a guest' });
    expect(within(dialog2).getByLabelText('Name (optional)')).toHaveValue('Sara');
    expect(within(dialog2).getByTestId('menu-item-item-flat').querySelector('.itc')).toHaveTextContent('1');
    expect(within(dialog2).getByRole('button', { name: 'Car' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog2).getByTestId('menu-item-item-new')).toBeInTheDocument();
  });
});

describe('V3GuestAddedSheet', () => {
  it('shows the large number, name and sub-queue, and wires Done and Print again', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onPrintAgain = vi.fn();
    render(
      <div className="v3 th-clay">
        <V3GuestAddedSheet
          open
          onClose={onClose}
          locale="en"
          ticket={makeTicket()}
          subQueueName="Seating"
          catalogItems={[FLAT]}
          specialty="cafe"
          standardMode={false}
          onPrintAgain={onPrintAgain}
        />
      </div>,
    );

    expect(await screen.findByText('045')).toBeInTheDocument();
    expect(screen.getByText('Layan Ahmed')).toBeInTheDocument();
    expect(screen.getByText('Seating')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Print again' }));
    expect(onPrintAgain).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('walk-in ticket options and team switch', () => {
  function renderOptions(ticket: Ticket) {
    render(
      <div className="v3 th-clay">
        <V3TicketOptionsSheet
          open
          onClose={vi.fn()}
          locale="en"
          ticket={ticket}
          catalogItems={[FLAT]}
          currency="USD"
          standardMode
          onCall={vi.fn()}
          onComplete={vi.fn()}
          onMoveBack={vi.fn()}
          onBan={vi.fn()}
        />
      </div>,
    );
  }

  it('offers no ban for a walk-in ticket', async () => {
    renderOptions(makeTicket());
    expect(await screen.findByTestId('ticket-actions-sheet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ban Device' })).not.toBeInTheDocument();
  });

  it('still offers the ban for a normal ticket', async () => {
    renderOptions(
      makeTicket({ walkIn: undefined, guestDeviceId: 'dev-9', id: 'tk-normal' }),
    );
    expect(await screen.findByTestId('ticket-actions-sheet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ban Device' })).toBeInTheDocument();
  });

  it('the team member page has the fifth switch, off by default, for adding guests', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => undefined);
    const member: TeamMember = {
      teamId: 'team_1',
      memberUid: 'uid-staff',
      email: 'sara@garden.test',
      displayName: 'Sara',
      callerIdentity: 'Counter 2',
      role: 'member',
      permissions: {
        editOrders: true,
        removeGuests: true,
        manageQueue: false,
        manageSubQueues: false,
        addGuests: false,
      },
      joinedAtMs: 1_700_000_001_000,
    };
    render(
      <div className="v3 th-clay">
        <V3MemberProfileSheet
          open
          locale="en"
          teamName="Terrace Crew"
          member={member}
          canKick
          onClose={vi.fn()}
          onSave={onSave as never}
          onRequestKick={vi.fn()}
        />
      </div>,
    );

    const fifth = screen.getByTestId('perm-addGuests');
    expect(fifth).toHaveAttribute('role', 'switch');
    expect(fifth).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Add guests')).toBeInTheDocument();

    await user.click(fifth);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({
      displayName: 'Sara',
      callerIdentity: 'Counter 2',
      permissions: { addGuests: true },
    });
  });
});

describe('demo addWalkInTicket', () => {
  it('creates a walk-in ticket once per clientRequestId with server-side pricing', async () => {
    const world = new DemoWorld({ spec: 'cafe', locale: 'en' });
    try {
      const harness = createDemoHarness(world);
      const item = world.state.items.find((i) => i.isAvailable);
      expect(item).toBeDefined();
      const input: WalkInTicketInput = {
        clientRequestId: '11111111-1111-4111-8111-111111111111',
        guestName: 'Walk In',
        orderItems: [{ itemId: item!.id, variantId: null, qty: 2 }],
      };
      const before = world.state.tickets.filter((tk) => tk.queueId === DEMO_MAIN_QUEUE_ID).length;

      const res = await harness.queueRepository.addWalkInTicket!(DEMO_MAIN_QUEUE_ID, input);
      expect(res.ticket.walkIn).toBe(true);
      expect(res.ticket.status).toBe('waiting');
      expect(res.ticket.guestName).toBe('Walk In');
      expect(res.ticket.orderTotalMinor).toBe(Math.round(item!.price * 100) * 2);

      const again = await harness.queueRepository.addWalkInTicket!(DEMO_MAIN_QUEUE_ID, input);
      expect(again.ticket.id).toBe(res.ticket.id);
      expect(world.state.tickets.filter((tk) => tk.queueId === DEMO_MAIN_QUEUE_ID)).toHaveLength(
        before + 1,
      );
    } finally {
      world.dispose();
    }
  });

  it('refuses a paused queue with 409', async () => {
    const world = new DemoWorld({ spec: 'cafe', locale: 'en' });
    try {
      const harness = createDemoHarness(world);
      const queue = world.state.queues.find((q) => q.id === DEMO_MAIN_QUEUE_ID)!;
      queue.status = 'paused';
      await expect(
        harness.queueRepository.addWalkInTicket!(DEMO_MAIN_QUEUE_ID, {
          clientRequestId: '22222222-2222-4222-8222-222222222222',
        }),
      ).rejects.toMatchObject({ status: 409 });
    } finally {
      world.dispose();
    }
  });
});

// ---------- AppShell arc menu ----------

const DEFAULT_PERMS: TeamMemberPermissions = {
  editOrders: true,
  removeGuests: true,
  manageQueue: false,
  manageSubQueues: false,
  addGuests: false,
};

function makeQueue(overrides: Partial<MainQueue> = {}): MainQueue {
  return {
    id: 'q_team_1',
    operatorId: 'uid-owner',
    teamId: 'team_1',
    name: 'Terrace Line',
    code: 'TER123',
    inviteToken: 'inv_1234567890123456',
    status: 'open',
    capacity: null,
    version: 3,
    nextTicketSeq: 4,
    nowServingSeq: 2,
    createdAtMs: 1_700_000_000_000,
    closedAtMs: null,
    waitingCount: 1,
    servingCount: 0,
    ...overrides,
  };
}

function makeShellTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'tk_1',
    queueId: 'q_team_1',
    subQueueId: null,
    ticketSeq: 1,
    eventSeq: 1,
    code: '#001',
    status: 'waiting',
    guestDeviceId: 'dev-1',
    guestName: 'Guest One',
    locale: 'en',
    alarmMode: false,
    calledByIdentity: null,
    orderTotalMinor: 0,
    sortOrder: 1,
    createdAtMs: 1_700_000_000_000,
    calledAtMs: null,
    enRouteAtMs: null,
    completedAtMs: null,
    cancelledAtMs: null,
    ...overrides,
  };
}

function makeTeam(role: 'owner' | 'member', permissions?: TeamMemberPermissions): Team {
  return {
    id: 'team_1',
    ownerUid: 'uid-owner',
    name: 'Terrace Crew',
    description: '',
    logoKey: 'users',
    role,
    permissions,
    ownerName: 'Sami',
    memberCount: 2,
    activeQueue: makeQueue(),
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
  };
}

function makeDetail(role: 'owner' | 'member', permissions?: TeamMemberPermissions): TeamDetailResponse {
  return {
    team: makeTeam(role, permissions),
    members: [
      {
        teamId: 'team_1',
        memberUid: 'uid-owner',
        email: 'owner@garden.test',
        displayName: 'Sami',
        callerIdentity: 'Counter 1',
        role: 'owner',
        joinedAtMs: 1_700_000_000_000,
      },
      {
        teamId: 'team_1',
        memberUid: 'uid-staff',
        email: 'sara@garden.test',
        displayName: 'Sara',
        callerIdentity: 'Counter 2',
        role: 'member',
        permissions,
        joinedAtMs: 1_700_000_001_000,
      },
    ],
    invitations: [],
    activeQueue: makeQueue(),
    subQueues: [],
  };
}

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: 'store_1',
    ownerUid: 'uid-staff',
    displayName: 'Garden Bistro',
    specialty: 'cafe_bakery',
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
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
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

function makeQueueRepo(overrides: Partial<QueueRepository> = {}): QueueRepository {
  const queue = makeQueue();
  const tickets = [makeShellTicket()];
  const state: QueueStateResponse = {
    queue,
    tickets,
    subQueues: [],
    waitingCount: tickets.length,
    servingCount: 0,
  };
  return {
    createQueue: vi.fn(async () => queue),
    listQueues: vi.fn(async () => [queue]),
    getQueueState: vi.fn(async () => state),
    updateQueue: vi.fn(async () => queue),
    rotateInviteToken: vi.fn(async () => queue),
    callTicket: vi.fn(async () => ({ ticket: tickets[0]!, queue })),
    completeTicket: vi.fn(async () => ({ ticket: tickets[0]!, queue })),
    moveTicketToBack: vi.fn(async () => ({ ticket: tickets[0]!, queue })),
    banTicketDevice: vi.fn(async () => ({ ticket: tickets[0]!, queue })),
    createSubQueue: vi.fn(),
    updateSubQueue: vi.fn(),
    deleteSubQueue: vi.fn(),
    restoreSubQueue: vi.fn(),
    lookupPublicQueue: vi.fn(async () => null),
    lookupPublicQueueDetails: vi.fn(async () => null),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(async () => ({ ticket: tickets[0]!, queue })),
    switchTicketSubQueue: vi.fn(),
    mintStreamToken: vi.fn(async () => ({
      streamToken: 'st_test_token',
      expiresAtMs: Date.now() + 60_000,
      queueId: queue.id,
    })),
    addWalkInTicket: vi.fn(async () => ({
      ticket: makeShellTicket({
        id: 'tk-walkin-4',
        ticketSeq: 4,
        code: '#004',
        guestName: 'Layan',
        guestDeviceId: 'walkin_x',
        walkIn: true,
        sortOrder: 40,
      }),
      queue: makeQueue({ version: 4, waitingCount: 2 }),
    })),
    ...overrides,
  } as QueueRepository;
}

function makeTeamRepo(
  role: 'owner' | 'member',
  permissions?: TeamMemberPermissions,
): TeamRepository {
  const detail = makeDetail(role, permissions);
  return {
    listTeams: vi.fn(async () => ({
      teams: [makeTeam(role, permissions)],
      invitations: [],
      ownedCount: 0,
      maxOwned: 2,
    })),
    createTeam: vi.fn(async () => detail),
    getTeamDetail: vi.fn(async () => detail),
    updateTeam: vi.fn(async () => detail),
    inviteMember: vi.fn(),
    cancelInvitation: vi.fn(async () => undefined),
    acceptInvitation: vi.fn(async () => detail),
    rejectInvitation: vi.fn(async () => undefined),
    updateMyMemberProfile: vi.fn(async () => detail.members[1]!),
    updateMemberProfile: vi.fn(async () => detail.members[1]!),
    removeMember: vi.fn(async () => undefined),
    leaveTeam: vi.fn(async () => undefined),
    deleteTeam: vi.fn(async () => undefined),
    mintUserStreamToken: vi.fn(async () => ({
      streamToken: 'ut_test_token',
      expiresAtMs: Date.now() + 60_000,
    })),
  } as TeamRepository;
}

function renderShell(opts: {
  role?: 'owner' | 'member';
  permissions?: TeamMemberPermissions;
  queueRepoOverrides?: Partial<QueueRepository>;
  storeOverrides?: Partial<Store>;
  printerBridge?: QalartPrinterBridge;
} = {}) {
  const queueRepository = makeQueueRepo(opts.queueRepoOverrides);
  render(
    <AppShell
      role="operator"
      locale="en"
      themeMode="light"
      notificationsEnabled={true}
      store={makeStore(opts.storeOverrides)}
      storeStatus="synced"
      queueRepository={queueRepository}
      catalogRepository={makeCatalogRepo()}
      teamRepository={makeTeamRepo(opts.role ?? 'member', opts.permissions)}
      currentUserUid="uid-member-1"
      currentUserEmail="sara@garden.test"
      printerBridge={opts.printerBridge}
      onChangeLocale={vi.fn()}
      onChangeTheme={vi.fn()}
      onToggleNotifications={vi.fn()}
      onUpdateStore={vi.fn(async () => undefined)}
      onSwitchRole={vi.fn()}
      onReplayOnboarding={vi.fn()}
    />,
  );
  return { queueRepository };
}

async function openArc() {
  await screen.findByTestId('operator-hero-card');
  fireEvent.click(screen.getByRole('button', { name: 'Quick actions' }));
  return screen.findAllByRole('menuitem');
}

describe('add a guest in the + menu', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('is the last action for an owner on an open queue and adds the guest exactly once', async () => {
    const user = userEvent.setup();
    const { queueRepository } = renderShell({ role: 'owner' });

    const items = await openArc();
    expect(items[items.length - 1]).toHaveTextContent(t('en', 'arc.addGuest'));
    fireEvent.click(items[items.length - 1]!);

    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    await user.type(within(dialog).getByLabelText('Name (optional)'), 'Layan');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(queueRepository.addWalkInTicket).toHaveBeenCalledTimes(1),
    );
    const call = (queueRepository.addWalkInTicket as ReturnType<typeof vi.fn>).mock
      .calls[0]![1] as WalkInTicketInput;
    expect(call.clientRequestId).toMatch(UUID_RE);
    expect(call.guestName).toBe('Layan');

    expect(await screen.findByText('004')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(queueRepository.addWalkInTicket).toHaveBeenCalledTimes(1);
  });

  it('is hidden for a member without the addGuests permission', async () => {
    renderShell({ permissions: { ...DEFAULT_PERMS } });
    const items = await openArc();
    expect(items.map((i) => i.textContent)).not.toContain(t('en', 'arc.addGuest'));
  });

  it('a team member adds from the team owner\'s menu, never from their own shop\'s', async () => {
    const user = userEvent.setup();
    const lookupPublicQueueDetails = vi.fn(async () => ({
      queue: makeQueue(),
      store: {
        id: 's_owner',
        displayName: 'Owner Shop',
        specialty: 'cafe_bakery',
        locale: 'en',
        currency: 'EUR',
        openingHours: '',
        queueMode: 'product_menu',
        subQueuePickerEnabled: false,
        allowGuestOrders: true,
        allowJoinWithoutOrdering: true,
      },
      matchedSubQueue: null,
      subQueuePickerEnabled: false,
      availableSubQueues: [],
    }));
    const getPublicCatalogByQueueCode = vi.fn(async () => ({
      operatorId: 'x',
      categories: [{ id: 'c1', name: 'Drinks', sortOrder: 0 }],
      items: [
        {
          id: 'owner_item',
          categoryId: 'c1',
          name: 'Owner Tea',
          description: '',
          price: 3,
          trackStock: false,
          stock: null,
          isAvailable: true,
          variants: [],
          imagePath: null,
          foodArt: null,
          sortOrder: 0,
        },
      ],
    }));
    const { queueRepository } = renderShell({
      permissions: { ...DEFAULT_PERMS, addGuests: true },
      queueRepoOverrides: {
        lookupPublicQueueDetails,
        getPublicCatalogByQueueCode,
      } as unknown as Partial<QueueRepository>,
    });
    const items = await openArc();
    fireEvent.click(items[items.length - 1]!);
    fireEvent.click(await screen.findByTestId('menu-item-owner_item'));
    await user.click(screen.getByTestId('add-guest-submit'));
    await waitFor(() => expect(queueRepository.addWalkInTicket).toHaveBeenCalledTimes(1));
    const call = (queueRepository.addWalkInTicket as ReturnType<typeof vi.fn>).mock
      .calls[0]![1] as WalkInTicketInput;
    expect(call.orderItems).toEqual([{ itemId: 'owner_item', variantId: null, qty: 1 }]);
  });

  it('is hidden while the queue is paused', async () => {
    const paused = makeQueue({ status: 'paused' });
    renderShell({
      role: 'owner',
      queueRepoOverrides: {
        listQueues: vi.fn(async () => [paused]),
        getQueueState: vi.fn(async () => ({
          queue: paused,
          tickets: [],
          subQueues: [],
          waitingCount: 0,
          servingCount: 0,
        })),
      },
    });
    const items = await openArc();
    expect(items.map((i) => i.textContent)).not.toContain(t('en', 'arc.addGuest'));
  });

  it('a failed print never adds a second ticket and says so in the toast', async () => {
    const user = userEvent.setup();
    const printReceipt = vi.fn(async () => ({ ok: false as const, mode: 'thermal' as const, error: 'Paper jam' }));
    const bridge: QalartPrinterBridge = {
      printReceipt,
      testPrint: vi.fn(async () => ({ ok: true as const, mode: 'thermal' as const })),
      printQrPoster: vi.fn(async () => ({ ok: true as const, mode: 'pdf' as const, size: 'a4' as const })),
    };
    const { queueRepository } = renderShell({
      role: 'owner',
      storeOverrides: { printerIp: '10.0.0.5' },
      printerBridge: bridge,
    });

    const items = await openArc();
    fireEvent.click(items[items.length - 1]!);
    const dialog = await screen.findByRole('dialog', { name: 'Add a guest' });
    await user.click(await within(dialog).findByRole('button', { name: 'Add and print' }));

    expect(await screen.findByText('004')).toBeInTheDocument();
    expect(await screen.findByTestId('print-toast')).toHaveTextContent('Paper jam');
    expect(queueRepository.addWalkInTicket).toHaveBeenCalledTimes(1);
    expect(printReceipt).toHaveBeenCalledTimes(1);
  });
});
