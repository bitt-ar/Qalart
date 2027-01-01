import { createElement } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ArchiveRepository,
  ArchivedQueue,
  BurdensListResponse,
  CatalogRepository,
  CatalogSnapshot,
  HubSummaryResponse,
  LedgerRepository,
  MainQueue,
  QueueStateResponse,
  TeamDetailResponse,
  TeamsListResponse,
} from '@qalart/shared';
import { ArchiveView } from '@/components/ArchiveView';
import { CatalogView } from '@/components/CatalogView';
import { HubView, type HubCacheEntry } from '@/components/HubView';
import { TeamDetailView } from '@/components/TeamDetailView';
import { TeamsView } from '@/components/TeamsView';
import {
  SCREEN_CACHE_MAX_ENTRY_BYTES,
  SCREEN_CACHE_TTL_MS,
  clearCachedArchive,
  clearScreenCache,
  readCachedActiveQueueId,
  readCachedArchiveEntry,
  readCachedCatalog,
  readCachedHubEntry,
  readCachedQueueState,
  readCachedQueues,
  readCachedTeamDetail,
  readCachedTeams,
  removeCachedTeamDetail,
  resolveScreenCacheOwnerKey,
  setScreenCachePersistenceForTest,
  writeCachedActiveQueueId,
  writeCachedArchiveEntry,
  writeCachedCatalog,
  writeCachedHubEntry,
  writeCachedQueueState,
  writeCachedQueues,
  writeCachedTeamDetail,
  writeCachedTeams,
} from '@/lib/screen-cache';

function makeQueue(id = 'q_1', name = 'Front Counter'): MainQueue {
  return {
    id,
    operatorId: 'uid_a',
    teamId: null,
    name,
    code: 'FRT101',
    inviteToken: 'inv_1234567890123456',
    status: 'open',
    capacity: 20,
    version: 1,
    nextTicketSeq: 3,
    nowServingSeq: 1,
    createdAtMs: 1_700_000_000_000,
    closedAtMs: null,
    waitingCount: 2,
    servingCount: 0,
  };
}

function makeQueueState(queue: MainQueue): QueueStateResponse {
  return {
    queue,
    tickets: [],
    subQueues: [],
    waitingCount: 2,
    servingCount: 0,
  };
}

function makeCatalog(name = 'Latte'): CatalogSnapshot {
  return {
    categories: [
      {
        id: 'cat_1',
        operatorId: 'uid_a',
        name: 'Drinks',
        sortOrder: 0,
        createdAtMs: 1,
        updatedAtMs: 1,
      },
    ],
    items: [
      {
        id: 'item_1',
        operatorId: 'uid_a',
        categoryId: 'cat_1',
        name,
        description: 'Rich espresso',
        price: 4.5,
        costPrice: 1.5,
        trackStock: false,
        stock: null,
        lowStockThreshold: null,
        isAvailable: true,
        variants: [],
        imagePath: null,
        foodArt: 'coffee_cup',
        sortOrder: 0,
        createdAtMs: 1,
        updatedAtMs: 1,
      },
    ],
  };
}

function makeTeams(name = 'Roasters'): TeamsListResponse {
  return {
    teams: [
      {
        id: 'tm_1',
        ownerUid: 'uid_a',
        name,
        description: 'Main crew',
        logoKey: 'users',
        role: 'owner',
        ownerName: 'Ali',
        memberCount: 2,
        activeQueue: null,
        createdAtMs: 1,
        updatedAtMs: 1,
      },
    ],
    invitations: [],
    ownedCount: 1,
    maxOwned: 2,
  };
}

function makeTeamDetail(): TeamDetailResponse {
  const tm = makeTeams().teams[0]!;
  return {
    team: tm,
    members: [],
    invitations: [],
    activeQueue: null,
    subQueues: [],
  };
}

