'use client';

import {
  LOCALE_META,
  getLocaleDirection,
  t,
  type ArchiveRepository,
  type BgPattern,
  type CatalogRepository,
  type CatalogSnapshot,
  type GuestTicketStateResponse,
  type LedgerRepository,
  type LocaleCode,
  type MainQueue,
  type OrderItemInput,
  type PublicQueueLookupResponse,
  type QueueRepository,
  type CreateSubQueueInput,
  type QueueStateResponse,
  type Store,
  type StoreUpdateInput,
  type SubQueue,
  type TeamDetailResponse,
  type TeamRepository,
  type TeamsListResponse,
  type ThemeMode,
  type ThemePalette,
  type Ticket,
  type UpdateSubQueueInput,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { getApiBaseUrl } from '@/lib/config';
import { D1AdapterError } from '@/lib/d1-adapter';
import {
  ScreenStage,
  triggerThemeWave,
  useDelayedPresence,
  useDrawerSwipeDismiss,
  useGlobalRipple,
  useGlobalSheetInteractions,
} from '@/lib/motion';
import {
  buildReceiptOptionsFromTicket,
  capacitorPrinterBridge,
  type QalartPrinterBridge,
} from '@/lib/printer';
import type { QrScannerBridge } from '@/lib/qr-scanner';
import { createSseClient, type SseClientHandle } from '@/lib/sse-client';
import { getOrCreateOperatorDeviceId, loadPrinterConfig } from '@/lib/storage';
import {
  capacitorTvBoardBridge,
  registerLocalTvBoardStopHandler,
  setActiveTvBoardHost,
  stopLocalTvBoardIfHosting,
  type QalartTvBoardBridge,
  type TvBoardStatePayload,
} from '@/lib/tv-board';
import { ArchiveView } from './ArchiveView';
import { CatalogView } from './CatalogView';
import { CounterSignView } from './CounterSignView';
import { GuestQueueView } from './GuestQueueView';
import { HubView } from './HubView';
import { LegalModal, type LegalKind } from './LegalModal';
import { LifecyclePromptCard } from './LifecyclePromptCard';
import type { LifecyclePromptKind } from '@/lib/lifecycle-prompts';
import { NotificationSettingsSheet } from './NotificationSettingsSheet';
import {
  ActiveQueueLivePanel,
  ConfirmActionSheet,
  CreateQueueSheet,
  QueueOptionsSheet,
  QueueQrSheet,
  QueueSettingsSheet,
  QueueTvSheet,
  QueuesDirectory,
} from './OperatorQueuesView';
import { getSpecialtyMeta } from '@/lib/specialty';
import { QBizArt, QIcon, QScene, type QalartIconName } from './QalartArt';
import { SettingsView } from './SettingsView';
import { StoreIdentitySheet } from './StoreIdentitySheet';
import { TicketOrderTray } from './TicketOrderTray';
import {
  CreateSubQueueSheet,
  SubQueueOptionsSheet,
  SubQueueQrSheet,
  SubQueueRenameSheet,
  SubQueueSettingsSheet,
} from './SubQueueSheets';
import { TeamDetailView } from './TeamDetailView';
import { TeamsView } from './TeamsView';
import { TvBoardView, type TvBoardSessionInfo } from './TvBoardView';

interface AppShellProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  themeMode: ThemeMode;
  theme?: ThemePalette;
  bg?: BgPattern;
  notificationsEnabled: boolean;
  notifSound?: boolean;
  notifVib?: boolean;
  alarmMode?: boolean;
  store: Store | null;
  storeStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  queueRepository: QueueRepository;
  catalogRepository: CatalogRepository;
  teamRepository?: TeamRepository;
  ledgerRepository?: LedgerRepository;
  archiveRepository?: ArchiveRepository;
  currentUserUid?: string | null;
  currentUserEmail?: string | null;
  initialTab?: InitialTabProp;
  initialTeamDetail?: TeamDetailResponse | null;
  qrScannerBridge?: QrScannerBridge;
  alertsBridge?: QalartAlertsBridge;
  printerBridge?: QalartPrinterBridge;
  tvBoardBridge?: QalartTvBoardBridge;
  guestTicketSeed?: GuestTicketStateResponse | null;
  pendingDeepLinkJoin?: {
    details: PublicQueueLookupResponse;
    inviteToken?: string;
  } | null;
  onConsumeDeepLinkJoin?: () => void;
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangePalette?: (theme: ThemePalette) => void;
  onChangeBg?: (bg: BgPattern) => void;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleNotifSound?: (enabled: boolean) => void;
  onToggleNotifVib?: (enabled: boolean) => void;
  onToggleAlarmMode?: (enabled: boolean) => void;
  onUpdateStore: (patch: StoreUpdateInput) => Promise<void>;
  onSwitchRole: (role: 'operator' | 'guest' | 'signed_out') => void;
  onReplayOnboarding: () => void;
  activeLifecyclePrompt?: LifecyclePromptKind | null;
  onAcceptLifecyclePrompt?: (kind: LifecyclePromptKind) => void;
  onDismissLifecyclePrompt?: (kind: LifecyclePromptKind) => void;
  onTicketCompleted?: () => void;
  onLifecycleIdleChange?: (ctx: {
    isIdleHome: boolean;
    isScanning: boolean;
    isJoining: boolean;
    hasActiveSubQueuePicker: boolean;
    hasTurnAlert: boolean;
    hasOpenOverlay: boolean;
  }) => void;
}

type ActiveTab = 'home' | 'store' | 'account';
type OperatorSubScreen =
  | 'queues'
  | 'settings'
  | 'guest_hub'
  | 'archive'
  | 'teams'
  | 'team_detail'
  | 'counter_sign'
  | 'tv_board'
  | null;
type InitialTabProp = ActiveTab | 'teams' | 'team_detail' | 'counter_sign' | 'tv_board';
type ActiveSheet = 'bell' | 'store' | 'create_queue' | null;
type QueueSheetState =
  | { kind: 'options'; queue: MainQueue }
  | { kind: 'qr'; queue: MainQueue; rotatedNotice: boolean }
  | { kind: 'tv'; queue: MainQueue }
  | { kind: 'settings'; queue: MainQueue }
  | { kind: 'confirm_close'; queue: MainQueue }
  | { kind: 'confirm_ban'; queue: MainQueue; ticket: Ticket }
  | null;

type SubQueueSheetState =
  | { kind: 'create'; queueId: string }
  | { kind: 'options'; queueId: string; subQueue: SubQueue }
  | { kind: 'qr'; subQueue: SubQueue }
  | { kind: 'rename'; queueId: string; subQueue: SubQueue }
  | { kind: 'settings'; queueId: string; subQueue: SubQueue }
  | null;

type UndoToastState = {
  message: string;
  queueId: string;
  subQueueId: string;
  undoToken: string;
} | null;

