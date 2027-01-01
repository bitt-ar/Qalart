import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TEAM_PERMISSION_DENIED_CODE,
  t,
  type CatalogRepository,
  type MainQueue,
  type QueueRepository,
  type QueueStateResponse,
  type Store,
  type Team,
  type TeamDetailResponse,
  type TeamMemberPermissions,
  type TeamRepository,
  type Ticket,
} from '@qalart/shared';
import { AppShell } from '../src/components/AppShell';
import { D1AdapterError } from '../src/lib/d1-adapter';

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

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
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

function makeStore(queueMode: Store['queueMode'] = 'standard'): Store {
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
    queueMode,
    themeMode: 'light',
    subQueuePickerEnabled: false,
    allowGuestOrders: false,
    allowJoinWithoutOrdering: true,
    printerIp: null,
    printerPort: 9100,
    receiptFooter: '',
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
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

function makeQueueRepo(
  tickets: Ticket[],
  overrides: Partial<QueueRepository> = {},
): QueueRepository {
  const queue = makeQueue();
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
    ...overrides,
  } as QueueRepository;
}

function makeTeamRepo(
  role: 'owner' | 'member',
  permissions?: TeamMemberPermissions,
  overrides: Partial<TeamRepository> = {},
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
    mintUserStreamToken: vi.fn(async () => ({ streamToken: 'ut_test_token', expiresAtMs: Date.now() + 60_000 })),
    ...overrides,
  } as TeamRepository;
}

let uidCounter = 0;
function renderShell(opts: {
  role?: 'owner' | 'member';
  permissions?: TeamMemberPermissions;
  tickets?: Ticket[];
  queueMode?: Store['queueMode'];
  queueRepoOverrides?: Partial<QueueRepository>;
  teamRepoOverrides?: Partial<TeamRepository>;
  initialTab?: string;
  initialTeamDetail?: TeamDetailResponse | null;
}) {
  uidCounter += 1;
  const uid = `uid-member-${uidCounter}`;
  const queueRepository = makeQueueRepo(opts.tickets ?? [makeTicket()], opts.queueRepoOverrides);
  const teamRepository = makeTeamRepo(opts.role ?? 'member', opts.permissions, opts.teamRepoOverrides);
  render(
    <AppShell
      role="operator"
      locale="en"
      themeMode="light"
      notificationsEnabled={true}
      store={makeStore(opts.queueMode)}
      storeStatus="synced"
      queueRepository={queueRepository}
      catalogRepository={makeCatalogRepo()}
      teamRepository={teamRepository}
      currentUserUid={uid}
      currentUserEmail="sara@garden.test"
      initialTab={(opts.initialTab as never) ?? undefined}
      initialTeamDetail={opts.initialTeamDetail ?? undefined}
      onChangeLocale={vi.fn()}
      onChangeTheme={vi.fn()}
      onToggleNotifications={vi.fn()}
      onUpdateStore={vi.fn(async () => undefined)}
      onSwitchRole={vi.fn()}
      onReplayOnboarding={vi.fn()}
    />,
  );
  return { queueRepository, teamRepository, uid };
}

async function openQueueOptions() {
  await screen.findByTestId('operator-hero-card');
  fireEvent.click(screen.getByRole('button', { name: `Queue Options ${makeQueue().name}` }));
  return screen.findByRole('dialog', { name: t('en', 'queue.menuTitle') });
}

async function openTicketOptions(code = '#001') {
  await screen.findByTestId('operator-hero-card');
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  await screen.findByTestId(`ticket-row-${code}`);
  fireEvent.contextMenu(screen.getByTestId(`ticket-row-${code}`).querySelector('.str')!);
  return screen.findByTestId('ticket-actions-sheet');
}