function makeHubEntry(profitMinor = 55000): HubCacheEntry {
  const now = Date.now();
  const summary: HubSummaryResponse = {
    fromMs: now - 86_400_000,
    toMs: now,
    currency: 'USD',
    storeName: 'Garden Cafe',
    finance: {
      totalSalesMinor: profitMinor,
      operationalBurdensMinor: 0,
      stockPurchasesMinor: 0,
      totalCostsMinor: 0,
      netCashProfitMinor: profitMinor,
      productGrossMarginMinor: profitMinor,
      costedSalesMinor: profitMinor,
      marginCoverageRatio: 1,
      monthlyFixedBurdensMinor: 0,
      daysInReferenceMonth: 30,
      dailyFixedOverheadMinor: 0,
      monthlyGoalMinor: null,
      completedTicketCount: 5,
      orderedTicketCount: 5,
      emptyTicketCount: 0,
      trueAovMinor: Math.round(profitMinor / 5),
      burdensByCategory: [],
      topCatalogItems: [],
      dailyTrend: [],
    },
    queueOps: {
      queueName: 'Front Counter',
      servedCount: 5,
      noShowCount: 0,
      cancelledCount: 0,
      enRouteCount: 0,
      avgWaitSeconds: 60,
      avgServiceSeconds: 45,
      peakHours: Array.from({ length: 24 }, () => 0),
      subQueueDistribution: [],
      callerIdentityStats: [],
    },
  };
  const burdensData: BurdensListResponse = {
    burdens: [],
    customCategories: [],
    presets: [],
    pendingReminders: [],
    currentMonth: '2026-12',
  };
  return { summary, burdensData, fetchedAt: now };
}

function makeArchivedQueue(name = 'Morning Shift'): ArchivedQueue {
  return {
    id: 'aq_1',
    operatorId: 'uid_a',
    teamId: null,
    name,
    code: 'MRN001',
    status: 'closed',
    capacity: 20,
    nextTicketSeq: 4,
    nowServingSeq: 4,
    servedCount: 4,
    cancelledCount: 0,
    issuedCount: 4,
    revenueTotalMinor: 1200,
    createdAtMs: 1,
    closedAtMs: 2,
  };
}