export function AppShell({
  role,
  locale,
  themeMode,
  theme = 'forest',
  bg = 'cafe',
  notificationsEnabled,
  notifSound = true,
  notifVib = true,
  alarmMode = false,
  store,
  storeStatus,
  queueRepository,
  catalogRepository,
  teamRepository,
  ledgerRepository,
  archiveRepository,
  currentUserUid = null,
  currentUserEmail = null,
  initialTab = 'home',
  initialTeamDetail = null,
  qrScannerBridge,
  alertsBridge = capacitorAlertsBridge,
  printerBridge = capacitorPrinterBridge,
  tvBoardBridge = capacitorTvBoardBridge,
  guestTicketSeed,
  pendingDeepLinkJoin = null,
  onConsumeDeepLinkJoin,
  onChangeLocale,
  onChangeTheme,
  onChangePalette = () => undefined,
  onChangeBg = () => undefined,
  onToggleNotifications,
  onToggleNotifSound = () => undefined,
  onToggleNotifVib = () => undefined,
  onToggleAlarmMode = () => undefined,
  onUpdateStore,
  onSwitchRole,
  onReplayOnboarding,
  activeLifecyclePrompt = null,
  onAcceptLifecyclePrompt,
  onDismissLifecyclePrompt,
  onTicketCompleted,
  onLifecycleIdleChange,
}: AppShellProps) {
  const [tab, setTab] = useState<ActiveTab>(
    initialTab === 'teams' ||
      initialTab === 'team_detail' ||
      initialTab === 'counter_sign' ||
      initialTab === 'tv_board'
      ? 'home'
      : initialTab,
  );
  const [subScreen, setSubScreen] = useState<OperatorSubScreen>(
    initialTab === 'teams' ||
      initialTab === 'team_detail' ||
      initialTab === 'counter_sign' ||
      initialTab === 'tv_board'
      ? initialTab
      : null,
  );
  const [navDirection, setNavDirection] = useState<'tab' | 'forward' | 'back'>('tab');
  const shellRef = useRef<HTMLDivElement | null>(null);
  useGlobalRipple(shellRef);
  useGlobalSheetInteractions();
  const [guestView, setGuestView] = useState<'home' | 'menu' | 'pass'>(
    guestTicketSeed ? 'pass' : 'home',
  );
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [homeSearchOpen, setHomeSearchOpen] = useState(false);
  const [guestActivity, setGuestActivity] = useState({
    isScanning: false,
    isJoining: false,
    hasActiveSubQueuePicker: false,
    hasTurnAlert: false,
    hasOpenOverlay: false,
    hasActivePass: Boolean(guestTicketSeed),
    canOrderMenu: Boolean(
      guestTicketSeed?.ticket.status === 'waiting' &&
        guestTicketSeed.store?.queueMode === 'product_menu',
    ),
  });
  const [lifecycleToast, setLifecycleToast] = useState<string | null>(null);
  const lifecycleToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (lifecycleToastTimerRef.current !== null) {
        clearTimeout(lifecycleToastTimerRef.current);
        lifecycleToastTimerRef.current = null;
      }
    };
  }, []);
  const [legalKind, setLegalKind] = useState<LegalKind | null>(null);
  const [arcOpen, setArcOpen] = useState(false);
  const [sheet, setSheet] = useState<ActiveSheet>(null);
  const [queueSheet, setQueueSheet] = useState<QueueSheetState>(null);
  const [subQueueSheet, setSubQueueSheet] = useState<SubQueueSheetState>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState>(null);

  useEffect(() => {
    if (!pendingDeepLinkJoin) return;
    setSubScreen(null);
    setDrawerOpen(false);
    setSheet(null);
    setQueueSheet(null);
    setSubQueueSheet(null);
    setArcOpen(false);
    setLegalKind(null);
  }, [pendingDeepLinkJoin]);
  const [searchQuery, setSearchQuery] = useState('');
  const [guestJoinSeq, setGuestJoinSeq] = useState(0);
  const [guestMenuSeq, setGuestMenuSeq] = useState(0);
  const [guestPassSeq, setGuestPassSeq] = useState(0);
  const [guestScanSeq, setGuestScanSeq] = useState(0);
  const [catalogAddItemSeq, setCatalogAddItemSeq] = useState(0);
  const [hubAddCostSeq, setHubAddCostSeq] = useState(0);
  const [hubExportSeq, setHubExportSeq] = useState(0);

  const handleGuestViewChange = useCallback((next: 'home' | 'menu' | 'pass') => {
    setGuestView(next);
  }, []);

  const handleCsvImportOpenChange = useCallback((open: boolean) => {
    setCsvImportOpen(open);
  }, []);

  const handleConsumeCatalogAddItem = useCallback(() => {
    setCatalogAddItemSeq(0);
  }, []);

  const handleConsumeHubAddCost = useCallback(() => {
    setHubAddCostSeq(0);
  }, []);

  const handleConsumeHubExport = useCallback(() => {
    setHubExportSeq(0);
  }, []);

  // Teams & Caller Identity state (Ticket #24)
  const [teamsData, setTeamsData] = useState<TeamsListResponse>({
    teams: initialTeamDetail ? [initialTeamDetail.team] : [],
    invitations: [],
    ownedCount: initialTeamDetail?.team.role === 'owner' ? 1 : 0,
    maxOwned: 2,
  });
  const [activeTeamId, setActiveTeamId] = useState<string | null>(
    initialTeamDetail?.team.id ?? null,
  );
  const [teamDetail, setTeamDetail] = useState<TeamDetailResponse | null>(initialTeamDetail);
  const [teamsBusy, setTeamsBusy] = useState(false);
  const [teamsNotice, setTeamsNotice] = useState<string | null>(null);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [createQueueTarget, setCreateQueueTarget] = useState<{
    teamId?: string;
    defaultName?: string;
  } | null>(null);

  // Operator queue state (strictly event-driven, zero polling timers)
  const [queues, setQueues] = useState<MainQueue[]>([]);
  const [activeQueueId, setActiveQueueId] = useState<string | null>(null);
  const [queueState, setQueueState] = useState<QueueStateResponse | null>(null);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [operatorCatalog, setOperatorCatalog] = useState<CatalogSnapshot>({
    categories: [],
    items: [],
  });
  const [selectedOrderTicketId, setSelectedOrderTicketId] = useState<string | null>(null);
  const [mobileOrderOpen, setMobileOrderOpen] = useState(false);
  const [sseOffline, setSseOffline] = useState(false);
  const [tvSession, setTvSession] = useState<TvBoardSessionInfo>({
    broadcasting: false,
    url: null,
    ip: null,
    port: null,
    detectedIps: [],
    setupQrSvg: null,
    clients: 0,
    error: null,
  });
  const [lastTvAnnouncement, setLastTvAnnouncement] = useState<{
    ticketCode: string;
    calledByIdentity?: string | null;
    subQueueName?: string | null;
  } | null>(null);
  const [printToast, setPrintToast] = useState<string | null>(null);
  const sseRef = useRef<SseClientHandle | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queuesRef = useRef<MainQueue[]>(queues);
  queuesRef.current = queues;
  const activeQueueIdRef = useRef<string | null>(activeQueueId);
  activeQueueIdRef.current = activeQueueId;
  const tvBroadcastingRef = useRef<boolean>(false);
  const activeHostedTeamIdRef = useRef<string | null>(null);
  const tvBoardBridgeRef = useRef<QalartTvBoardBridge>(tvBoardBridge);
  tvBoardBridgeRef.current = tvBoardBridge;

  const cancelScheduledRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const evictTeam = useCallback(
    (teamId: string, showNotice = true) => {
      const currentQueues = queuesRef.current;
      const kickedQueueIds = new Set(
        currentQueues.filter((q) => q.teamId === teamId).map((q) => q.id),
      );
      if (teamDetail?.team.id === teamId && teamDetail.activeQueue) {
        kickedQueueIds.add(teamDetail.activeQueue.id);
      }

      const currActiveQueueId = activeQueueIdRef.current;
      if (currActiveQueueId && kickedQueueIds.has(currActiveQueueId)) {
        cancelScheduledRefresh();
        sseRef.current?.close();
        sseRef.current = null;
        const fallback = currentQueues.find((q) => q.teamId !== teamId) ?? null;
        setActiveQueueId(fallback?.id ?? null);
        setQueueState(null);
      }

      stopLocalTvBoardIfHosting(teamId);

      setTeamsData((prev) => {
        const nextTeams = prev.teams.filter((tm) => tm.id !== teamId);
        return {
          ...prev,
          teams: nextTeams,
          ownedCount: nextTeams.filter((tm) => tm.role === 'owner').length,
        };
      });
      setQueues((prev) => prev.filter((q) => q.teamId !== teamId));
      setTeamDetail((prev) => (prev?.team.id === teamId ? null : prev));
      setActiveTeamId((prev) => (prev === teamId ? null : prev));
      setSubScreen((prev) => {
        if (prev === 'team_detail') return 'teams';
        if (prev === null && currActiveQueueId && kickedQueueIds.has(currActiveQueueId)) {
          return 'teams';
        }
        return prev;
      });
      if (showNotice) {
        setTeamsNotice(t(locale, 'teams.evictedNotice'));
      }
    },
    [cancelScheduledRefresh, locale, teamDetail],
  );
  const evictTeamRef = useRef(evictTeam);
  evictTeamRef.current = evictTeam;

  const isRtl = getLocaleDirection(locale) === 'rtl';

  const activeQueue =
    queues.find((q) => q.id === activeQueueId) ??
    (queueState?.queue && queueState.queue.status !== 'closed' ? queueState.queue : null) ??
    queues[0] ??
    null;

  const silentRefreshQueueState = useCallback(
    async (queueId: string) => {
      try {
        const nextState = await queueRepository.getQueueState(queueId);
        sseRef.current?.updateLastSeenVersion(nextState.queue.version);
        setQueueState(nextState);
        setQueues((prev) =>
          prev.map((q) => (q.id === nextState.queue.id ? nextState.queue : q)),
        );
        setTeamDetail((prev) =>
          prev && prev.activeQueue?.id === nextState.queue.id
            ? {
                ...prev,
                activeQueue: nextState.queue,
                subQueues: nextState.subQueues ?? prev.subQueues,
                team: { ...prev.team, activeQueue: nextState.queue },
              }
            : prev,
        );
      } catch (err) {
        if (err instanceof D1AdapterError && err.status === 403) {
          const teamId =
            queuesRef.current.find((q) => q.id === queueId)?.teamId ??
            teamDetail?.team.id ??
            null;
          if (teamId) {
            evictTeamRef.current(teamId, true);
          } else {
            cancelScheduledRefresh();
            sseRef.current?.close();
            sseRef.current = null;
            setQueueState(null);
          }
        }
      }
    },
    [cancelScheduledRefresh, queueRepository, teamDetail?.team.id],
  );

  const scheduleSilentRefresh = useCallback(
    (queueId: string) => {
      cancelScheduledRefresh();
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        void silentRefreshQueueState(queueId);
      }, 300);
    },
    [cancelScheduledRefresh, silentRefreshQueueState],
  );

  const refreshQueueState = useCallback(
    async (queueId: string) => {
      setQueueBusy(true);
      setQueueError(null);
      try {
        const nextState = await queueRepository.getQueueState(queueId);
        sseRef.current?.updateLastSeenVersion(nextState.queue.version);
        setQueueState(nextState);
        setQueues((prev) =>
          prev.map((q) => (q.id === nextState.queue.id ? nextState.queue : q)),
        );
        setTeamDetail((prev) =>
          prev && prev.activeQueue?.id === nextState.queue.id
            ? {
                ...prev,
                activeQueue: nextState.queue,
                subQueues: nextState.subQueues ?? prev.subQueues,
                team: { ...prev.team, activeQueue: nextState.queue },
              }
            : prev,
        );
      } catch (err) {
        if (err instanceof D1AdapterError && err.status === 403) {
          const teamId =
            queuesRef.current.find((q) => q.id === queueId)?.teamId ??
            teamDetail?.team.id ??
            null;
          if (teamId) {
            evictTeamRef.current(teamId, true);
            return;
          }
        }
        setQueueError(t(locale, 'queue.errorGeneric'));
      } finally {
        setQueueBusy(false);
      }
    },
    [locale, queueRepository, teamDetail?.team.id],
  );

  const loadTeams = useCallback(async () => {
    if (!teamRepository) return;
    setTeamsBusy(true);
    setTeamsError(null);
    try {
      const data = await teamRepository.listTeams();
      setTeamsData(data);
    } catch {
      setTeamsError(t(locale, 'teams.errorGeneric'));
    } finally {
      setTeamsBusy(false);
    }
  }, [locale, teamRepository]);

  const openTeamDetail = useCallback(
    async (teamId: string) => {
      if (!teamRepository) return;
      setTeamsBusy(true);
      setTeamsError(null);
      setTeamsNotice(null);
      setActiveTeamId(teamId);
      setSubScreen('team_detail');
      try {
        const detail = await teamRepository.getTeamDetail(teamId);
        setTeamDetail(detail);
        if (detail.activeQueue) {
          setQueues((prev) =>
            prev.some((q) => q.id === detail.activeQueue!.id)
              ? prev.map((q) => (q.id === detail.activeQueue!.id ? detail.activeQueue! : q))
              : [detail.activeQueue!, ...prev],
          );
        }
      } catch (err) {
        if (err instanceof D1AdapterError && err.status === 403) {
          evictTeamRef.current(teamId, true);
          return;
        }
        setTeamsError(t(locale, 'teams.errorGeneric'));
      } finally {
        setTeamsBusy(false);
      }
    },
    [locale, teamRepository],
  );

  const loadOperatorQueues = useCallback(async () => {
    try {
      const list = await queueRepository.listQueues();
      setQueues(list);
      const targetId =
        activeQueueId && list.some((q) => q.id === activeQueueId)
          ? activeQueueId
          : list[0]?.id ?? null;
      setActiveQueueId(targetId);
      if (targetId) {
        const st = await queueRepository.getQueueState(targetId);
        sseRef.current?.updateLastSeenVersion(st.queue.version);
        setQueueState(st);
      } else {
        setQueueState(null);
      }
    } catch {
      // Keep UI usable offline/when unconfigured.
    }
  }, [activeQueueId, queueRepository]);

  useEffect(() => {
    if (role !== 'operator') return;
    void loadOperatorQueues();
    void catalogRepository
      .getCatalog()
      .then((snap) => setOperatorCatalog(snap))
      .catch(() => {
        // Non-fatal offline.
      });
    // Load once when entering Operator role (no polling).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // Register Operator Android device + FCM token for counter alerts (and re-register on token refresh).
  const registerOpDevice = useCallback(
    async (fcmToken: string | null) => {
      if (role !== 'operator' || typeof queueRepository.registerOperatorDevice !== 'function') {
        return;
      }
      if (!fcmToken) return;
      try {
        const deviceId = await getOrCreateOperatorDeviceId();
        await queueRepository.registerOperatorDevice({
          deviceId,
          fcmToken,
          locale,
          alarmMode,
        });
      } catch {
        // Non-fatal: keep Operator console responsive offline or without FCM.
      }
    },
    [alarmMode, locale, queueRepository, role],
  );

  useEffect(() => {
    if (role !== 'operator' || typeof queueRepository.registerOperatorDevice !== 'function') {
      return;
    }
    let cancelled = false;
    void alertsBridge.getFcmToken().then((token) => {
      if (!cancelled && token) {
        void registerOpDevice(token);
      }
    });
    const unsubscribe = alertsBridge.onFcmTokenRefreshed(({ token }) => {
      if (!cancelled && token) {
        void registerOpDevice(token);
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [alertsBridge, queueRepository, registerOpDevice, role]);

  // Self-healing Operator SSE stream (zero /api polling).
  const activeQueueStreamId =
    role === 'operator' && activeQueue && activeQueue.status !== 'closed'
      ? activeQueue.id
      : null;

  useEffect(() => {
    const baseUrl = getApiBaseUrl();
    const mintStreamToken = queueRepository.mintStreamToken?.bind(queueRepository);
    if (!activeQueueStreamId || !baseUrl || !mintStreamToken) {
      return;
    }

    const handle = createSseClient({
      url: `${baseUrl}/v2/stream/queues/${encodeURIComponent(activeQueueStreamId)}`,
      initialVersion: queueState?.queue.id === activeQueueStreamId ? queueState.queue.version : null,
      skipInitialSync: true,
      getToken: async () => {
        const res = await mintStreamToken(activeQueueStreamId);
        return res.streamToken;
      },
      onEvent: (event) => {
        if (event.type === 'team_kicked') {
          const targetTeamId =
            event.teamId ??
            queuesRef.current.find((q) => q.id === event.queueId)?.teamId ??
            activeTeamId ??
            null;
          if (targetTeamId) {
            evictTeamRef.current(targetTeamId, true);
          } else {
            cancelScheduledRefresh();
            sseRef.current?.close();
            sseRef.current = null;
            setActiveQueueId(null);
            setQueueState(null);
            setTeamsNotice(t(locale, 'teams.evictedNotice'));
          }
          return;
        }
        scheduleSilentRefresh(activeQueueStreamId);
      },
      onSyncRequired: () => {
        cancelScheduledRefresh();
        void silentRefreshQueueState(activeQueueStreamId);
      },
      onStateChange: (state) => {
        if (state === 'reconnecting') {
          setSseOffline(true);
        } else if (state === 'open') {
          setSseOffline(false);
        }
      },
    });
    sseRef.current = handle;

    return () => {
      cancelScheduledRefresh();
      handle.close();
      if (sseRef.current === handle) {
        sseRef.current = null;
      }
    };
    // Reconnect strictly when the active queue ID changes (never on every version bump).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQueueStreamId, cancelScheduledRefresh, queueRepository, scheduleSilentRefresh, silentRefreshQueueState]);

  const handleCreateQueue = async (input: { name: string; capacity: number | null }) => {
    setQueueBusy(true);
    setQueueError(null);
    const targetTeamId = createQueueTarget?.teamId ?? null;
    try {
      const created = await queueRepository.createQueue({
        name: input.name,
        capacity: input.capacity,
        ...(targetTeamId ? { teamId: targetTeamId } : {}),
      });
      setQueues((prev) => [created, ...prev]);
      setActiveQueueId(created.id);
      setQueueState({
        queue: created,
        tickets: [],
        waitingCount: 0,
        servingCount: 0,
      });
      if (targetTeamId && teamDetail?.team.id === targetTeamId) {
        setTeamDetail((prev) =>
          prev
            ? {
                ...prev,
                team: { ...prev.team, activeQueue: created },
                activeQueue: created,
                subQueues: [],
              }
            : prev,
        );
        setTeamsData((prev) => ({
          ...prev,
          teams: prev.teams.map((tm) =>
            tm.id === targetTeamId ? { ...tm, activeQueue: created } : tm,
          ),
        }));
      }
      setCreateQueueTarget(null);
      setSheet(null);
      setSubScreen(targetTeamId ? 'team_detail' : null);
      setTab('home');
    } catch (err) {
      if (targetTeamId && err instanceof D1AdapterError && err.status === 403) {
        setCreateQueueTarget(null);
        setSheet(null);
        evictTeamRef.current(targetTeamId, true);
        return;
      }
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const applyQueueUpdate = (updated: MainQueue) => {
    if (updated.status === 'closed') {
      const next = queues.filter((q) => q.id !== updated.id);
      setQueues(next);
      if (updated.teamId) {
        setTeamDetail((prev) =>
          prev && prev.activeQueue?.id === updated.id
            ? { ...prev, activeQueue: null, subQueues: [], team: { ...prev.team, activeQueue: null } }
            : prev,
        );
        setTeamsData((prev) => ({
          ...prev,
          teams: prev.teams.map((tm) =>
            tm.id === updated.teamId ? { ...tm, activeQueue: null } : tm,
          ),
        }));
      }
      if (activeQueueId === updated.id) {
        const fallback = next[0]?.id ?? null;
        setActiveQueueId(fallback);
        if (fallback) {
          void refreshQueueState(fallback);
        } else {
          setQueueState(null);
        }
      }
      return;
    }
    setQueues((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    setQueueState((prev) =>
      prev && prev.queue.id === updated.id ? { ...prev, queue: updated } : prev,
    );
  };

  const handleTogglePause = async (target: MainQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.updateQueue(target.id, {
        status: target.status === 'paused' ? 'open' : 'paused',
      });
      applyQueueUpdate(updated);
      setQueueSheet(null);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleSaveQueueSettings = async (
    target: MainQueue,
    patch: { name: string; capacity: number | null },
  ) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.updateQueue(target.id, patch);
      applyQueueUpdate(updated);
      setQueueSheet(null);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleRotateInvite = async (target: MainQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.rotateInviteToken(target.id);
      applyQueueUpdate(updated);
      setQueueSheet({ kind: 'qr', queue: updated, rotatedNotice: true });
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleConfirmCloseQueue = async (target: MainQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const updated = await queueRepository.updateQueue(target.id, { status: 'closed' });
      applyQueueUpdate(updated);
      setQueueSheet(null);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleCreateSubQueue = async (queueId: string, input: CreateSubQueueInput) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.createSubQueue(queueId, input);
      setSubQueueSheet(null);
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleUpdateSubQueue = async (
    queueId: string,
    subQueueId: string,
    patch: UpdateSubQueueInput,
  ) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.updateSubQueue(queueId, subQueueId, patch);
      setSubQueueSheet(null);
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  useEffect(() => {
    if (!undoToast) return;
    const timer = setTimeout(() => {
      setUndoToast(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [undoToast]);

  const handleDeleteSubQueue = async (queueId: string, subQueue: SubQueue) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const deleted = await queueRepository.deleteSubQueue(queueId, subQueue.id);
      setSubQueueSheet(null);
      setUndoToast({
        message: `${t(locale, 'subq.deletedToast')}: ${subQueue.name}`,
        queueId,
        subQueueId: subQueue.id,
        undoToken: deleted.undoToken,
      });
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const handleUndoDeleteSubQueue = async () => {
    if (!undoToast) return;
    const { queueId, subQueueId, undoToken } = undoToast;
    setQueueBusy(true);
    setQueueError(null);
    try {
      await queueRepository.restoreSubQueue(queueId, subQueueId, undoToken);
      setUndoToast(null);
      await refreshQueueState(queueId);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  useEffect(() => {
    if (!printToast) return;
    const timer = setTimeout(() => setPrintToast(null), 4000);
    return () => clearTimeout(timer);
  }, [printToast]);

  const resetTvSessionState = useCallback(() => {
    setTvSession((prev) =>
      prev.broadcasting || prev.url || prev.setupQrSvg || prev.clients > 0
        ? {
            broadcasting: false,
            url: null,
            ip: null,
            port: null,
            detectedIps: prev.detectedIps,
            setupQrSvg: null,
            clients: 0,
            error: null,
          }
        : prev,
    );
    setLastTvAnnouncement(null);
  }, []);

  const stopBroadcastNow = useCallback(() => {
    if (!tvBroadcastingRef.current) return;
    tvBroadcastingRef.current = false;
    activeHostedTeamIdRef.current = null;
    setActiveTvBoardHost(null, tvBoardBridgeRef.current);
    void tvBoardBridgeRef.current.stop();
  }, []);

  // D1: Reset local TV Board UI only when evictedTeamId matches the active hosted team (or is empty).
  useEffect(() => {
    return registerLocalTvBoardStopHandler((evictedTeamId) => {
      if (evictedTeamId && activeHostedTeamIdRef.current !== evictedTeamId) {
        return;
      }
      tvBroadcastingRef.current = false;
      activeHostedTeamIdRef.current = null;
      resetTvSessionState();
    });
  }, [resetTvSessionState]);

  // D3: Stop any active local TV Board immediately when leaving Operator role.
  useEffect(() => {
    if (role !== 'operator' && tvBroadcastingRef.current) {
      stopBroadcastNow();
      resetTvSessionState();
    }
  }, [resetTvSessionState, role, stopBroadcastNow]);

  // D3: Stop any active local TV Board immediately when AppShell unmounts.
  useEffect(() => {
    return () => {
      if (tvBroadcastingRef.current) {
        stopBroadcastNow();
      }
    };
  }, [stopBroadcastNow]);

  const buildTvStatePayload = useCallback(
    (q: MainQueue, qs: QueueStateResponse | null, offline: boolean): TvBoardStatePayload => {
      const subQueueById = new Map((qs?.subQueues ?? []).map((sq) => [sq.id, sq]));
      const activeTickets = (qs?.tickets ?? []).filter(
        (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
      );
      const serving =
        activeTickets.find((tk) => tk.status === 'called' || tk.status === 'en_route') ?? null;
      return {
        storeName: store?.displayName ?? 'Qalart',
        queueName: q.name,
        queueCode: q.code,
        joinUrl: `qalart://join?code=${q.code}`,
        locale,
        isOffline: offline,
        isPaused: q.status === 'paused',
        nowServingCode: serving?.code ?? null,
        nowServingGuest: serving?.guestName || null,
        nowServingSubQueue: serving?.subQueueId
          ? (subQueueById.get(serving.subQueueId)?.name ?? null)
          : null,
        calledByIdentity: serving?.calledByIdentity ?? null,
        waitingList: activeTickets.map((tk) => ({
          ticketCode: tk.code,
          guestName: tk.guestName,
          subQueueName: tk.subQueueId ? (subQueueById.get(tk.subQueueId)?.name ?? null) : null,
          status: tk.status,
        })),
        version: q.version,
      };
    },
    [locale, store?.displayName],
  );

  // D1: Keep active hosted teamId synced when switching queues mid-broadcast.
  useEffect(() => {
    if (!tvSession.broadcasting) return;
    const nextTeamId = activeQueue?.teamId ?? null;
    if (activeHostedTeamIdRef.current !== nextTeamId) {
      activeHostedTeamIdRef.current = nextTeamId;
      setActiveTvBoardHost(nextTeamId, tvBoardBridge);
    }
  }, [activeQueue?.teamId, tvBoardBridge, tvSession.broadcasting]);

  // Automatically push state to LAN TV Board whenever queue, tickets, locale, or SSE offline changes.
  useEffect(() => {
    if (!tvSession.broadcasting || !activeQueue) return;
    const payload = buildTvStatePayload(activeQueue, queueState, sseOffline);
    void tvBoardBridge.pushState(payload).then((res) => {
      if (typeof res.clients === 'number') {
        setTvSession((prev) =>
          prev.broadcasting && prev.clients !== res.clients ? { ...prev, clients: res.clients! } : prev,
        );
      }
    });
  }, [activeQueue, buildTvStatePayload, queueState, sseOffline, tvBoardBridge, tvSession.broadcasting]);

  const handleToggleTvBroadcast = useCallback(async () => {
    if (tvSession.broadcasting) {
      tvBroadcastingRef.current = false;
      activeHostedTeamIdRef.current = null;
      setActiveTvBoardHost(null, tvBoardBridge);
      await tvBoardBridge.stop();
      setTvSession((prev) => ({
        ...prev,
        broadcasting: false,
        url: null,
        setupQrSvg: null,
        clients: 0,
        error: null,
      }));
      setLastTvAnnouncement(null);
      return;
    }
    if (!activeQueue) return;
    const initial = buildTvStatePayload(activeQueue, queueState, sseOffline);
    const res = await tvBoardBridge.start(initial);
    if (!res.ok) {
      setTvSession((prev) => ({
        ...prev,
        broadcasting: false,
        error: res.error || t(locale, 'tv.startFailed'),
      }));
      return;
    }
    const hostedTeamId = activeQueue.teamId ?? null;
    tvBroadcastingRef.current = true;
    activeHostedTeamIdRef.current = hostedTeamId;
    setActiveTvBoardHost(hostedTeamId, tvBoardBridge);
    setTvSession({
      broadcasting: true,
      url: res.url ?? null,
      ip: res.ip ?? null,
      port: res.port ?? null,
      detectedIps: res.detectedIps ?? [],
      setupQrSvg: res.setupQrSvg ?? null,
      clients: 0,
      error: null,
    });
  }, [activeQueue, buildTvStatePayload, locale, queueState, sseOffline, tvBoardBridge, tvSession.broadcasting]);

  const handlePrintTicketReceipt = useCallback(
    async (tk: Ticket) => {
      if (!activeQueue) return;
      const cfg = await loadPrinterConfig();
      const sqName = tk.subQueueId
        ? (queueState?.subQueues?.find((sq) => sq.id === tk.subQueueId)?.name ?? null)
        : null;
      const res = await printerBridge.printReceipt(
        buildReceiptOptionsFromTicket({
          storeName: store?.displayName ?? 'Qalart',
          storePhone: store?.phone,
          storeAddress: store?.address,
          receiptFooter: store?.receiptFooter,
          queueName: activeQueue.name,
          subQueueName: sqName,
          currency: store?.currency ?? 'USD',
          locale,
          ticket: tk,
          printerIp: cfg.printerIp || store?.printerIp || undefined,
          printerPort: cfg.printerPort || store?.printerPort || 9100,
        }),
      );
      if (res.ok) {
        setPrintToast(
          res.mode === 'thermal'
            ? t(locale, 'printer.receiptOkThermal')
            : t(locale, 'printer.receiptOkPdf'),
        );
      } else {
        setPrintToast(res.error || t(locale, 'printer.printFailed'));
      }
    },
    [activeQueue, locale, printerBridge, queueState?.subQueues, store],
  );

  const runTicketMutation = async (
    fn: () => Promise<{ ticket: Ticket; queue: MainQueue }>,
    after?: (res: { ticket: Ticket; queue: MainQueue }) => void,
  ) => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const res = await fn();
      applyQueueUpdate(res.queue);
      await refreshQueueState(res.queue.id);
      after?.(res);
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    } finally {
      setQueueBusy(false);
    }
  };

  const arcRadius = 96;
  const arcItems: ReadonlyArray<{
    id: string;
    label: string;
    deg: number;
    icon: QalartIconName;
  }> = [
    { id: 'queue', label: t(locale, 'arc.newQueue'), deg: -64, icon: 'store' },
    { id: 'subq', label: t(locale, 'arc.newSubQueue'), deg: -22, icon: 'users' },
    { id: 'burden', label: t(locale, 'arc.recordBurden'), deg: 22, icon: 'receipt' },
    { id: 'join', label: t(locale, 'arc.joinTicket'), deg: 64, icon: 'qr' },
  ];

  const openStoreEditor = () => {
    setSheet('store');
  };

  const specMeta = getSpecialtyMeta(store?.specialty);

  const activeQueueWaitingCount =
    queueState?.waitingCount ?? activeQueue?.waitingCount ?? 0;

  // Single active-status-filtered Ticket shared by both the mobile Order tray
  // and the 1100px landscape split-pane POS tray (F6).
  const selectedOrderTicket =
    queueState?.tickets.find(
      (tk) =>
        tk.id === selectedOrderTicketId &&
        (tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route'),
    ) ??
    queueState?.tickets.find((tk) => tk.status === 'called' || tk.status === 'en_route') ??
    queueState?.tickets.find((tk) => tk.status === 'waiting') ??
    null;
  const selectedOrderSubQueueName = selectedOrderTicket?.subQueueId
    ? (queueState?.subQueues?.find((sq) => sq.id === selectedOrderTicket.subQueueId)?.name ?? null)
    : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (legalKind) {
        setLegalKind(null);
      } else if (subQueueSheet) {
        setSubQueueSheet(null);
      } else if (queueSheet) {
        setQueueSheet(null);
      } else if (sheet) {
        setSheet(null);
      } else if (drawerOpen) {
        setDrawerOpen(false);
      } else if (arcOpen) {
        setArcOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [arcOpen, drawerOpen, legalKind, queueSheet, sheet, subQueueSheet]);

  const isGuest = role === 'guest';
  const isRoot =
    subScreen === null &&
    (isGuest
      ? guestView === 'home'
      : !mobileOrderOpen && !(tab === 'store' && csvImportOpen));
  const hasShellOverlay =
    drawerOpen ||
    Boolean(legalKind) ||
    arcOpen ||
    Boolean(sheet) ||
    Boolean(queueSheet) ||
    Boolean(subQueueSheet);
  const isIdleHome = isRoot && (isGuest ? guestView === 'home' : tab === 'home');

  useEffect(() => {
    onLifecycleIdleChange?.({
      isIdleHome,
      isScanning: isGuest ? guestActivity.isScanning : false,
      isJoining: isGuest ? guestActivity.isJoining : false,
      hasActiveSubQueuePicker: isGuest ? guestActivity.hasActiveSubQueuePicker : false,
      hasTurnAlert: isGuest ? guestActivity.hasTurnAlert : false,
      hasOpenOverlay: hasShellOverlay || (isGuest && guestActivity.hasOpenOverlay),
    });
  }, [
    guestActivity.hasActiveSubQueuePicker,
    guestActivity.hasOpenOverlay,
    guestActivity.hasTurnAlert,
    guestActivity.isJoining,
    guestActivity.isScanning,
    hasShellOverlay,
    isGuest,
    isIdleHome,
    onLifecycleIdleChange,
  ]);

  const lifecycleCard =
    activeLifecyclePrompt && isIdleHome && !hasShellOverlay ? (
      <LifecyclePromptCard
        kind={activeLifecyclePrompt}
        locale={locale}
        onAccept={() => {
          setLifecycleToast(
            activeLifecyclePrompt === 'rating'
              ? t(locale, 'lifecycle.rateThanks')
              : t(locale, 'lifecycle.supportThanks'),
          );
          if (lifecycleToastTimerRef.current !== null) {
            clearTimeout(lifecycleToastTimerRef.current);
          }
          lifecycleToastTimerRef.current = setTimeout(() => {
            lifecycleToastTimerRef.current = null;
            setLifecycleToast(null);
          }, 3500);
          onAcceptLifecyclePrompt?.(activeLifecyclePrompt);
        }}
        onDismiss={() => onDismissLifecyclePrompt?.(activeLifecyclePrompt)}
      />
    ) : null;
  const showHomeSearch = !isGuest && tab === 'home' && (homeSearchOpen || searchQuery.length > 0);
  const isDarkTheme =
    themeMode === 'dark' ||
    (themeMode === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  const ownerDisplayName = store?.displayName
    ? store.displayName.split(/\s+/)[0] || store.displayName
    : t(locale, 'operator.badge');

  const navigateOperatorTab = (next: ActiveTab) => {
    setNavDirection('tab');
    setSubScreen(null);
    setMobileOrderOpen(false);
    setArcOpen(false);
    setSearchQuery('');
    if (next !== 'home') setHomeSearchOpen(false);
    setTab(next);
  };

  const pushSubScreen = (next: Exclude<OperatorSubScreen, null>) => {
    setNavDirection('forward');
    setSubScreen(next);
  };

  const popSubScreen = (fallback: OperatorSubScreen = null) => {
    setNavDirection('back');
    setSubScreen(fallback);
  };

  const drawerPresence = useDelayedPresence(drawerOpen, 260);
  const arcPresence = useDelayedPresence(arcOpen, 220);
  const drawerSwipe = useDrawerSwipeDismiss(isRtl, () => setDrawerOpen(false));

  const lowStockCount = operatorCatalog.items.filter(
    (it) =>
      it.trackStock &&
      it.stock !== null &&
      it.lowStockThreshold !== null &&
      it.stock <= it.lowStockThreshold,
  ).length;
  const completedTickets = (queueState?.tickets ?? []).filter((tk) => tk.status === 'completed');
  const todayServedCount = completedTickets.length;
  const todaySalesMinor = completedTickets.reduce(
    (sum, tk) => sum + (Number(tk.orderTotalMinor) || 0),
    0,
  );

  const stageKey = subScreen
    ? `sub:${subScreen}`
    : isGuest
      ? 'guest:root'
      : mobileOrderOpen
        ? 'op:order'
        : `op:${tab}`;

  return (
    <div ref={shellRef} className={`q-app-shell ${isRoot ? 'has-nav' : 'no-nav'}`}>
      {/* Exact 1:1 .top-bar — rendered strictly on ROOT screens (hidden on sub-screens!) */}
      {isRoot && (
        <header className="top-bar">
          <button
            type="button"
            className="icon-btn flat aui-ripple"
            aria-label={t(locale, 'nav.menu')}
            onClick={() => setDrawerOpen(true)}
          >
            <QIcon name="menu" size={21} />
          </button>

          {isGuest ? (
            guestActivity.hasActivePass ? (
              <div className="search-pill">
                <QIcon name="search" size={18} />
                <input
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t(locale, 'nav.searchPasses')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            ) : (
              <div className="qs-title">{t(locale, 'app.name')}</div>
            )
          ) : tab === 'account' ? (
            <div className="qs-title">{t(locale, 'nav.reports')}</div>
          ) : tab === 'store' ? (
            <div className="search-pill">
              <QIcon name="search" size={18} />
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder={t(locale, 'nav.searchPantry')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          ) : showHomeSearch ? (
            <div className="search-pill">
              <QIcon name="search" size={18} />
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                placeholder={t(locale, 'nav.searchTickets')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          ) : (
            <button
              type="button"
              className="q-store"
              aria-label={t(locale, 'queue.allQueues')}
              onClick={() => pushSubScreen('queues')}
            >
              <strong>
                <b>{store?.displayName || t(locale, 'app.name')}</b>
                <QIcon name="chevron_down" size={14} />
              </strong>
              <span className="num">
                <i className={activeQueue?.status === 'open' ? '' : 'off'} />
                {!activeQueue
                  ? t(locale, 'operator.badge')
                  : `${activeQueue.status === 'paused' ? t(locale, 'queue.statusPaused') : t(locale, 'queue.statusOpen')} · ${activeQueue.code}`}
              </span>
            </button>
          )}

          {!isGuest && tab === 'home' && (
            <button
              type="button"
              className="icon-btn aui-ripple"
              aria-label={showHomeSearch ? t(locale, 'nav.closeSearch') : t(locale, 'common.search')}
              onClick={() => {
                if (showHomeSearch) {
                  setHomeSearchOpen(false);
                  setSearchQuery('');
                } else {
                  setHomeSearchOpen(true);
                }
              }}
            >
              <QIcon name={showHomeSearch ? 'close' : 'search'} size={showHomeSearch ? 18 : 19} />
            </button>
          )}

          {isGuest && (
            <button
              type="button"
              className="icon-btn aui-ripple"
              aria-label={t(locale, 'guest.scanQrBtn')}
              onClick={() => setGuestScanSeq((n) => n + 1)}
            >
              <QIcon name="scan" size={19} />
            </button>
          )}

          {!isGuest && tab === 'account' ? (
            <button
              type="button"
              className="icon-btn aui-ripple"
              aria-label={t(locale, 'hub.exportXlsx')}
              onClick={() => setHubExportSeq((n) => n + 1)}
            >
              <QIcon name="download" size={19} />
            </button>
          ) : (
            <div className="icon-wrap">
              <button
                type="button"
                className="icon-btn aui-ripple"
                aria-label={t(locale, 'common.notifications')}
                onClick={() => setSheet('bell')}
              >
                <QIcon name="bell" size={19} />
              </button>
            </div>
          )}
        </header>
      )}

      <main className="q-scroll">
        <ScreenStage stageKey={stageKey} direction={navDirection}>
        {subScreen === 'guest_hub' ? (
          <div className="screen" id="screen-guest-hub" data-testid="guest-hub-screen">
            <div className="sub-top">
              <button
                type="button"
                className="icon-btn flat aui-ripple"
                aria-label={t(locale, 'common.back')}
                onClick={() => popSubScreen(null)}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <div className="sub-title">{t(locale, 'nav.hub')}</div>
              <div className="sub-act">
                <span className="sub-spacer" />
              </div>
            </div>

            <div className="q-hub-hero aui-stagger">
              <div className="q-hub-avatar" aria-hidden="true">
                <QIcon name="user" size={26} />
              </div>
              <div className="q-hub-txt">
                <div className="q-hub-name">{t(locale, 'drawer.guest')}</div>
                <div className="q-hub-sub">{t(locale, 'drawer.guestMode')}</div>
              </div>
            </div>

            <div className="card-group aui-stagger">
              <button
                type="button"
                className="set-row aui-ripple"
                onClick={() => pushSubScreen('archive')}
              >
                <span className="row-sq bg-mint">
                  <QIcon name="archive" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'drawer.archive')}</span>
                </span>
                <span className="chev">
                  <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                </span>
              </button>
              <button
                type="button"
                className="set-row aui-ripple"
                onClick={() => setSheet('bell')}
              >
                <span className="row-sq bg-butter">
                  <QIcon name="bell" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'common.notifications')}</span>
                </span>
                <span className="chev">
                  <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                </span>
              </button>
              <button
                type="button"
                className="set-row aui-ripple"
                onClick={() => pushSubScreen('settings')}
              >
                <span className="row-sq bg-lav">
                  <QIcon name="settings" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'settings.title')}</span>
                  <span className="row-sub">{LOCALE_META[locale].nativeName}</span>
                </span>
                <span className="chev">
                  <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                </span>
              </button>
              <button
                type="button"
                className="set-row aui-ripple"
                onClick={() => onSwitchRole('signed_out')}
              >
                <span className="row-sq bg-sky">
                  <QIcon name="login" size={18} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{t(locale, 'drawer.logIn')}</span>
                </span>
                <span className="chev">
                  <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                </span>
              </button>
            </div>
          </div>
        ) : subScreen === 'settings' ? (
          <SettingsView
            role={role}
            locale={locale}
            isDark={isDarkTheme}
            theme={theme}
            bg={bg}
            onBack={() => popSubScreen(isGuest ? null : null)}
            onChangeLocale={onChangeLocale}
            onChangeTheme={(nextPalette) => {
              triggerThemeWave();
              onChangePalette(nextPalette);
            }}
            onChangeBg={onChangeBg}
            onToggleDarkMode={(dark) => {
              triggerThemeWave(dark ? '#121814' : '#FAF7F0');
              onChangeTheme(dark ? 'dark' : 'light');
            }}
            onOpenNotifications={() => setSheet('bell')}
            onOpenStoreIdentity={openStoreEditor}
            onReplayWalkthrough={() => {
              popSubScreen(null);
              onReplayOnboarding();
            }}
            onOpenLegal={(kind) => setLegalKind(kind)}
          />
        ) : subScreen === 'archive' ? (
          <ArchiveView
            role={role}
            locale={locale}
            currency={store?.currency ?? 'USD'}
            storeName={store?.displayName ?? t(locale, 'app.name')}
            storePhone={store?.phone}
            storeAddress={store?.address}
            receiptFooter={store?.receiptFooter}
            archiveRepository={archiveRepository}
            printerBridge={printerBridge}
            onBack={() => popSubScreen(null)}
          />
        ) : !isGuest ? (
          subScreen === 'teams' ? (
            <TeamsView
              locale={locale}
              teams={teamsData.teams}
              invitations={teamsData.invitations}
              ownedCount={teamsData.ownedCount}
              maxOwned={teamsData.maxOwned}
              activeTeamId={activeTeamId}
              busy={teamsBusy}
              notice={teamsNotice}
              error={teamsError}
              onBack={() => popSubScreen(null)}
              onOpenTeam={(teamId) => void openTeamDetail(teamId)}
              onCreateTeam={async (input) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  const detail = await teamRepository.createTeam(input);
                  setTeamDetail(detail);
                  setActiveTeamId(detail.team.id);
                  await loadTeams();
                  pushSubScreen('team_detail');
                } catch (err) {
                  setTeamsError(
                    err instanceof D1AdapterError && err.status === 409
                      ? t(locale, 'teams.maxOwnedNotice')
                      : t(locale, 'teams.errorGeneric'),
                  );
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onAcceptInvitation={async (invitationId) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  const detail = await teamRepository.acceptInvitation(invitationId);
                  setTeamDetail(detail);
                  setActiveTeamId(detail.team.id);
                  await loadTeams();
                  pushSubScreen('team_detail');
                } catch (err) {
                  setTeamsError(
                    err instanceof D1AdapterError && err.status === 409
                      ? t(locale, 'teams.maxMembersNotice')
                      : t(locale, 'teams.errorGeneric'),
                  );
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onRejectInvitation={async (invitationId) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  await teamRepository.rejectInvitation(invitationId);
                  setTeamsData((prev) => ({
                    ...prev,
                    invitations: prev.invitations.filter((inv) => inv.id !== invitationId),
                  }));
                } catch {
                  setTeamsError(t(locale, 'teams.errorGeneric'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
            />
          ) : subScreen === 'team_detail' ? (
            <TeamDetailView
              locale={locale}
              detail={teamDetail}
              currentUserUid={currentUserUid ?? store?.ownerUid ?? null}
              currentUserEmail={currentUserEmail}
              busy={teamsBusy || queueBusy}
              error={teamsError}
              onBack={() => {
                popSubScreen('teams');
                void loadTeams();
              }}
              onUpdateTeam={async (teamId, patch) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  const updated = await teamRepository.updateTeam(teamId, patch);
                  setTeamDetail(updated);
                  setTeamsData((prev) => ({
                    ...prev,
                    teams: prev.teams.map((tm) => (tm.id === teamId ? updated.team : tm)),
                  }));
                } catch (err) {
                  if (err instanceof D1AdapterError && err.status === 403) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(t(locale, 'teams.errorGeneric'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onInviteMember={async (teamId, email) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  const inv = await teamRepository.inviteMember(teamId, { email });
                  setTeamDetail((prev) =>
                    prev ? { ...prev, invitations: [inv, ...prev.invitations] } : prev,
                  );
                } catch (err) {
                  if (err instanceof D1AdapterError && err.status === 403) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    err instanceof D1AdapterError && err.message
                      ? err.message
                      : t(locale, 'teams.errorGeneric'),
                  );
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onCancelInvitation={async (teamId, invitationId) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  await teamRepository.cancelInvitation(teamId, invitationId);
                  setTeamDetail((prev) =>
                    prev
                      ? {
                          ...prev,
                          invitations: prev.invitations.filter((inv) => inv.id !== invitationId),
                        }
                      : prev,
                  );
                } catch (err) {
                  if (err instanceof D1AdapterError && err.status === 403) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(t(locale, 'teams.errorGeneric'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onUpdateMyProfile={async (teamId, patch) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  const updated = await teamRepository.updateMyMemberProfile(teamId, patch);
                  setTeamDetail((prev) =>
                    prev
                      ? {
                          ...prev,
                          members: prev.members.map((m) =>
                            m.memberUid === updated.memberUid ? updated : m,
                          ),
                        }
                      : prev,
                  );
                } catch (err) {
                  if (err instanceof D1AdapterError && err.status === 403) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(t(locale, 'teams.errorGeneric'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onUpdateMemberProfile={async (teamId, memberUid, patch) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  const updated = await teamRepository.updateMemberProfile(teamId, memberUid, patch);
                  setTeamDetail((prev) =>
                    prev
                      ? {
                          ...prev,
                          members: prev.members.map((m) =>
                            m.memberUid === updated.memberUid ? updated : m,
                          ),
                        }
                      : prev,
                  );
                } catch (err) {
                  if (err instanceof D1AdapterError && err.status === 403) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(t(locale, 'teams.errorGeneric'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onKickMember={async (teamId, memberUid) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  await teamRepository.removeMember(teamId, memberUid);
                  setTeamDetail((prev) =>
                    prev
                      ? {
                          ...prev,
                          members: prev.members.filter((m) => m.memberUid !== memberUid),
                          team: { ...prev.team, memberCount: Math.max(1, prev.team.memberCount - 1) },
                        }
                      : prev,
                  );
                } catch (err) {
                  if (err instanceof D1AdapterError && err.status === 403) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(t(locale, 'teams.errorGeneric'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onLeaveTeam={async (teamId) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  await teamRepository.leaveTeam(teamId);
                  evictTeamRef.current(teamId, true);
                } catch (err) {
                  if (err instanceof D1AdapterError && err.status === 403) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(t(locale, 'teams.errorGeneric'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onOpenTeamQueue={(q) => {
                setActiveQueueId(q.id);
                popSubScreen(null);
                setTab('home');
                void refreshQueueState(q.id);
              }}
              onOpenTeamQueueOptions={(q) => setQueueSheet({ kind: 'options', queue: q })}
              onOpenTeamQueueQr={(q) =>
                setQueueSheet({ kind: 'qr', queue: q, rotatedNotice: false })
              }
              onCloseTeamQueue={(q) => setQueueSheet({ kind: 'confirm_close', queue: q })}
              onOpenNewTeamQueue={(teamId, defaultName) => {
                setCreateQueueTarget({ teamId, defaultName });
                setSheet('create_queue');
              }}
              onAddSubQueue={(queueId) => setSubQueueSheet({ kind: 'create', queueId })}
              onOpenSubQueueOptions={(queueId, subQueue) =>
                setSubQueueSheet({ kind: 'options', queueId, subQueue })
              }
              onOpenSubQueueQr={(subQueue) => setSubQueueSheet({ kind: 'qr', subQueue })}
            />
          ) : subScreen === 'counter_sign' ? (
            <CounterSignView
              locale={locale}
              storeName={store?.displayName ?? t(locale, 'app.name')}
              queue={activeQueue}
              subQueues={queueState?.subQueues ?? []}
              printerBridge={printerBridge}
              onBack={() => popSubScreen(null)}
              onOpenCreateQueue={() => setSheet('create_queue')}
              onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
            />
          ) : subScreen === 'tv_board' ? (
            <TvBoardView
              locale={locale}
              storeName={store?.displayName ?? t(locale, 'app.name')}
              queue={activeQueue}
              tickets={queueState?.tickets ?? []}
              subQueues={queueState?.subQueues ?? []}
              isOffline={sseOffline || storeStatus === 'offline'}
              session={tvSession}
              lastAnnouncement={lastTvAnnouncement}
              onBack={() => popSubScreen(null)}
              onToggleBroadcast={() => void handleToggleTvBroadcast()}
              onOpenCreateQueue={() => setSheet('create_queue')}
              onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
            />
          ) : subScreen === 'queues' ? (
            <QueuesDirectory
              locale={locale}
              queues={queues}
              activeQueueId={activeQueue?.id ?? null}
              onSelectQueue={(q) => {
                setActiveQueueId(q.id);
                popSubScreen(null);
                setTab('home');
                void refreshQueueState(q.id);
              }}
              onOpenOptions={(q) => setQueueSheet({ kind: 'options', queue: q })}
              onOpenQr={(q) =>
                setQueueSheet({ kind: 'qr', queue: q, rotatedNotice: false })
              }
              onOpenCreate={() => setSheet('create_queue')}
              onBack={() => popSubScreen(null)}
            />
          ) : mobileOrderOpen && activeQueue ? (
            <TicketOrderTray
              locale={locale}
              currency={store?.currency ?? 'USD'}
              ticket={selectedOrderTicket}
              queueName={activeQueue.name}
              subQueueName={selectedOrderSubQueueName}
              categories={operatorCatalog.categories}
              catalogItems={operatorCatalog.items}
              busy={queueBusy}
              onSaveOrder={async (ticketId, items: OrderItemInput[]) => {
                if (typeof queueRepository.updateTicketOrder !== 'function') return;
                await runTicketMutation(() =>
                  queueRepository.updateTicketOrder!(activeQueue.id, ticketId, items),
                );
              }}
              onApproveChange={(tk) => {
                if (typeof queueRepository.approveTicketChangeRequest !== 'function') return;
                void runTicketMutation(() =>
                  queueRepository.approveTicketChangeRequest!(activeQueue.id, tk.id),
                );
              }}
              onDeclineChange={(tk) => {
                if (typeof queueRepository.declineTicketChangeRequest !== 'function') return;
                void runTicketMutation(() =>
                  queueRepository.declineTicketChangeRequest!(activeQueue.id, tk.id),
                );
              }}
              onPrintReceipt={(tk) => void handlePrintTicketReceipt(tk)}
              onBack={() => setMobileOrderOpen(false)}
            />
          ) : tab === 'store' ? (
            <CatalogView
              locale={locale}
              currency={store?.currency ?? 'USD'}
              searchQuery={searchQuery}
              catalogRepository={catalogRepository}
              addItemRequestSeq={catalogAddItemSeq}
              onConsumeAddItemRequest={handleConsumeCatalogAddItem}
              onCsvImportOpenChange={handleCsvImportOpenChange}
            />
          ) : tab === 'account' ? (
            ledgerRepository ? (
              <HubView
                locale={locale}
                currency={store?.currency ?? 'USD'}
                storeName={store?.displayName ?? t(locale, 'app.name')}
                ledgerRepository={ledgerRepository}
                catalogRepository={catalogRepository}
                catalogItems={operatorCatalog.items}
                addCostRequestSeq={hubAddCostSeq}
                exportRequestSeq={hubExportSeq}
                onConsumeAddCostRequest={handleConsumeHubAddCost}
                onConsumeExportRequest={handleConsumeHubExport}
                onCatalogMutated={() => {
                  void catalogRepository
                    .getCatalog()
                    .then((snap) => setOperatorCatalog(snap))
                    .catch(() => undefined);
                }}
              />
            ) : (
              <div className="screen bm-hub" id="screen-reports">
                <div className="wallet-card" style={{ marginBottom: 14 }}>
                  <div className="w-label">{store?.displayName ?? t(locale, 'app.name')}</div>
                  <div className="w-amount num">{queues.length}</div>
                  <div className="w-pills">
                    <span className="w-pill mint">
                      <strong className="num">{activeQueueWaitingCount}</strong>{' '}
                      {t(locale, 'operator.waitingLabel')}
                    </span>
                    <span className="w-pill">
                      <strong className="num">{queues.length}</strong>{' '}
                      {t(locale, 'nav.queues')}
                    </span>
                  </div>
                </div>

                <div className="card-group">
                  <button type="button" className="set-row" onClick={openStoreEditor}>
                    <span
                      className={`row-sq ${specMeta.bgClass}`}
                      data-specialty-art={specMeta.bizKey}
                    >
                      <QBizArt name={specMeta.bizKey} size={22} />
                    </span>
                    <span className="row-txt">
                      <span className="row-title">{t(locale, 'storeIdentity.title')}</span>
                      <span className="row-sub">
                        {store?.displayName ?? t(locale, 'app.name')} · {t(locale, specMeta.nameKey)}
                      </span>
                    </span>
                    <span className="chev">
                      <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="set-row"
                    onClick={() => pushSubScreen('queues')}
                  >
                    <span className="row-sq bg-mint">
                      <QIcon name="users" size={18} />
                    </span>
                    <span className="row-txt">
                      <span className="row-title">{t(locale, 'nav.queues')}</span>
                      <span className="row-sub num">{queues.length}</span>
                    </span>
                    <span className="chev">
                      <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="set-row"
                    onClick={() => setSheet('bell')}
                  >
                    <span className="row-sq bg-butter">
                      <QIcon name="bell" size={18} />
                    </span>
                    <span className="row-txt">
                      <span className="row-title">{t(locale, 'notif.title')}</span>
                    </span>
                    <span className="chev">
                      <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="set-row"
                    onClick={() => pushSubScreen('settings')}
                  >
                    <span className="row-sq bg-lav">
                      <QIcon name="settings" size={18} />
                    </span>
                    <span className="row-txt">
                      <span className="row-title">{t(locale, 'common.settings')}</span>
                      <span className="row-sub">
                        {LOCALE_META[locale].nativeName}
                      </span>
                    </span>
                    <span className="chev">
                      <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                    </span>
                  </button>
                </div>
              </div>
            )
          ) : (
            <div className="screen">
              {storeStatus !== 'idle' && (
                <div
                  className={`q-sync-pill ${
                    storeStatus === 'synced'
                      ? 'ok'
                      : storeStatus === 'offline'
                        ? 'warn'
                        : ''
                  }`}
                >
                  {storeStatus === 'syncing'
                    ? t(locale, 'operator.storeSyncing')
                    : storeStatus === 'offline'
                      ? t(locale, 'operator.storeOffline')
                      : t(locale, 'operator.storeSynced')}
                </div>
              )}

              <div className="proto-split-wrap" data-testid="operator-split-pane">
                <div className="proto-pane-left">
                  <ActiveQueueLivePanel
                    locale={locale}
                    queues={queues}
                    activeQueue={activeQueue}
                    queueState={queueState}
                    specialty={store?.specialty ?? 'cafe_bakery'}
                    currency={store?.currency ?? 'USD'}
                    busy={queueBusy}
                    errorMessage={queueError}
                    searchQuery={searchQuery}
                    lowStockCount={lowStockCount}
                    servedCount={todayServedCount}
                    salesTotalMinor={todaySalesMinor}
                    selectedOrderTicketId={selectedOrderTicketId}
                    onOpenReports={() => navigateOperatorTab('account')}
                    onOpenStore={() => navigateOperatorTab('store')}
                    onSelectQueue={(q) => {
                      setActiveQueueId(q.id);
                      void refreshQueueState(q.id);
                    }}
                    onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                    onOpenCreate={() => setSheet('create_queue')}
                    onRefresh={() => {
                      if (activeQueue) void refreshQueueState(activeQueue.id);
                      else void loadOperatorQueues();
                    }}
                    onCallTicket={(tk) => {
                      if (!activeQueue) return;
                      void runTicketMutation(
                        () => queueRepository.callTicket(activeQueue.id, tk.id),
                        (res) => {
                          if (!tvSession.broadcasting) return;
                          const sqName = res.ticket.subQueueId
                            ? (queueState?.subQueues?.find((sq) => sq.id === res.ticket.subQueueId)?.name ?? null)
                            : null;
                          const ann = {
                            ticketCode: res.ticket.code,
                            subQueueName: sqName,
                            calledByIdentity: res.ticket.calledByIdentity,
                            counterName: activeQueue.name,
                            durationMs: 10_000,
                          };
                          setLastTvAnnouncement(ann);
                          void tvBoardBridge.announceCall(ann);
                        },
                      );
                    }}
                    onCompleteTicket={(tk) => {
                      if (!activeQueue) return;
                      void runTicketMutation(
                        () => queueRepository.completeTicket(activeQueue.id, tk.id),
                        () => onTicketCompleted?.(),
                      );
                    }}
                    onMoveBackTicket={(tk) => {
                      if (!activeQueue) return;
                      void runTicketMutation(() =>
                        queueRepository.moveTicketToBack(activeQueue.id, tk.id),
                      );
                    }}
                    onRequestBanTicket={(tk) => {
                      if (!activeQueue) return;
                      setQueueSheet({ kind: 'confirm_ban', queue: activeQueue, ticket: tk });
                    }}
                    onOpenTicketOrder={(tk) => {
                      setSelectedOrderTicketId(tk.id);
                      if (typeof window !== 'undefined' && window.innerWidth < 1100) {
                        setMobileOrderOpen(true);
                      }
                    }}
                    onPrintReceipt={(tk) => void handlePrintTicketReceipt(tk)}
                    onApproveChange={(tk) => {
                      if (
                        !activeQueue ||
                        typeof queueRepository.approveTicketChangeRequest !== 'function'
                      ) {
                        return;
                      }
                      void runTicketMutation(() =>
                        queueRepository.approveTicketChangeRequest!(activeQueue.id, tk.id),
                      );
                    }}
                    onDeclineChange={(tk) => {
                      if (
                        !activeQueue ||
                        typeof queueRepository.declineTicketChangeRequest !== 'function'
                      ) {
                        return;
                      }
                      void runTicketMutation(() =>
                        queueRepository.declineTicketChangeRequest!(activeQueue.id, tk.id),
                      );
                    }}
                    onAddSubQueue={() => {
                      if (!activeQueue) return;
                      setSubQueueSheet({ kind: 'create', queueId: activeQueue.id });
                    }}
                    onOpenSubQueueOptions={(sq) => {
                      if (!activeQueue) return;
                      setSubQueueSheet({ kind: 'options', queueId: activeQueue.id, subQueue: sq });
                    }}
                    onOpenSubQueueQr={(sq) => setSubQueueSheet({ kind: 'qr', subQueue: sq })}
                  />

                  <div className="section-head" style={{ marginTop: 18 }}>
                    <h2 className="section-title">{t(locale, 'settings.storeProfile')}</h2>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onSwitchRole('guest')}
                    >
                      {t(locale, 'operator.quickGuest')}
                    </button>
                  </div>
                  <div className="card-group">
                    <button type="button" className="set-row" onClick={openStoreEditor}>
                      <span
                        className={`row-sq ${specMeta.bgClass}`}
                        data-specialty-art={specMeta.bizKey}
                      >
                        <QBizArt name={specMeta.bizKey} size={22} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{t(locale, 'storeIdentity.title')}</span>
                        <span className="row-sub">
                          {store?.displayName ?? t(locale, 'app.name')} · {t(locale, specMeta.nameKey)}
                        </span>
                      </span>
                      <span className="chev">
                        <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="set-row"
                      onClick={() => pushSubScreen('queues')}
                    >
                      <span className="row-sq bg-mint">
                        <QIcon name="users" size={18} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{t(locale, 'nav.queues')}</span>
                        <span className="row-sub num">{queues.length}</span>
                      </span>
                      <span className="chev">
                        <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                      </span>
                    </button>
                    {teamRepository && (
                      <button
                        type="button"
                        className="set-row"
                        data-testid="open-teams-row"
                        onClick={() => {
                          setTeamsNotice(null);
                          pushSubScreen('teams');
                          void loadTeams();
                        }}
                      >
                        <span className="row-sq bg-sky">
                          <QIcon name="users" size={18} />
                        </span>
                        <span className="row-txt">
                          <span className="row-title">{t(locale, 'teams.title')}</span>
                          <span className="row-sub">{t(locale, 'teams.rowSub')}</span>
                        </span>
                        <span className="chev">
                          <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="set-row"
                      onClick={() => pushSubScreen('settings')}
                    >
                      <span className="row-sq bg-lav">
                        <QIcon name="settings" size={18} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{t(locale, 'common.settings')}</span>
                        <span className="row-sub">
                          {LOCALE_META[locale].nativeName}
                        </span>
                      </span>
                      <span className="chev">
                        <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                      </span>
                    </button>
                  </div>
                  {lifecycleCard}
                </div>

                {/* 1100px Landscape Tablet Split-Pane POS Order Tray */}
                <div className="proto-pane-right" data-testid="operator-split-pane-right">
                  <div className="proto-pane-head">
                    <span className="proto-pane-title">{t(locale, 'order.splitPaneTitle')}</span>
                    <span className="chip mint">{t(locale, 'order.splitPaneBadge')}</span>
                  </div>
                  <TicketOrderTray
                    embedded
                    locale={locale}
                    currency={store?.currency ?? 'USD'}
                    ticket={selectedOrderTicket}
                    queueName={activeQueue?.name ?? ''}
                    subQueueName={selectedOrderSubQueueName}
                    categories={operatorCatalog.categories}
                    catalogItems={operatorCatalog.items}
                    busy={queueBusy}
                    onSaveOrder={async (ticketId, items: OrderItemInput[]) => {
                      if (
                        !activeQueue ||
                        typeof queueRepository.updateTicketOrder !== 'function'
                      ) {
                        return;
                      }
                      await runTicketMutation(() =>
                        queueRepository.updateTicketOrder!(activeQueue.id, ticketId, items),
                      );
                    }}
                    onApproveChange={(tk) => {
                      if (
                        !activeQueue ||
                        typeof queueRepository.approveTicketChangeRequest !== 'function'
                      ) {
                        return;
                      }
                      void runTicketMutation(() =>
                        queueRepository.approveTicketChangeRequest!(activeQueue.id, tk.id),
                      );
                    }}
                    onDeclineChange={(tk) => {
                      if (
                        !activeQueue ||
                        typeof queueRepository.declineTicketChangeRequest !== 'function'
                      ) {
                        return;
                      }
                      void runTicketMutation(() =>
                        queueRepository.declineTicketChangeRequest!(activeQueue.id, tk.id),
                      );
                    }}
                    onPrintReceipt={(tk) => void handlePrintTicketReceipt(tk)}
                  />
                </div>
              </div>
            </div>
          )
        ) : (
          <GuestQueueView
            locale={locale}
            notificationsEnabled={notificationsEnabled}
            notifSound={notifSound}
            notifVib={notifVib}
            alarmMode={alarmMode}
            queueRepository={queueRepository}
            qrScannerBridge={qrScannerBridge}
            alertsBridge={alertsBridge}
            initialTicketState={guestTicketSeed}
            pendingDeepLinkJoin={pendingDeepLinkJoin}
            onConsumeDeepLinkJoin={onConsumeDeepLinkJoin}
            searchQuery={searchQuery}
            onToggleNotifications={onToggleNotifications}
            onToggleSound={onToggleNotifSound}
            openJoinRequestSeq={guestJoinSeq}
            openMenuRequestSeq={guestMenuSeq}
            openPassRequestSeq={guestPassSeq}
            openScanRequestSeq={guestScanSeq}
            onViewChange={handleGuestViewChange}
            onSwitchToOperator={() => onSwitchRole('signed_out')}
            onOpenSettings={() => pushSubScreen('settings')}
            onOpenArchive={() => pushSubScreen('archive')}
            onOpenHelp={() => setLegalKind('faq')}
            onTicketCompleted={onTicketCompleted}
            onGuestActivityChange={setGuestActivity}
            lifecycleSlot={lifecycleCard}
          />
        )}
        </ScreenStage>
      </main>

      {/* Curved Radial + Arc Menu (1:1 arc-fab with smooth mount/exit transition) */}
      {arcPresence.mounted && (
        <>
          <div
            className={`arc-scrim${arcPresence.shown ? ' open' : ''}`}
            onClick={() => setArcOpen(false)}
          />
          <div
            className={`arc-menu${arcPresence.shown ? ' open' : ''}`}
            role="menu"
            aria-label={t(locale, 'nav.quickActions')}
          >
            {arcItems.map((item) => {
              const deg = isRtl ? -item.deg : item.deg;
              const rad = (deg * Math.PI) / 180;
              const ax = Math.round(Math.sin(rad) * arcRadius);
              const ay = Math.round(-Math.cos(rad) * arcRadius) - 10;
              const style = {
                '--ax': `${ax}px`,
                '--ay': `${ay}px`,
              } as CSSProperties;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  className="arc-item"
                  style={style}
                  onClick={() => {
                    setArcOpen(false);
                    if (item.id === 'queue') {
                      if (role === 'operator') setSheet('create_queue');
                      else setGuestJoinSeq((n) => n + 1);
                    } else if (item.id === 'subq') {
                      if (role === 'operator' && activeQueue) {
                        setSubQueueSheet({ kind: 'create', queueId: activeQueue.id });
                      } else if (role === 'operator') {
                        setSheet('create_queue');
                      } else {
                        setGuestJoinSeq((n) => n + 1);
                      }
                    } else if (item.id === 'burden') {
                      if (role === 'operator') {
                        navigateOperatorTab('account');
                        setHubAddCostSeq((n) => n + 1);
                      } else {
                        setGuestJoinSeq((n) => n + 1);
                      }
                    } else if (item.id === 'join') {
                      if (role === 'guest') setGuestJoinSeq((n) => n + 1);
                      else onSwitchRole('guest');
                    } else {
                      pushSubScreen('settings');
                    }
                  }}
                >
                  <span className="arc-bubble">
                    <QIcon name={item.icon} size={20} />
                  </span>
                  <span className="arc-lbl">{item.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Floating Bottom Navigation with Raised Center + FAB (zero duplicate tabs!) */}
      {isRoot && (
        <nav
          className={`bottom-nav${isGuest && !guestActivity.hasActivePass ? ' guest-compact' : ''}`}
          aria-label="Primary navigation"
        >
          {isGuest ? (
            <>
              <button
                key="guest-home"
                type="button"
                className={`bn-item${guestView === 'home' ? ' on' : ''}`}
                onClick={() => {
                  setGuestView('home');
                }}
              >
                <QIcon name="home" size={21} />
                <span>{t(locale, 'nav.home')}</span>
              </button>
              {guestActivity.hasActivePass && (
                <button
                  key="guest-pass"
                  type="button"
                  className={`bn-item${guestView === 'pass' ? ' on' : ''}`}
                  onClick={() => setGuestPassSeq((n) => n + 1)}
                >
                  <QIcon name="ticket" size={21} />
                  <span>{t(locale, 'nav.pass')}</span>
                </button>
              )}
              <div key="guest-fab" className="bn-center">
                <div className="fab-wrap">
                  <button
                    type="button"
                    className="bn-fab aui-ripple"
                    aria-label={t(locale, 'nav.joinQueue')}
                    onClick={() => setGuestJoinSeq((n) => n + 1)}
                  >
                    <QIcon name="plus" size={24} />
                  </button>
                </div>
              </div>
              {guestActivity.hasActivePass &&
                (guestActivity.canOrderMenu ? (
                  <button
                    key="guest-order"
                    type="button"
                    className={`bn-item${guestView === 'menu' ? ' on' : ''}`}
                    onClick={() => setGuestMenuSeq((n) => n + 1)}
                  >
                    <QIcon name="bag" size={21} />
                    <span>{t(locale, 'nav.order')}</span>
                  </button>
                ) : (
                  <button
                    key="guest-archive"
                    type="button"
                    className="bn-item"
                    onClick={() => pushSubScreen('archive')}
                  >
                    <QIcon name="archive" size={21} />
                    <span>{t(locale, 'drawer.archive')}</span>
                  </button>
                ))}
              <button
                key="guest-hub"
                type="button"
                className="bn-item"
                onClick={() => pushSubScreen('guest_hub')}
              >
                <QIcon name="user" size={21} />
                <span>{t(locale, 'nav.hub')}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={`bn-item${tab === 'home' && subScreen === null ? ' on' : ''}`}
                onClick={() => navigateOperatorTab('home')}
              >
                <QIcon name="home" size={21} />
                <span>{t(locale, 'nav.home')}</span>
              </button>
              <button
                type="button"
                className={`bn-item${mobileOrderOpen ? ' on' : ''}`}
                onClick={() => {
                  setArcOpen(false);
                  if (activeQueue) {
                    setNavDirection('forward');
                    setSubScreen(null);
                    setMobileOrderOpen(true);
                  } else {
                    setSheet('create_queue');
                  }
                }}
              >
                <QIcon name="ticket" size={21} />
                <span>{t(locale, 'nav.order')}</span>
              </button>
              <div className="bn-center">
                <div className="fab-wrap">
                  {tab === 'store' ? (
                    <button
                      type="button"
                      className="bn-fab aui-ripple"
                      aria-label={t(locale, 'catalog.addItem')}
                      onClick={() => setCatalogAddItemSeq((n) => n + 1)}
                    >
                      <QIcon name="plus" size={24} />
                    </button>
                  ) : tab === 'account' ? (
                    <button
                      type="button"
                      className="bn-fab aui-ripple"
                      aria-label={t(locale, 'hub.logCost')}
                      onClick={() => setHubAddCostSeq((n) => n + 1)}
                    >
                      <QIcon name="plus" size={24} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`bn-fab aui-ripple${arcOpen ? ' arc-open' : ''}`}
                      aria-label={t(locale, 'nav.quickActions')}
                      aria-expanded={arcOpen}
                      onClick={() => setArcOpen((prev) => !prev)}
                    >
                      <QIcon name="plus" size={24} />
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                className={`bn-item${tab === 'store' ? ' on' : ''}`}
                onClick={() => navigateOperatorTab('store')}
              >
                <QIcon name="store" size={21} />
                <span>{t(locale, 'nav.store')}</span>
              </button>
              <button
                type="button"
                className={`bn-item${tab === 'account' ? ' on' : ''}`}
                onClick={() => navigateOperatorTab('account')}
              >
                <QIcon name="chart" size={21} />
                <span>{t(locale, 'nav.reports')}</span>
              </button>
            </>
          )}
        </nav>
      )}

      {/* Exact 1:1 Slide-In .q-drawer Navigation with smooth enter/exit & swipe-to-dismiss */}
      {drawerPresence.mounted && (
        <div
          className={`q-drawer-scrim${drawerPresence.shown ? ' open' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'nav.menu')}
          data-testid="app-drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside
            className={`q-drawer${drawerPresence.shown ? ' open' : ''}${drawerSwipe.dragging ? ' dragging' : ''}`}
            style={drawerSwipe.style}
            {...drawerSwipe.handlers}
          >
            <div className="q-drawer-head">
              <div className="q-drawer-greet">
                <div className="q-drawer-hello">
                  {t(locale, 'drawer.hello')} {isGuest ? t(locale, 'drawer.guest') : ownerDisplayName}
                </div>
                <div className="q-drawer-sub">
                  {isGuest
                    ? t(locale, 'drawer.guestMode')
                    : (store?.displayName ?? t(locale, 'app.name'))}
                </div>
              </div>
            </div>

            <div className="q-drawer-sep" />

            <div className="q-drawer-list">
              <button
                type="button"
                className="q-drawer-item"
                onClick={() => {
                  setDrawerOpen(false);
                  pushSubScreen('archive');
                }}
              >
                <span className="qd-ico">
                  <QIcon name="archive" size={20} />
                </span>
                <span className="qd-lbl">{t(locale, 'drawer.archive')}</span>
                <span className="qd-chev">
                  <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
                </span>
              </button>

              <button
                type="button"
                className="q-drawer-item"
                onClick={() => {
                  setDrawerOpen(false);
                  setSheet('bell');
                }}
              >
                <span className="qd-ico">
                  <QIcon name="bell" size={20} />
                </span>
                <span className="qd-lbl">{t(locale, 'common.notifications')}</span>
                <span className="qd-chev">
                  <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
                </span>
              </button>

              {!isGuest && (
                <>
                  <button
                    type="button"
                    className="q-drawer-item"
                    data-testid="drawer-teams-item"
                    onClick={() => {
                      setDrawerOpen(false);
                      setTeamsNotice(null);
                      pushSubScreen('teams');
                      void loadTeams();
                    }}
                  >
                    <span className="qd-ico">
                      <QIcon name="users" size={20} />
                    </span>
                    <span className="qd-lbl">{t(locale, 'drawer.teams')}</span>
                    <span className="qd-chev">
                      <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="q-drawer-item"
                    data-testid="drawer-tv-board-item"
                    onClick={() => {
                      setDrawerOpen(false);
                      pushSubScreen('tv_board');
                    }}
                  >
                    <span className="qd-ico">
                      <QIcon name="tv" size={20} />
                    </span>
                    <span className="qd-lbl">{t(locale, 'drawer.fullscreenDisplay')}</span>
                    <span className="qd-chev">
                      <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
                    </span>
                  </button>

                  <button
                    type="button"
                    className="q-drawer-item"
                    onClick={() => {
                      setDrawerOpen(false);
                      navigateOperatorTab('account');
                    }}
                  >
                    <span className="qd-ico">
                      <QIcon name="chart" size={20} />
                    </span>
                    <span className="qd-lbl">{t(locale, 'nav.reports')}</span>
                    <span className="qd-chev">
                      <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
                    </span>
                  </button>
                </>
              )}

              <button
                type="button"
                className="q-drawer-item"
                onClick={() => {
                  setDrawerOpen(false);
                  pushSubScreen('settings');
                }}
              >
                <span className="qd-ico">
                  <QIcon name="settings" size={20} />
                </span>
                <span className="qd-lbl">{t(locale, 'settings.title')}</span>
                <span className="qd-chev">
                  <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
                </span>
              </button>
            </div>

            <div className="q-drawer-sep" />

            <button
              type="button"
              className="q-drawer-item"
              onClick={() => {
                setDrawerOpen(false);
                onSwitchRole('signed_out');
              }}
            >
              <span className="qd-ico">
                <QIcon name={isGuest ? 'login' : 'logout'} size={20} />
              </span>
              <span className="qd-lbl">
                {isGuest ? t(locale, 'drawer.logIn') : t(locale, 'drawer.logOut')}
              </span>
              <span className="qd-chev">
                <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
              </span>
            </button>

            <div className="q-drawer-foot">
              <button
                type="button"
                className="q-drawer-link"
                onClick={() => {
                  setDrawerOpen(false);
                  setLegalKind('faq');
                }}
              >
                {t(locale, 'drawer.faq')}
              </button>
              <button
                type="button"
                className="q-drawer-link"
                onClick={() => {
                  setDrawerOpen(false);
                  setLegalKind('terms');
                }}
              >
                {t(locale, 'auth.terms')}
              </button>
              <button
                type="button"
                className="q-drawer-link"
                onClick={() => {
                  setDrawerOpen(false);
                  setLegalKind('privacy');
                }}
              >
                {t(locale, 'auth.privacy')}
              </button>
              <a
                className="q-drawer-link"
                href="https://www.quantomatter.uk/"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t(locale, 'drawer.contactUs')}
              </a>
            </div>
          </aside>
        </div>
      )}

      {legalKind && (
        <LegalModal kind={legalKind} locale={locale} onClose={() => setLegalKind(null)} />
      )}

      {/* Operator Queue Sheets */}
      {sheet === 'create_queue' && (
        <CreateQueueSheet
          locale={locale}
          busy={queueBusy}
          defaultName={createQueueTarget?.defaultName ?? ''}
          onClose={() => {
            setCreateQueueTarget(null);
            setSheet(null);
          }}
          onCreate={handleCreateQueue}
        />
      )}

      {queueSheet?.kind === 'options' && (
        <QueueOptionsSheet
          locale={locale}
          queue={queueSheet.queue}
          showAllQueuesAction={subScreen !== 'queues'}
          onClose={() => setQueueSheet(null)}
          onQr={() =>
            setQueueSheet({ kind: 'qr', queue: queueSheet.queue, rotatedNotice: false })
          }
          onTv={() => {
            setActiveQueueId(queueSheet.queue.id);
            setQueueSheet(null);
            pushSubScreen('tv_board');
          }}
          onTogglePause={() => void handleTogglePause(queueSheet.queue)}
          onSettings={() => setQueueSheet({ kind: 'settings', queue: queueSheet.queue })}
          onAllQueues={() => {
            setQueueSheet(null);
            pushSubScreen('queues');
          }}
          onCloseQueue={() =>
            setQueueSheet({ kind: 'confirm_close', queue: queueSheet.queue })
          }
        />
      )}

      {queueSheet?.kind === 'qr' && (
        <QueueQrSheet
          locale={locale}
          queue={queueSheet.queue}
          busy={queueBusy}
          rotatedNotice={queueSheet.rotatedNotice}
          onClose={() => setQueueSheet(null)}
          onRotateInvite={() => void handleRotateInvite(queueSheet.queue)}
          onOpenCounterSign={() => {
            setActiveQueueId(queueSheet.queue.id);
            setQueueSheet(null);
            pushSubScreen('counter_sign');
          }}
        />
      )}

      {queueSheet?.kind === 'tv' && (
        <QueueTvSheet
          locale={locale}
          queue={queueSheet.queue}
          waitingCount={
            queueSheet.queue.id === activeQueue?.id
              ? activeQueueWaitingCount
              : (queueSheet.queue.waitingCount ?? 0)
          }
          onClose={() => setQueueSheet(null)}
        />
      )}

      {queueSheet?.kind === 'settings' && (
        <QueueSettingsSheet
          locale={locale}
          queue={queueSheet.queue}
          busy={queueBusy}
          onClose={() => setQueueSheet(null)}
          onSave={(patch) => handleSaveQueueSettings(queueSheet.queue, patch)}
          onRotateInvite={() => void handleRotateInvite(queueSheet.queue)}
        />
      )}

      {queueSheet?.kind === 'confirm_close' && (
        <ConfirmActionSheet
          locale={locale}
          title={t(locale, 'queue.closeConfirmTitle')}
          body={t(locale, 'queue.closeConfirmBody')}
          confirmLabel={t(locale, 'queue.closeQueue')}
          busy={queueBusy}
          onClose={() => setQueueSheet(null)}
          onConfirm={() => void handleConfirmCloseQueue(queueSheet.queue)}
        />
      )}

      {queueSheet?.kind === 'confirm_ban' && (
        <ConfirmActionSheet
          locale={locale}
          title={t(locale, 'queue.banConfirmTitle')}
          body={t(locale, 'queue.banConfirmBody')}
          confirmLabel={t(locale, 'queue.banBtn')}
          busy={queueBusy}
          onClose={() => setQueueSheet(null)}
          onConfirm={() => {
            const { queue, ticket } = queueSheet;
            void runTicketMutation(
              () => queueRepository.banTicketDevice(queue.id, ticket.id),
              () => setQueueSheet(null),
            );
          }}
        />
      )}

      {/* Notification Settings Sheet (Loud Alarm Mode, Test Chime & Silent OEM Diagnostics) */}
      {sheet === 'bell' && (
        <NotificationSettingsSheet
          locale={locale}
          notificationsEnabled={notificationsEnabled}
          notifSound={notifSound}
          notifVib={notifVib}
          alarmMode={alarmMode}
          alertsBridge={alertsBridge}
          onToggleNotifications={onToggleNotifications}
          onToggleSound={onToggleNotifSound}
          onToggleVib={onToggleNotifVib}
          onToggleAlarmMode={onToggleAlarmMode}
          onClose={() => setSheet(null)}
        />
      )}

      {/* Store Identity Sheet */}
      {sheet === 'store' && (
        <StoreIdentitySheet
          locale={locale}
          store={store}
          printerBridge={printerBridge}
          onClose={() => setSheet(null)}
          onSave={onUpdateStore}
        />
      )}

      {/* Sub-Queue Sheets */}
      {subQueueSheet?.kind === 'create' && (
        <CreateSubQueueSheet
          locale={locale}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onCreate={(input) => handleCreateSubQueue(subQueueSheet.queueId, input)}
        />
      )}

      {subQueueSheet?.kind === 'options' && (
        <SubQueueOptionsSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onQr={() => setSubQueueSheet({ kind: 'qr', subQueue: subQueueSheet.subQueue })}
          onRename={() =>
            setSubQueueSheet({
              kind: 'rename',
              queueId: subQueueSheet.queueId,
              subQueue: subQueueSheet.subQueue,
            })
          }
          onToggleOccupied={() =>
            void handleUpdateSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue.id, {
              availability:
                subQueueSheet.subQueue.availability === 'occupied' ? 'open' : 'occupied',
            })
          }
          onSettings={() =>
            setSubQueueSheet({
              kind: 'settings',
              queueId: subQueueSheet.queueId,
              subQueue: subQueueSheet.subQueue,
            })
          }
          onDelete={() =>
            void handleDeleteSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue)
          }
        />
      )}

      {subQueueSheet?.kind === 'qr' && (
        <SubQueueQrSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          onClose={() => setSubQueueSheet(null)}
        />
      )}

      {subQueueSheet?.kind === 'rename' && (
        <SubQueueRenameSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onSave={(name) =>
            handleUpdateSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue.id, { name })
          }
        />
      )}

      {subQueueSheet?.kind === 'settings' && (
        <SubQueueSettingsSheet
          locale={locale}
          subQueue={subQueueSheet.subQueue}
          busy={queueBusy}
          onClose={() => setSubQueueSheet(null)}
          onSave={(patch) =>
            handleUpdateSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue.id, patch)
          }
        />
      )}

      {lifecycleToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="lifecycle-toast">
          <div className="cozy-toast">
            <span className="toast-badge" aria-hidden="true">
              <QIcon name="sparkles" size={16} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{lifecycleToast}</span>
            </span>
          </div>
        </div>
      )}

      {printToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="print-toast">
          <div className="cozy-toast">
            <span className="toast-badge" aria-hidden="true">
              <QIcon name="printer" size={16} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{printToast}</span>
            </span>
          </div>
        </div>
      )}

      {undoToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="undo-toast">
          <div className="cozy-toast">
            <span className="toast-badge" aria-hidden="true">
              <QIcon name="trash" size={16} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{undoToast.message}</span>
            </span>
            <button
              type="button"
              className="toast-act aui-ripple"
              disabled={queueBusy}
              onClick={() => void handleUndoDeleteSubQueue()}
            >
              {t(locale, 'subq.undo')}
            </button>
            <button
              type="button"
              className="icon-btn flat"
              style={{ width: 28, height: 28, flex: '0 0 28px' }}
              aria-label={t(locale, 'common.close')}
              data-testid="undo-toast-dismiss"
              onClick={() => setUndoToast(null)}
            >
              <QIcon name="close" size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