describe('team permissions in AppShell', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('member with default rights: queue options keep QR, TV and blocked devices but offer no pause, settings or close; QR sheet has no rotate', async () => {
    const user = userEvent.setup();
    renderShell({ permissions: { ...DEFAULT_PERMS } });

    const options = await openQueueOptions();
    expect(within(options).getByRole('button', { name: /QR code/ })).toBeInTheDocument();
    expect(within(options).getByRole('button', { name: /TV display/ })).toBeInTheDocument();
    expect(screen.getByTestId('queue-opt-blocked-devices')).toBeInTheDocument();
    expect(within(options).queryByRole('button', { name: /Pause/ })).not.toBeInTheDocument();
    expect(within(options).queryByRole('button', { name: /Settings/ })).not.toBeInTheDocument();
    expect(within(options).queryByRole('button', { name: /Close queue/ })).not.toBeInTheDocument();

    await user.click(within(options).getByRole('button', { name: /QR code/ }));
    const qrDialog = await screen.findByRole('dialog', { name: 'QR code' });
    expect(within(qrDialog).queryByRole('button', { name: /Generate New Code/ })).not.toBeInTheDocument();
  });

  it('member without removeGuests: ticket sheet keeps call, complete and move back, with no remove, ban or blocked list', async () => {
    renderShell({
      permissions: { editOrders: true, removeGuests: false, manageQueue: true, manageSubQueues: true, addGuests: false },
    });

    const sheet = await openTicketOptions();
    expect(within(sheet).getByRole('button', { name: 'Call' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Complete' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Move to Back' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Ban Device' })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: /Blocked devices/ })).not.toBeInTheDocument();
  });

  it('member without editOrders gets the read-only order page: lines, total and printing stay, editing is gone', async () => {
    const ticket = makeTicket({
      orderTotalMinor: 1600,
      orderItems: [
        {
          itemId: 'it1',
          variantId: null,
          variantLabel: null,
          name: 'Flat white',
          foodArt: 'coffee_cup',
          imagePath: null,
          qty: 2,
          unitPriceMinor: 800,
          lineTotalMinor: 1600,
        },
      ],
    });
    renderShell({
      permissions: { ...DEFAULT_PERMS, editOrders: false },
      tickets: [ticket],
      queueMode: 'product_menu',
    });

    await screen.findByTestId('operator-hero-card');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByTestId('ticket-row-#001');
    fireEvent.click(screen.getByTestId('ticket-row-#001').querySelector('.str')!);

    expect(await screen.findByTestId('ticket-order-page')).toBeInTheDocument();
    expect(screen.getByText('Flat white')).toBeInTheDocument();
    expect(screen.getByTestId('order-print-kitchen-btn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t('en', 'v3.editOrd') })).not.toBeInTheDocument();
    expect(screen.queryByTestId('pos-save-order-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ticket-order-tray')).not.toBeInTheDocument();
  });

  it('member without editOrders and without order lines sees the page empty look, never the tray', async () => {
    renderShell({
      permissions: { ...DEFAULT_PERMS, editOrders: false },
      queueMode: 'product_menu',
    });

    await screen.findByTestId('operator-hero-card');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByTestId('ticket-row-#001');
    fireEvent.click(screen.getByTestId('ticket-row-#001').querySelector('.str')!);

    expect(await screen.findByTestId('ticket-order-page')).toBeInTheDocument();
    expect(screen.getByText('No order yet')).toBeInTheDocument();
    expect(screen.queryByTestId('ticket-order-tray')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pos-save-order-btn')).not.toBeInTheDocument();
  });

  it('owner sees pause, settings, close and rotate', async () => {
    const user = userEvent.setup();
    renderShell({ role: 'owner', permissions: undefined });

    const options = await openQueueOptions();
    expect(within(options).getByRole('button', { name: /Pause/ })).toBeInTheDocument();
    expect(within(options).getByRole('button', { name: /Settings/ })).toBeInTheDocument();
    expect(within(options).getByRole('button', { name: /Close queue/ })).toBeInTheDocument();
    expect(within(options).getByRole('button', { name: /QR code/ })).toBeInTheDocument();

    await user.click(within(options).getByRole('button', { name: /QR code/ }));
    const qrDialog = await screen.findByRole('dialog', { name: 'QR code' });
    expect(within(qrDialog).getByRole('button', { name: /Generate New Code/ })).toBeInTheDocument();
  });

  it('a TEAM_PERMISSION_DENIED refusal keeps the member in the team, shows the no-permission words and refreshes the teams', async () => {
    const user = userEvent.setup();
    const { teamRepository } = renderShell({
      permissions: { ...DEFAULT_PERMS, manageQueue: true },
      queueRepoOverrides: {
        updateQueue: vi.fn(async () => {
          throw new D1AdapterError(403, 'denied', TEAM_PERMISSION_DENIED_CODE);
        }),
      } as Partial<QueueRepository>,
    });

    await openQueueOptions();
    const listCalls = (teamRepository.listTeams as ReturnType<typeof vi.fn>).mock.calls.length;
    await user.click(screen.getByRole('button', { name: /Pause/ }));

    expect(await screen.findByText(t('en', 'teams.noPermission'))).toBeInTheDocument();
    expect(screen.getByTestId('operator-hero-card')).toBeInTheDocument();
    expect(screen.queryByTestId('teams-notice')).not.toBeInTheDocument();
    await waitFor(() => {
      expect((teamRepository.listTeams as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(listCalls);
    });
  });

  it('a plain 403 still evicts the member from the team', async () => {
    const user = userEvent.setup();
    renderShell({
      permissions: { ...DEFAULT_PERMS },
      initialTab: 'teams',
      initialTeamDetail: makeDetail('member', { ...DEFAULT_PERMS }),
      teamRepoOverrides: {
        getTeamDetail: vi.fn(async () => {
          throw new D1AdapterError(403, 'You are not a member of this team.');
        }),
      } as Partial<TeamRepository>,
    });

    await screen.findByTestId('teams-screen');
    await user.click(screen.getByTestId('team-row-team_1'));

    await waitFor(() => {
      expect(screen.getByTestId('teams-notice')).toHaveTextContent(
        'You are no longer a member of this team.',
      );
    });
  });
});