describe('screen-cache persistent SWR module', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setScreenCachePersistenceForTest(true);
    clearScreenCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearScreenCache();
    setScreenCachePersistenceForTest(null);
    window.localStorage.clear();
  });

  it('resolves owner keys safely for operator and guest', () => {
    expect(resolveScreenCacheOwnerKey('guest', 'uid_1')).toBe('guest');
    expect(resolveScreenCacheOwnerKey('operator', '  uid_1  ')).toBe('uid_1');
    expect(resolveScreenCacheOwnerKey('operator', null)).toBeNull();
    expect(resolveScreenCacheOwnerKey('operator', '   ')).toBeNull();
  });

  it('reads and writes all typed screen cache entries and persists to localStorage', () => {
    const q = makeQueue();
    const qs = makeQueueState(q);
    const cat = makeCatalog();
    const teams = makeTeams();
    const td = makeTeamDetail();
    const hub = makeHubEntry(77700);
    const arch = { queues: [makeArchivedQueue()], fetchedAt: Date.now() };

    writeCachedQueues('uid_a', [q]);
    writeCachedActiveQueueId('uid_a', q.id);
    writeCachedQueueState('uid_a', q.id, qs);
    writeCachedCatalog('uid_a', cat);
    writeCachedTeams('uid_a', teams);
    writeCachedTeamDetail('uid_a', td.team.id, td);
    writeCachedHubEntry('uid_a', 'month', hub);
    writeCachedArchiveEntry('uid_a', 'queues:', arch);

    expect(readCachedQueues('uid_a')).toEqual([q]);
    expect(readCachedActiveQueueId('uid_a')).toBe(q.id);
    expect(readCachedQueueState('uid_a', q.id)).toEqual(qs);
    expect(readCachedCatalog('uid_a')).toEqual(cat);
    expect(readCachedTeams('uid_a')).toEqual(teams);
    expect(readCachedTeamDetail('uid_a', td.team.id)).toEqual(td);
    expect(readCachedHubEntry('uid_a', 'month')?.summary.finance.netCashProfitMinor).toBe(77700);
    expect(readCachedArchiveEntry('uid_a', 'queues:')?.queues?.[0]?.name).toBe('Morning Shift');

    expect(window.localStorage.length).toBeGreaterThanOrEqual(8);

    removeCachedTeamDetail('uid_a', td.team.id);
    expect(readCachedTeamDetail('uid_a', td.team.id)).toBeNull();

    clearCachedArchive('uid_a');
    expect(readCachedArchiveEntry('uid_a', 'queues:')).toBeNull();
    expect(readCachedCatalog('uid_a')).toEqual(cat);
  });

  it('strictly isolates cached data between accounts and clears per owner', () => {
    writeCachedCatalog('uid_a', makeCatalog('Account A Matcha'));
    writeCachedCatalog('uid_b', makeCatalog('Account B Chai'));

    expect(readCachedCatalog('uid_a')?.items[0]?.name).toBe('Account A Matcha');
    expect(readCachedCatalog('uid_b')?.items[0]?.name).toBe('Account B Chai');

    clearScreenCache('uid_a');
    expect(readCachedCatalog('uid_a')).toBeNull();
    expect(readCachedCatalog('uid_b')?.items[0]?.name).toBe('Account B Chai');

    clearScreenCache();
    expect(readCachedCatalog('uid_b')).toBeNull();
  });

  it('expires entries older than 7 days while keeping fresh entries', () => {
    vi.useFakeTimers();
    const baseTime = new Date('2026-12-01T10:00:00.000Z').getTime();
    vi.setSystemTime(baseTime);

    writeCachedQueues('uid_a', [makeQueue()]);

    vi.setSystemTime(baseTime + SCREEN_CACHE_TTL_MS - 1_000);
    expect(readCachedQueues('uid_a')).toHaveLength(1);

    vi.setSystemTime(baseTime + SCREEN_CACHE_TTL_MS + 1_000);
    expect(readCachedQueues('uid_a')).toBeNull();
  });

  it('skips persisting oversized payloads to localStorage without throwing', () => {
    const hugeName = 'x'.repeat(SCREEN_CACHE_MAX_ENTRY_BYTES + 1024);
    expect(() => writeCachedCatalog('uid_a', makeCatalog(hugeName))).not.toThrow();
    expect(window.localStorage.length).toBe(0);
  });

  it('handles corrupt localStorage JSON gracefully', () => {
    window.localStorage.setItem('qalart.screen-cache.v1.uid_a:catalog', '{not-json');
    expect(readCachedCatalog('uid_a')).toBeNull();
    expect(window.localStorage.getItem('qalart.screen-cache.v1.uid_a:catalog')).toBeNull();
  });

  it('renders cached data immediately on frame 1 in CatalogView, HubView, and ArchiveView', async () => {
    const seededCatalog = makeCatalog('Cached Flat White');
    const getCatalog = vi.fn(
      () => new Promise<CatalogSnapshot>(() => undefined),
    );
    const catalogRepo = { getCatalog } as unknown as CatalogRepository;

    const { unmount: unmountCat } = render(
      createElement(CatalogView, {
        locale: 'en',
        currency: 'USD',
        searchQuery: '',
        catalogRepository: catalogRepo,
        initialCatalog: seededCatalog,
        hasInitialCatalog: true,
      }),
    );
    expect(screen.getByText('Cached Flat White')).toBeInTheDocument();
    expect(screen.queryByText('...')).not.toBeInTheDocument();
    await waitFor(() => expect(getCatalog).toHaveBeenCalledTimes(1));
    unmountCat();

    const hubEntry = makeHubEntry(43200);
    writeCachedHubEntry('uid_a', 'month', hubEntry);
    const ledgerRepo = {
      getHubSummary: vi.fn(() => new Promise<HubSummaryResponse>(() => undefined)),
      listBurdens: vi.fn(() => new Promise<BurdensListResponse>(() => undefined)),
    } as unknown as LedgerRepository;

    const { container: hubContainer, unmount: unmountHub } = render(
      createElement(HubView, {
        locale: 'en',
        currency: 'USD',
        storeName: 'Garden Cafe',
        ledgerRepository: ledgerRepo,
        cacheOwnerKey: 'uid_a',
      }),
    );
    expect(hubContainer.querySelector('#hubProfit')).toHaveTextContent('+$432.00');
    unmountHub();

    writeCachedArchiveEntry('uid_a', 'queues:', {
      queues: [makeArchivedQueue('Cached Closed Queue')],
      fetchedAt: Date.now(),
    });
    const archiveRepo = {
      listArchivedQueues: vi.fn(() => new Promise(() => undefined)),
    } as unknown as ArchiveRepository;

    render(
      createElement(ArchiveView, {
        role: 'operator',
        locale: 'en',
        currency: 'USD',
        storeName: 'Garden Cafe',
        archiveRepository: archiveRepo,
        cacheOwnerKey: 'uid_a',
        onBack: vi.fn(),
      }),
    );
    expect(screen.getByText('Cached Closed Queue')).toBeInTheDocument();
  });

  it('shows calm loading skeletons instead of empty/not-found flashes in TeamsView and TeamDetailView', () => {
    const noopAsync = vi.fn(async () => undefined);
    const { rerender } = render(
      createElement(TeamsView, {
        locale: 'en',
        teams: [],
        invitations: [],
        ownedCount: 0,
        activeTeamId: null,
        loading: true,
        onBack: vi.fn(),
        onOpenTeam: vi.fn(),
        onCreateTeam: noopAsync,
        onAcceptInvitation: noopAsync,
        onRejectInvitation: noopAsync,
      }),
    );
    expect(screen.getByTestId('teams-loading-skeleton')).toBeInTheDocument();
    expect(screen.queryByText('No teams yet')).not.toBeInTheDocument();

    rerender(
      createElement(TeamsView, {
        locale: 'en',
        teams: makeTeams('Cached Crew').teams,
        invitations: [],
        ownedCount: 1,
        activeTeamId: null,
        loading: true,
        onBack: vi.fn(),
        onOpenTeam: vi.fn(),
        onCreateTeam: noopAsync,
        onAcceptInvitation: noopAsync,
        onRejectInvitation: noopAsync,
      }),
    );
    expect(screen.getByText('Cached Crew')).toBeInTheDocument();
    expect(screen.queryByTestId('teams-loading-skeleton')).not.toBeInTheDocument();

    render(
      createElement(TeamDetailView, {
        locale: 'en',
        detail: null,
        currentUserUid: 'uid_a',
        currentUserEmail: 'a@example.test',
        loading: true,
        onBack: vi.fn(),
        onUpdateTeam: noopAsync,
        onInviteMember: noopAsync,
        onCancelInvitation: noopAsync,
        onUpdateMyProfile: noopAsync,
        onUpdateMemberProfile: noopAsync,
        onKickMember: noopAsync,
        onLeaveTeam: noopAsync,
        onDeleteTeam: noopAsync,
        onOpenTeamQueue: vi.fn(),
        onOpenTeamQueueOptions: vi.fn(),
        onOpenTeamQueueQr: vi.fn(),
        onCloseTeamQueue: vi.fn(),
        onOpenNewTeamQueue: vi.fn(),
        onAddSubQueue: vi.fn(),
        onOpenSubQueueOptions: vi.fn(),
        onOpenSubQueueQr: vi.fn(),
      }),
    );
    expect(screen.getByTestId('team-detail-loading-skeleton')).toBeInTheDocument();
    expect(screen.queryByText('Team not found')).not.toBeInTheDocument();
  });
});
