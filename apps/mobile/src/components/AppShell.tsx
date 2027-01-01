'use client';

import {
  getLocaleDirection,
  t,
  type ArchiveRepository,
  type CatalogRepository,
  type CatalogSnapshot,
  type GuestTicketStateResponse,
  type LedgerRepository,
  type LocaleCode,
  type MainQueue,
  type OrderItemInput,
  type PublicCatalogCategory,
  type PublicCatalogItem,
  type PublicQueueLookupResponse,
  type PublicStore,
  type QueueBanRecord,
  type QueueRepository,
  type CreateSubQueueInput,
  type QueueStateResponse,
  type Store,
  type StoreRepository,
  type StoreUpdateInput,
  type SubQueue,
  type SuggestedCostUpdate,
  type TeamDetailResponse,
  type TeamRepository,
  type TeamsListResponse,
  type ThemeMode,
  type ThemePalette,
  type Ticket,
  type UpdateSubQueueInput,
  type WalkInTicketInput,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { capacitorAlertsBridge, playTurnChime, type QalartAlertsBridge } from '@/lib/alerts';
import { DEFAULT_ALERT_SOUND_ID, type AlertSoundId } from '@/lib/alert-sounds';
import { capacitorAuthBridge, deleteOrSignOutUser } from '@/lib/auth';
import { getApiBaseUrl } from '@/lib/config';
import { D1Adapter, D1AdapterError } from '@/lib/d1-adapter';
import { isPermissionDenied, isTeamEviction, queueAccess } from '@/lib/team-access';
import {
  dispatchBackHandler,
} from '@/lib/motion';
import {
  buildKitchenTicketOptionsFromTicket,
  buildReceiptOptionsFromTicket,
  capacitorPrinterBridge,
  pickPrinter,
  type QalartPrinterBridge,
} from '@/lib/printer';
import type { QrScannerBridge } from '@/lib/qr-scanner';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import { mergeQueueCounts } from '@/lib/queue-counts';
import {
  clearCachedHub,
  clearScreenCache,
  readCachedActiveQueueId,
  readCachedCatalog,
  readCachedQueueState,
  readCachedQueues,
  readCachedTeamDetail,
  readCachedTeams,
  removeCachedTeamDetail,
  resolveScreenCacheOwnerKey,
  writeCachedActiveQueueId,
  writeCachedCatalog,
  writeCachedHubEntry,
  writeCachedQueueState,
  writeCachedQueues,
  writeCachedTeamDetail,
  writeCachedTeams,
  type ArchiveCacheEntry,
  type HubCacheEntry,
} from '@/lib/screen-cache';
import { createSseClient, type SseClientHandle } from '@/lib/sse-client';
import {
  getOrCreateOperatorDeviceId,
  loadGuestTicketSessions,
  loadPrinterConfig,
  saveGuestTicketSession,
} from '@/lib/storage';
import {
  capacitorTvBoardBridge,
  loadTvVoiceEnabled,
  pickNowServingTicket,
  registerLocalTvBoardStopHandler,
  saveTvVoiceEnabled,
  setActiveTvBoardHost,
  sortTvWaitingList,
  stopAnyActiveTvBoard,
  stopLocalTvBoardIfHosting,
  type QalartTvBoardBridge,
  type TvBoardStatePayload,
} from '@/lib/tv-board';
import { ArchiveView } from './ArchiveView';
import { CatalogView } from './CatalogView';
import { CounterSignView } from './CounterSignView';
import { GuestQueueView } from './GuestQueueView';
import { HubView, computeHubRangeForPeriod } from './HubView';
import { LegalModal, type LegalKind } from './LegalModal';
import type { LifecyclePromptKind } from '@/lib/lifecycle-prompts';
import { NotificationSettingsSheet } from './NotificationSettingsSheet';
import {
  ConfirmActionSheet,
  CreateQueueSheet,
  QueueOptionsSheet,
  QueueQrSheet,
  QueueSettingsSheet,
  QueueTvSheet,
} from './OperatorQueuesView';
import {
  DrawerEdgeTrigger,
  type StageExitReason,
  type SurfaceKey,
  OverlayRootContext,
  ScreenStage,
  leaveBehind,
} from '@/v3/motion';
import type { PlusMenuAction } from '@/v3/ui';
import { OperatorListHome } from '@/v3/screens/operator-list';
import {
  OperatorSearchPage,
  OperatorQueuesHome,
  OperatorStageHome,
  renderStageBanners,
  V3AddGuestPage,
  V3BlockedDevicesPage,
  V3ConfirmBanSheet,
  V3GuestAddedSheet,
  V3RatingSheet,
  V3TicketOptionsSheet,
} from '@/v3/screens/operator';
import {
  V3Drawer,
  V3GuestNav,
  V3OperatorNav,
  V3ToastHost,
  buildV3RootClass,
  type ActiveShellToast,
  type GuestNavId,
  type OperatorTabId,
} from '@/v3/screens/shell';
import { V3GuestHubView } from '@/v3/screens/guest/V3GuestHubView';
import { lookForDisplay, lookForTicket } from '@/v3/look';
import { turnLookForNative } from '@/v3/turn-look';
import { guestsInQueue } from '@/v3/screens/queues/labels';
import { getSpecialtyMeta } from '@/lib/specialty';
import { SettingsView } from './SettingsView';
import {
  SpotlightTour,
  SpotlightTourLauncher,
  type TourPart,
  type TourStepDef,
} from './SpotlightTour';
import { StoreIdentitySheet } from './StoreIdentitySheet';
import { TicketOrderTray } from './TicketOrderTray';
import { V3TabletLeftPane } from '@/v3/screens/order/V3TabletLeftPane';
import {
  CreateSubQueueSheet,
  SubQueueOptionsSheet,
  SubQueueQrSheet,
  SubQueueRenameSheet,
  SubQueueSettingsSheet,
} from './SubQueueSheets';
import { TeamDetailView } from './TeamDetailView';
import { TeamsView } from './TeamsView';
import { TurnAlertOverlay } from './TurnAlertOverlay';
import { TvBoardView, type TvBoardSessionInfo } from './TvBoardView';

interface AppShellProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  themeMode: ThemeMode;
  theme?: ThemePalette;
  queueListView?: boolean;
  initialStageIndex?: number;
  todayStatsOverride?: { servedCount: number; salesTotalMinor: number };
  initialHubPeriod?: 'day' | '7d' | '30d' | 'month';
  initialTvAnnouncement?: {
    ticketCode: string;
    calledByIdentity?: string | null;
    subQueueName?: string | null;
  } | null;
  initialSuggestedCost?: SuggestedCostUpdate | null;
  allowDemoOpenFile?: boolean;
  notificationsEnabled: boolean;
  notifSound?: boolean;
  notifVib?: boolean;
  alarmMode?: boolean;
  alertSound?: AlertSoundId;
  store: Store | null;
  storeStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  queueRepository: QueueRepository;
  catalogRepository: CatalogRepository;
  storeRepository?: StoreRepository;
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
  initialGuestPassOpen?: boolean;
  initialMobileOrderOpen?: boolean;
  initialOrderCategoryId?: string | null;
  pendingDeepLinkJoin?: {
    details: PublicQueueLookupResponse;
    inviteToken?: string;
  } | null;
  onConsumeDeepLinkJoin?: () => void;
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangePalette?: (theme: ThemePalette) => void;
  onToggleQueueListView?: (next: boolean) => void;
  onToggleNotifications: (enabled: boolean) => void;
  onToggleNotifSound?: (enabled: boolean) => void;
  onToggleNotifVib?: (enabled: boolean) => void;
  onToggleAlarmMode?: (enabled: boolean) => void;
  onChangeAlertSound?: (soundId: AlertSoundId) => void;
  onUpdateStore: (patch: StoreUpdateInput) => Promise<void>;
  onSwitchRole: (role: 'operator' | 'guest' | 'signed_out') => void;
  onDeleteAccount?: () => Promise<void>;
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

const FOOTER_JOIN_LABEL: Record<LocaleCode, string> = {
  en: 'Join',
  ar: 'انضمام',
  fr: 'Rejoindre',
  es: 'Unirse',
  de: 'Beitreten',
  tr: 'Katıl',
};

const BACK_TO_STORE_LABEL: Record<LocaleCode, string> = {
  en: 'Back to My Store',
  ar: 'العودة إلى متجري',
  fr: 'Retour à ma boutique',
  es: 'Volver a mi tienda',
  de: 'Zurück zu meinem Geschäft',
  tr: 'Mağazama dön',
};

type ActiveTab = 'home' | 'join' | 'store' | 'account';
type OperatorSubScreen =
  | 'blocked_devices'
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

type BanToastState = {
  message: string;
  queueId: string;
  guestDeviceId: string;
} | null;

export function AppShell({
  role,
  locale,
  themeMode,
  theme = 'clay',
  queueListView = false,
  initialStageIndex,
  todayStatsOverride,
  initialHubPeriod,
  initialTvAnnouncement = null,
  initialSuggestedCost = null,
  allowDemoOpenFile = false,
  notificationsEnabled,
  notifSound = true,
  notifVib = true,
  alarmMode = false,
  alertSound = DEFAULT_ALERT_SOUND_ID,
  store,
  storeStatus,
  queueRepository,
  catalogRepository,
  storeRepository,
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
  initialGuestPassOpen = false,
  initialMobileOrderOpen = false,
  initialOrderCategoryId = null,
  pendingDeepLinkJoin = null,
  onConsumeDeepLinkJoin,
  onChangeLocale,
  onChangeTheme,
  onChangePalette = () => undefined,
  onToggleQueueListView,
  onToggleNotifications,
  onToggleNotifSound = () => undefined,
  onToggleNotifVib = () => undefined,
  onToggleAlarmMode = () => undefined,
  onChangeAlertSound = () => undefined,
  onUpdateStore,
  onSwitchRole,
  onDeleteAccount,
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
  const guestHubRef = useRef<HTMLDivElement | null>(null);
  const [guestView, setGuestView] = useState<'home' | 'menu' | 'pass'>(
    guestTicketSeed || initialGuestPassOpen ? 'pass' : 'home',
  );
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [catalogEditorOpen, setCatalogEditorOpen] = useState(false);
  const [hubOverlayOpen, setHubOverlayOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [homeSearchOpen, setHomeSearchOpen] = useState(false);
  const openHomeSearch = () => {
    setNavDirection('forward');
    setHomeSearchOpen(true);
  };
  const closeHomeSearch = () => {
    setNavDirection('back');
    setHomeSearchOpen(false);
    setSearchQuery('');
  };
  const [isTabletSplit, setIsTabletSplit] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1100px)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 1100px)');
    const sync = () => setIsTabletSplit(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  const [subFilterId, setSubFilterId] = useState<string>('all');
  /** Home is the page of all queues, or one queue. Null: nobody chose yet, a lone queue opens by itself. */
  const [queueOpen, setQueueOpen] = useState<boolean | null>(null);
  const [ticketOptionsTicket, setTicketOptionsTicket] = useState<Ticket | null>(null);
  const [homeExitHint, setHomeExitHint] = useState<{
    key: string | number;
    reason: StageExitReason;
  } | null>(null);
  const [stageSurfaceColor, setStageSurfaceColor] = useState<SurfaceKey>('a');
  const [stageCutoutSrc, setStageCutoutSrc] = useState<string | null>(null);
  const [stageCutoutFramed, setStageCutoutFramed] = useState(false);
  const [visitedTabs, setVisitedTabs] = useState<Record<ActiveTab, boolean>>(() => ({
    home: tab === 'home',
    join: tab === 'join',
    store: tab === 'store',
    account: tab === 'account',
  }));
  useEffect(() => {
    setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  }, [tab]);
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
  const fabPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fabLongPressedRef = useRef(false);
  const cacheOwnerKey = resolveScreenCacheOwnerKey(
    role,
    currentUserUid ?? store?.ownerUid ?? null,
  );
  const cacheOwnerKeyRef = useRef<string | null>(cacheOwnerKey);
  cacheOwnerKeyRef.current = cacheOwnerKey;
  const initialOpCacheKey = role === 'operator' ? cacheOwnerKey : null;
  const initialCachedQueues = initialOpCacheKey ? readCachedQueues(initialOpCacheKey) : null;
  const initialCachedActiveQueueId = initialOpCacheKey
    ? readCachedActiveQueueId(initialOpCacheKey)
    : null;
  const initialResolvedQueueId =
    initialCachedActiveQueueId &&
    initialCachedQueues?.some((q) => q.id === initialCachedActiveQueueId)
      ? initialCachedActiveQueueId
      : (initialCachedQueues?.[0]?.id ?? null);
  const initialCachedQueueState =
    initialOpCacheKey && initialResolvedQueueId
      ? readCachedQueueState(initialOpCacheKey, initialResolvedQueueId)
      : null;
  const initialCachedCatalog = initialOpCacheKey
    ? readCachedCatalog(initialOpCacheKey)
    : null;
  const initialCachedTeams = initialOpCacheKey
    ? readCachedTeams(initialOpCacheKey)
    : null;

  const [operatorCatalogLoaded, setOperatorCatalogLoaded] = useState<boolean>(() =>
    Boolean(initialCachedCatalog),
  );
  const [teamsLoaded, setTeamsLoaded] = useState<boolean>(() =>
    Boolean(initialTeamDetail || initialCachedTeams),
  );
  const hubCacheRef = useRef<Map<string, HubCacheEntry>>(new Map());
  const archiveCacheRef = useRef<Map<string, ArchiveCacheEntry>>(new Map());
  const queueStateCacheRef = useRef<
    Map<string, { state: QueueStateResponse; fetchedAt: number }>
  >(
    new Map(
      initialCachedQueueState
        ? [[initialCachedQueueState.queue.id, { state: initialCachedQueueState, fetchedAt: 0 }]]
        : [],
    ),
  );
  const teamDetailCacheRef = useRef<Map<string, TeamDetailResponse>>(
    new Map(initialTeamDetail ? [[initialTeamDetail.team.id, initialTeamDetail]] : []),
  );
  const teamsLastFetchedAtRef = useRef<number>(0);
  const teamsAutoFetchRef = useRef(false);
  const [cachedGuestTicketStates, setCachedGuestTicketStates] =
    useState<GuestTicketStateResponse[]>(() => (guestTicketSeed ? [guestTicketSeed] : []));
  const [globalTurnAlertState, setGlobalTurnAlertState] =
    useState<GuestTicketStateResponse | null>(null);
  const [globalTurnEnRouteBusy, setGlobalTurnEnRouteBusy] = useState(false);
  const globalSeenCallsRef = useRef<Set<string>>(new Set());
  const cachedGuestTicketStatesRef = useRef<GuestTicketStateResponse[]>(cachedGuestTicketStates);
  cachedGuestTicketStatesRef.current = cachedGuestTicketStates;
  const tabRef = useRef<ActiveTab>(tab);
  tabRef.current = tab;

  // Hydrate saved guest passes once on Operator boot so background tracking & turn alarms work on ALL tabs.
  useEffect(() => {
    if (role !== 'operator' || typeof queueRepository.getGuestTicketState !== 'function') return;
    let cancelled = false;
    void loadGuestTicketSessions().then(async (sessions) => {
      if (cancelled || sessions.length === 0) return;
      const settled = await Promise.allSettled(
        sessions.map((s) => queueRepository.getGuestTicketState(s.ticketId, s.ticketToken)),
      );
      if (cancelled) return;
      const loaded: GuestTicketStateResponse[] = [];
      for (const res of settled) {
        if (res.status === 'fulfilled' && res.value?.ticket && res.value.ticket.status !== 'cancelled') {
          loaded.push(res.value);
          void saveGuestTicketSession({
            ticketId: res.value.ticket.id,
            ticketToken: res.value.ticketToken,
          });
        }
      }
      if (loaded.length > 0) {
        setCachedGuestTicketStates((prev) => {
          const map = new Map<string, GuestTicketStateResponse>();
          for (const st of loaded) map.set(st.ticket.id, st);
          for (const st of prev) if (!map.has(st.ticket.id)) map.set(st.ticket.id, st);
          return Array.from(map.values());
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [queueRepository, role]);

  // Keep native multi-queue live tracking active & listen for turn calls even when Operator is on Home/Store/Reports.
  useEffect(() => {
    if (role !== 'operator' || tab === 'join') return;
    const activeList = cachedGuestTicketStates
      .filter(
        (s) =>
          (s.ticket.status === 'waiting' ||
            s.ticket.status === 'called' ||
            s.ticket.status === 'en_route') &&
          s.queue.status !== 'closed' &&
          Boolean(s.ticketToken),
      )
      .slice(0, 10);

    if (typeof alertsBridge.syncTrackedTickets === 'function') {
      void alertsBridge.syncTrackedTickets(
        activeList.map((s) => ({
          ticketId: s.ticket.id,
          ticketToken: s.ticketToken,
          ticketCode: s.ticket.code,
          queueName: s.queue.name,
          aheadCount: s.aheadCount ?? 0,
          status: s.ticket.status,
          alarmMode,
          look: turnLookForNative(s, locale),
        })),
      );
    }

    if (activeList.length === 0) return;

    const unsubscribe = alertsBridge.onTicketStreamEvent((ev) => {
      if (tabRef.current === 'join' || !ev.ticketId) return;
      const known = cachedGuestTicketStatesRef.current.find((s) => s.ticket.id === ev.ticketId);
      if (!known || typeof queueRepository.getGuestTicketState !== 'function') return;
      void queueRepository
        .getGuestTicketState(known.ticket.id, known.ticketToken)
        .then((refreshed) => {
          setCachedGuestTicketStates((prev) =>
            prev.map((s) => (s.ticket.id === refreshed.ticket.id ? refreshed : s)),
          );
          void saveGuestTicketSession({
            ticketId: refreshed.ticket.id,
            ticketToken: refreshed.ticketToken,
          });
          if (refreshed.ticket.status === 'called') {
            const key = `${refreshed.ticket.id}|${refreshed.ticket.eventSeq}`;
            if (!globalSeenCallsRef.current.has(key)) {
              globalSeenCallsRef.current.add(key);
              setGlobalTurnAlertState(refreshed);
              if (notificationsEnabled) {
                playTurnChime(alertsBridge, alarmMode, {
                  sound: notifSound,
                  vibration: notifVib,
                  soundId: alertSound,
                });
              }
            }
          }
        })
        .catch(() => undefined);
    });
    return () => {
      unsubscribe();
    };
  }, [
    alarmMode,
    alertSound,
    alertsBridge,
    cachedGuestTicketStates,
    locale,
    notifSound,
    notifVib,
    notificationsEnabled,
    queueRepository,
    role,
    tab,
  ]);

  useEffect(() => {
    if (guestTicketSeed) {
      setCachedGuestTicketStates((prev) => {
        const idx = prev.findIndex((s) => s.ticket.id === guestTicketSeed.ticket.id);
        if (idx === -1) return [guestTicketSeed, ...prev];
        const copy = prev.slice();
        copy[idx] = guestTicketSeed;
        return copy;
      });
      if (role === 'operator') {
        setSubScreen(null);
        setTab('join');
      }
    }
  }, [guestTicketSeed, role]);

  useEffect(() => {
    return () => {
      if (lifecycleToastTimerRef.current !== null) {
        clearTimeout(lifecycleToastTimerRef.current);
        lifecycleToastTimerRef.current = null;
      }
      if (fabPressTimerRef.current !== null) {
        clearTimeout(fabPressTimerRef.current);
        fabPressTimerRef.current = null;
      }
    };
  }, []);

  const clearFabPressTimer = useCallback(() => {
    if (fabPressTimerRef.current !== null) {
      clearTimeout(fabPressTimerRef.current);
      fabPressTimerRef.current = null;
    }
  }, []);
  const [legalKind, setLegalKind] = useState<LegalKind | null>(null);
  const [arcOpen, setArcOpen] = useState(false);
  const [sheet, setSheet] = useState<ActiveSheet>(null);
  const [queueSheet, setQueueSheet] = useState<QueueSheetState>(null);
  const [addGuestOpen, setAddGuestOpen] = useState(false);
  // A Team member adds guests from the Team owner's menu, never from their own shop's.
  const [teamMenu, setTeamMenu] = useState<{
    queueId: string;
    store: PublicStore | null;
    categories: PublicCatalogCategory[];
    items: PublicCatalogItem[];
  } | null>(null);
  const [addedTicket, setAddedTicket] = useState<Ticket | null>(null);
  const [addGuestPrinterReady, setAddGuestPrinterReady] = useState(false);
  const [tourLauncherOpen, setTourLauncherOpen] = useState(false);
  const [activeTourPart, setActiveTourPart] = useState<TourPart | null>(null);
  const [subQueueSheet, setSubQueueSheet] = useState<SubQueueSheetState>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState>(null);
  const [banToast, setBanToast] = useState<BanToastState>(null);
  const [banNoticeToast, setBanNoticeToast] = useState<string | null>(null);
  const [removeNoticeToast, setRemoveNoticeToast] = useState<string | null>(null);
  const [blockedQueue, setBlockedQueue] = useState<{
    queue: MainQueue;
    subQueues: SubQueue[];
    initialSubQueueId?: string | null;
    returnTo?: OperatorSubScreen;
  } | null>(null);
  const [blockedBans, setBlockedBans] = useState<QueueBanRecord[]>([]);
  const [optionsBannedCount, setOptionsBannedCount] = useState<number | undefined>(undefined);
  const [blockedTruncated, setBlockedTruncated] = useState(false);
  const [blockedLoading, setBlockedLoading] = useState(false);
  const [blockedError, setBlockedError] = useState<string | null>(null);
  const [unbanningDeviceId, setUnbanningDeviceId] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingDeepLinkJoin) return;
    setSubScreen(null);
    if (role === 'operator') {
      setTab('join');
    }
    setDrawerOpen(false);
    setSheet(null);
    setQueueSheet(null);
    setSubQueueSheet(null);
    setArcOpen(false);
    setLegalKind(null);
  }, [pendingDeepLinkJoin, role]);
  const [searchQuery, setSearchQuery] = useState('');
  const [guestJoinSeq, setGuestJoinSeq] = useState(0);
  const [guestPassSeq, setGuestPassSeq] = useState(initialGuestPassOpen ? 1 : 0);
  const [guestScanSeq, setGuestScanSeq] = useState(0);
  const [catalogAddItemSeq, setCatalogAddItemSeq] = useState(0);
  const [catalogAddCategorySeq, setCatalogAddCategorySeq] = useState(0);
  const [catalogImportCsvSeq, setCatalogImportCsvSeq] = useState(0);
  const [hubAddCostSeq, setHubAddCostSeq] = useState(0);
  const [hubExportSeq, setHubExportSeq] = useState(0);

  const handleGuestViewChange = useCallback((next: 'home' | 'menu' | 'pass') => {
    setGuestView(next);
  }, []);

  const handleCsvImportOpenChange = useCallback((open: boolean) => {
    setCsvImportOpen(open);
  }, []);

  const handleCatalogEditorOpenChange = useCallback((open: boolean) => {
    setCatalogEditorOpen(open);
  }, []);

  const handleHubOverlayOpenChange = useCallback((open: boolean) => {
    setHubOverlayOpen(open);
  }, []);

  const handleConsumeGuestJoin = useCallback(() => {
    setGuestJoinSeq(0);
  }, []);

  const handleConsumeGuestPass = useCallback(() => {
    setGuestPassSeq(0);
  }, []);

  const handleConsumeGuestScan = useCallback(() => {
    setGuestScanSeq(0);
  }, []);

  const handleConsumeCatalogAddItem = useCallback(() => {
    setCatalogAddItemSeq(0);
  }, []);

  const handleConsumeCatalogAddCategory = useCallback(() => {
    setCatalogAddCategorySeq(0);
  }, []);

  const handleConsumeCatalogImportCsv = useCallback(() => {
    setCatalogImportCsvSeq(0);
  }, []);

  const handleConsumeHubAddCost = useCallback(() => {
    setHubAddCostSeq(0);
  }, []);

  const handleConsumeHubExport = useCallback(() => {
    setHubExportSeq(0);
  }, []);

  // Teams & Caller Identity state (Ticket #24)
  const [teamsData, setTeamsData] = useState<TeamsListResponse>(() => {
    if (initialTeamDetail) {
      return {
        teams: [initialTeamDetail.team],
        invitations: [],
        ownedCount: initialTeamDetail.team.role === 'owner' ? 1 : 0,
        maxOwned: 2,
      };
    }
    return (
      initialCachedTeams ?? {
        teams: [],
        invitations: [],
        ownedCount: 0,
        maxOwned: 2,
      }
    );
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
  const [queues, setQueues] = useState<MainQueue[]>(() => initialCachedQueues ?? []);
  const [activeQueueId, setActiveQueueId] = useState<string | null>(
    () => initialResolvedQueueId,
  );
  const [queueState, setQueueState] = useState<QueueStateResponse | null>(
    () => initialCachedQueueState,
  );
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [operatorCatalog, setOperatorCatalog] = useState<CatalogSnapshot>(
    () => initialCachedCatalog ?? { categories: [], items: [] },
  );

  const handleCatalogChange = useCallback((snap: CatalogSnapshot) => {
    setOperatorCatalog(snap);
    setOperatorCatalogLoaded(true);
    writeCachedCatalog(cacheOwnerKeyRef.current, snap);
  }, []);

  const handleSignOut = useCallback(() => {
    clearScreenCache(cacheOwnerKeyRef.current ?? undefined);
    hubCacheRef.current.clear();
    archiveCacheRef.current.clear();
    queueStateCacheRef.current.clear();
    teamDetailCacheRef.current.clear();
    onSwitchRole('signed_out');
  }, [onSwitchRole]);

  const handleDeleteAccount = useCallback(async () => {
    if (onDeleteAccount) {
      await onDeleteAccount();
      return;
    }
    if (storeRepository?.deleteAccount) {
      await storeRepository.deleteAccount();
    } else {
      const adapter = new D1Adapter({
        getIdToken: (forceRefresh) => capacitorAuthBridge.getIdToken(Boolean(forceRefresh)),
      });
      await adapter.deleteAccount();
    }
    stopAnyActiveTvBoard();
    clearScreenCache();
    hubCacheRef.current.clear();
    archiveCacheRef.current.clear();
    queueStateCacheRef.current.clear();
    teamDetailCacheRef.current.clear();
    teamsLastFetchedAtRef.current = 0;
    setOperatorCatalogLoaded(false);
    setTeamsLoaded(false);
    setQueues([]);
    setActiveQueueId(null);
    setQueueState(null);
    setOperatorCatalog({ categories: [], items: [] });
    setTeamsData({ teams: [], invitations: [], ownedCount: 0, maxOwned: 2 });
    setTeamDetail(null);
    setActiveTeamId(null);
    await deleteOrSignOutUser();
    onSwitchRole('signed_out');
  }, [onDeleteAccount, onSwitchRole, storeRepository]);

  // Isolate cache across account changes.
  const prevAuthUidRef = useRef<string | null>(currentUserUid ?? store?.ownerUid ?? null);
  useEffect(() => {
    const nextUid = currentUserUid ?? store?.ownerUid ?? null;
    const prevUid = prevAuthUidRef.current;
    if (prevUid && prevUid !== nextUid) {
      clearScreenCache(prevUid);
      hubCacheRef.current.clear();
      archiveCacheRef.current.clear();
      queueStateCacheRef.current.clear();
      teamDetailCacheRef.current.clear();
      teamsLastFetchedAtRef.current = 0;
      setOperatorCatalogLoaded(false);
      setTeamsLoaded(false);
      setQueues([]);
      setActiveQueueId(null);
      setQueueState(null);
      setOperatorCatalog({ categories: [], items: [] });
      setTeamsData({ teams: [], invitations: [], ownedCount: 0, maxOwned: 2 });
      setTeamDetail(null);
      setActiveTeamId(null);
    }
    prevAuthUidRef.current = nextUid;
  }, [currentUserUid, store?.ownerUid]);

  // Keep in-memory & persistent teamDetail cache updated on mutations.
  useEffect(() => {
    if (!teamDetail) return;
    teamDetailCacheRef.current.set(teamDetail.team.id, teamDetail);
    writeCachedTeamDetail(cacheOwnerKeyRef.current, teamDetail.team.id, teamDetail);
  }, [teamDetail]);

  // Re-hydrate screen cache if owner UID resolves asynchronously after mount.
  useEffect(() => {
    if (role !== 'operator' || !cacheOwnerKey) return;
    const cachedQueues = readCachedQueues(cacheOwnerKey);
    const cachedActiveId = readCachedActiveQueueId(cacheOwnerKey);
    const resolvedQid =
      cachedActiveId && cachedQueues?.some((q) => q.id === cachedActiveId)
        ? cachedActiveId
        : (cachedQueues?.[0]?.id ?? null);
    if (cachedQueues && cachedQueues.length > 0) {
      setQueues((prev) => (prev.length > 0 ? prev : cachedQueues));
    }
    if (resolvedQid) {
      setActiveQueueId((prev) => prev ?? resolvedQid);
      const cachedState = readCachedQueueState(cacheOwnerKey, resolvedQid);
      if (cachedState) {
        queueStateCacheRef.current.set(resolvedQid, {
          state: cachedState,
          fetchedAt: queueStateCacheRef.current.get(resolvedQid)?.fetchedAt ?? 0,
        });
        setQueueState((prev) => prev ?? cachedState);
      }
    }
    const cachedCat = readCachedCatalog(cacheOwnerKey);
    if (cachedCat) {
      setOperatorCatalog((prev) =>
        prev.items.length > 0 || prev.categories.length > 0 ? prev : cachedCat,
      );
      setOperatorCatalogLoaded(true);
    }
    const cachedTms = readCachedTeams(cacheOwnerKey);
    if (cachedTms) {
      setTeamsData((prev) =>
        prev.teams.length > 0 || prev.invitations.length > 0 ? prev : cachedTms,
      );
      setTeamsLoaded(true);
    }
  }, [cacheOwnerKey, role]);
  const [selectedOrderTicketId, setSelectedOrderTicketId] = useState<string | null>(null);
  const [mobileOrderOpen, setMobileOrderOpen] = useState(initialMobileOrderOpen);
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
  const [tvVoiceEnabled, setTvVoiceEnabled] = useState<boolean>(() => loadTvVoiceEnabled());
  const [lastTvAnnouncement, setLastTvAnnouncement] = useState<{
    ticketCode: string;
    calledByIdentity?: string | null;
    subQueueName?: string | null;
  } | null>(initialTvAnnouncement);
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
      teamDetailCacheRef.current.delete(teamId);
      removeCachedTeamDetail(cacheOwnerKeyRef.current, teamId);

      setTeamsData((prev) => {
        const nextTeams = prev.teams.filter((tm) => tm.id !== teamId);
        const nextData = {
          ...prev,
          teams: nextTeams,
          ownedCount: nextTeams.filter((tm) => tm.role === 'owner').length,
        };
        writeCachedTeams(cacheOwnerKeyRef.current, nextData);
        return nextData;
      });
      setQueues((prev) => {
        const next = prev.filter((q) => q.teamId !== teamId);
        writeCachedQueues(cacheOwnerKeyRef.current, next);
        return next;
      });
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

  const activeQueueAccess = queueAccess(activeQueue, teamsData.teams, teamDetail?.team);
  const queueSheetAccess = queueSheet
    ? queueAccess(queueSheet.queue, teamsData.teams, teamDetail?.team)
    : activeQueueAccess;
  const subQueueSheetQueueId = subQueueSheet && 'queueId' in subQueueSheet ? subQueueSheet.queueId : null;
  const subQueueSheetAccess = subQueueSheetQueueId
    ? queueAccess(
        queues.find((q) => q.id === subQueueSheetQueueId) ??
          (teamDetail?.activeQueue?.id === subQueueSheetQueueId ? teamDetail.activeQueue : null),
        teamsData.teams,
        teamDetail?.team,
      )
    : activeQueueAccess;

  // Read through a ref: opening a team must not reconnect the live stream of the queue.
  const teamDetailIdRef = useRef<string | null>(null);
  teamDetailIdRef.current = teamDetail?.team.id ?? null;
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
        if (isTeamEviction(err)) {
          const teamId =
            queuesRef.current.find((q) => q.id === queueId)?.teamId ??
            teamDetailIdRef.current;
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
    [cancelScheduledRefresh, queueRepository],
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
        if (isTeamEviction(err)) {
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

  useEffect(() => {
    if (queueState) {
      queueStateCacheRef.current.set(queueState.queue.id, {
        state: queueState,
        fetchedAt: Date.now(),
      });
      writeCachedQueueState(cacheOwnerKeyRef.current, queueState.queue.id, queueState);
    }
  }, [queueState]);

  const loadTeams = useCallback(async (force = false) => {
    if (!teamRepository) return;
    if (!force && teamsLastFetchedAtRef.current > 0 && Date.now() - teamsLastFetchedAtRef.current < 60_000) {
      return;
    }
    if (teamsLastFetchedAtRef.current === 0 && !teamsLoaded) {
      setTeamsBusy(true);
    }
    setTeamsError(null);
    try {
      const data = await teamRepository.listTeams();
      teamsLastFetchedAtRef.current = Date.now();
      setTeamsData(data);
      setTeamsLoaded(true);
      writeCachedTeams(cacheOwnerKeyRef.current, data);
    } catch {
      setTeamsError(t(locale, 'teams.errorGeneric'));
    } finally {
      setTeamsBusy(false);
    }
  }, [locale, teamRepository, teamsLoaded]);

  // One place for action failures: a permission refusal gets its own words and a fresh
  // teams list, so the controls correct themselves instead of offering the action again.
  const queueActionError = useCallback(
    (err: unknown) => {
      if (isPermissionDenied(err)) {
        void loadTeams(true);
        return t(locale, 'teams.noPermission');
      }
      return t(locale, 'queue.errorGeneric');
    },
    [loadTeams, locale],
  );

  // The cached teams can be old: a team queue needs its permissions before the first
  // control is offered. Silent here — the home screen shows no teams spinner or error.
  useEffect(() => {
    if (teamsAutoFetchRef.current) return;
    if (!activeQueue?.teamId) return;
    if (teamsLastFetchedAtRef.current !== 0) return;
    teamsAutoFetchRef.current = true;
    void loadTeams();
  }, [activeQueue?.teamId, loadTeams]);

  const openTeamDetail = useCallback(
    async (teamId: string) => {
      if (!teamRepository) return;
      const cached =
        teamDetailCacheRef.current.get(teamId) ??
        readCachedTeamDetail(cacheOwnerKeyRef.current, teamId) ??
        null;
      setTeamDetail(cached);
      setTeamsBusy(!cached);
      setTeamsError(null);
      setTeamsNotice(null);
      setActiveTeamId(teamId);
      setSubScreen('team_detail');
      try {
        const detail = await teamRepository.getTeamDetail(teamId);
        teamDetailCacheRef.current.set(teamId, detail);
        writeCachedTeamDetail(cacheOwnerKeyRef.current, teamId, detail);
        setTeamDetail(detail);
        if (detail.activeQueue) {
          setQueues((prev) => {
            const next = prev.some((q) => q.id === detail.activeQueue!.id)
              ? prev.map((q) => (q.id === detail.activeQueue!.id ? detail.activeQueue! : q))
              : [detail.activeQueue!, ...prev];
            writeCachedQueues(cacheOwnerKeyRef.current, next);
            return next;
          });
        }
      } catch (err) {
        if (isTeamEviction(err)) {
          evictTeamRef.current(teamId, true);
          return;
        }
        if (!cached) {
          setTeamsError(t(locale, 'teams.errorGeneric'));
        }
      } finally {
        setTeamsBusy(false);
      }
    },
    [locale, teamRepository],
  );

  const loadOperatorQueues = useCallback(async () => {
    try {
      const list = await queueRepository.listQueues();
      setQueueError(null);
      setQueues(list);
      writeCachedQueues(cacheOwnerKeyRef.current, list);
      const currActiveId = activeQueueIdRef.current;
      const targetId =
        currActiveId && list.some((q) => q.id === currActiveId)
          ? currActiveId
          : list[0]?.id ?? null;
      setActiveQueueId(targetId);
      writeCachedActiveQueueId(cacheOwnerKeyRef.current, targetId);
      if (targetId) {
        const st = await queueRepository.getQueueState(targetId);
        sseRef.current?.updateLastSeenVersion(st.queue.version);
        setQueueState(st);
        writeCachedQueueState(cacheOwnerKeyRef.current, targetId, st);
      } else {
        setQueueState(null);
      }
    } catch {
      setQueueError(t(locale, 'queue.errorGeneric'));
    }
  }, [locale, queueRepository]);

  useEffect(() => {
    if (role !== 'operator') {
      setOperatorCatalogLoaded(false);
      setTeamsLoaded(false);
      hubCacheRef.current.clear();
      archiveCacheRef.current.clear();
      queueStateCacheRef.current.clear();
      teamDetailCacheRef.current.clear();
      teamsLastFetchedAtRef.current = 0;
      teamsAutoFetchRef.current = false;
      return;
    }
    let cancelled = false;
    void loadOperatorQueues().finally(() => {
      if (cancelled) return;
      // Silently pre-warm Store, Teams, and Reports (month default) in the background
      // so tab/drawer switches feel instant on frame 1.
      void catalogRepository
        .getCatalog()
        .then((snap) => {
          if (cancelled) return;
          setOperatorCatalog(snap);
          setOperatorCatalogLoaded(true);
          writeCachedCatalog(cacheOwnerKeyRef.current, snap);
        })
        .catch(() => undefined);

      if (teamRepository && typeof teamRepository.listTeams === 'function') {
        void teamRepository
          .listTeams()
          .then((data) => {
            if (cancelled || !data) return;
            teamsLastFetchedAtRef.current = Date.now();
            setTeamsData(data);
            setTeamsLoaded(true);
            writeCachedTeams(cacheOwnerKeyRef.current, data);
          })
          .catch(() => undefined);
      }

      if (
        ledgerRepository &&
        typeof ledgerRepository.getHubSummary === 'function' &&
        typeof ledgerRepository.listBurdens === 'function'
      ) {
        const range = computeHubRangeForPeriod('month', '', '');
        if (range) {
          const rawOffset = new Date().getTimezoneOffset();
          const tzOffsetMinutes = rawOffset === 0 ? 0 : -rawOffset;
          void Promise.all([
            ledgerRepository.getHubSummary(range.fromMs, range.toMs, tzOffsetMinutes),
            ledgerRepository.listBurdens(range.fromMs, range.toMs).catch(() => ({
              burdens: [],
              customCategories: [],
              presets: [],
              pendingReminders: [],
              currentMonth: new Date().toISOString().slice(0, 7),
            })),
          ])
            .then(([sumRes, brdRes]) => {
              if (cancelled || !sumRes) return;
              const entry: HubCacheEntry = {
                summary: sumRes,
                burdensData: brdRes,
                fetchedAt: Date.now(),
              };
              hubCacheRef.current.set(`${range.fromMs}:${range.toMs}`, entry);
              hubCacheRef.current.set('period:month', entry);
              writeCachedHubEntry(cacheOwnerKeyRef.current, 'month', entry);
            })
            .catch(() => undefined);
        }
      }
    });
    return () => {
      cancelled = true;
    };
    // Load once when entering Operator role (no polling).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // Real-time User/Team SSE stream (zero polling; instant invite/cancel/accept/kick updates).
  const userSseRef = useRef<SseClientHandle | null>(null);
  const subScreenRef = useRef<OperatorSubScreen>(subScreen);
  subScreenRef.current = subScreen;
  const activeTeamIdRef = useRef<string | null>(activeTeamId);
  activeTeamIdRef.current = activeTeamId;

  useEffect(() => {
    if (role !== 'operator' || typeof teamRepository?.mintUserStreamToken !== 'function') {
      userSseRef.current?.close();
      userSseRef.current = null;
      return;
    }
    let cancelled = false;
    if (
      role === 'operator' &&
      currentUserUid &&
      teamRepository &&
      typeof teamRepository.listTeams === 'function'
    ) {
      void teamRepository
        .listTeams()
        .then((data) => {
          if (cancelled || !data) return;
          teamsLastFetchedAtRef.current = Date.now();
          setTeamsData(data);
          setTeamsLoaded(true);
          writeCachedTeams(cacheOwnerKeyRef.current, data);
        })
        .catch(() => undefined);
    }

    const baseUrl = getApiBaseUrl();
    // The demo has no account on the server to listen to.
    if (!baseUrl || process.env.NEXT_PUBLIC_QALART_DEMO === '1') {
      return () => {
        cancelled = true;
      };
    }

    const handle = createSseClient({
      url: `${baseUrl}/v2/stream/user`,
      skipInitialSync: true,
      getToken: async () => {
        try {
          const res = await teamRepository.mintUserStreamToken!();
          return res.streamToken;
        } catch {
          return null;
        }
      },
      onEvent: (event) => {
        if (event.type === 'team_kicked' && event.teamId) {
          if (event.targetUid && currentUserUid && event.targetUid === currentUserUid) {
            evictTeamRef.current(event.teamId, true);
            return;
          }
        }
        if (
          event.type === 'team_invited' ||
          event.type === 'team_invitation_cancelled' ||
          event.type === 'team_invitation_responded' ||
          event.type === 'team_updated' ||
          event.type === 'team_member_updated' ||
          event.type === 'team_member_left' ||
          event.type === 'team_kicked'
        ) {
          setTeamsError(null);
          void loadTeams(true);
          if (
            subScreenRef.current === 'team_detail' &&
            activeTeamIdRef.current &&
            (!event.teamId || event.teamId === activeTeamIdRef.current)
          ) {
            void teamRepository
              .getTeamDetail(activeTeamIdRef.current)
              .then((detail) => setTeamDetail(detail))
              .catch(() => undefined);
          }
        }
      },
      onSyncRequired: () => {
        void loadTeams(true);
      },
    });
    userSseRef.current = handle;

    return () => {
      cancelled = true;
      handle.close();
      if (userSseRef.current === handle) {
        userSseRef.current = null;
      }
    };
  }, [currentUserUid, loadTeams, role, teamRepository]);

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

  // Only the open queue has a live stream. The waiting counts of the others are
  // read again when their list comes on screen, when the app returns, and with
  // the events of the open queue (at most every 20 seconds, no timer).
  const queueCountsAtRef = useRef(0);
  const refreshQueueCounts = useCallback(async () => {
    const before = queuesRef.current;
    if (before.length < 2 || Date.now() - queueCountsAtRef.current < 5000) return;
    queueCountsAtRef.current = Date.now();
    try {
      const list = await queueRepository.listQueues();
      setQueues((prev) => mergeQueueCounts(before, prev, list, activeQueueIdRef.current));
    } catch {
      // The last known counts stay on screen.
    }
  }, [queueRepository]);
  const queueListVisible =
    role === 'operator' && subScreen === null && tab === 'home';
  useEffect(() => {
    if (!queueListVisible) return;
    void refreshQueueCounts();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshQueueCounts();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [queueListVisible, refreshQueueCounts]);
  const liveQueueVersion = queueState?.queue.version;
  useEffect(() => {
    if (!queueListVisible || Date.now() - queueCountsAtRef.current < 20000) return;
    void refreshQueueCounts();
  }, [liveQueueVersion, queueListVisible, refreshQueueCounts]);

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
      setQueues((prev) => {
        const next = [created, ...prev];
        writeCachedQueues(cacheOwnerKeyRef.current, next);
        return next;
      });
      setActiveQueueId(created.id);
      writeCachedActiveQueueId(cacheOwnerKeyRef.current, created.id);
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
      setSubFilterId('all');
      setQueueOpen(true);
    } catch (err) {
      if (targetTeamId && isTeamEviction(err)) {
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
      writeCachedQueues(cacheOwnerKeyRef.current, next);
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
        setQueueOpen(null);
        setSubFilterId('all');
        const fallback = next[0]?.id ?? null;
        setActiveQueueId(fallback);
        writeCachedActiveQueueId(cacheOwnerKeyRef.current, fallback);
        if (fallback) {
          void refreshQueueState(fallback);
        } else {
          setQueueState(null);
        }
      }
      return;
    }
    setQueues((prev) => {
      const next = prev.map((q) => (q.id === updated.id ? updated : q));
      writeCachedQueues(cacheOwnerKeyRef.current, next);
      return next;
    });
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
    } catch (err) {
      setQueueError(queueActionError(err));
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
    } catch (err) {
      setQueueError(queueActionError(err));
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
    } catch (err) {
      setQueueError(queueActionError(err));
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
    } catch (err) {
      setQueueError(queueActionError(err));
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
    } catch (err) {
      setQueueError(queueActionError(err));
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
    } catch (err) {
      setQueueError(queueActionError(err));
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

  useEffect(() => {
    if (!banToast) return;
    const timer = setTimeout(() => {
      setBanToast(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [banToast]);

  useEffect(() => {
    if (!banNoticeToast) return;
    const timer = setTimeout(() => {
      setBanNoticeToast(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [banNoticeToast]);

  useEffect(() => {
    if (!removeNoticeToast) return;
    const timer = setTimeout(() => {
      setRemoveNoticeToast(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [removeNoticeToast]);

  const openBlockedDevicesScreen = useCallback(
    async (queue: MainQueue, initialSubQueueId?: string | null) => {
      const returnTo: OperatorSubScreen =
        subScreenRef.current && subScreenRef.current !== 'blocked_devices'
          ? subScreenRef.current
          : null;
      const relatedSubQueues =
        queueState?.queue.id === queue.id
          ? (queueState.subQueues ?? [])
          : teamDetail?.activeQueue?.id === queue.id
            ? (teamDetail.subQueues ?? [])
            : [];
      setQueueSheet(null);
      setSubQueueSheet(null);
      setBlockedQueue({
        queue,
        subQueues: relatedSubQueues,
        initialSubQueueId: initialSubQueueId ?? null,
        returnTo,
      });
      setBlockedBans([]);
      setBlockedTruncated(false);
      setBlockedError(null);
      setNavDirection('forward');
      setSubScreen('blocked_devices');
      if (typeof queueRepository.listQueueBans !== 'function') {
        setBlockedLoading(false);
        return;
      }
      setBlockedLoading(true);
      try {
        const res = await queueRepository.listQueueBans(queue.id);
        setBlockedBans(res.bans ?? []);
        setBlockedTruncated(Boolean((res as { truncated?: boolean }).truncated));
      } catch {
        setBlockedError(t(locale, 'queue.errorGeneric'));
      } finally {
        setBlockedLoading(false);
      }
    },
    [locale, queueRepository, queueState?.queue.id, queueState?.subQueues, teamDetail?.activeQueue?.id, teamDetail?.subQueues],
  );

  useEffect(() => {
    if (queueSheet?.kind !== 'options') {
      setOptionsBannedCount(undefined);
      return;
    }
    if (typeof queueRepository.listQueueBans !== 'function') {
      setOptionsBannedCount(undefined);
      return;
    }
    let cancelled = false;
    void queueRepository
      .listQueueBans(queueSheet.queue.id)
      .then((res) => {
        if (!cancelled) setOptionsBannedCount((res.bans ?? []).length);
      })
      .catch(() => {
        if (!cancelled) setOptionsBannedCount(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [queueRepository, queueSheet]);

  const handleUnbanDevice = useCallback(
    async (queueId: string, guestDeviceId: string) => {
      if (typeof queueRepository.unbanQueueDevice !== 'function') return;
      setUnbanningDeviceId(guestDeviceId);
      setBlockedError(null);
      try {
        await queueRepository.unbanQueueDevice(queueId, guestDeviceId);
        setBlockedBans((prev) => prev.filter((b) => b.guestDeviceId !== guestDeviceId));
        setBanToast((prev) =>
          prev && prev.queueId === queueId && prev.guestDeviceId === guestDeviceId
            ? null
            : prev,
        );
        setRemoveNoticeToast(null);
        setBanNoticeToast(t(locale, 'queue.unbannedToast'));
        await refreshQueueState(queueId);
      } catch (err) {
        const message = queueActionError(err);
        setBlockedError(message);
        setQueueError(message);
      } finally {
        setUnbanningDeviceId(null);
      }
    },
    [locale, queueRepository, refreshQueueState, queueActionError],
  );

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
    } catch (err) {
      setQueueError(queueActionError(err));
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
    } catch (err) {
      setQueueError(queueActionError(err));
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
      prev.broadcasting ||
      prev.url ||
      prev.ip ||
      prev.port !== null ||
      prev.detectedIps.length > 0 ||
      prev.setupQrSvg ||
      prev.clients > 0
        ? {
            broadcasting: false,
            url: null,
            ip: null,
            port: null,
            detectedIps: [],
            setupQrSvg: null,
            clients: 0,
            error: null,
          }
        : prev,
    );
    setLastTvAnnouncement(null);
  }, []);

  // Keep JS session state synced when the user taps Stop in the Android foreground notification.
  useEffect(() => {
    return tvBoardBridge.onStopped?.(() => {
      tvBroadcastingRef.current = false;
      activeHostedTeamIdRef.current = null;
      setActiveTvBoardHost(null, tvBoardBridgeRef.current);
      resetTvSessionState();
    });
  }, [resetTvSessionState, tvBoardBridge]);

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
      const serving = pickNowServingTicket(activeTickets, q.nowServingSeq);
      const waitingOnly = sortTvWaitingList(activeTickets, serving?.id);
      const isStandard =
        store?.queueMode === 'standard' &&
        !activeTickets.some(
          (tk) => (tk.orderItems?.length ?? 0) > 0 || Boolean(tk.pendingChange),
        );
      const servingLook = serving
        ? lookForDisplay(serving, store?.specialty, { standard: isStandard })
        : null;
      const fallbackLook = lookForDisplay(waitingOnly[0] ?? null, store?.specialty, {
        standard: isStandard,
      });
      return {
        storeName: store?.displayName ?? 'Qalart',
        queueName: q.name,
        queueCode: q.code,
        joinUrl: buildJoinQrPayload(q.code),
        locale,
        isOffline: offline,
        isPaused: q.status === 'paused',
        voiceEnabled: tvVoiceEnabled,
        standardMode: isStandard,
        nowServingCode: serving?.code ?? null,
        nowServingGuest: serving?.guestName || null,
        nowServingSubQueue: serving?.subQueueId
          ? (subQueueById.get(serving.subQueueId)?.name ?? null)
          : null,
        nowServingColorKey: servingLook?.colorKey ?? null,
        nowServingTexture: servingLook?.texture ?? null,
        nowServingCutout: isStandard ? null : (servingLook?.cutout ?? null),
        nowServingFramed: false,
        nowServingFallbackCutout: null,
        fallbackColorKey: fallbackLook.colorKey,
        fallbackTexture: fallbackLook.texture,
        fallbackCutout: isStandard ? null : fallbackLook.cutout,
        fallbackFramed: false,
        fallbackFallbackCutout: null,
        calledByIdentity: serving?.calledByIdentity ?? null,
        waitingList: waitingOnly.map((tk) => {
          const tkLook = lookForDisplay(tk, store?.specialty, { standard: isStandard });
          return {
            ticketCode: tk.code,
            guestName: tk.guestName,
            subQueueName: tk.subQueueId ? (subQueueById.get(tk.subQueueId)?.name ?? null) : null,
            status: tk.status,
            colorKey: tkLook.colorKey,
            texture: tkLook.texture,
            cutout: isStandard ? null : tkLook.cutout,
            framed: false,
            fallbackCutout: null,
          };
        }),
        version: q.version,
      };
    },
    [locale, store?.displayName, store?.queueMode, store?.specialty, tvVoiceEnabled],
  );

  const handleToggleTvVoice = useCallback(() => {
    setTvVoiceEnabled((prev) => {
      const next = !prev;
      saveTvVoiceEnabled(next);
      return next;
    });
  }, []);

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
      setTvSession({
        broadcasting: false,
        url: null,
        ip: null,
        port: null,
        detectedIps: [],
        setupQrSvg: null,
        clients: 0,
        error: null,
      });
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

  // One tap prints, so a second tap while the first is on its way must not print twice.
  const printingRef = useRef(false);
  const runPrint = useCallback(
    async (job: () => Promise<void>) => {
      if (printingRef.current) return;
      printingRef.current = true;
      try {
        await job();
      } catch (err) {
        setPrintToast(err instanceof Error ? err.message : t(locale, 'printer.printFailed'));
      } finally {
        printingRef.current = false;
      }
    },
    [locale],
  );

  const printTicketReceipt = useCallback(
    async (tk: Ticket) => {
      if (!activeQueue) return;
      const cfg = await loadPrinterConfig();
      const sqName = tk.subQueueId
        ? (queueState?.subQueues?.find((sq) => sq.id === tk.subQueueId)?.name ?? null)
        : null;
      // A Team member's slip carries the Team owner's shop, not the member's own.
      const ownerShop =
        !activeQueueAccess.isOwner && teamMenu?.queueId === activeQueue.id ? teamMenu.store : null;
      const res = await printerBridge.printReceipt(
        buildReceiptOptionsFromTicket({
          storeName: (ownerShop ?? store)?.displayName ?? 'Qalart',
          storePhone: ownerShop ? undefined : store?.phone,
          storeAddress: ownerShop ? undefined : store?.address,
          receiptFooter: ownerShop ? undefined : store?.receiptFooter,
          queueName: activeQueue.name,
          subQueueName: sqName,
          joinCode: activeQueue.code,
          currency: (ownerShop ?? store)?.currency ?? 'USD',
          locale,
          ticket: tk,
          ...pickPrinter(cfg, store),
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
    [
      activeQueue,
      activeQueueAccess.isOwner,
      locale,
      printerBridge,
      queueState?.subQueues,
      store,
      teamMenu,
    ],
  );
  const handlePrintTicketReceipt = useCallback(
    (tk: Ticket) => runPrint(() => printTicketReceipt(tk)),
    [printTicketReceipt, runPrint],
  );

  const handlePrintTicketOrder = useCallback(
    (tk: Ticket) =>
      runPrint(async () => {
        if (!activeQueue || !printerBridge.printKitchenTicket) return;
        const cfg = await loadPrinterConfig();
        const res = await printerBridge.printKitchenTicket(
          buildKitchenTicketOptionsFromTicket({
            storeName: store?.displayName ?? 'Qalart',
            queueName: activeQueue.name,
            subQueueName: tk.subQueueId
              ? (queueState?.subQueues?.find((sq) => sq.id === tk.subQueueId)?.name ?? null)
              : null,
            locale,
            ticket: tk,
            ...pickPrinter(cfg, store),
          }),
        );
        // With no thermal printer Android's print page opens, and nothing was sent yet.
        if (res.ok && res.mode === 'pdf') return;
        setPrintToast(
          res.ok ? t(locale, 'v3.kprinted') : res.error || t(locale, 'printer.printFailed'),
        );
      }),
    [activeQueue, locale, printerBridge, queueState?.subQueues, runPrint, store],
  );

  const runTicketMutation = async <T extends { ticket: Ticket; queue: MainQueue }>(
    fn: () => Promise<T>,
    after?: (res: T) => void,
    rethrow = false,
  ): Promise<T | undefined> => {
    setQueueBusy(true);
    setQueueError(null);
    try {
      const res = await fn();
      applyQueueUpdate(res.queue);
      await refreshQueueState(res.queue.id);
      after?.(res);
      return res;
    } catch (err) {
      setQueueError(queueActionError(err));
      if (rethrow) throw err;
      return undefined;
    } finally {
      setQueueBusy(false);
    }
  };

  // Opening the add-guest page refreshes the Catalog and re-reads the printer,
  // which decides "Add and print" vs "Add".
  useEffect(() => {
    if (!addGuestOpen) return;
    let alive = true;
    void loadPrinterConfig().then((cfg) => {
      if (alive) setAddGuestPrinterReady(Boolean(pickPrinter(cfg, store).printerIp));
    });
    return () => {
      alive = false;
    };
  }, [addGuestOpen, store]);

  const addGuestQueueId = addGuestOpen ? (activeQueue?.id ?? null) : null;
  const addGuestQueueCode = activeQueue?.code ?? null;
  const addGuestForeign = !activeQueueAccess.isOwner;
  const addGuestMenu =
    addGuestForeign && teamMenu && teamMenu.queueId === activeQueue?.id ? teamMenu : null;

  // Opening the add-guest page refreshes the Catalog it shows.
  useEffect(() => {
    if (!addGuestQueueId || !addGuestQueueCode) return;
    let alive = true;
    if (!addGuestForeign) {
      void catalogRepository
        .getCatalog()
        .then((snap) => {
          if (alive) handleCatalogChange(snap);
        })
        .catch(() => undefined);
    } else {
      void Promise.all([
        queueRepository.lookupPublicQueueDetails(addGuestQueueCode),
        queueRepository.getPublicCatalogByQueueCode?.(addGuestQueueCode) ?? null,
      ])
        .then(([details, catalog]) => {
          if (!alive) return;
          setTeamMenu({
            queueId: addGuestQueueId,
            store: details?.store ?? null,
            categories: catalog?.categories ?? [],
            items: catalog?.items ?? [],
          });
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [
    addGuestForeign,
    addGuestQueueCode,
    addGuestQueueId,
    catalogRepository,
    handleCatalogChange,
    queueRepository,
  ]);

  const handleAddWalkIn = async (input: WalkInTicketInput): Promise<void> => {
    const queue = activeQueue;
    if (!queue || typeof queueRepository.addWalkInTicket !== 'function') {
      throw new Error('Walk-in tickets are not available.');
    }
    try {
      const res = await queueRepository.addWalkInTicket(queue.id, input);
      applyQueueUpdate(res.queue);
      // The new Ticket shows in the list at once; the refresh below only reconciles.
      setQueueState((prev) =>
        prev && prev.queue.id === res.queue.id
          ? {
              ...prev,
              tickets: prev.tickets.some((tk) => tk.id === res.ticket.id)
                ? prev.tickets
                : [...prev.tickets, res.ticket],
            }
          : prev,
      );
      void refreshQueueState(res.queue.id);
      setAddGuestOpen(false);
      setAddedTicket(res.ticket);
      if (addGuestPrinterReady) {
        void handlePrintTicketReceipt(res.ticket);
      }
    } catch (err) {
      if (isPermissionDenied(err)) {
        void loadTeams(true);
      } else if (isTeamEviction(err) && queue.teamId) {
        evictTeamRef.current(queue.teamId, true);
      }
      throw err;
    }
  };

  const openStoreEditor = () => {
    setSheet('store');
  };

  const specMeta = getSpecialtyMeta(store?.specialty);

  const activeQueueWaitingCount = queueState
    ? queueState.waitingCount + queueState.servingCount
    : activeQueue
      ? guestsInQueue(activeQueue)
      : 0;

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
      } else if (ticketOptionsTicket) {
        setTicketOptionsTicket(null);
      } else if (addedTicket) {
        setAddedTicket(null);
      } else if (addGuestOpen) {
        setAddGuestOpen(false);
      } else if (queueSheet) {
        setQueueSheet(null);
      } else if (sheet) {
        setSheet(null);
      } else if (drawerOpen) {
        setDrawerOpen(false);
      } else if (arcOpen) {
        setArcOpen(false);
      } else if (homeSearchOpen || searchQuery.length > 0) {
        closeHomeSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addedTicket, addGuestOpen, arcOpen, drawerOpen, homeSearchOpen, legalKind, queueSheet, searchQuery, sheet, subQueueSheet, ticketOptionsTicket]);

  const guestBackRef = useRef<(() => boolean) | null>(null);
  const catalogBackRef = useRef<(() => boolean) | null>(null);
  const hardwareBackFnRef = useRef<() => boolean>(() => false);

  const isGuest = role === 'guest';
  const isRoot =
    subScreen === null &&
    (isGuest
      ? guestView === 'home' || guestView === 'pass'
      : !mobileOrderOpen &&
        !(tab === 'store' && (csvImportOpen || catalogEditorOpen)) &&
        !(tab === 'account' && hubOverlayOpen) &&
        !(tab === 'join' && guestView !== 'home'));

  useEffect(() => {
    hardwareBackFnRef.current = () => {
      if (dispatchBackHandler()) {
        return true;
      }
      if (legalKind) {
        setLegalKind(null);
        return true;
      }
      if (arcOpen) {
        setArcOpen(false);
        return true;
      }
      if (drawerOpen) {
        setDrawerOpen(false);
        return true;
      }
      if (ticketOptionsTicket) {
        setTicketOptionsTicket(null);
        return true;
      }
      if (addedTicket) {
        setAddedTicket(null);
        return true;
      }
      if (addGuestOpen) {
        setAddGuestOpen(false);
        return true;
      }
      if (activeLifecyclePrompt && isIdleHome) {
        onDismissLifecyclePrompt?.(activeLifecyclePrompt);
        return true;
      }
      if (subQueueSheet) {
        setSubQueueSheet(null);
        return true;
      }
      if (queueSheet) {
        setQueueSheet(null);
        return true;
      }
      if (sheet) {
        setSheet(null);
        return true;
      }
      if (!isGuest && tab === 'home' && (homeSearchOpen || searchQuery.length > 0)) {
        closeHomeSearch();
        return true;
      }
      if (guestBackRef.current?.()) {
        return true;
      }
      if (tab === 'store' && catalogBackRef.current?.()) {
        return true;
      }
      if (subScreen) {
        const fallback: OperatorSubScreen =
          subScreen === 'team_detail'
            ? 'teams'
            : subScreen === 'blocked_devices'
              ? (blockedQueue?.returnTo ?? null)
              : null;
        if (subScreen === 'blocked_devices') setBlockedQueue(null);
        popSubScreen(fallback);
        if (fallback === 'teams') void loadTeams();
        return true;
      }
      if (mobileOrderOpen) {
        setNavDirection('back');
        setMobileOrderOpen(false);
        return true;
      }
      if (tab === 'store' && csvImportOpen) {
        setCsvImportOpen(false);
        return true;
      }
      if (!isGuest && tab !== 'home') {
        navigateOperatorTab('home');
        return true;
      }
      if (!isGuest && queues.length > 1 && queueOpen) {
        backToQueues();
        return true;
      }
      return false;
    };
  });

  useEffect(() => {
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    win.__QALART_HANDLE_BACK__ = () => hardwareBackFnRef.current();
    return () => {
      delete win.__QALART_HANDLE_BACK__;
    };
  }, []);
  const navLeaveRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return undefined;
    const host = node.parentElement;
    return () => {
      const bar = node.querySelector<HTMLElement>('.nb');
      if (bar) leaveBehind(bar, 'fade', host);
    };
  }, []);
  const hasShellOverlay =
    drawerOpen ||
    Boolean(legalKind) ||
    arcOpen ||
    Boolean(ticketOptionsTicket) ||
    Boolean(addedTicket) ||
    addGuestOpen ||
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

  const dir = getLocaleDirection(locale);
  const isDarkTheme =
    themeMode === 'dark' ||
    (themeMode === 'system' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  const lifecycleCard =
    activeLifecyclePrompt && isIdleHome && !hasShellOverlay ? (
      <div
        className={buildV3RootClass({ theme, isDark: isDarkTheme })}
        dir={dir}
        lang={locale}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 45 }}
      >
        <V3RatingSheet
          open={activeLifecyclePrompt === 'rating'}
          locale={locale}
          onAccept={() => {
            setLifecycleToast(t(locale, 'lifecycle.rateThanks'));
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
      </div>
    ) : null;
  const showQueuesHome =
    !isGuest && queues.length > 0 && !(queueOpen ?? queues.length === 1);
  const backToQueues = () => {
    setNavDirection('back');
    setSubFilterId('all');
    setQueueOpen(false);
  };
  const showHomeSearch = !isGuest && tab === 'home' && (homeSearchOpen || searchQuery.length > 0);
  const ownerDisplayName =
    teamsData.teams.find((tm) => tm.role === 'owner')?.ownerName ||
    (store?.displayName
      ? store.displayName.split(/\s+/)[0] || store.displayName
      : t(locale, 'operator.badge'));

  const navigateOperatorTab = (next: ActiveTab) => {
    setNavDirection('tab');
    setSubScreen(null);
    setMobileOrderOpen(false);
    setArcOpen(false);
    setSearchQuery('');
    if (next !== 'home') setHomeSearchOpen(false);
    if (next !== 'join') {
      setGuestView('home');
      setGuestJoinSeq(0);
      setGuestScanSeq(0);
      setGuestPassSeq(0);
    }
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

  const lowStockCount = operatorCatalog.items.filter(
    (it) =>
      it.trackStock &&
      it.stock !== null &&
      it.lowStockThreshold !== null &&
      it.stock <= it.lowStockThreshold,
  ).length;
  const nowLocal = new Date();
  const startOfTodayMs = new Date(
    nowLocal.getFullYear(),
    nowLocal.getMonth(),
    nowLocal.getDate(),
  ).getTime();
  const endOfTodayMs = new Date(
    nowLocal.getFullYear(),
    nowLocal.getMonth(),
    nowLocal.getDate() + 1,
  ).getTime();
  const completedTodayTickets = (queueState?.tickets ?? []).filter((tk) => {
    if (tk.status !== 'completed') return false;
    const completedMs = tk.completedAtMs ?? tk.createdAtMs;
    return completedMs >= startOfTodayMs && completedMs < endOfTodayMs;
  });
  const todayServedCount = todayStatsOverride?.servedCount ?? completedTodayTickets.length;
  const todaySalesMinor =
    todayStatsOverride?.salesTotalMinor ??
    completedTodayTickets.reduce((sum, tk) => sum + (Number(tk.orderTotalMinor) || 0), 0);

  const stageKey = subScreen
    ? `sub:${subScreen}`
    : isGuest
      ? 'guest:root'
      : mobileOrderOpen
        ? 'op:order'
        : showHomeSearch
          ? 'op:search'
          : tab === 'home' && !showQueuesHome
            ? 'op:queue'
            : `op:${tab}`;

  const guestOrdersOff = store?.queueMode === 'standard';
  // Orders taken before the switch went off must stay readable until those tickets are done.
  const standardMode =
    guestOrdersOff &&
    !(queueState?.tickets ?? []).some(
      (tk) =>
        (tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route') &&
        ((tk.orderItems?.length ?? 0) > 0 || Boolean(tk.pendingChange)),
    );
  const [overlayRoot, setOverlayRoot] = useState<HTMLDivElement | null>(null);
  const showV3Home = !isGuest && tab === 'home' && !subScreen && !mobileOrderOpen;

  const activeToast: ActiveShellToast | null = banToast
    ? {
        id: `ban-${banToast.guestDeviceId}`,
        testId: 'ban-undo-toast',
        message: banToast.message,
        error: true,
        undoLabel:
          typeof queueRepository.unbanQueueDevice === 'function'
            ? t(locale, 'queue.banUndo')
            : undefined,
        undoTestId: 'ban-undo-btn',
        dismissTestId: 'ban-toast-dismiss',
        dismissLabel: t(locale, 'common.close'),
        onUndo: () => void handleUnbanDevice(banToast.queueId, banToast.guestDeviceId),
        onDismiss: () => setBanToast(null),
      }
    : undoToast
      ? {
          id: `undo-${undoToast.subQueueId}`,
          testId: 'undo-toast',
          message: undoToast.message,
          undoLabel: t(locale, 'subq.undo'),
          dismissTestId: 'undo-toast-dismiss',
          dismissLabel: t(locale, 'common.close'),
          durationMs: 6000,
          onUndo: () => void handleUndoDeleteSubQueue(),
          onDismiss: () => setUndoToast(null),
        }
      : removeNoticeToast
        ? {
            id: `rem-${removeNoticeToast}`,
            testId: 'remove-notice-toast',
            message: removeNoticeToast,
            onDismiss: () => setRemoveNoticeToast(null),
          }
        : banNoticeToast
          ? {
              id: `bann-${banNoticeToast}`,
              testId: 'ban-notice-toast',
              message: banNoticeToast,
              onDismiss: () => setBanNoticeToast(null),
            }
          : printToast
            ? {
                id: `prt-${printToast}`,
                testId: 'print-toast',
                message: printToast,
                onDismiss: () => setPrintToast(null),
              }
            : lifecycleToast
              ? {
                  id: `lc-${lifecycleToast}`,
                  testId: 'lifecycle-toast',
                  message: lifecycleToast,
                  onDismiss: () => setLifecycleToast(null),
                }
              : null;

  const v3ArcActions: PlusMenuAction[] =
    role === 'operator' && tab === 'store'
      ? [
          {
            id: 'cat_item',
            label: t(locale, 'catalog.addItem'),
            icon: 'bag',
            colorKey: 'b',
            onSelect: () => setCatalogAddItemSeq((n) => n + 1),
          },
          {
            id: 'cat_category',
            label: t(locale, 'catalog.addCategory'),
            icon: 'tag',
            colorKey: 'e',
            onSelect: () => setCatalogAddCategorySeq((n) => n + 1),
          },
          {
            id: 'cat_import',
            label: t(locale, 'catalog.importCsv'),
            icon: 'up',
            colorKey: 'f',
            onSelect: () => setCatalogImportCsvSeq((n) => n + 1),
          },
        ]
      : [
          {
            id: 'queue',
            label: t(locale, 'arc.newQueue'),
            icon: 'store',
            colorKey: 'a',
            onSelect: () => {
              if (role === 'operator') setSheet('create_queue');
              else setGuestJoinSeq((n) => n + 1);
            },
          },
          // A sub-queue needs a queue to sit in; without one this would only open "new queue" again.
          ...(activeQueue && !showQueuesHome && activeQueueAccess.can.manageSubQueues
            ? [
                {
                  id: 'subq',
                  label: t(locale, 'arc.newSubQueue'),
                  icon: 'door' as const,
                  colorKey: 'e' as const,
                  onSelect: () => setSubQueueSheet({ kind: 'create', queueId: activeQueue.id }),
                },
              ]
            : []),
          {
            id: 'burden',
            label: t(locale, 'arc.recordBurden'),
            icon: 'coin',
            colorKey: 'b',
            onSelect: () => {
              if (role === 'operator') {
                navigateOperatorTab('account');
                setHubAddCostSeq((n) => n + 1);
              } else {
                setGuestJoinSeq((n) => n + 1);
              }
            },
          },
          ...(role === 'operator' &&
          activeQueue &&
          !showQueuesHome &&
          activeQueue.status === 'open' &&
          activeQueueAccess.can.addGuests
            ? [
                {
                  id: 'add_guest',
                  label: t(locale, 'arc.addGuest'),
                  icon: 'users' as const,
                  colorKey: 'f' as const,
                  onSelect: () => setAddGuestOpen(true),
                },
              ]
            : []),
        ];

  const v3GuestActiveId: GuestNavId =
    subScreen === 'guest_hub'
      ? 'ghub'
      : subScreen === 'archive'
        ? 'arch'
        : guestView === 'pass' || guestView === 'menu'
          ? 'gpass'
          : 'ghome';

  const handleOperatorTicketCall = async (tk: Ticket) => {
    if (!activeQueue) return;
    await runTicketMutation(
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
      true,
    );
  };

  const handleOperatorTicketComplete = async (tk: Ticket) => {
    if (!activeQueue) return;
    setHomeExitHint({ key: tk.id, reason: 'done' });
    try {
      await runTicketMutation(
        () => queueRepository.completeTicket(activeQueue.id, tk.id),
        () => {
          hubCacheRef.current.clear();
          clearCachedHub(cacheOwnerKeyRef.current);
          onTicketCompleted?.();
        },
        true,
      );
    } catch (err) {
      setHomeExitHint(null);
      throw err;
    }
  };

  const handleOperatorTicketMoveBack = async (tk: Ticket) => {
    if (!activeQueue) return;
    setHomeExitHint({ key: tk.id, reason: 'moved' });
    try {
      await runTicketMutation(
        () => queueRepository.moveTicketToBack(activeQueue.id, tk.id),
        () => {
          hubCacheRef.current.clear();
          clearCachedHub(cacheOwnerKeyRef.current);
        },
        true,
      );
    } catch (err) {
      setHomeExitHint(null);
      throw err;
    }
  };

  const handleOperatorTicketRemove = async (tk: Ticket) => {
    if (!activeQueue || typeof queueRepository.cancelTicket !== 'function') return;
    setHomeExitHint({ key: tk.id, reason: 'removed' });
    try {
      await runTicketMutation(
        () => queueRepository.cancelTicket!(activeQueue.id, tk.id),
        () => {
          hubCacheRef.current.clear();
          clearCachedHub(cacheOwnerKeyRef.current);
          setBanNoticeToast(null);
          setRemoveNoticeToast(`${t(locale, 'queue.removedToast')} · \u2068${tk.code.replace(/^#/, '')}\u2069`);
        },
        true,
      );
    } catch (err) {
      setHomeExitHint(null);
      throw err;
    }
  };

  const handleSelectQueueSafe = (q: MainQueue) => {
    setNavDirection('forward');
    setQueueOpen(true);
    setActiveQueueId(q.id);
    setSubFilterId('all');
    writeCachedActiveQueueId(cacheOwnerKeyRef.current, q.id);
    const cached = queueStateCacheRef.current.get(q.id);
    const persistedState = !cached
      ? readCachedQueueState(cacheOwnerKeyRef.current, q.id)
      : null;
    if (cached) {
      setQueueState(cached.state);
      if (Date.now() - cached.fetchedAt > 30_000) {
        void silentRefreshQueueState(q.id);
      }
    } else if (persistedState) {
      setQueueState(persistedState);
      void silentRefreshQueueState(q.id);
    } else {
      void refreshQueueState(q.id);
    }
  };

  return (
    <OverlayRootContext.Provider value={overlayRoot}>
    <div ref={shellRef} className={`q-app-shell ${isRoot ? 'has-nav' : 'no-nav'}${showV3Home ? ' is-v3-home' : ''}`}>
      <main className="q-scroll">
        <ScreenStage
          stageKey={stageKey}
          // A first page lies over nothing: reaching it is always a way back, whatever opened the
          // page before (a new queue, a deep link). Otherwise the left page stayed behind it.
          direction={
            navDirection === 'forward' &&
            !subScreen &&
            !mobileOrderOpen &&
            !showHomeSearch &&
            stageKey !== 'op:queue'
              ? 'back'
              : navDirection
          }
          onSwipeBack={
            subScreen || mobileOrderOpen ? () => void hardwareBackFnRef.current() : undefined
          }
        >
        {subScreen === 'guest_hub' ? (
          <V3GuestHubView
            locale={locale}
            storeName={store?.displayName}
            hasStore={Boolean(store)}
            backToStoreLabel={BACK_TO_STORE_LABEL[locale]}
            onBack={() => popSubScreen(null)}
            onBackToStore={() => {
              popSubScreen(null);
              onSwitchRole('operator');
            }}
            onOpenArchive={() => pushSubScreen('archive')}
            onOpenSettings={() => pushSubScreen('settings')}
            onLogOut={handleSignOut}
            onLogIn={() => onSwitchRole('signed_out')}
          />
        ) : subScreen === 'settings' ? (
          <SettingsView
            role={role}
            locale={locale}
            isDark={isDarkTheme}
            theme={theme}
            queueListView={queueListView}
            specialty={store?.specialty}
            onBack={() => popSubScreen(isGuest ? null : null)}
            onChangeLocale={onChangeLocale}
            onChangeTheme={(nextPalette) => {
              onChangePalette(nextPalette);
            }}
            onToggleDarkMode={(dark) => {
              onChangeTheme(dark ? 'dark' : 'light');
            }}
            onToggleQueueListView={onToggleQueueListView}
            onOpenNotifications={() => setSheet('bell')}
            onOpenStoreIdentity={openStoreEditor}
            onReplayWalkthrough={() => {
              setTourLauncherOpen(true);
            }}
            onOpenLegal={(kind) => setLegalKind(kind)}
            onDeleteAccount={role === 'operator' ? handleDeleteAccount : undefined}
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
            storePrinter={store}
            archiveRepository={archiveRepository}
            archiveCacheRef={archiveCacheRef}
            cacheOwnerKey={cacheOwnerKey}
            printerBridge={printerBridge}
            theme={theme}
            isDark={isDarkTheme}
            specialty={store?.specialty}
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
              loading={teamsBusy && !teamsLoaded}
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
                  await loadTeams(true);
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
                  await loadTeams(true);
                  pushSubScreen('team_detail');
                } catch (err) {
                  if (err instanceof D1AdapterError && (err.status === 404 || err.status === 409)) {
                    const isMaxMembers =
                      err.code === 'TEAM_MAX_MEMBERS' || /maximum/i.test(err.message);
                    if (isMaxMembers) {
                      setTeamsError(t(locale, 'teams.maxMembersNotice'));
                    } else {
                      // Invitation was cancelled, rejected, or replaced — refresh list immediately.
                      setTeamsData((prev) => ({
                        ...prev,
                        invitations: prev.invitations.filter((inv) => inv.id !== invitationId),
                      }));
                      setTeamsError(err.message || t(locale, 'teams.errorGeneric'));
                      void loadTeams(true);
                    }
                  } else {
                    setTeamsError(t(locale, 'teams.errorGeneric'));
                  }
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
                } catch (err) {
                  if (err instanceof D1AdapterError && (err.status === 404 || err.status === 409)) {
                    setTeamsData((prev) => ({
                      ...prev,
                      invitations: prev.invitations.filter((inv) => inv.id !== invitationId),
                    }));
                    void loadTeams(true);
                  } else {
                    setTeamsError(t(locale, 'teams.errorGeneric'));
                  }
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
              loading={teamsBusy}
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
                  if (isTeamEviction(err)) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    isPermissionDenied(err)
                      ? queueActionError(err)
                      : t(locale, 'teams.errorGeneric'),
                  );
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
                  if (isTeamEviction(err)) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    isPermissionDenied(err)
                      ? queueActionError(err)
                      : err instanceof D1AdapterError && err.message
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
                  if (isTeamEviction(err)) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    isPermissionDenied(err)
                      ? queueActionError(err)
                      : t(locale, 'teams.errorGeneric'),
                  );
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
                  if (isTeamEviction(err)) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    isPermissionDenied(err)
                      ? queueActionError(err)
                      : t(locale, 'teams.errorGeneric'),
                  );
                  throw err;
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
                  if (isTeamEviction(err)) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    isPermissionDenied(err)
                      ? queueActionError(err)
                      : t(locale, 'teams.errorGeneric'),
                  );
                  throw err;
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
                  if (isTeamEviction(err)) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    isPermissionDenied(err)
                      ? queueActionError(err)
                      : t(locale, 'teams.errorGeneric'),
                  );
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
                  if (isTeamEviction(err)) {
                    evictTeamRef.current(teamId, true);
                    return;
                  }
                  setTeamsError(
                    isPermissionDenied(err)
                      ? queueActionError(err)
                      : t(locale, 'teams.errorGeneric'),
                  );
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onDeleteTeam={async (teamId) => {
                if (!teamRepository) return;
                setTeamsBusy(true);
                setTeamsError(null);
                try {
                  const openQueue =
                    teamDetail?.team.id === teamId ? teamDetail.activeQueue : null;
                  if (openQueue && openQueue.status !== 'closed') {
                    const closed = await queueRepository.updateQueue(openQueue.id, {
                      status: 'closed',
                    });
                    applyQueueUpdate(closed);
                  }
                  try {
                    await teamRepository.deleteTeam(teamId);
                  } catch (err) {
                    if (!(err instanceof D1AdapterError && err.status === 404)) throw err;
                  }
                  evictTeamRef.current(teamId, false);
                  setTeamsNotice(t(locale, 'teams.deletedNotice'));
                } finally {
                  setTeamsBusy(false);
                }
              }}
              onOpenTeamQueue={(q) => {
                setActiveQueueId(q.id);
                writeCachedActiveQueueId(cacheOwnerKeyRef.current, q.id);
                const cached =
                  queueStateCacheRef.current.get(q.id)?.state ??
                  readCachedQueueState(cacheOwnerKeyRef.current, q.id);
                if (cached) setQueueState(cached);
                popSubScreen(null);
                setTab('home');
                setSubFilterId('all');
                setQueueOpen(true);
                void silentRefreshQueueState(q.id);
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
              specialty={store?.specialty ?? 'cafe_bakery'}
              catalogItems={operatorCatalog.items}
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
              specialty={store?.specialty}
              standardMode={standardMode}
              queue={activeQueue}
              tickets={queueState?.tickets ?? []}
              subQueues={queueState?.subQueues ?? []}
              isOffline={sseOffline || storeStatus === 'offline'}
              session={tvSession}
              voiceEnabled={tvVoiceEnabled}
              onToggleVoice={handleToggleTvVoice}
              lastAnnouncement={lastTvAnnouncement}
              onBack={() => popSubScreen(null)}
              onToggleBroadcast={() => void handleToggleTvBroadcast()}
              onOpenCreateQueue={() => setSheet('create_queue')}
              onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
            />
          ) : subScreen === 'blocked_devices' && blockedQueue ? (
            <div
              className={buildV3RootClass({ theme, isDark: isDarkTheme })}
              dir={dir}
              lang={locale}
              style={{
                position: 'fixed',
                inset: 0,
                width: 'min(100vw, 480px)',
                height: '100dvh',
                marginInline: 'auto',
                zIndex: 30,
              }}
            >
              <V3BlockedDevicesPage
                locale={locale}
                queueName={blockedQueue.queue.name}
                subQueues={
                  queueState?.queue.id === blockedQueue.queue.id
                    ? (queueState.subQueues ?? blockedQueue.subQueues)
                    : blockedQueue.subQueues
                }
                initialSubQueueId={blockedQueue.initialSubQueueId ?? null}
                bans={blockedBans}
                loading={blockedLoading}
                error={blockedError}
                truncated={blockedTruncated}
                busyDeviceId={unbanningDeviceId}
                onBack={() => {
                  const backTarget = blockedQueue.returnTo ?? null;
                  setBlockedQueue(null);
                  popSubScreen(backTarget);
                }}
                onUnban={(ban) => void handleUnbanDevice(blockedQueue.queue.id, ban.guestDeviceId)}
              />
            </div>
          ) : mobileOrderOpen && activeQueue ? (
            <TicketOrderTray
              locale={locale}
              currency={store?.currency ?? 'USD'}
              ticket={selectedOrderTicket}
              initialActiveCatId={initialOrderCategoryId ?? undefined}
              storeName={store?.displayName}
              printerBridge={printerBridge}
              printerIp={store?.printerIp}
              printerPort={store?.printerPort}
              queueName={activeQueue.name}
              subQueueName={selectedOrderSubQueueName}
              categories={operatorCatalog.categories}
              catalogItems={operatorCatalog.items}
              busy={queueBusy}
              readOnly={!activeQueueAccess.can.editOrders}
              onSaveOrder={async (ticketId, items: OrderItemInput[]) => {
                if (typeof queueRepository.updateTicketOrder !== 'function') return;
                await runTicketMutation(
                  () => queueRepository.updateTicketOrder!(activeQueue.id, ticketId, items),
                  undefined,
                  true,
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
              onBack={() => {
                setNavDirection('back');
                setMobileOrderOpen(false);
              }}
            />
          ) : tab === 'join' ? (
            <GuestQueueView
              locale={locale}
              notificationsEnabled={notificationsEnabled}
              notifSound={notifSound}
              notifVib={notifVib}
              alarmMode={alarmMode}
              alertSound={alertSound}
              queueRepository={queueRepository}
              qrScannerBridge={qrScannerBridge}
              alertsBridge={alertsBridge}
              initialTicketState={guestTicketSeed}
              cachedTicketStates={cachedGuestTicketStates}
              onTicketStatesChange={setCachedGuestTicketStates}
              pendingDeepLinkJoin={pendingDeepLinkJoin}
              onConsumeDeepLinkJoin={onConsumeDeepLinkJoin}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onOpenDrawer={() => setDrawerOpen(true)}
              isOperatorJoinTab
              operatorJoinTitle={FOOTER_JOIN_LABEL[locale]}
              onToggleNotifications={onToggleNotifications}
              onToggleSound={onToggleNotifSound}
              openJoinRequestSeq={guestJoinSeq}
              openPassRequestSeq={guestPassSeq}
              openScanRequestSeq={guestScanSeq}
              onConsumeJoinRequest={handleConsumeGuestJoin}
              onConsumePassRequest={handleConsumeGuestPass}
              onConsumeScanRequest={handleConsumeGuestScan}
              onViewChange={handleGuestViewChange}
              onSwitchToOperator={() => navigateOperatorTab('home')}
              onOpenSettings={() => pushSubScreen('settings')}
              onTicketCompleted={onTicketCompleted}
              onGuestActivityChange={setGuestActivity}
              backHandlerRef={guestBackRef}
            />
          ) : tab === 'store' ? (
            <CatalogView
              locale={locale}
              currency={store?.currency ?? 'USD'}
              searchQuery={searchQuery}
              catalogRepository={catalogRepository}
              initialCatalog={operatorCatalog}
              hasInitialCatalog={operatorCatalogLoaded}
              onCatalogChange={handleCatalogChange}
              addItemRequestSeq={catalogAddItemSeq}
              onConsumeAddItemRequest={handleConsumeCatalogAddItem}
              addCategoryRequestSeq={catalogAddCategorySeq}
              onConsumeAddCategoryRequest={handleConsumeCatalogAddCategory}
              importCsvRequestSeq={catalogImportCsvSeq}
              onConsumeImportCsvRequest={handleConsumeCatalogImportCsv}
              onCsvImportOpenChange={handleCsvImportOpenChange}
              onEditorOpenChange={handleCatalogEditorOpenChange}
              onOpenDrawer={() => setDrawerOpen(true)}
              specialty={store?.specialty}
              hapticsEnabled={notifVib}
              backHandlerRef={catalogBackRef}
            />
          ) : tab === 'account' ? (
            ledgerRepository ? (
              <HubView
                locale={locale}
                currency={store?.currency ?? 'USD'}
                storeName={store?.displayName ?? t(locale, 'app.name')}
                specialty={store?.specialty}
                standardMode={standardMode}
                hapticsEnabled={notifVib}
                initialPeriod={initialHubPeriod}
                initialSuggestedCost={initialSuggestedCost}
                allowDemoOpenFile={allowDemoOpenFile}
                ledgerRepository={ledgerRepository}
                catalogRepository={catalogRepository}
                catalogItems={operatorCatalog.items}
                hubCacheRef={hubCacheRef}
                cacheOwnerKey={cacheOwnerKey}
                addCostRequestSeq={hubAddCostSeq}
                exportRequestSeq={hubExportSeq}
                onConsumeAddCostRequest={handleConsumeHubAddCost}
                onConsumeExportRequest={handleConsumeHubExport}
                onOpenDrawer={() => setDrawerOpen(true)}
                onOverlayOpenChange={handleHubOverlayOpenChange}
                onCatalogMutated={() => {
                  void catalogRepository
                    .getCatalog()
                    .then((snap) => handleCatalogChange(snap))
                    .catch(() => undefined);
                }}
              />
            ) : null
          ) : (
            <div className="proto-split-wrap" data-testid="operator-split-pane">
              <div className="proto-pane-left">
                <div
                  className={buildV3RootClass({ theme, isDark: isDarkTheme })}
                  dir={dir}
                  lang={locale}
                  style={{
                    position: 'fixed',
                    inset: 0,
                    width: 'min(100vw, 480px)',
                    height: '100dvh',
                    marginInline: 'auto',
                    zIndex: 10,
                  }}
                >
              {showQueuesHome && !showHomeSearch ? (
                <OperatorQueuesHome
                  locale={locale}
                  storeName={store?.displayName ?? t(locale, 'app.name')}
                  queues={queues.map((q) =>
                    q.id === queueState?.queue.id
                      ? {
                          ...q,
                          waitingCount: queueState.waitingCount,
                          servingCount: queueState.servingCount,
                        }
                      : q,
                  )}
                  specialty={store ? (store.specialty ?? 'cafe_bakery') : null}
                  standardMode={guestOrdersOff}
                  offline={storeStatus === 'offline' || sseOffline}
                  errorMessage={queueError}
                  hapticsEnabled={notifVib}
                  onOpenDrawer={() => setDrawerOpen(true)}
                  onOpenQueue={handleSelectQueueSafe}
                  onOpenOptions={(q) => setQueueSheet({ kind: 'options', queue: q })}
                  onRefresh={loadOperatorQueues}
                />
              ) : isTabletSplit &&
              !standardMode &&
              !queueListView &&
              !showHomeSearch &&
              activeQueue?.status === 'open' &&
              (queueState?.tickets ?? []).some((tk) =>
                ['waiting', 'called', 'en_route'].includes(tk.status),
              ) ? (
                <V3TabletLeftPane
                  locale={locale}
                  queues={queues}
                  notice={renderStageBanners({
                    locale,
                    offline: storeStatus === 'offline' || sseOffline,
                    errorMessage: queueError,
                    onRefresh: () => void refreshQueueState(activeQueue.id),
                  })}
                  onOpenDrawer={() => setDrawerOpen(true)}
                  onOpenSearch={openHomeSearch}
                  onOpenQr={() =>
                    setQueueSheet({ kind: 'qr', queue: activeQueue, rotatedNotice: false })
                  }
                  onSelectQueue={handleSelectQueueSafe}
                  onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                  activeQueue={activeQueue}
                  queueState={queueState}
                  catalogItems={operatorCatalog.items}
                  specialty={store?.specialty ?? 'cafe_bakery'}
                  selectedTicketId={selectedOrderTicket?.id ?? null}
                  busy={queueBusy}
                  hapticsEnabled={notifVib}
                  onSelectTicket={(tk) => setSelectedOrderTicketId(tk.id)}
                  onCallTicket={handleOperatorTicketCall}
                  onCompleteTicket={handleOperatorTicketComplete}
                  onRemoveTicket={
                    activeQueueAccess.can.removeGuests ? handleOperatorTicketRemove : undefined
                  }
                  onOpenTicketOptions={(tk) => setTicketOptionsTicket(tk)}
                />
              ) : showHomeSearch ? (
                <OperatorSearchPage
                  locale={locale}
                  queueState={queueState}
                  catalogItems={operatorCatalog.items}
                  specialty={store?.specialty ?? 'cafe_bakery'}
                  standardMode={standardMode}
                  offline={storeStatus === 'offline' || sseOffline}
                  errorMessage={queueError}
                  busy={queueBusy}
                  searchQuery={searchQuery}
                  hapticsEnabled={notifVib}
                  onCloseSearch={() => {
                    closeHomeSearch();
                  }}
                  onSearchChange={setSearchQuery}
                  onRefresh={() => {
                    if (activeQueue) return refreshQueueState(activeQueue.id);
                    return loadOperatorQueues();
                  }}
                  onCallTicket={handleOperatorTicketCall}
                  onRemoveTicket={
                    activeQueueAccess.can.removeGuests ? handleOperatorTicketRemove : undefined
                  }
                  onOpenTicket={(tk) => {
                    if (standardMode) {
                      setTicketOptionsTicket(tk);
                      return;
                    }
                    setSelectedOrderTicketId(tk.id);
                    if (typeof window !== 'undefined' && window.innerWidth < 1100) {
                      setNavDirection('forward');
                      setMobileOrderOpen(true);
                    }
                  }}
                  onOpenTicketOptions={(tk) => setTicketOptionsTicket(tk)}
                />
              ) : queueListView ? (
                <OperatorListHome
                  locale={locale}
                  storeName={store?.displayName ?? t(locale, 'app.name')}
                  activeQueue={activeQueue}
                  queueState={queueState}
                  catalogItems={operatorCatalog.items}
                  specialty={store?.specialty ?? 'cafe_bakery'}
                  currency={store?.currency ?? 'USD'}
                  standardMode={standardMode}
                  offline={storeStatus === 'offline' || sseOffline}
                  errorMessage={queueError}
                  busy={queueBusy}
                  servedCount={todayServedCount}
                  salesTotalMinor={todaySalesMinor}
                  lowStockCount={lowStockCount}
                  subFilterId={subFilterId}
                  hapticsEnabled={notifVib}
                  onSubFilterChange={setSubFilterId}
                  onOpenSubQueue={(subQueue) => {
                    if (activeQueue) {
                      setSubQueueSheet(
                        activeQueueAccess.can.manageSubQueues
                          ? { kind: 'options', queueId: activeQueue.id, subQueue }
                          : { kind: 'qr', subQueue },
                      );
                    }
                  }}
                  onOpenDrawer={() => setDrawerOpen(true)}
                  onBack={queues.length > 1 ? backToQueues : undefined}
                  onOpenSearch={openHomeSearch}
                  onOpenQr={() => {
                    if (activeQueue) {
                      setQueueSheet({ kind: 'qr', queue: activeQueue, rotatedNotice: false });
                    }
                  }}
                  onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                  onResumeQueue={
                    activeQueueAccess.can.manageQueue
                      ? (q) => {
                          if (q.status === 'paused') void handleTogglePause(q);
                        }
                      : undefined
                  }
                  onOpenReports={() => navigateOperatorTab('account')}
                  onOpenStore={() => navigateOperatorTab('store')}
                  onRefresh={() => {
                    if (activeQueue) return refreshQueueState(activeQueue.id);
                    return loadOperatorQueues();
                  }}
                  onCallTicket={handleOperatorTicketCall}
                  onRingTicket={handleOperatorTicketCall}
                  onCompleteTicket={handleOperatorTicketComplete}
                  onMoveBackTicket={handleOperatorTicketMoveBack}
                  onRemoveTicket={
                    activeQueueAccess.can.removeGuests ? handleOperatorTicketRemove : undefined
                  }
                  onOpenTicket={(tk) => {
                    if (standardMode) {
                      setTicketOptionsTicket(tk);
                      return;
                    }
                    setSelectedOrderTicketId(tk.id);
                    if (typeof window !== 'undefined' && window.innerWidth < 1100) {
                      setNavDirection('forward');
                      setMobileOrderOpen(true);
                    }
                  }}
                  onOpenTicketOptions={(tk) => setTicketOptionsTicket(tk)}
                />
              ) : (
                <OperatorStageHome
                  locale={locale}
                  storeName={store?.displayName ?? t(locale, 'app.name')}
                  activeQueue={activeQueue}
                  queueState={queueState}
                  catalogItems={operatorCatalog.items}
                  specialty={store?.specialty ?? 'cafe_bakery'}
                  currency={store?.currency ?? 'USD'}
                  standardMode={standardMode}
                  offline={storeStatus === 'offline' || sseOffline}
                  errorMessage={queueError}
                  busy={queueBusy}
                  subFilterId={subFilterId}
                  onSubFilterChange={setSubFilterId}
                  searchOpen={showHomeSearch}
                  searchQuery={searchQuery}
                  hapticsEnabled={notifVib}
                  exitHint={homeExitHint}
                  initialStageIndex={initialStageIndex}
                  onOpenDrawer={() => setDrawerOpen(true)}
                  onBack={queues.length > 1 ? backToQueues : undefined}
                  onOpenSearch={openHomeSearch}
                  onCloseSearch={() => {
                    closeHomeSearch();
                  }}
                  onSearchChange={setSearchQuery}
                  onOpenQr={() => {
                    if (activeQueue) {
                      setQueueSheet({ kind: 'qr', queue: activeQueue, rotatedNotice: false });
                    }
                  }}
                  onOpenSubQueue={(subQueue) => {
                    if (activeQueue) {
                      setSubQueueSheet(
                        activeQueueAccess.can.manageSubQueues
                          ? { kind: 'options', queueId: activeQueue.id, subQueue }
                          : { kind: 'qr', subQueue },
                      );
                    }
                  }}
                  onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                  onResumeQueue={
                    activeQueueAccess.can.manageQueue
                      ? (q) => {
                          if (q.status === 'paused') void handleTogglePause(q);
                        }
                      : undefined
                  }
                  onRefresh={() => {
                    if (activeQueue) return refreshQueueState(activeQueue.id);
                    return loadOperatorQueues();
                  }}
                  onCallTicket={handleOperatorTicketCall}
                  onRingTicket={handleOperatorTicketCall}
                  onCompleteTicket={handleOperatorTicketComplete}
                  onMoveBackTicket={handleOperatorTicketMoveBack}
                  onOpenTicket={(tk) => {
                    if (standardMode) {
                      setTicketOptionsTicket(tk);
                      return;
                    }
                    setSelectedOrderTicketId(tk.id);
                    if (typeof window !== 'undefined' && window.innerWidth < 1100) {
                      setNavDirection('forward');
                      setMobileOrderOpen(true);
                    }
                  }}
                  onOpenTicketOptions={(tk) => setTicketOptionsTicket(tk)}
                  onSurfaceChange={(k, cut, framed) => {
                    setStageSurfaceColor(k);
                    setStageCutoutSrc(cut);
                    setStageCutoutFramed(framed === true);
                  }}
                />
              )}
              {lifecycleCard}
                </div>
              </div>

              {/* 1100px Landscape Tablet Split-Pane POS Order Tray (hidden below 1100px) */}
              <div className="proto-pane-right" data-testid="operator-split-pane-right">
                <TicketOrderTray
                  embedded
                  locale={locale}
                  currency={store?.currency ?? 'USD'}
                  initialActiveCatId={initialOrderCategoryId ?? undefined}
                  specialty={store?.specialty ?? 'cafe_bakery'}
                  ticket={selectedOrderTicket}
                  storeName={store?.displayName}
                  printerBridge={printerBridge}
                  printerIp={store?.printerIp}
                  printerPort={store?.printerPort}
                  queueName={activeQueue?.name ?? ''}
                  subQueueName={selectedOrderSubQueueName}
                  categories={operatorCatalog.categories}
                  catalogItems={operatorCatalog.items}
                  busy={queueBusy}
                  readOnly={!activeQueueAccess.can.editOrders}
                  onSaveOrder={async (ticketId, items: OrderItemInput[]) => {
                    if (
                      !activeQueue ||
                      typeof queueRepository.updateTicketOrder !== 'function'
                    ) {
                      return;
                    }
                    await runTicketMutation(
                      () => queueRepository.updateTicketOrder!(activeQueue.id, ticketId, items),
                      undefined,
                      true,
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
          )
        ) : (
          <GuestQueueView
            locale={locale}
            notificationsEnabled={notificationsEnabled}
            notifSound={notifSound}
            notifVib={notifVib}
            alarmMode={alarmMode}
            alertSound={alertSound}
            queueRepository={queueRepository}
            qrScannerBridge={qrScannerBridge}
            alertsBridge={alertsBridge}
            initialTicketState={guestTicketSeed}
            cachedTicketStates={cachedGuestTicketStates}
            onTicketStatesChange={setCachedGuestTicketStates}
            pendingDeepLinkJoin={pendingDeepLinkJoin}
            onConsumeDeepLinkJoin={onConsumeDeepLinkJoin}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            onOpenDrawer={() => setDrawerOpen(true)}
            onSurfaceChange={(k, cut, framed) => {
              setStageSurfaceColor(k);
              setStageCutoutSrc(cut);
              setStageCutoutFramed(framed === true);
            }}
            onToggleNotifications={onToggleNotifications}
            onToggleSound={onToggleNotifSound}
            openJoinRequestSeq={guestJoinSeq}
            openPassRequestSeq={guestPassSeq}
            openScanRequestSeq={guestScanSeq}
            onConsumeJoinRequest={handleConsumeGuestJoin}
            onConsumePassRequest={handleConsumeGuestPass}
            onConsumeScanRequest={handleConsumeGuestScan}
            onViewChange={handleGuestViewChange}
            onSwitchToOperator={() => (store ? onSwitchRole('operator') : onSwitchRole('signed_out'))}
            onOpenSettings={() => pushSubScreen('settings')}
            onTicketCompleted={onTicketCompleted}
            onGuestActivityChange={setGuestActivity}
            lifecycleSlot={lifecycleCard}
            backHandlerRef={guestBackRef}
          />
        )}
        </ScreenStage>
      </main>

      {/* v3 Shell Chrome Overlay: isolated from legacy .q-root styles */}
      <div
        ref={setOverlayRoot}
        data-v3-overlay-root=""
        className={buildV3RootClass({ theme, isDark: isDarkTheme })}
        dir={dir}
        lang={locale}
        style={{
          position: 'fixed',
          inset: 0,
          width: 'min(100vw, 480px)',
          height: '100dvh',
          marginInline: 'auto',
          background: 'transparent',
          pointerEvents: 'none',
          zIndex: 60,
        }}
      >
        <div style={{ pointerEvents: 'auto' }}>
          <DrawerEdgeTrigger
            enabled={isRoot && !drawerOpen && !(isGuest && guestView !== 'home')}
            onOpen={() => setDrawerOpen(true)} />
        </div>

        {isRoot && (
          <div ref={navLeaveRef} className="q-nav" style={{ pointerEvents: 'auto' }}>
            {isGuest ? (
              <V3GuestNav
                locale={locale}
                activeId={v3GuestActiveId}
                hasActivePass={guestActivity.hasActivePass}
                onSelect={(id) => {
                  if (id === 'ghome') setGuestView('home');
                  else if (id === 'gpass') setGuestPassSeq((n) => n + 1);
                  else if (id === 'arch') pushSubScreen('archive');
                  else if (id === 'ghub') pushSubScreen('guest_hub');
                }}
                onJoinTap={() => setGuestJoinSeq((n) => n + 1)}
              />
            ) : (
              <V3OperatorNav
                locale={locale}
                activeTab={tab as OperatorTabId}
                arcOpen={arcOpen}
                onArcOpenChange={setArcOpen}
                onSelectTab={(next) => navigateOperatorTab(next)}
                onActiveTabTap={(id) => {
                  if (id === 'home' && !showQueuesHome && queues.length > 1) {
                    backToQueues();
                    return;
                  }
                  shellRef.current?.querySelector('.scroll')?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onPrimaryAdd={() => {
                  if (tab === 'join') setGuestJoinSeq((n) => n + 1);
                  else if (tab === 'account') setHubAddCostSeq((n) => n + 1);
                  else if (tab === 'store') setCatalogAddItemSeq((n) => n + 1);
                  else setSheet('create_queue');
                }}
                arcActions={v3ArcActions}
                hapticsEnabled={notifVib}
              />
            )}
          </div>
        )}

        <div style={{ pointerEvents: drawerOpen ? 'auto' : 'none' }}>
          <V3Drawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            role={role}
            locale={locale}
            storeName={store?.displayName}
            specialty={store?.specialty}
            hasStore={Boolean(store)}
            ownerDisplayName={ownerDisplayName}
            queuesCount={queues.length}
            teamsCount={teamsData.teams.length}
            invitationsCount={teamsData.invitations.length}
            colorKey={stageSurfaceColor}
            cutoutSrc={
              standardMode
                ? null
                : stageCutoutSrc ??
                  (isGuest
                    ? lookForTicket(
                        { ticketSeq: 0 },
                        [],
                        store?.specialty ?? 'cafe_bakery',
                        { standard: false },
                      ).cutout
                    : null)
            }
            cutoutFramed={
              !standardMode &&
              (stageCutoutSrc !== null
                ? stageCutoutFramed
                : isGuest
                  ? lookForTicket(
                      { ticketSeq: 0 },
                      [],
                      store?.specialty ?? 'cafe_bakery',
                      { standard: false },
                    ).framed === true
                  : false)
            }
            onBackToStore={() => onSwitchRole('operator')}
            onOpenQueues={() => {
              navigateOperatorTab('home');
              backToQueues();
            }}
            onOpenArchive={() => pushSubScreen('archive')}
            onOpenTeams={() => {
              setTeamsNotice(null);
              pushSubScreen('teams');
              void loadTeams(true);
            }}
            onOpenTvBoard={() => pushSubScreen('tv_board')}
            onOpenSettings={() => pushSubScreen('settings')}
            onAuthAction={handleSignOut}
            onOpenLegal={(kind) => setLegalKind(kind)}
          />
        </div>

        <div style={{ pointerEvents: ticketOptionsTicket ? 'auto' : 'none' }}>
          <V3TicketOptionsSheet
            open={Boolean(ticketOptionsTicket)}
            onClose={() => setTicketOptionsTicket(null)}
            locale={locale}
            ticket={ticketOptionsTicket}
            catalogItems={operatorCatalog.items}
            specialty={store?.specialty}
            currency={store?.currency ?? 'USD'}
            standardMode={standardMode}
            busy={queueBusy}
            onCall={(tk) => void handleOperatorTicketCall(tk)}
            onComplete={(tk) => void handleOperatorTicketComplete(tk)}
            onOpenOrder={(tk) => {
              setSelectedOrderTicketId(tk.id);
              if (typeof window !== 'undefined' && window.innerWidth < 1100) {
                setNavDirection('forward');
                setMobileOrderOpen(true);
              }
            }}
            onPrintOrder={(tk) => void handlePrintTicketOrder(tk)}
            onPrintReceipt={(tk) => void handlePrintTicketReceipt(tk)}
            onMoveBack={(tk) => void handleOperatorTicketMoveBack(tk)}
            onRemove={
              activeQueueAccess.can.removeGuests &&
              typeof queueRepository.cancelTicket === 'function'
                ? (tk) => void handleOperatorTicketRemove(tk)
                : undefined
            }
            onBan={
              activeQueueAccess.can.removeGuests
                ? (tk) => {
                    if (!activeQueue) return;
                    setQueueSheet({ kind: 'confirm_ban', queue: activeQueue, ticket: tk });
                  }
                : undefined
            }
            onOpenBlockedDevices={
              activeQueueAccess.can.removeGuests
                ? (tk) => {
                    if (!activeQueue) return;
                    void openBlockedDevicesScreen(activeQueue, tk.subQueueId ?? null);
                  }
                : undefined
            }
          />
        </div>

        {addGuestOpen && activeQueue ? (
          <V3AddGuestPage
            onClose={() => setAddGuestOpen(false)}
            locale={locale}
            currency={(addGuestForeign ? addGuestMenu?.store : store)?.currency ?? 'USD'}
            specialty={(addGuestForeign ? addGuestMenu?.store : store)?.specialty}
            subQueues={queueState?.subQueues ?? []}
            catalogItems={addGuestForeign ? (addGuestMenu?.items ?? []) : operatorCatalog.items}
            categories={
              addGuestForeign ? (addGuestMenu?.categories ?? []) : operatorCatalog.categories
            }
            showProducts={
              (addGuestForeign ? addGuestMenu?.store : store)?.queueMode === 'product_menu'
            }
            printerReady={addGuestPrinterReady}
            onSubmit={handleAddWalkIn}
          />
        ) : null}

        {addedTicket ? (
          <V3GuestAddedSheet
            open
            onClose={() => setAddedTicket(null)}
            locale={locale}
            ticket={addedTicket}
            subQueueName={
              addedTicket.subQueueId
                ? queueState?.subQueues?.find((sq) => sq.id === addedTicket.subQueueId)?.name ?? null
                : null
            }
            catalogItems={addGuestForeign ? (addGuestMenu?.items ?? []) : operatorCatalog.items}
            specialty={(addGuestForeign ? addGuestMenu?.store : store)?.specialty}
            standardMode={standardMode}
            onPrintAgain={() => void handlePrintTicketReceipt(addedTicket)}
          />
        ) : null}

        <div style={{ pointerEvents: queueSheet?.kind === 'confirm_ban' ? 'auto' : 'none' }}>
          <V3ConfirmBanSheet
            open={queueSheet?.kind === 'confirm_ban'}
            onClose={() => setQueueSheet(null)}
            locale={locale}
            ticket={queueSheet?.kind === 'confirm_ban' ? queueSheet.ticket : null}
            busy={queueBusy}
            onConfirm={(reason) => {
              if (queueSheet?.kind !== 'confirm_ban') return;
              const { queue, ticket } = queueSheet;
              void runTicketMutation(
                () =>
                  reason
                    ? queueRepository.banTicketDevice(queue.id, ticket.id, { reason })
                    : queueRepository.banTicketDevice(queue.id, ticket.id),
                (res) => {
                  hubCacheRef.current.clear();
                  clearCachedHub(cacheOwnerKeyRef.current);
                  setQueueSheet(null);
                  const bannedId = res?.bannedDevice?.guestDeviceId ?? ticket.guestDeviceId;
                  const guestLabel =
                    ticket.guestName?.trim() || t(locale, 'queue.banAnonymousGuest');
                  if (bannedId) {
                    setBanToast({
                      message: `${t(locale, 'queue.bannedToast')} · \u2068${guestLabel}\u2069 \u2068${ticket.code.replace(/^#/, '')}\u2069`,
                      queueId: queue.id,
                      guestDeviceId: bannedId,
                    });
                  }
                },
              );
            }}
          />
        </div>

        <div style={{ pointerEvents: activeToast ? 'auto' : 'none' }}>
          <V3ToastHost toast={activeToast} />
        </div>
      </div>

      {legalKind && (
        <LegalModal
          kind={legalKind}
          locale={locale}
          theme={theme}
          isDark={isDarkTheme}
          onClose={() => setLegalKind(null)}
        />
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
          showAllQueuesAction={!subScreen && !showQueuesHome && queues.length > 1}
          waitingCount={
            queueSheet.queue.id === activeQueue?.id ? activeQueueWaitingCount : undefined
          }
          bannedCount={optionsBannedCount}
          onClose={() => setQueueSheet(null)}
          onQr={() =>
            setQueueSheet({ kind: 'qr', queue: queueSheet.queue, rotatedNotice: false })
          }
          onTv={() => {
            setActiveQueueId(queueSheet.queue.id);
            setQueueSheet({ kind: 'tv', queue: queueSheet.queue });
          }}
          onTogglePause={
            queueSheetAccess.can.manageQueue
              ? () => void handleTogglePause(queueSheet.queue)
              : undefined
          }
          onSettings={
            queueSheetAccess.can.manageQueue
              ? () => setQueueSheet({ kind: 'settings', queue: queueSheet.queue })
              : undefined
          }
          onBlockedDevices={
            queueSheetAccess.can.removeGuests
              ? () => void openBlockedDevicesScreen(queueSheet.queue)
              : undefined
          }
          onAllQueues={() => {
            setQueueSheet(null);
            backToQueues();
          }}
          onCloseQueue={
            queueSheetAccess.isOwner
              ? () => setQueueSheet({ kind: 'confirm_close', queue: queueSheet.queue })
              : undefined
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
          onRotateInvite={
            queueSheetAccess.isOwner
              ? () => void handleRotateInvite(queueSheet.queue)
              : undefined
          }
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
              : guestsInQueue(queueSheet.queue)
          }
          tickets={queueSheet.queue.id === activeQueue?.id ? (queueState?.tickets ?? []) : []}
          catalogItems={operatorCatalog.items}
          specialty={store?.specialty ?? 'cafe_bakery'}
          onOpenTvBoard={() => {
            setActiveQueueId(queueSheet.queue.id);
            setQueueSheet(null);
            pushSubScreen('tv_board');
          }}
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
          onRotateInvite={
            queueSheetAccess.isOwner
              ? () => void handleRotateInvite(queueSheet.queue)
              : undefined
          }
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

      {/* V3ConfirmBanSheet rendered inside v3 chrome overlay above */}

      {/* Notification Settings Sheet (Loud Alarm Mode, 10-Sound Alert Picker & Silent OEM Diagnostics) */}
      {sheet === 'bell' && (
        <NotificationSettingsSheet
          locale={locale}
          notificationsEnabled={notificationsEnabled}
          notifSound={notifSound}
          notifVib={notifVib}
          alarmMode={alarmMode}
          alertSound={alertSound}
          alertsBridge={alertsBridge}
          theme={theme}
          isDark={isDarkTheme}
          onToggleNotifications={onToggleNotifications}
          onToggleSound={onToggleNotifSound}
          onToggleVib={onToggleNotifVib}
          onToggleAlarmMode={onToggleAlarmMode}
          onChangeAlertSound={onChangeAlertSound}
          onClose={() => setSheet(null)}
        />
      )}

      {/* Store Identity Sheet */}
      {sheet === 'store' && (
        <StoreIdentitySheet
          locale={locale}
          store={store}
          printerBridge={printerBridge}
          theme={theme}
          isDark={isDarkTheme}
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
          onRename={
            subQueueSheetAccess.can.manageSubQueues
              ? () =>
                  setSubQueueSheet({
                    kind: 'rename',
                    queueId: subQueueSheet.queueId,
                    subQueue: subQueueSheet.subQueue,
                  })
              : undefined
          }
          onToggleOccupied={
            subQueueSheetAccess.can.manageSubQueues
              ? () =>
                  void handleUpdateSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue.id, {
                    availability:
                      subQueueSheet.subQueue.availability === 'occupied' ? 'open' : 'occupied',
                  })
              : undefined
          }
          onSettings={
            subQueueSheetAccess.can.manageSubQueues
              ? () =>
                  setSubQueueSheet({
                    kind: 'settings',
                    queueId: subQueueSheet.queueId,
                    subQueue: subQueueSheet.subQueue,
                  })
              : undefined
          }
          onBlockedDevices={subQueueSheetAccess.can.removeGuests ? () => {
            const targetQueue =
              queues.find((q) => q.id === subQueueSheet.queueId) ??
              (activeQueue?.id === subQueueSheet.queueId ? activeQueue : null) ??
              (teamDetail?.activeQueue?.id === subQueueSheet.queueId
                ? teamDetail.activeQueue
                : null);
            if (targetQueue) {
              void openBlockedDevicesScreen(targetQueue, subQueueSheet.subQueue.id);
            }
          } : undefined}
          onDelete={
            subQueueSheetAccess.can.manageSubQueues
              ? () => void handleDeleteSubQueue(subQueueSheet.queueId, subQueueSheet.subQueue)
              : undefined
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

      {globalTurnAlertState && globalTurnAlertState.ticket.status === 'called' && tab !== 'join' && (
        <TurnAlertOverlay
          locale={locale}
          ticketCode={globalTurnAlertState.ticket.code}
          callerIdentity={globalTurnAlertState.ticket.calledByIdentity}
          queueName={globalTurnAlertState.queue.name}
          storeName={globalTurnAlertState.store?.displayName ?? null}
          busy={globalTurnEnRouteBusy}
          specialty={globalTurnAlertState.store?.specialty ?? null}
          standard={globalTurnAlertState.store?.queueMode === 'standard'}
          ticketId={globalTurnAlertState.ticket.id}
          ticketSeq={globalTurnAlertState.ticket.ticketSeq}
          queueId={globalTurnAlertState.ticket.queueId}
          createdAtMs={globalTurnAlertState.ticket.createdAtMs}
          orderItems={globalTurnAlertState.ticket.orderItems ?? null}
          onOnMyWay={async () => {
            alertsBridge.stopAlertFeedback();
            setGlobalTurnEnRouteBusy(true);
            try {
              void alertsBridge.markEnRoute(globalTurnAlertState.ticket.id);
              if (typeof queueRepository.markTicketEnRoute === 'function') {
                const updated = await queueRepository.markTicketEnRoute(
                  globalTurnAlertState.ticket.id,
                  globalTurnAlertState.ticketToken,
                );
                setCachedGuestTicketStates((prev) =>
                  prev.map((s) => (s.ticket.id === updated.ticket.id ? updated : s)),
                );
                void saveGuestTicketSession({
                  ticketId: updated.ticket.id,
                  ticketToken: updated.ticketToken,
                });
              }
            } catch {
              // Keep UI resilient.
            } finally {
              setGlobalTurnEnRouteBusy(false);
              setGlobalTurnAlertState(null);
              setSubScreen(null);
              setTab('join');
            }
          }}
          onDismiss={() => {
            alertsBridge.stopAlertFeedback();
            setGlobalTurnAlertState(null);
          }}
        />
      )}

      {/* Toasts rendered inside V3ToastHost overlay above */}
      {tourLauncherOpen && (
        <SpotlightTourLauncher
          locale={locale}
          role={isGuest ? 'guest' : 'operator'}
          onStartPart={(part) => {
            setTourLauncherOpen(false);
            setDrawerOpen(false);
            setSubScreen(null);
            if (!isGuest) {
              setTab(part === 'guest' ? 'join' : 'home');
            }
            setActiveTourPart(part);
          }}
          onClose={() => setTourLauncherOpen(false)}
          onReplayOnboarding={() => {
            setTourLauncherOpen(false);
            onReplayOnboarding();
          }}
          theme={theme}
          isDark={isDarkTheme}
        />
      )}

      {activeTourPart && (
        <SpotlightTour
          part={activeTourPart}
          locale={locale}
          role={isGuest ? 'guest' : 'operator'}
          theme={theme}
          isDark={isDarkTheme}
          onPrepareStep={(step: TourStepDef) => {
            setDrawerOpen(false);
            setSubScreen(null);
            if (!isGuest && step.tab) {
              setTab(step.tab);
              // The menu button sits on the page of all queues, the other home steps show one queue.
              setQueueOpen(step.target !== 'drawer-btn');
            }
          }}
          onSwitchPart={(nextPart) => {
            if (!isGuest) {
              setTab(nextPart === 'guest' ? 'join' : 'home');
            }
            setActiveTourPart(nextPart);
          }}
          onRequestSignIn={() => {
            onSwitchRole('signed_out');
          }}
          onClose={() => setActiveTourPart(null)}
        />
      )}
    </div>
    </OverlayRootContext.Provider>
  );
}
