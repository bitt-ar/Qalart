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
import { LifecyclePromptCard } from './LifecyclePromptCard';
import type { LifecyclePromptKind } from '@/lib/lifecycle-prompts';
import { NotificationSettingsSheet } from './NotificationSettingsSheet';
import {
  ActiveQueueLivePanel,
  BlockedDevicesScreen,
  ConfirmActionSheet,
  ConfirmBanSheet,
  CreateQueueSheet,
  QueueOptionsSheet,
  QueueQrSheet,
  QueueSettingsSheet,
  QueueTvSheet,
  QueuesDirectory,
} from './OperatorQueuesView';
import { getSpecialtyMeta } from '@/lib/specialty';
import { QBizArt, QIcon, QScene, QToastArt, type QalartIconName } from './QalartArt';
import { SettingsView } from './SettingsView';
import {
  SpotlightTour,
  SpotlightTourLauncher,
  type TourPart,
  type TourStepDef,
} from './SpotlightTour';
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
import { TurnAlertOverlay } from './TurnAlertOverlay';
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
    guestTicketSeed ? 'pass' : 'home',
  );
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [catalogEditorOpen, setCatalogEditorOpen] = useState(false);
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
  const [guestPassSeq, setGuestPassSeq] = useState(0);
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
      // Keep UI usable offline/when unconfigured.
    }
  }, [queueRepository]);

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
      return {
        storeName: store?.displayName ?? 'Qalart',
        queueName: q.name,
        queueCode: q.code,
        joinUrl: `qalart://join?code=${q.code}`,
        locale,
        isOffline: offline,
        isPaused: q.status === 'paused',
        voiceEnabled: tvVoiceEnabled,
        nowServingCode: serving?.code ?? null,
        nowServingGuest: serving?.guestName || null,
        nowServingSubQueue: serving?.subQueueId
          ? (subQueueById.get(serving.subQueueId)?.name ?? null)
          : null,
        calledByIdentity: serving?.calledByIdentity ?? null,
        waitingList: waitingOnly.map((tk) => ({
          ticketCode: tk.code,
          guestName: tk.guestName,
          subQueueName: tk.subQueueId ? (subQueueById.get(tk.subQueueId)?.name ?? null) : null,
          status: tk.status,
        })),
        version: q.version,
      };
    },
    [locale, store?.displayName, tvVoiceEnabled],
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

  const arcRadius = 118;
  const arcItems: ReadonlyArray<{
    id: string;
    label: string;
    deg: number;
    icon: QalartIconName;
  }> =
    role === 'operator' && tab === 'store'
      ? [
          { id: 'cat_item', label: t(locale, 'catalog.addItem'), deg: -52, icon: 'bag' },
          { id: 'cat_category', label: t(locale, 'catalog.addCategory'), deg: 0, icon: 'store' },
          { id: 'cat_import', label: t(locale, 'catalog.importCsv'), deg: 52, icon: 'upload' },
        ]
      : [
          { id: 'queue', label: t(locale, 'arc.newQueue'), deg: -72, icon: 'store' },
          { id: 'subq', label: t(locale, 'arc.newSubQueue'), deg: -24, icon: 'users' },
          { id: 'burden', label: t(locale, 'arc.recordBurden'), deg: 24, icon: 'receipt' },
          { id: 'join', label: t(locale, 'arc.joinTicket'), deg: 72, icon: 'qr' },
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

  const guestBackRef = useRef<(() => boolean) | null>(null);
  const catalogBackRef = useRef<(() => boolean) | null>(null);
  const hardwareBackFnRef = useRef<() => boolean>(() => false);

  const isGuest = role === 'guest';
  const isRoot =
    subScreen === null &&
    (isGuest
      ? guestView === 'home'
      : !mobileOrderOpen &&
        !(tab === 'store' && (csvImportOpen || catalogEditorOpen)) &&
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
      if (drawerOpen) {
        setDrawerOpen(false);
        return true;
      }
      if (arcOpen) {
        setArcOpen(false);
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

  const drawerPresence = useDelayedPresence(drawerOpen, 340);
  const arcPresence = useDelayedPresence(arcOpen, 440);
  const drawerSwipe = useDrawerSwipeDismiss(isRtl, drawerOpen, () => setDrawerOpen(false));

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
  const todayServedCount = completedTodayTickets.length;
  const todaySalesMinor = completedTodayTickets.reduce(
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
              voiceEnabled={tvVoiceEnabled}
              onToggleVoice={handleToggleTvVoice}
              lastAnnouncement={lastTvAnnouncement}
              onBack={() => popSubScreen(null)}
              onToggleBroadcast={() => void handleToggleTvBroadcast()}
              onOpenCreateQueue={() => setSheet('create_queue')}
              onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
            />
          ) : subScreen === 'blocked_devices' && blockedQueue ? (
            <BlockedDevicesScreen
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
          ) : subScreen === 'queues' ? (
            <QueuesDirectory
              locale={locale}
              queues={queues}
              activeQueueId={activeQueue?.id ?? null}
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
                ledgerRepository={ledgerRepository}
                catalogRepository={catalogRepository}
                catalogItems={operatorCatalog.items}
                hubCacheRef={hubCacheRef}
                cacheOwnerKey={cacheOwnerKey}
                addCostRequestSeq={hubAddCostSeq}
                exportRequestSeq={hubExportSeq}
                onConsumeAddCostRequest={handleConsumeHubAddCost}
                onConsumeExportRequest={handleConsumeHubExport}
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
            <div className="screen">
              {storeStatus === 'offline' && (
                <div className="q-sync-pill warn">
                  {t(locale, 'operator.storeOffline')}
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
                    }}
                    onOpenQueueMenu={(q) => setQueueSheet({ kind: 'options', queue: q })}
                    onResumeQueue={(q) => {
                      if (q.status === 'paused') void handleTogglePause(q);
                    }}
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
                        () => {
                          hubCacheRef.current.clear();
                          clearCachedHub(cacheOwnerKeyRef.current);
                          onTicketCompleted?.();
                        },
                      );
                    }}
                    onMoveBackTicket={(tk) => {
                      if (!activeQueue) return;
                      void runTicketMutation(
                        () => queueRepository.moveTicketToBack(activeQueue.id, tk.id),
                        () => {
                          hubCacheRef.current.clear();
                          clearCachedHub(cacheOwnerKeyRef.current);
                        },
                      );
                    }}
                    onRemoveTicket={(tk) => {
                      if (!activeQueue || typeof queueRepository.cancelTicket !== 'function') return;
                      void runTicketMutation(
                        () => queueRepository.cancelTicket!(activeQueue.id, tk.id),
                        () => {
                          hubCacheRef.current.clear();
                          clearCachedHub(cacheOwnerKeyRef.current);
                          setBanNoticeToast(null);
                          setRemoveNoticeToast(`${t(locale, 'queue.removedToast')} · ${tk.code}`);
                        },
                      );
                    }}
                    onRequestBanTicket={(tk) => {
                      if (!activeQueue) return;
                      setQueueSheet({ kind: 'confirm_ban', queue: activeQueue, ticket: tk });
                    }}
                    onOpenBlockedDevices={(tk) => {
                      if (!activeQueue) return;
                      void openBlockedDevicesScreen(activeQueue, tk.subQueueId ?? null);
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
                    if (item.id === 'cat_item') {
                      setCatalogAddItemSeq((n) => n + 1);
                    } else if (item.id === 'cat_category') {
                      setCatalogAddCategorySeq((n) => n + 1);
                    } else if (item.id === 'cat_import') {
                      setCatalogImportCsvSeq((n) => n + 1);
                    } else if (item.id === 'queue') {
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
                      if (role === 'guest') {
                        setGuestJoinSeq((n) => n + 1);
                      } else {
                        navigateOperatorTab('join');
                        setGuestJoinSeq((n) => n + 1);
                      }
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
          aria-label={PRIMARY_NAV_LABEL[locale]}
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
                className={`bn-item${tab === 'home' && !mobileOrderOpen && subScreen === null ? ' on' : ''}`}
                onClick={() => navigateOperatorTab('home')}
              >
                <QIcon name="home" size={21} />
                <span>{t(locale, 'nav.home')}</span>
              </button>
              <button
                type="button"
                className={`bn-item${tab === 'join' && !mobileOrderOpen && subScreen === null ? ' on' : ''}`}
                aria-label={t(locale, 'nav.joinQueue')}
                onClick={() => navigateOperatorTab('join')}
              >
                <QIcon name="qr" size={21} />
                <span>{FOOTER_JOIN_LABEL[locale]}</span>
              </button>
              <div className="bn-center">
                <div className="fab-wrap">
                  {tab === 'join' ? (
                    <button
                      type="button"
                      className="bn-fab aui-ripple"
                      aria-label={t(locale, 'guest.joinCodeBtn')}
                      onClick={() => setGuestJoinSeq((n) => n + 1)}
                    >
                      <QIcon name="plus" size={24} />
                    </button>
                  ) : tab === 'store' ? (
                    <button
                      type="button"
                      className={`bn-fab aui-ripple${arcOpen ? ' arc-open' : ''}`}
                      aria-label={t(locale, 'catalog.addItem')}
                      aria-expanded={arcOpen}
                      style={{ WebkitUserSelect: 'none', userSelect: 'none' }}
                      onPointerDown={() => {
                        fabLongPressedRef.current = false;
                        clearFabPressTimer();
                        fabPressTimerRef.current = setTimeout(() => {
                          fabLongPressedRef.current = true;
                          setArcOpen(true);
                        }, 450);
                      }}
                      onPointerUp={clearFabPressTimer}
                      onPointerCancel={clearFabPressTimer}
                      onPointerLeave={clearFabPressTimer}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        clearFabPressTimer();
                        fabLongPressedRef.current = false;
                        setArcOpen(true);
                      }}
                      onClick={() => {
                        if (fabLongPressedRef.current) {
                          fabLongPressedRef.current = false;
                          return;
                        }
                        if (arcOpen) {
                          setArcOpen(false);
                          return;
                        }
                        setCatalogAddItemSeq((n) => n + 1);
                      }}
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
                      data-tour="fab-add"
                      aria-label={t(locale, 'nav.quickActions')}
                      aria-expanded={arcOpen}
                      style={{ WebkitUserSelect: 'none', userSelect: 'none' }}
                      onPointerDown={() => {
                        fabLongPressedRef.current = false;
                        clearFabPressTimer();
                        fabPressTimerRef.current = setTimeout(() => {
                          fabLongPressedRef.current = true;
                          setArcOpen(true);
                        }, 450);
                      }}
                      onPointerUp={clearFabPressTimer}
                      onPointerCancel={clearFabPressTimer}
                      onPointerLeave={clearFabPressTimer}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        clearFabPressTimer();
                        fabLongPressedRef.current = false;
                        setArcOpen(true);
                      }}
                      onClick={() => {
                        if (fabLongPressedRef.current) {
                          fabLongPressedRef.current = false;
                          return;
                        }
                        if (arcOpen) {
                          setArcOpen(false);
                          return;
                        }
                        setSheet('create_queue');
                      }}
                    >
                      <QIcon name="plus" size={24} />
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                className={`bn-item${tab === 'store' ? ' on' : ''}`}
                data-tour="nav-store"
                onClick={() => navigateOperatorTab('store')}
              >
                <QIcon name="store" size={21} />
                <span>{t(locale, 'nav.store')}</span>
              </button>
              <button
                type="button"
                className={`bn-item${tab === 'account' ? ' on' : ''}`}
                data-tour="nav-reports"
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
          className={`q-drawer-scrim${drawerPresence.shown && !drawerSwipe.swipedClosed ? ' open' : ''}`}
          style={{
            pointerEvents: drawerPresence.shown && !drawerSwipe.swipedClosed ? 'auto' : 'none',
          }}
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'nav.menu')}
          data-testid="app-drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget && drawerOpen) setDrawerOpen(false);
          }}
        >
          <aside
            className={`q-drawer${drawerPresence.shown && !drawerSwipe.swipedClosed ? ' open' : ''}${drawerSwipe.dragging ? ' dragging' : ''}`}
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
              {isGuest && Boolean(store) && (
                <button
                  type="button"
                  className="q-drawer-item"
                  onClick={() => {
                    setDrawerOpen(false);
                    onSwitchRole('operator');
                  }}
                >
                  <span className="qd-ico">
                    <QIcon name="store" size={20} />
                  </span>
                  <span className="qd-lbl">{BACK_TO_STORE_LABEL[locale]}</span>
                  <span className="qd-chev">
                    <QIcon name="chevron_right" size={17} className="q-flip-rtl" />
                  </span>
                </button>
              )}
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

              {!isGuest && (
                <>
                  <button
                    type="button"
                    className="q-drawer-item"
                    data-testid="drawer-teams-item"
                    aria-label={
                      teamsData.invitations.length > 0
                        ? `${t(locale, 'drawer.teams')} — ${teamsData.invitations.length} ${t(locale, 'teams.pendingInvites')}`
                        : undefined
                    }
                    onClick={() => {
                      setDrawerOpen(false);
                      setTeamsNotice(null);
                      pushSubScreen('teams');
                      void loadTeams(true);
                    }}
                  >
                    <span className="qd-ico">
                      <QIcon name="users" size={20} />
                    </span>
                    <span className="qd-lbl">{t(locale, 'drawer.teams')}</span>
                    {teamsData.invitations.length > 0 && (
                      <span
                        className="qd-badge num"
                        aria-hidden="true"
                        data-testid="drawer-teams-invite-badge"
                      >
                        {teamsData.invitations.length > 9 ? '9+' : teamsData.invitations.length}
                      </span>
                    )}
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
                handleSignOut();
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
        <ConfirmBanSheet
          locale={locale}
          ticket={queueSheet.ticket}
          busy={queueBusy}
          onClose={() => setQueueSheet(null)}
          onConfirm={(reason) => {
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
      )}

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

      {lifecycleToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="lifecycle-toast">
          <div className="cozy-toast">
            <span className="toast-badge tone-butter" aria-hidden="true">
              <QToastArt kind="spark" size={22} />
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
            <span className="toast-badge tone-sky" aria-hidden="true">
              <QToastArt kind="print" size={22} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{printToast}</span>
            </span>
          </div>
        </div>
      )}

      {globalTurnAlertState && globalTurnAlertState.ticket.status === 'called' && tab !== 'join' && (
        <TurnAlertOverlay
          locale={locale}
          ticketCode={globalTurnAlertState.ticket.code}
          callerIdentity={globalTurnAlertState.ticket.calledByIdentity}
          queueName={globalTurnAlertState.queue.name}
          storeName={globalTurnAlertState.store?.displayName ?? null}
          busy={globalTurnEnRouteBusy}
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

      {banToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="ban-undo-toast">
          <div className="cozy-toast">
            <span className="toast-badge tone-coral" aria-hidden="true">
              <QToastArt kind="ban" size={22} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{banToast.message}</span>
            </span>
            {typeof queueRepository.unbanQueueDevice === 'function' && (
              <button
                type="button"
                className="toast-act aui-ripple"
                data-testid="ban-undo-btn"
                disabled={unbanningDeviceId === banToast.guestDeviceId}
                onClick={() => void handleUnbanDevice(banToast.queueId, banToast.guestDeviceId)}
              >
                {t(locale, 'queue.banUndo')}
              </button>
            )}
            <button
              type="button"
              className="icon-btn flat"
              style={{ width: 28, height: 28, flex: '0 0 28px' }}
              aria-label={t(locale, 'common.close')}
              data-testid="ban-toast-dismiss"
              onClick={() => setBanToast(null)}
            >
              <QIcon name="close" size={15} />
            </button>
          </div>
        </div>
      )}

      {banNoticeToast && !banToast && !removeNoticeToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="ban-notice-toast">
          <div className="cozy-toast">
            <span className="toast-badge tone-mint" aria-hidden="true">
              <QToastArt kind="unban" size={22} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{banNoticeToast}</span>
            </span>
          </div>
        </div>
      )}

      {removeNoticeToast && !banToast && !undoToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="remove-notice-toast">
          <div className="cozy-toast">
            <span className="toast-badge tone-coral" aria-hidden="true">
              <QToastArt kind="delete" size={20} />
            </span>
            <span className="toast-txt">
              <span className="toast-title">{removeNoticeToast}</span>
            </span>
          </div>
        </div>
      )}

      {undoToast && (
        <div className="toast-host" role="status" aria-live="polite" data-testid="undo-toast">
          <div className="cozy-toast">
            <span className="toast-badge tone-coral" aria-hidden="true">
              <QToastArt kind="delete" size={22} />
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
        />
      )}

      {activeTourPart && (
        <SpotlightTour
          part={activeTourPart}
          locale={locale}
          role={isGuest ? 'guest' : 'operator'}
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
  );
}
