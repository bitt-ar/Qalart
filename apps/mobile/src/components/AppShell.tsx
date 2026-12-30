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
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { DEFAULT_ALERT_SOUND_ID, type AlertSoundId } from '@/lib/alert-sounds';
import { capacitorAuthBridge, deleteOrSignOutUser } from '@/lib/auth';
import { getApiBaseUrl } from '@/lib/config';
import { D1Adapter, D1AdapterError } from '@/lib/d1-adapter';
import { ImeInput } from '@/lib/input-utils';
import {
  ScreenStage,
  closeFullSheet,
  closeSubScreen,
  dispatchBackHandler,
  triggerThemeWave,
  useGlobalRipple,
  useGlobalSheetInteractions,
} from '@/lib/motion';
import {
  buildReceiptOptionsFromTicket,
  capacitorPrinterBridge,
  type QalartPrinterBridge,
} from '@/lib/printer';
import type { QrScannerBridge } from '@/lib/qr-scanner';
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
  QueuesDirectory,
} from './OperatorQueuesView';
import {
  DrawerEdgeTrigger,
  type StageExitReason,
  type SurfaceKey,
  OverlayRootContext,
} from '@/v3/motion';
import type { PlusMenuAction } from '@/v3/ui';
import {
  OperatorListHome,
  OperatorStageHome,
  renderStageBanners,
  V3BlockedDevicesPage,
  V3ConfirmBanSheet,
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
import { resolveTicketLook } from '@/v3/screens/operator/helpers';
import { getSpecialtyMeta } from '@/lib/specialty';
import { QBizArt, QIcon } from './QalartArt';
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
  bg?: BgPattern;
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
  pendingDeepLinkJoin?: {
    details: PublicQueueLookupResponse;
    inviteToken?: string;
  } | null;
  onConsumeDeepLinkJoin?: () => void;
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangePalette?: (theme: ThemePalette) => void;
  onChangeBg?: (bg: BgPattern) => void;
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

const PRIMARY_NAV_LABEL: Record<LocaleCode, string> = {
  en: 'Primary navigation',
  ar: 'التنقل الرئيسي',
  fr: 'Navigation principale',
  es: 'Navegación principal',
  de: 'Hauptnavigation',
  tr: 'Ana gezinme',
};

type ActiveTab = 'home' | 'join' | 'store' | 'account';
type OperatorSubScreen =
  | 'queues'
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
  theme = 'forest',
  bg = 'cafe',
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
  pendingDeepLinkJoin = null,
  onConsumeDeepLinkJoin,
  onChangeLocale,
  onChangeTheme,
  onChangePalette = () => undefined,
  onChangeBg = () => undefined,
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
  useGlobalRipple(shellRef);
  useGlobalSheetInteractions();
  const [guestView, setGuestView] = useState<'home' | 'menu' | 'pass'>(
    guestTicketSeed || initialGuestPassOpen ? 'pass' : 'home',
  );
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [catalogEditorOpen, setCatalogEditorOpen] = useState(false);
  const [hubOverlayOpen, setHubOverlayOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [homeSearchOpen, setHomeSearchOpen] = useState(false);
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
  const [ticketOptionsTicket, setTicketOptionsTicket] = useState<Ticket | null>(null);
  const [homeExitHint, setHomeExitHint] = useState<{
    key: string | number;
    reason: StageExitReason;
  } | null>(null);
  const [stageSurfaceColor, setStageSurfaceColor] = useState<SurfaceKey>('a');
  const [stageCutoutSrc, setStageCutoutSrc] = useState<string | null>(null);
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
                alertsBridge.playChimePreview({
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
  const [guestMenuSeq, setGuestMenuSeq] = useState(0);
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

  const handleConsumeGuestMenu = useCallback(() => {
    setGuestMenuSeq(0);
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
        if (err instanceof D1AdapterError && err.status === 403) {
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
    if (!baseUrl) {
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
      } catch {
        setBlockedError(t(locale, 'queue.errorGeneric'));
        setQueueError(t(locale, 'queue.errorGeneric'));
      } finally {
        setUnbanningDeviceId(null);
      }
    },
    [locale, queueRepository, refreshQueueState],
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
      const isStandard = store?.queueMode === 'standard';
      const servingLook = serving
        ? resolveTicketLook(serving, operatorCatalog.items, store?.specialty, isStandard, q.nowServingSeq)
        : null;
      const fallbackLook = resolveTicketLook(
        waitingOnly[0] ?? null,
        operatorCatalog.items,
        store?.specialty,
        isStandard,
        q.nowServingSeq,
      );
      return {
        storeName: store?.displayName ?? 'Qalart',
        queueName: q.name,
        queueCode: q.code,
        joinUrl: `qalart://join?code=${q.code}`,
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
        fallbackColorKey: fallbackLook.colorKey,
        fallbackTexture: fallbackLook.texture,
        fallbackCutout: isStandard ? null : fallbackLook.cutout,
        calledByIdentity: serving?.calledByIdentity ?? null,
        waitingList: waitingOnly.map((tk) => {
          const tkLook = resolveTicketLook(tk, operatorCatalog.items, store?.specialty, isStandard, tk.ticketSeq);
          return {
            ticketCode: tk.code,
            guestName: tk.guestName,
            subQueueName: tk.subQueueId ? (subQueueById.get(tk.subQueueId)?.name ?? null) : null,
            status: tk.status,
            colorKey: tkLook.colorKey,
            texture: tkLook.texture,
            cutout: isStandard ? null : tkLook.cutout,
          };
        }),
        version: q.version,
      };
    },
    [locale, operatorCatalog.items, store?.displayName, store?.queueMode, store?.specialty, tvVoiceEnabled],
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
      setQueueError(t(locale, 'queue.errorGeneric'));
      if (rethrow) throw err;
      return undefined;
    } finally {
      setQueueBusy(false);
    }
  };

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
      } else if (ticketOptionsTicket) {
        setTicketOptionsTicket(null);
      } else if (queueSheet) {
        setQueueSheet(null);
      } else if (sheet) {
        setSheet(null);
      } else if (drawerOpen) {
        setDrawerOpen(false);
      } else if (arcOpen) {
        setArcOpen(false);
      } else if (homeSearchOpen || searchQuery.length > 0) {
        setHomeSearchOpen(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [arcOpen, drawerOpen, homeSearchOpen, legalKind, queueSheet, searchQuery, sheet, subQueueSheet, ticketOptionsTicket]);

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
        closeFullSheet(
          (shellRef.current?.querySelector('.q-scrim.full[data-legal-modal]') as HTMLElement | null) ??
            null,
          () => setLegalKind(null),
        );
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
        if (sheet === 'store' || sheet === 'bell') {
          closeFullSheet(
            (shellRef.current?.querySelector('.q-scrim.full:not(.is-closing)') as HTMLElement | null) ??
              null,
            () => setSheet(null),
          );
        } else {
          setSheet(null);
        }
        return true;
      }
      if (!isGuest && tab === 'home' && (homeSearchOpen || searchQuery.length > 0)) {
        setHomeSearchOpen(false);
        setSearchQuery('');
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
        closeSubScreen(
          (shellRef.current?.querySelector(
            '.q-stage > .screen, .q-stage > section.screen',
          ) as HTMLElement | null) ?? null,
          () => {
            if (subScreen === 'blocked_devices') setBlockedQueue(null);
            popSubScreen(fallback);
            if (fallback === 'teams') void loadTeams();
          },
        );
        return true;
      }
      if (mobileOrderOpen) {
        closeSubScreen(
          (shellRef.current?.querySelector(
            '.q-stage > .screen, .q-stage > section.screen',
          ) as HTMLElement | null) ?? null,
          () => {
            setNavDirection('back');
            setMobileOrderOpen(false);
          },
        );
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
  const hasShellOverlay =
    drawerOpen ||
    Boolean(legalKind) ||
    arcOpen ||
    Boolean(ticketOptionsTicket) ||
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
      setGuestMenuSeq(0);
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
        : `op:${tab}`;

  const standardMode = store?.queueMode === 'standard';
  const [overlayRoot, setOverlayRoot] = useState<HTMLDivElement | null>(null);
  const showV3Home = !isGuest && tab === 'home' && !subScreen && !mobileOrderOpen;
  const showLegacyTopBar = isRoot && (isGuest ? guestView === 'home' : tab !== 'home');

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
          {
            id: 'subq',
            label: t(locale, 'arc.newSubQueue'),
            icon: 'door',
            colorKey: 'e',
            onSelect: () => {
              if (role === 'operator' && activeQueue) {
                setSubQueueSheet({ kind: 'create', queueId: activeQueue.id });
              } else if (role === 'operator') {
                setSheet('create_queue');
              } else {
                setGuestJoinSeq((n) => n + 1);
              }
            },
          },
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
          {
            id: 'join',
            label: t(locale, 'arc.joinTicket'),
            icon: 'scan',
            colorKey: 'f',
            onSelect: () => {
              if (role === 'guest') {
                setGuestJoinSeq((n) => n + 1);
              } else {
                navigateOperatorTab('join');
                setGuestJoinSeq((n) => n + 1);
              }
            },
          },
        ];

  const v3GuestActiveId: GuestNavId =
    subScreen === 'guest_hub'
      ? 'ghub'
      : subScreen === 'archive'
        ? 'arch'
        : guestView === 'pass'
          ? 'gpass'
          : guestView === 'menu'
            ? 'gmenu'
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
          setRemoveNoticeToast(`${t(locale, 'queue.removedToast')} · ${tk.code}`);
        },
        true,
      );
    } catch (err) {
      setHomeExitHint(null);
      throw err;
    }
  };

  const handleSelectQueueSafe = (q: MainQueue) => {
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
      {/* Legacy .top-bar — rendered strictly on unported ROOT screens (home owns its v3 Header) */}
      {showLegacyTopBar && (
        <header className="top-bar">
          <button
            type="button"
            className="icon-btn flat aui-ripple"
            data-tour="drawer-btn"
            aria-label={t(locale, 'nav.menu')}
            onClick={() => setDrawerOpen(true)}
          >
            <QIcon name="menu" size={21} />
          </button>

          {isGuest ? (
            guestActivity.hasActivePass ? (
              <div className="search-pill">
                <QIcon name="search" size={18} />
                <ImeInput
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t(locale, 'nav.searchPasses')}
                  value={searchQuery}
                  onValueChange={(next) => setSearchQuery(next)}
                />
              </div>
            ) : (
              <div className="qs-title">{t(locale, 'app.name')}</div>
            )
          ) : tab === 'join' ? (
            guestActivity.hasActivePass ? (
              <div className="search-pill">
                <QIcon name="search" size={18} />
                <ImeInput
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t(locale, 'nav.searchPasses')}
                  value={searchQuery}
                  onValueChange={(next) => setSearchQuery(next)}
                />
              </div>
            ) : (
              <div className="qs-title">{FOOTER_JOIN_LABEL[locale]}</div>
            )
          ) : tab === 'account' ? (
            <div className="qs-title">{t(locale, 'nav.reports')}</div>
          ) : tab === 'store' ? (
            <div className="search-pill">
              <QIcon name="search" size={18} />
              <ImeInput
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder={t(locale, 'nav.searchPantry')}
                value={searchQuery}
                onValueChange={(next) => setSearchQuery(next)}
              />
            </div>
          ) : showHomeSearch ? (
            <div className="search-pill">
              <QIcon name="search" size={18} />
              <ImeInput
                type="text"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                placeholder={t(locale, 'nav.searchTickets')}
                value={searchQuery}
                onValueChange={(next) => setSearchQuery(next)}
              />
            </div>
          ) : (
            <button
              type="button"
              className="q-store"
              data-tour="store-switcher"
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

          {(isGuest || tab === 'join') && (
            <button
              type="button"
              className="icon-btn aui-ripple"
              data-tour="scan-qr-btn"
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
          ) : !isGuest && tab === 'home' ? (
            <button
              type="button"
              className="icon-btn aui-ripple"
              data-testid="home-qr-btn"
              data-tour="home-qr-btn"
              aria-label={t(locale, 'queue.qrCode')}
              disabled={!activeQueue}
              onClick={() => {
                if (activeQueue) {
                  setQueueSheet({ kind: 'qr', queue: activeQueue, rotatedNotice: false });
                }
              }}
            >
              <QIcon name="qr" size={19} />
            </button>
          ) : null}
        </header>
      )}

      <main className="q-scroll">
        <ScreenStage stageKey={stageKey} direction={navDirection}>
        {subScreen === 'guest_hub' ? (
          <div ref={guestHubRef} className="screen" id="screen-guest-hub" data-testid="guest-hub-screen">
            <div className="sub-top">
              <button
                type="button"
                className="icon-btn flat aui-ripple"
                aria-label={t(locale, 'common.back')}
                onClick={() => closeSubScreen(guestHubRef.current, () => popSubScreen(null))}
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
              {Boolean(store) && (
                <button
                  type="button"
                  className="set-row aui-ripple"
                  data-testid="guest-back-to-store-btn"
                  onClick={() => {
                    popSubScreen(null);
                    onSwitchRole('operator');
                  }}
                >
                  <span className="row-sq bg-mint">
                    <QIcon name="store" size={18} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{BACK_TO_STORE_LABEL[locale]}</span>
                    <span className="row-sub">{store?.displayName ?? t(locale, 'app.name')}</span>
                  </span>
                  <span className="chev">
                    <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                  </span>
                </button>
              )}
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
            queueListView={queueListView}
            specialty={store?.specialty}
            onBack={() => popSubScreen(isGuest ? null : null)}
            onChangeLocale={onChangeLocale}
            onChangeTheme={(nextPalette) => {
              triggerThemeWave();
              onChangePalette(nextPalette);
            }}
            onChangeBg={onChangeBg}
            onToggleQueueListView={onToggleQueueListView}
            onToggleDarkMode={(dark) => {
              triggerThemeWave(dark ? '#121814' : '#FAF7F0');
              onChangeTheme(dark ? 'dark' : 'light');
            }}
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
                writeCachedActiveQueueId(cacheOwnerKeyRef.current, q.id);
                const cached =
                  queueStateCacheRef.current.get(q.id)?.state ??
                  readCachedQueueState(cacheOwnerKeyRef.current, q.id);
                if (cached) setQueueState(cached);
                popSubScreen(null);
                setTab('home');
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
              catalogItems={operatorCatalog.items}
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
          ) : subScreen === 'queues' ? (
            <QueuesDirectory
              locale={locale}
              queues={queues}
              activeQueueId={activeQueue?.id ?? null}
              specialty={store?.specialty ?? 'cafe_bakery'}
              subQueuesByQueueId={
                activeQueue && queueState?.subQueues
                  ? { [activeQueue.id]: queueState.subQueues }
                  : undefined
              }
              onSelectQueue={(q) => {
                setActiveQueueId(q.id);
                writeCachedActiveQueueId(cacheOwnerKeyRef.current, q.id);
                const cached =
                  queueStateCacheRef.current.get(q.id)?.state ??
                  readCachedQueueState(cacheOwnerKeyRef.current, q.id);
                if (cached) setQueueState(cached);
                popSubScreen(null);
                setTab('home');
                void silentRefreshQueueState(q.id);
              }}
              onOpenOptions={(q) => setQueueSheet({ kind: 'options', queue: q })}
              onOpenQr={(q) =>
                setQueueSheet({ kind: 'qr', queue: q, rotatedNotice: false })
              }
              onAddSubQueue={(queueId) => setSubQueueSheet({ kind: 'create', queueId })}
              onOpenSubQueueOptions={(queueId, subQueue) =>
                setSubQueueSheet({ kind: 'options', queueId, subQueue })
              }
              onOpenSubQueueQr={(subQueue) => setSubQueueSheet({ kind: 'qr', subQueue })}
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
              onToggleNotifications={onToggleNotifications}
              onToggleSound={onToggleNotifSound}
              openJoinRequestSeq={guestJoinSeq}
              openMenuRequestSeq={guestMenuSeq}
              openPassRequestSeq={guestPassSeq}
              openScanRequestSeq={guestScanSeq}
              onConsumeJoinRequest={handleConsumeGuestJoin}
              onConsumeMenuRequest={handleConsumeGuestMenu}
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
              {isTabletSplit &&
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
                  onOpenSearch={() => setHomeSearchOpen(true)}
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
                  onRemoveTicket={handleOperatorTicketRemove}
                  onOpenTicketOptions={(tk) => setTicketOptionsTicket(tk)}
                />
              ) : queueListView || showHomeSearch ? (
                <OperatorListHome
                  locale={locale}
                  storeName={store?.displayName ?? t(locale, 'app.name')}
                  queues={queues}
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
                  searchOpen={showHomeSearch}
                  searchQuery={searchQuery}
                  hapticsEnabled={notifVib}
                  onSubFilterChange={setSubFilterId}
                  onAddSubQueue={() => {
                    if (activeQueue) setSubQueueSheet({ kind: 'create', queueId: activeQueue.id });
                  }}
                  onOpenDrawer={() => setDrawerOpen(true)}
                  onOpenDirectory={() => pushSubScreen('queues')}
                  onOpenSearch={() => setHomeSearchOpen(true)}
                  onCloseSearch={() => {
                    setHomeSearchOpen(false);
                    setSearchQuery('');
                  }}
                  onSearchChange={setSearchQuery}
                  onOpenQr={() => {
                    if (activeQueue) {
                      setQueueSheet({ kind: 'qr', queue: activeQueue, rotatedNotice: false });
                    }
                  }}
                  onSelectQueue={handleSelectQueueSafe}
                  onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                  onResumeQueue={(q) => {
                    if (q.status === 'paused') void handleTogglePause(q);
                  }}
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
                  onRemoveTicket={handleOperatorTicketRemove}
                  onOpenTicket={(tk) => {
                    if (standardMode) {
                      setTicketOptionsTicket(tk);
                      return;
                    }
                    setSelectedOrderTicketId(tk.id);
                    if (typeof window !== 'undefined' && window.innerWidth < 1100) {
                      setMobileOrderOpen(true);
                    }
                  }}
                  onOpenTicketOptions={(tk) => setTicketOptionsTicket(tk)}
                />
              ) : (
                <OperatorStageHome
                  locale={locale}
                  storeName={store?.displayName ?? t(locale, 'app.name')}
                  queues={queues}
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
                  searchOpen={showHomeSearch}
                  searchQuery={searchQuery}
                  hapticsEnabled={notifVib}
                  exitHint={homeExitHint}
                  initialStageIndex={initialStageIndex}
                  onOpenDrawer={() => setDrawerOpen(true)}
                  onOpenDirectory={() => pushSubScreen('queues')}
                  onOpenSearch={() => setHomeSearchOpen(true)}
                  onCloseSearch={() => {
                    setHomeSearchOpen(false);
                    setSearchQuery('');
                  }}
                  onSearchChange={setSearchQuery}
                  onOpenQr={() => {
                    if (activeQueue) {
                      setQueueSheet({ kind: 'qr', queue: activeQueue, rotatedNotice: false });
                    }
                  }}
                  onSelectQueue={handleSelectQueueSafe}
                  onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                  onResumeQueue={(q) => {
                    if (q.status === 'paused') void handleTogglePause(q);
                  }}
                  onOpenCreateQueue={() => setSheet('create_queue')}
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
                      setMobileOrderOpen(true);
                    }
                  }}
                  onOpenTicketOptions={(tk) => setTicketOptionsTicket(tk)}
                  onSurfaceChange={(k, cut) => {
                    setStageSurfaceColor(k);
                    setStageCutoutSrc(cut);
                  }}
                />
              )}
              {lifecycleCard}
                </div>
              </div>

              {/* 1100px Landscape Tablet Split-Pane POS Order Tray (hidden below 1100px) */}
              <div className="proto-pane-right" data-testid="operator-split-pane-right">
                <div className="proto-pane-head">
                  <span className="proto-pane-title">{t(locale, 'order.splitPaneTitle')}</span>
                  <span className="chip mint">{t(locale, 'order.splitPaneBadge')}</span>
                </div>
                <TicketOrderTray
                  embedded
                  locale={locale}
                  currency={store?.currency ?? 'USD'}
                  specialty={store?.specialty ?? 'cafe_bakery'}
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
            onToggleNotifications={onToggleNotifications}
            onToggleSound={onToggleNotifSound}
            openJoinRequestSeq={guestJoinSeq}
            openMenuRequestSeq={guestMenuSeq}
            openPassRequestSeq={guestPassSeq}
            openScanRequestSeq={guestScanSeq}
            onConsumeJoinRequest={handleConsumeGuestJoin}
            onConsumeMenuRequest={handleConsumeGuestMenu}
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
          <DrawerEdgeTrigger enabled={isRoot && !drawerOpen} onOpen={() => setDrawerOpen(true)} />
        </div>

        {isRoot && (
          <div style={{ pointerEvents: 'auto' }}>
            {isGuest ? (
              <V3GuestNav
                locale={locale}
                activeId={v3GuestActiveId}
                hasActivePass={guestActivity.hasActivePass}
                canOrderMenu={guestActivity.canOrderMenu}
                onSelect={(id) => {
                  if (id === 'ghome') setGuestView('home');
                  else if (id === 'gpass') setGuestPassSeq((n) => n + 1);
                  else if (id === 'gmenu') setGuestMenuSeq((n) => n + 1);
                  else if (id === 'arch') pushSubScreen('archive');
                  else if (id === 'ghub') pushSubScreen('guest_hub');
                }}
                onJoinTap={() => setGuestJoinSeq((n) => n + 1)}
              />
            ) : (
              <V3OperatorNav
                locale={locale}
                activeTab={tab as OperatorTabId}
                standardMode={standardMode}
                arcOpen={arcOpen}
                onArcOpenChange={setArcOpen}
                onSelectTab={(next) => navigateOperatorTab(next)}
                onActiveTabTap={() => {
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
            cutoutSrc={standardMode ? null : stageCutoutSrc}
            onBackToStore={() => onSwitchRole('operator')}
            onOpenQueues={() => pushSubScreen('queues')}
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
                setMobileOrderOpen(true);
              }
            }}
            onPrintOrder={(tk) => void handlePrintTicketReceipt(tk)}
            onPrintReceipt={(tk) => void handlePrintTicketReceipt(tk)}
            onMoveBack={(tk) => void handleOperatorTicketMoveBack(tk)}
            onRemove={
              typeof queueRepository.cancelTicket === 'function'
                ? (tk) => void handleOperatorTicketRemove(tk)
                : undefined
            }
            onBan={(tk) => {
              if (!activeQueue) return;
              setQueueSheet({ kind: 'confirm_ban', queue: activeQueue, ticket: tk });
            }}
            onOpenBlockedDevices={(tk) => {
              if (!activeQueue) return;
              void openBlockedDevicesScreen(activeQueue, tk.subQueueId ?? null);
            }}
          />
        </div>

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
                      message: `${t(locale, 'queue.bannedToast')} · ${guestLabel} (${ticket.code})`,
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
          showAllQueuesAction={subScreen !== 'queues'}
          waitingCount={
            queueSheet.queue.id === activeQueue?.id ? activeQueueWaitingCount : undefined
          }
          bannedCount={optionsBannedCount}
          subQueues={
            subScreen !== 'queues' && queueSheet.queue.id === activeQueue?.id
              ? (queueState?.subQueues ?? [])
              : []
          }
          activeSubFilterId={subFilterId === 'all' ? '' : subFilterId}
          onSelectSubFilter={(id) => {
            setSubFilterId(id || 'all');
            setQueueSheet(null);
          }}
          onClose={() => setQueueSheet(null)}
          onQr={() =>
            setQueueSheet({ kind: 'qr', queue: queueSheet.queue, rotatedNotice: false })
          }
          onTv={() => {
            setActiveQueueId(queueSheet.queue.id);
            setQueueSheet({ kind: 'tv', queue: queueSheet.queue });
          }}
          onTogglePause={() => void handleTogglePause(queueSheet.queue)}
          onSettings={() => setQueueSheet({ kind: 'settings', queue: queueSheet.queue })}
          onBlockedDevices={() => void openBlockedDevicesScreen(queueSheet.queue)}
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
          onBlockedDevices={() => {
            const targetQueue =
              queues.find((q) => q.id === subQueueSheet.queueId) ??
              (activeQueue?.id === subQueueSheet.queueId ? activeQueue : null) ??
              (teamDetail?.activeQueue?.id === subQueueSheet.queueId
                ? teamDetail.activeQueue
                : null);
            if (targetQueue) {
              void openBlockedDevicesScreen(targetQueue, subQueueSheet.subQueue.id);
            }
          }}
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
