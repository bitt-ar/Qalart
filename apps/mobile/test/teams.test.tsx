import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CatalogRepository,
  GuestTicketStateResponse,
  MainQueue,
  QueueDeltaEvent,
  QueueRepository,
  QueueStateResponse,
  Store,
  SubQueue,
  TeamDetailResponse,
  TeamRepository,
  TeamsListResponse,
} from '@qalart/shared';
import { AppShell } from '@/components/AppShell';
import { GuestQueueView } from '@/components/GuestQueueView';
import { TeamDetailView } from '@/components/TeamDetailView';
import { TeamsView } from '@/components/TeamsView';
import { TurnAlertOverlay } from '@/components/TurnAlertOverlay';
import { D1AdapterError } from '@/lib/d1-adapter';
import { registerLocalTvBoardStopHandler } from '@/lib/tv-board';

const sseHandlers: {
  onEvent?: (ev: QueueDeltaEvent) => void;
  close?: ReturnType<typeof vi.fn>;
} = {};

vi.mock('@/lib/config', () => ({
  getApiBaseUrl: () => 'https://api.example.test',
}));

vi.mock('@/lib/sse-client', () => ({
  createSseClient: vi.fn((opts: { onEvent?: (ev: QueueDeltaEvent) => void }) => {
    const close = vi.fn();
    sseHandlers.onEvent = opts.onEvent;
    sseHandlers.close = close;
    return {
      close,
      getLastSeenVersion: () => 1,
      updateLastSeenVersion: () => undefined,
    };
  }),
}));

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
    waitingCount: 2,
    servingCount: 1,
    ...overrides,
  };
}

function makeSubQueue(overrides: Partial<SubQueue> = {}): SubQueue {
  return {
    id: 'sq_1',
    queueId: 'q_team_1',
    operatorId: 'uid-owner',
    name: 'Window 1',
    code: 'WIN001',
    capacity: null,
    manualRelease: false,
    availability: 'open',
    effectiveAvailability: 'open',
    activeCount: 1,
    waitingCount: 1,
    deletedAtMs: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

function makeDetail(role: 'owner' | 'member' = 'owner'): TeamDetailResponse {
  const activeQueue = makeQueue();
  const sub = makeSubQueue();
  return {
    team: {
      id: 'team_1',
      ownerUid: 'uid-owner',
      name: 'Terrace Crew',
      description: 'Outdoor bar counter',
      logoKey: 'users',
      role,
      ownerName: 'Sami',
      memberCount: 2,
      activeQueue,
      createdAtMs: 1_700_000_000_000,
      updatedAtMs: 1_700_000_000_000,
    },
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
        joinedAtMs: 1_700_000_001_000,
      },
    ],
    invitations:
      role === 'owner'
        ? [
            {
              id: 'tinv_pend',
              teamId: 'team_1',
              inviterUid: 'uid-owner',
              inviteeEmail: 'new@garden.test',
              role: 'member',
              status: 'pending',
              createdAtMs: 1_700_000_002_000,
              respondedAtMs: null,
            },
          ]
        : [],
    activeQueue,
    subQueues: [sub],
  };
}

function makeStubStore(): Store {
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
  };
}

function makeStubCatalogRepo(): CatalogRepository {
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

function makeStubQueueRepo(overrides: Partial<QueueRepository> = {}): QueueRepository {
  const q = makeQueue();
  const state: QueueStateResponse = {
    queue: q,
    tickets: [],
    subQueues: [makeSubQueue()],
    waitingCount: 2,
    servingCount: 1,
  };
  return {
    createQueue: vi.fn(async () => q),
    listQueues: vi.fn(async () => [q]),
    getQueueState: vi.fn(async () => state),
    updateQueue: vi.fn(async () => q),
    rotateInviteToken: vi.fn(async () => q),
    callTicket: vi.fn(),
    completeTicket: vi.fn(),
    moveTicketToBack: vi.fn(),
    banTicketDevice: vi.fn(),
    createSubQueue: vi.fn(),
    updateSubQueue: vi.fn(),
    deleteSubQueue: vi.fn(),
    restoreSubQueue: vi.fn(),
    lookupPublicQueue: vi.fn(async () => null),
    lookupPublicQueueDetails: vi.fn(async () => null),
    joinQueueAsGuest: vi.fn(),
    getGuestTicketState: vi.fn(),
    cancelGuestTicket: vi.fn(),
    switchTicketSubQueue: vi.fn(),
    mintStreamToken: vi.fn(async () => ({
      streamToken: 'st_test_token',
      expiresAtMs: Date.now() + 60_000,
      queueId: q.id,
    })),
    ...overrides,
  };
}

function makeStubTeamRepo(overrides: Partial<TeamRepository> = {}): TeamRepository {
  const detail = makeDetail('member');
  const list: TeamsListResponse = {
    teams: [detail.team],
    invitations: [],
    ownedCount: 0,
    maxOwned: 2,
  };
  return {
    listTeams: vi.fn(async () => list),
    createTeam: vi.fn(async () => makeDetail('owner')),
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
    ...overrides,
  };
}

describe('Teams, Caller Identity & instant leave/kick eviction UI (Ticket #24)', () => {
  afterEach(() => {
    sseHandlers.onEvent = undefined;
    sseHandlers.close = undefined;
  });

  it('renders TeamsView with pending invite Accept/Reject and clean header without owned quota pill', async () => {
    const user = userEvent.setup();
    const onAccept = vi.fn(async () => undefined);
    const onReject = vi.fn(async () => undefined);

    render(
      <TeamsView
        locale="en"
        teams={[]}
        invitations={[
          {
            id: 'tinv_1',
            teamId: 'team_9',
            teamName: 'Morning Roasters',
            teamDescription: 'Espresso bar squad',
            teamLogoKey: 'users',
            ownerName: 'Omar',
            memberCount: 3,
            activeQueueCode: 'MOR123',
            inviterUid: 'uid-omar',
            inviteeEmail: 'sara@garden.test',
            role: 'member',
            status: 'pending',
            createdAtMs: 1_700_000_000_000,
            respondedAtMs: null,
          },
        ]}
        ownedCount={1}
        maxOwned={2}
        activeTeamId={null}
        onBack={vi.fn()}
        onOpenTeam={vi.fn()}
        onCreateTeam={vi.fn(async () => undefined)}
        onAcceptInvitation={onAccept}
        onRejectInvitation={onReject}
      />,
    );

    expect(screen.queryByTestId('teams-owned-quota')).not.toBeInTheDocument();
    expect(screen.getByText('Morning Roasters')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(onAccept).toHaveBeenCalledWith('tinv_1');

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onReject).toHaveBeenCalledWith('tinv_1');
  });

  it('keeps teams above the fold with 20 invitations using segmented tabs and icon-only Create button', async () => {
    const user = userEvent.setup();
    const detail = makeDetail('owner');
    const manyInvites = Array.from({ length: 20 }, (_, i) => ({
      id: `tinv_${i + 1}`,
      teamId: `team_ext_${i + 1}`,
      teamName: `Squad ${i + 1}`,
      teamDescription: 'Busy counter crew',
      teamLogoKey: 'users',
      ownerName: `Owner ${i + 1}`,
      memberCount: 2,
      activeQueueCode: `Q${String(i + 1).padStart(3, '0')}`,
      inviterUid: `uid-owner-${i + 1}`,
      inviteeEmail: 'sara@garden.test',
      role: 'member' as const,
      status: 'pending' as const,
      createdAtMs: 1_700_000_000_000 + i,
      respondedAtMs: null,
    }));

    render(
      <TeamsView
        locale="en"
        teams={[detail.team]}
        invitations={manyInvites}
        ownedCount={1}
        maxOwned={2}
        activeTeamId={detail.team.id}
        onBack={vi.fn()}
        onOpenTeam={vi.fn()}
        onCreateTeam={vi.fn(async () => undefined)}
        onAcceptInvitation={vi.fn(async () => undefined)}
        onRejectInvitation={vi.fn(async () => undefined)}
      />,
    );

    // Defaults to Teams tab so teams stay above the fold
    expect(screen.getByTestId('teams-create-btn')).toBeInTheDocument();
    expect(screen.getByTestId('teams-list')).toBeInTheDocument();
    expect(screen.queryByTestId('team-invitations-list')).not.toBeInTheDocument();

    // Switch to Invites tab and verify all 20 invitations render cleanly
    await user.click(screen.getByTestId('teams-tab-invites'));
    expect(await screen.findByTestId('team-invitations-list')).toBeInTheDocument();
    expect(screen.queryByTestId('teams-list')).not.toBeInTheDocument();
    expect(screen.getByTestId('team-invite-tinv_1')).toBeInTheDocument();
    expect(screen.getByTestId('team-invite-tinv_20')).toBeInTheDocument();
  });

  it('keeps Invites tab always visible even when there are 0 pending invitations', async () => {
    const user = userEvent.setup();
    const detail = makeDetail('owner');

    render(
      <TeamsView
        locale="en"
        teams={[detail.team]}
        invitations={[]}
        ownedCount={1}
        maxOwned={2}
        activeTeamId={detail.team.id}
        onBack={vi.fn()}
        onOpenTeam={vi.fn()}
        onCreateTeam={vi.fn(async () => undefined)}
        onAcceptInvitation={vi.fn(async () => undefined)}
        onRejectInvitation={vi.fn(async () => undefined)}
      />,
    );

    const invitesTab = screen.getByTestId('teams-tab-invites');
    expect(invitesTab).toBeInTheDocument();
    await user.click(invitesTab);
    expect(await screen.findByTestId('team-invitations-empty')).toBeInTheDocument();
    expect(screen.getByText('No pending invitations')).toBeInTheDocument();
  });

  it('keeps header + button visible and omits duplicate Create Team button in empty state', () => {
    render(
      <TeamsView
        locale="en"
        teams={[]}
        invitations={[]}
        ownedCount={0}
        maxOwned={2}
        activeTeamId={null}
        onBack={vi.fn()}
        onOpenTeam={vi.fn()}
        onCreateTeam={vi.fn(async () => undefined)}
        onAcceptInvitation={vi.fn(async () => undefined)}
        onRejectInvitation={vi.fn(async () => undefined)}
      />,
    );

    expect(screen.getByTestId('teams-create-btn')).toBeInTheDocument();
    expect(screen.getByText('No teams yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+\s*Create Team/i })).not.toBeInTheDocument();
  });

  it('renders full TeamDetailView sub-page with bespoke SVGs, shared .qp-card + Sub-Queues, Caller Identity edit, and ZERO Regenerate Code button', async () => {
    const user = userEvent.setup();
    const detail = makeDetail('owner');
    const onUpdateMyProfile = vi.fn(async () => undefined);
    const onCloseTeamQueue = vi.fn();

    render(
      <TeamDetailView
        locale="en"
        detail={detail}
        currentUserUid="uid-owner"
        currentUserEmail="owner@garden.test"
        onBack={vi.fn()}
        onUpdateTeam={vi.fn(async () => undefined)}
        onInviteMember={vi.fn(async () => undefined)}
        onCancelInvitation={vi.fn(async () => undefined)}
        onUpdateMyProfile={onUpdateMyProfile}
        onUpdateMemberProfile={vi.fn(async () => undefined)}
        onKickMember={vi.fn(async () => undefined)}
        onLeaveTeam={vi.fn(async () => undefined)}
        onDeleteTeam={vi.fn(async () => undefined)}
        onOpenTeamQueue={vi.fn()}
        onOpenTeamQueueOptions={vi.fn()}
        onOpenTeamQueueQr={vi.fn()}
        onCloseTeamQueue={onCloseTeamQueue}
        onOpenNewTeamQueue={vi.fn()}
        onAddSubQueue={vi.fn()}
        onOpenSubQueueOptions={vi.fn()}
        onOpenSubQueueQr={vi.fn()}
      />,
    );

    expect(screen.getByTestId('team-detail-screen')).toBeInTheDocument();
    expect(screen.getByTestId('team-queue-card')).toHaveClass('v3-tmk-main');
    expect(screen.getByTestId('team-subq-WIN001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /regenerate code/i })).toBeNull();
    expect(screen.queryByText(/regenerate code/i)).toBeNull();

    // Edit Caller Identity chip on self.
    await user.click(screen.getByTestId('caller-chip-uid-owner'));
    const callerInput = screen.getByLabelText('Caller Identity');
    await user.clear(callerInput);
    await user.type(callerInput, 'Bar Desk');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onUpdateMyProfile).toHaveBeenCalledWith('team_1', {
      displayName: 'Sami',
      callerIdentity: 'Bar Desk',
    });

    await user.click(screen.getByRole('button', { name: 'Close Queue' }));
    expect(onCloseTeamQueue).toHaveBeenCalledWith(detail.activeQueue);
  });

  it('displays calledByIdentity on Guest Pass and TurnAlertOverlay when present and suppresses when null', () => {
    const calledBase: GuestTicketStateResponse = {
      ticket: {
        id: 'tk_1',
        queueId: 'q_team_1',
        subQueueId: null,
        ticketSeq: 1,
        eventSeq: 2,
        code: '#001',
        status: 'called',
        guestName: 'Nadia',
        locale: 'en',
        calledByIdentity: 'Counter 2',
        sortOrder: 1,
        createdAtMs: 1_700_000_000_000,
        calledAtMs: 1_700_000_010_000,
        enRouteAtMs: null,
        completedAtMs: null,
        cancelledAtMs: null,
      },
      queue: {
        id: 'q_team_1',
        name: 'Terrace Line',
        code: 'TER123',
        status: 'open',
        capacity: null,
        version: 3,
        nowServingSeq: 1,
        createdAtMs: 1_700_000_000_000,
      },
      aheadCount: 0,
      ticketToken: 'tkt_1',
    };

    const { rerender } = render(
      <GuestQueueView
        locale="en"
        notificationsEnabled={false}
        queueRepository={makeStubQueueRepo()}
        initialTicketState={calledBase}
      />,
    );
    expect(screen.getByTestId('guest-caller-identity')).toHaveTextContent('Counter 2');

    // Solo queue without Caller Identity -> suppressed cleanly!
    rerender(
      <TurnAlertOverlay
        locale="en"
        ticketCode="#001"
        callerIdentity={null}
        queueName="Solo Line"
        onOnMyWay={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('turn-caller-identity')).toBeNull();
  });

  it('evicts kicked member instantly on team_kicked SSE event, closes SSE stream, stops TV Board hook, and shows calm notice', async () => {
    const stopSpy = vi.fn();
    const unregister = registerLocalTvBoardStopHandler(stopSpy);

    const teamRepo = makeStubTeamRepo();
    const queueRepo = makeStubQueueRepo();

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={true}
        store={makeStubStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeStubCatalogRepo()}
        teamRepository={teamRepo}
        currentUserUid="uid-staff"
        currentUserEmail="sara@garden.test"
        initialTab="team_detail"
        initialTeamDetail={makeDetail('member')}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(sseHandlers.onEvent).toBeDefined();
    });
    expect(screen.getByTestId('team-detail-screen')).toBeInTheDocument();

    // Emit signed team_kicked event over SSE.
    sseHandlers.onEvent?.({
      type: 'team_kicked',
      queueId: 'q_team_1',
      teamId: 'team_1',
      targetUid: 'uid-staff',
      version: 9,
    });

    await waitFor(() => {
      expect(screen.getByTestId('teams-screen')).toBeInTheDocument();
    });
    expect(sseHandlers.close).toHaveBeenCalled();
    expect(stopSpy).toHaveBeenCalledWith('team_1');
    expect(screen.getByTestId('teams-notice')).toHaveTextContent(
      'You are no longer a member of this team.',
    );

    unregister();
  });

  it('evicts member instantly on HTTP 403 when opening team detail', async () => {
    const user = userEvent.setup();
    const stopSpy = vi.fn();
    const unregister = registerLocalTvBoardStopHandler(stopSpy);

    const teamRepo = makeStubTeamRepo({
      getTeamDetail: vi.fn(async () => {
        throw new D1AdapterError(403, 'You are not a member of this team.');
      }),
    });

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={true}
        store={makeStubStore()}
        storeStatus="synced"
        queueRepository={makeStubQueueRepo()}
        catalogRepository={makeStubCatalogRepo()}
        teamRepository={teamRepo}
        currentUserUid="uid-staff"
        currentUserEmail="sara@garden.test"
        initialTab="teams"
        initialTeamDetail={makeDetail('member')}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('team-row-team_1'));
    await waitFor(() => {
      expect(stopSpy).toHaveBeenCalledWith('team_1');
    });
    expect(screen.getByTestId('teams-notice')).toHaveTextContent(
      'You are no longer a member of this team.',
    );
    unregister();
  });

  it('wires Teams into the Operator drawer and hides top-bar/bottom-nav on teams sub-screens', async () => {
    const user = userEvent.setup();
    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={true}
        store={makeStubStore()}
        storeStatus="synced"
        queueRepository={makeStubQueueRepo()}
        catalogRepository={makeStubCatalogRepo()}
        teamRepository={makeStubTeamRepo()}
        currentUserUid="uid-staff"
        currentUserEmail="sara@garden.test"
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    // Root screen renders header (banner) and bottom navigation.
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument();

    // Open drawer -> click Teams.
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.click(screen.getByTestId('drawer-teams-item'));

    await waitFor(() => {
      expect(screen.getByTestId('teams-screen')).toBeInTheDocument();
    });
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).toBeNull();
  });

  it('greets the owned team owner name in the operator drawer', async () => {
    const user = userEvent.setup();
    const repo = makeStubTeamRepo({
      listTeams: vi.fn(async () => ({
        teams: [makeDetail('owner').team],
        invitations: [],
        ownedCount: 1,
        maxOwned: 2,
      })),
    });
    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={true}
        store={makeStubStore()}
        storeStatus="synced"
        queueRepository={makeStubQueueRepo()}
        catalogRepository={makeStubCatalogRepo()}
        teamRepository={repo}
        currentUserUid="uid-owner"
        currentUserEmail="owner@garden.test"
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await waitFor(() => {
      expect(screen.getByTestId('app-drawer')).toHaveTextContent('Hello, Sami');
    });
  });

  it('keeps zero dangerouslySetInnerHTML, zero hardcoded hosts, and zero /api polling in new Teams code', () => {
    const files = [
      '../src/components/TeamsView.tsx',
      '../src/components/TeamDetailView.tsx',
      '../src/lib/tv-board.ts',
    ];
    for (const rel of files) {
      const content = readFileSync(resolve(import.meta.dirname, rel), 'utf8');
      expect(content).not.toContain('dangerouslySetInnerHTML');
      expect(content).not.toContain('qalart-22edwadwq134r.quantomatter.uk');
      expect(content).not.toContain('qalart.quantomatter.uk');
      expect(content).not.toMatch(/setInterval\s*\(/);
    }
  });

  it('owner delete closes the open queue first, deletes the team, and lands on the teams list with a deleted notice', async () => {
    const user = userEvent.setup();
    const closedQueue = makeQueue({ status: 'closed' });
    const queueRepo = makeStubQueueRepo({
      updateQueue: vi.fn(async () => closedQueue),
    });
    const onDelete = vi.fn(async () => undefined);
    const teamRepo = makeStubTeamRepo({
      deleteTeam: onDelete,
      listTeams: vi.fn(async () => ({
        teams: [makeDetail('owner').team],
        invitations: [],
        ownedCount: 1,
        maxOwned: 2,
      })),
    });

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={true}
        store={makeStubStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeStubCatalogRepo()}
        teamRepository={teamRepo}
        currentUserUid="uid-owner"
        currentUserEmail="owner@garden.test"
        initialTab="team_detail"
        initialTeamDetail={makeDetail('owner')}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('delete-team-btn'));
    await user.click(screen.getByTestId('confirm-delete-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('teams-screen')).toBeInTheDocument();
    });
    expect(queueRepo.updateQueue).toHaveBeenCalledWith('q_team_1', { status: 'closed' });
    expect(onDelete).toHaveBeenCalledWith('team_1');
    const closeOrder = vi
      .mocked(queueRepo.updateQueue)
      .mock.invocationCallOrder[0]!;
    const deleteOrder = onDelete.mock.invocationCallOrder[0]!;
    expect(closeOrder).toBeLessThan(deleteOrder);
    expect(screen.getByTestId('teams-notice')).toHaveTextContent('Team deleted.');
    expect(screen.queryByText('You are no longer a member of this team.')).toBeNull();
    expect(screen.queryByTestId('team-row-team_1')).toBeNull();
  });

  it('when closing the queue fails, nothing is deleted and the sheet shows the error', async () => {
    const user = userEvent.setup();
    const queueRepo = makeStubQueueRepo({
      updateQueue: vi.fn(async () => {
        throw new D1AdapterError(500, 'Could not close the queue.');
      }),
    });
    const onDelete = vi.fn(async () => undefined);
    const teamRepo = makeStubTeamRepo({ deleteTeam: onDelete });

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={true}
        store={makeStubStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeStubCatalogRepo()}
        teamRepository={teamRepo}
        currentUserUid="uid-owner"
        currentUserEmail="owner@garden.test"
        initialTab="team_detail"
        initialTeamDetail={makeDetail('owner')}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('delete-team-btn'));
    await user.click(screen.getByTestId('confirm-delete-btn'));

    expect(await screen.findByTestId('delete-error')).toHaveTextContent(
      'Could not complete team action. Try again.',
    );
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-delete-btn')).toBeInTheDocument();
  });

  it('a 404 from delete counts as deleted', async () => {
    const user = userEvent.setup();
    const queueRepo = makeStubQueueRepo({
      updateQueue: vi.fn(async () => makeQueue({ status: 'closed' })),
    });
    const teamRepo = makeStubTeamRepo({
      deleteTeam: vi.fn(async () => {
        throw new D1AdapterError(404, 'Team not found.');
      }),
      listTeams: vi.fn(async () => ({
        teams: [makeDetail('owner').team],
        invitations: [],
        ownedCount: 1,
        maxOwned: 2,
      })),
    });

    render(
      <AppShell
        role="operator"
        locale="en"
        themeMode="light"
        notificationsEnabled={true}
        store={makeStubStore()}
        storeStatus="synced"
        queueRepository={queueRepo}
        catalogRepository={makeStubCatalogRepo()}
        teamRepository={teamRepo}
        currentUserUid="uid-owner"
        currentUserEmail="owner@garden.test"
        initialTab="team_detail"
        initialTeamDetail={makeDetail('owner')}
        onChangeLocale={vi.fn()}
        onChangeTheme={vi.fn()}
        onToggleNotifications={vi.fn()}
        onUpdateStore={vi.fn(async () => undefined)}
        onSwitchRole={vi.fn()}
        onReplayOnboarding={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('delete-team-btn'));
    await user.click(screen.getByTestId('confirm-delete-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('teams-screen')).toBeInTheDocument();
    });
    expect(screen.getByTestId('teams-notice')).toHaveTextContent('Team deleted.');
  });
});
