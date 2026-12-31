'use client';

import {
  getLocaleDirection,
  normalizeQueueCode,
  t,
  type GuestTicketStateResponse,
  type LocaleCode,
  type OrderItemInput,
  type PublicCatalogResponse,
  type PublicQueueLookupResponse,
  type PublicSubQueue,
  type QueueRepository,
  type SwitchSubQueueInput,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { TextToast } from '@/v3/ui';
import { capacitorAlertsBridge, playTurnChime, type QalartAlertsBridge } from '@/lib/alerts';
import { turnLookForNative } from '@/v3/turn-look';
import { getApiBaseUrl } from '@/lib/config';
import { D1AdapterError } from '@/lib/d1-adapter';
import { registerBackHandler, useBackHandler } from '@/lib/motion';
import { ScreenStage } from '@/v3/motion';
import {
  capacitorQrScannerBridge,
  type QrScanResult,
  type QrScannerBridge,
} from '@/lib/qr-scanner';
import { createSseClient, type SseClientHandle } from '@/lib/sse-client';
import {
  getOrCreateGuestDeviceId,
  loadGuestTicketSessions,
  removeGuestTicketSession,
  saveGuestArchivedPass,
  saveGuestTicketSession,
} from '@/lib/storage';
import { launchConfettiRain } from '@/lib/celebrate';
import { getSpecialtyMeta } from '@/lib/specialty';
import { lookForItem, looksForBands, lookForTicket } from '@/v3/look';
import { GuestJoinSheetView } from '@/v3/screens/guest/GuestJoinSheetView';
import {
  GuestScannerView,
  type GuestScannerPhase,
} from '@/v3/screens/guest/GuestScannerView';
import {
  GuestPassBandsView,
  type GuestBandItem,
} from '@/v3/screens/guest/GuestPassBandsView';
import {
  GuestPassDetailView,
  GuestPassNoTicketView,
  type GuestPassDiffLine,
  type GuestPassOrderLine,
} from '@/v3/screens/guest/GuestPassDetailView';
import {
  GuestConfirmSwitchSheet,
  GuestPassMenuSheet,
  GuestSubQueuePickerPage,
  GuestSwitchSubQueuePage,
} from '@/v3/screens/guest/GuestSubSheetsView';
import { formatStageDigits } from '@/v3/screens/operator/helpers';
import { GuestMenuView } from './GuestMenuView';
import { TurnAlertOverlay } from './TurnAlertOverlay';

function formatGuestMoney(minorUnits: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).format(minorUnits / 100);
  } catch {
    return `${(minorUnits / 100).toFixed(2)} ${currency}`;
  }
}

const LONG_PRESS_MS = 480;

const PASS_MENU_LABELS: Record<
  LocaleCode,
  { title: (code: string) => string; open: string; archive: string; leave: string }
> = {
  en: {
    title: (code) => `Pass ${code}`,
    open: 'Open Pass',
    archive: 'Move to Archive',
    leave: 'Leave Queue',
  },
  ar: {
    title: (code) => `تذكرة ${code}`,
    open: 'فتح التذكرة',
    archive: 'نقل إلى الأرشيف',
    leave: 'مغادرة الطابور',
  },
  fr: {
    title: (code) => `Ticket ${code}`,
    open: 'Ouvrir le ticket',
    archive: 'Déplacer vers les archives',
    leave: 'Quitter la file',
  },
  es: {
    title: (code) => `Turno ${code}`,
    open: 'Abrir turno',
    archive: 'Mover al archivo',
    leave: 'Salir de la fila',
  },
  de: {
    title: (code) => `Ticket ${code}`,
    open: 'Ticket öffnen',
    archive: 'Ins Archiv verschieben',
    leave: 'Warteschlange verlassen',
  },
  tr: {
    title: (code) => `Bilet ${code}`,
    open: 'Bileti Aç',
    archive: 'Arşive Taşı',
    leave: 'Sıradan Ayrıl',
  },
};

function summarizeOrder(
  items: GuestTicketStateResponse['ticket']['orderItems'],
  locale: LocaleCode,
  max = 3,
): ReactNode {
  const grouped = new Map<string, { name: string; variantLabel: string | null; qty: number }>();
  for (const item of items ?? []) {
    const key = item.itemId || item.name;
    const prev = grouped.get(key);
    if (prev) prev.qty += item.qty;
    else
      grouped.set(key, {
        name: item.name,
        variantLabel: item.variantLabel ?? null,
        qty: item.qty,
      });
  }
  const entries = Array.from(grouped.values());
  const sep = locale === 'ar' ? '، ' : ', ';
  const parts: ReactNode[] = [];
  entries.slice(0, max).forEach((entry, idx) => {
    if (idx > 0) parts.push(sep);
    parts.push(
      <bdi key={`e-${idx}`}>
        {entry.qty > 1 ? (
          <>
            <bdi className="num">{`${entry.qty}×`}</bdi>{'\u00a0'}
          </>
        ) : null}
        {entry.variantLabel ? `${entry.name} (${entry.variantLabel})` : entry.name}
      </bdi>,
    );
  });
  if (entries.length > max) {
    parts.push(
      ' ',
      <bdi key="more" className="num mor">{`+${entries.length - max}`}</bdi>,
    );
  }
  return parts;
}

export interface GuestQueueViewProps {
  locale: LocaleCode;
  notificationsEnabled: boolean;
  notifSound?: boolean;
  notifVib?: boolean;
  alarmMode?: boolean;
  alertSound?: import('@/lib/alert-sounds').AlertSoundId;
  queueRepository: QueueRepository;
  qrScannerBridge?: QrScannerBridge;
  alertsBridge?: QalartAlertsBridge;
  initialTicketState?: GuestTicketStateResponse | null;
  cachedTicketStates?: GuestTicketStateResponse[];
  onTicketStatesChange?: (states: GuestTicketStateResponse[]) => void;
  pendingDeepLinkJoin?: {
    details: PublicQueueLookupResponse;
    inviteToken?: string;
  } | null;
  onConsumeDeepLinkJoin?: () => void;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  onOpenDrawer?: () => void;
  onSurfaceChange?: (
    colorKey: import('@/v3/motion').SurfaceKey,
    cutoutSrc: string | null,
    framed?: boolean,
  ) => void;
  isOperatorJoinTab?: boolean;
  operatorJoinTitle?: string;
  onToggleNotifications?: (enabled: boolean) => void;
  onToggleSound?: (enabled: boolean) => void;
  openJoinRequestSeq?: number;
  openPassRequestSeq?: number;
  openScanRequestSeq?: number;
  onConsumeJoinRequest?: () => void;
  onConsumePassRequest?: () => void;
  onConsumeScanRequest?: () => void;
  onViewChange?: (view: 'home' | 'menu' | 'pass') => void;
  onSwitchToOperator?: () => void;
  onOpenSettings?: () => void;
  onTicketCompleted?: () => void;
  onGuestActivityChange?: (activity: {
    isScanning: boolean;
    isJoining: boolean;
    hasActiveSubQueuePicker: boolean;
    hasTurnAlert: boolean;
    hasOpenOverlay: boolean;
    hasActivePass: boolean;
    canOrderMenu: boolean;
  }) => void;
  lifecycleSlot?: ReactNode;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
}

function formatJoinedTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function waitMinutesLabel(minutes: number, locale: LocaleCode): string {
  const category = new Intl.PluralRules(locale).select(minutes);
  const key =
    category === 'zero'
      ? 'guest.waitMinutesZero'
      : category === 'one'
        ? 'guest.waitMinutesOne'
        : category === 'two'
          ? 'guest.waitMinutesTwo'
          : category === 'few'
            ? 'guest.waitMinutesFew'
            : category === 'many'
              ? 'guest.waitMinutesMany'
              : 'guest.waitMinutesOther';
  return t(locale, key).replace('{count}', String(minutes));
}

function mapGuestError(locale: LocaleCode, err: unknown): string {
  if (err instanceof D1AdapterError) {
    if (err.status === 401) return t(locale, 'auth.sessionExpired');
    if (err.status === 404) return t(locale, 'guest.errorNotFound');
    if (err.status === 403) return t(locale, 'guest.errorBanned');
    if (err.status === 409) {
      const msg = err.message.toLowerCase();
      if (msg.includes('different main queue')) return t(locale, 'subq.errorWrongQueue');
      if (msg.includes('occupied')) return t(locale, 'subq.errorOccupied');
      if (msg.includes('hidden')) return t(locale, 'subq.errorHidden');
      if (msg.includes('sub-queue') && (msg.includes('capacity') || msg.includes('full'))) {
        return t(locale, 'subq.errorFull');
      }
      if (msg.includes('called or closed')) return t(locale, 'subq.switchLocked');
      if (msg.includes('paused')) return t(locale, 'guest.errorPaused');
      if (msg.includes('closed')) return t(locale, 'guest.errorClosed');
      if (msg.includes('capacity') || msg.includes('full')) return t(locale, 'guest.errorFull');
      return err.message;
    }
    if (err.status === 400) return t(locale, 'guest.errorInvalidCode');
  }
  return t(locale, 'queue.errorGeneric');
}

function statusChipTone(status: string): string {
  if (status === 'called' || status === 'en_route') return 'mint';
  if (status === 'completed') return 'sky';
  if (status === 'cancelled') return 'danger';
  return 'butter';
}

/** The menu lies over the ticket, the ticket over the list. */
const VIEW_DEPTH = { home: 0, pass: 1, menu: 2 } as const;

export function GuestQueueView({
  locale,
  notificationsEnabled,
  notifSound = true,
  notifVib = true,
  alarmMode = false,
  alertSound,
  queueRepository,
  qrScannerBridge = capacitorQrScannerBridge,
  alertsBridge = capacitorAlertsBridge,
  initialTicketState = null,
  cachedTicketStates,
  onTicketStatesChange,
  pendingDeepLinkJoin = null,
  onConsumeDeepLinkJoin,
  searchQuery = '',
  onSearchQueryChange,
  onOpenDrawer,
  onSurfaceChange,
  isOperatorJoinTab = false,
  operatorJoinTitle,
  onToggleNotifications,
  onToggleSound,
  openJoinRequestSeq = 0,
  openPassRequestSeq = 0,
  openScanRequestSeq = 0,
  onConsumeJoinRequest,
  onConsumePassRequest,
  onConsumeScanRequest,
  onViewChange,
  onTicketCompleted,
  onGuestActivityChange,
  lifecycleSlot,
  backHandlerRef,
}: GuestQueueViewProps) {
  const [view, setViewState] = useState<'home' | 'menu' | 'pass'>(
    initialTicketState || openPassRequestSeq > 0 ? 'pass' : 'home',
  );
  const shownViewRef = useRef<'home' | 'menu' | 'pass'>(view);
  const viewMoveRef = useRef<'forward' | 'back'>('forward');
  const setView = useCallback(
    (next: 'home' | 'menu' | 'pass') => {
      setViewState(next);
      onViewChange?.(next);
    },
    [onViewChange],
  );
  const [searchOpen, setSearchOpen] = useState(Boolean(searchQuery.trim()));
  const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery);
  const effectiveSearch = onSearchQueryChange ? searchQuery : localSearchQuery;
  const setEffectiveSearch = (next: string) => {
    setLocalSearchQuery(next);
    onSearchQueryChange?.(next);
  };
  useEffect(() => {
    setLocalSearchQuery(searchQuery);
    if (searchQuery.trim()) setSearchOpen(true);
  }, [searchQuery]);
  const [joinSheetOpen, setJoinSheetOpen] = useState(false);
  const [pendingMenu, setPendingMenu] = useState<{
    mode: 'join' | 'change_request';
    lookup: PublicQueueLookupResponse | null;
    targetCode: string;
    subQueue: PublicSubQueue | null;
    catalog: PublicCatalogResponse;
    inviteToken?: string;
  } | null>(null);
  const [code, setCode] = useState('');
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [enRouteBusy, setEnRouteBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [changeAnswer, setChangeAnswer] = useState<string | null>(null);
  const pendingChangeRef = useRef<{ id: string; items: string } | null>(null);
  const [ticketStates, setTicketStates] = useState<GuestTicketStateResponse[]>(() => {
    if (initialTicketState) return [initialTicketState];
    if (cachedTicketStates && cachedTicketStates.length > 0) return cachedTicketStates;
    return [];
  });
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    initialTicketState?.ticket.id ?? null,
  );
  const ticketState =
    (selectedTicketId
      ? ticketStates.find((s) => s.ticket.id === selectedTicketId)
      : undefined) ??
    ticketStates.find(
      (s) =>
        s.ticket.status === 'waiting' ||
        s.ticket.status === 'called' ||
        s.ticket.status === 'en_route',
    ) ??
    ticketStates.find((s) => s.ticket.status === 'completed') ??
    ticketStates[0] ??
    null;

  const setTicketState = useCallback(
    (next: GuestTicketStateResponse | null, selectIt = true) => {
      if (next === null) {
        const targetId = selectedTicketId ?? ticketState?.ticket.id ?? null;
        if (!targetId) {
          setTicketStates([]);
          setSelectedTicketId(null);
          return;
        }
        setTicketStates((prev) => prev.filter((s) => s.ticket.id !== targetId));
        setSelectedTicketId((prev) => (prev === targetId ? null : prev));
        return;
      }
      setTicketStates((prev) => {
        const idx = prev.findIndex((s) => s.ticket.id === next.ticket.id);
        if (idx === -1) return [next, ...prev];
        const copy = prev.slice();
        copy[idx] = next;
        return copy;
      });
      if (selectIt) {
        setSelectedTicketId(next.ticket.id);
      }
    },
    [selectedTicketId, ticketState?.ticket.id],
  );

  const removeTicketState = useCallback((ticketId: string) => {
    setTicketStates((prev) => prev.filter((s) => s.ticket.id !== ticketId));
    setSelectedTicketId((prev) => (prev === ticketId ? null : prev));
  }, []);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [passMenuOpen, setPassMenuOpen] = useState(false);
  const passPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passLongPressedRef = useRef(false);
  const [turnOverlayOpen, setTurnOverlayOpen] = useState(false);
  const [turnOverlayTicketId, setTurnOverlayTicketId] = useState<string | null>(null);
  const [turnReveal, setTurnReveal] = useState(false);
  const turnAlertMountedRef = useRef(false);
  const turnRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenCallKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    return () => {
      if (turnRevealTimerRef.current !== null) {
        clearTimeout(turnRevealTimerRef.current);
        turnRevealTimerRef.current = null;
      }
    };
  }, []);
  const ticketStatesRef = useRef<GuestTicketStateResponse[]>(ticketStates);
  ticketStatesRef.current = ticketStates;
  const registeredAlertKeysRef = useRef<Map<string, string>>(new Map());
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  
  const [pickerState, setPickerState] = useState<PublicQueueLookupResponse | null>(null);
  const [pickerInviteToken, setPickerInviteToken] = useState<string | undefined>(undefined);
  const [, setCatalogTick] = useState(0);
  const catalogCacheRef = useRef<Map<string, PublicCatalogResponse | null>>(new Map());
  const activeCatalogCodeRef = useRef<string | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchCode, setSwitchCode] = useState('');
  const [pendingSwitch, setPendingSwitch] = useState<{
    label: string;
    input: SwitchSubQueueInput;
  } | null>(null);
  const ticketTokenRef = useRef<string | null>(
    initialTicketState?.ticketToken ?? ticketState?.ticketToken ?? null,
  );
  const sseRef = useRef<SseClientHandle | null>(null);
  const lastSeenVersionRef = useRef<number | null>(
    initialTicketState?.queue.version ?? ticketState?.queue.version ?? null,
  );
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localeRef = useRef<LocaleCode>(locale);
  const alarmModeRef = useRef<boolean>(alarmMode);
  const fcmTokenRef = useRef<string | null>(null);
  const lastRegisteredAlertKeyRef = useRef<string | null>(null);
  const [fcmToken, setFcmToken] = useState<string | null>(null);

  useEffect(() => {
    if (initialTicketState) {
      ticketTokenRef.current = initialTicketState.ticketToken;
      setTicketState(initialTicketState);
      setView('pass');
    }
  }, [initialTicketState, setView]);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  useEffect(() => {
    alarmModeRef.current = alarmMode;
  }, [alarmMode]);

  useEffect(() => {
    fcmTokenRef.current = fcmToken;
  }, [fcmToken]);

  useEffect(() => {
    let cancelled = false;
    void alertsBridge.getFcmToken().then((token) => {
      if (!cancelled && token) {
        fcmTokenRef.current = token;
        setFcmToken(token);
      }
    });
    const unsubscribe = alertsBridge.onFcmTokenRefreshed(({ token }) => {
      if (!cancelled && token) {
        fcmTokenRef.current = token;
        setFcmToken(token);
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [alertsBridge]);

  useEffect(() => {
    ticketTokenRef.current = ticketState?.ticketToken ?? null;
  }, [ticketState?.ticketToken]);

  const cancelScheduledRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const updateLastSeenVersion = useCallback((version: number) => {
    if (typeof version === 'number' && Number.isFinite(version)) {
      if (lastSeenVersionRef.current === null || version > lastSeenVersionRef.current) {
        lastSeenVersionRef.current = version;
      }
    }
    sseRef.current?.updateLastSeenVersion(version);
  }, []);

  const silentRefreshGuestTicket = useCallback(
    async (ticketId: string) => {
      const matched = ticketStatesRef.current.find((s) => s.ticket.id === ticketId);
      const token =
        matched?.ticketToken ??
        (ticketState?.ticket.id === ticketId ? ticketTokenRef.current : null);
      if (!token) return;
      try {
        const refreshed = fcmTokenRef.current
          ? await queueRepository.getGuestTicketState(ticketId, token, {
              fcmToken: fcmTokenRef.current,
              alarmMode: alarmModeRef.current,
              locale: localeRef.current,
            })
          : await queueRepository.getGuestTicketState(ticketId, token);
        if (ticketState?.ticket.id === ticketId) {
          updateLastSeenVersion(refreshed.queue.version);
          ticketTokenRef.current = refreshed.ticketToken;
        }
        setTicketState(refreshed, false);
        void saveGuestTicketSession({
          ticketId: refreshed.ticket.id,
          ticketToken: refreshed.ticketToken,
        });
      } catch (err) {
        if (err instanceof D1AdapterError && (err.status === 401 || err.status === 403 || err.status === 404)) {
          if (ticketState?.ticket.id === ticketId) {
            cancelScheduledRefresh();
            sseRef.current?.close();
            sseRef.current = null;
            lastSeenVersionRef.current = null;
            ticketTokenRef.current = null;
            setView('home');
          }
          removeTicketState(ticketId);
          setError(mapGuestError(localeRef.current, err));
          void removeGuestTicketSession(ticketId);
        }
      }
    },
    [
      cancelScheduledRefresh,
      queueRepository,
      removeTicketState,
      setTicketState,
      setView,
      ticketState?.ticket.id,
      updateLastSeenVersion,
    ],
  );

  const scheduleSilentRefresh = useCallback(
    (ticketId: string) => {
      cancelScheduledRefresh();
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null;
        void silentRefreshGuestTicket(ticketId);
      }, 300);
    },
    [cancelScheduledRefresh, silentRefreshGuestTicket],
  );

  // Restore ALL saved Guest tickets once on mount (zero polling).
  const hasCachedList = Boolean(cachedTicketStates && cachedTicketStates.length > 0);
  const [sessionResolved, setSessionResolved] = useState<boolean>(
    Boolean(initialTicketState) || hasCachedList,
  );
  useEffect(() => {
    if (initialTicketState || hasCachedList) {
      setSessionResolved(true);
      return;
    }
    let cancelled = false;
    void loadGuestTicketSessions()
      .then(async (sessions) => {
        if (sessions.length === 0 || cancelled) return;
        const settled = await Promise.allSettled(
          sessions.map(async (session) => ({
            session,
            refreshed: await queueRepository.getGuestTicketState(
              session.ticketId,
              session.ticketToken,
            ),
          })),
        );
        if (cancelled) return;
        const loaded: GuestTicketStateResponse[] = [];
        for (let i = 0; i < settled.length; i += 1) {
          const item = settled[i]!;
          const sess = sessions[i]!;
          if (item.status === 'fulfilled') {
            const { refreshed } = item.value;
            if (refreshed.ticket.status === 'cancelled') {
              void removeGuestTicketSession(refreshed.ticket.id);
              continue;
            }
            loaded.push(refreshed);
            void saveGuestTicketSession({
              ticketId: refreshed.ticket.id,
              ticketToken: refreshed.ticketToken,
            });
          } else {
            const err = item.reason;
            if (
              err instanceof D1AdapterError &&
              (err.status === 401 || err.status === 403 || err.status === 404)
            ) {
              void removeGuestTicketSession(sess.ticketId);
            }
          }
        }
        if (loaded.length > 0) {
          setTicketStates((prev) => {
            const map = new Map<string, GuestTicketStateResponse>();
            for (const st of loaded) map.set(st.ticket.id, st);
            for (const st of prev) if (!map.has(st.ticket.id)) map.set(st.ticket.id, st);
            return Array.from(map.values());
          });
        }
      })
      .finally(() => {
        if (!cancelled) setSessionResolved(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hasCachedList, initialTicketState, queueRepository]);

  useEffect(() => {
    if (!sessionResolved || !onTicketStatesChange) return;
    onTicketStatesChange(ticketStates);
  }, [onTicketStatesChange, sessionResolved, ticketStates]);

  const onSurfaceChangeRef = useRef(onSurfaceChange);
  onSurfaceChangeRef.current = onSurfaceChange;
  const firstActivePassForSurface =
    ticketStates.find(
      (st) =>
        st.ticket.status === 'waiting' ||
        st.ticket.status === 'called' ||
        st.ticket.status === 'en_route',
    ) ??
    ticketStates
      .filter((st) => st.ticket.status === 'completed')
      .sort((a, b) => (b.ticket.completedAtMs ?? 0) - (a.ticket.completedAtMs ?? 0))[0] ??
    null;
  useEffect(() => {
    const cb = onSurfaceChangeRef.current;
    if (!cb || !sessionResolved) return;
    if (!firstActivePassForSurface) {
      cb('a', null, false);
      return;
    }
    const tk = firstActivePassForSurface.ticket;
    const isStd = firstActivePassForSurface.store?.queueMode === 'standard';
    const look = lookForTicket(
      {
        id: tk.id,
        ticketSeq: tk.ticketSeq,
        subQueueId: firstActivePassForSurface.subQueue?.id ?? null,
        orderItems: tk.orderItems ?? null,
      },
      [],
      firstActivePassForSurface.store?.specialty ?? null,
      { standard: isStd },
    );
    cb(look.colorKey, isStd ? null : look.cutout, !isStd && look.framed === true);
  }, [firstActivePassForSurface, sessionResolved]);

  const [isScanning, setIsScanning] = useState(false);
  const [scannerPhase, setScannerPhase] = useState<GuestScannerPhase | null>(null);
  const [scannerTorch, setScannerTorch] = useState(false);
  const scannerOpen = scannerPhase !== null;
  const completedRecordedRef = useRef<Set<string>>(new Set());
  const archivedSavedRef = useRef<Set<string>>(new Set());
  const prevTicketStatusRef = useRef<{ id: string; status: string } | null>(null);

  const applyScanResult = async (result: QrScanResult) => {
    if (!('code' in result)) {
      if ('pending' in result) return;
      if ('invalid' in result && result.invalid) {
        setScannerPhase('invalid');
        return;
      }
      if (result.cancelled) {
        setScannerPhase(null);
        setScannerTorch(false);
        return;
      }
      if ('cameraDenied' in result && result.cameraDenied) {
        // Android stops asking after the second refusal, so say why nothing opened.
        setScannerPhase(null);
        setScannerTorch(false);
        setScanNotice(t(locale, 'scanner.cameraDenied'));
        setCameraDenied(true);
        setJoinSheetOpen(true);
        return;
      }
      if ('unavailable' in result && result.unavailable) {
        setScanNotice(t(locale, 'scanner.unavailable'));
        setScannerPhase('unavailable');
        return;
      }
      setScannerPhase(null);
      setScannerTorch(false);
      codeInputRef.current?.focus();
      return;
    }

    setScannerPhase(null);
    setScannerTorch(false);
    setBusy(true);
    try {
      const details =
        typeof queueRepository.lookupPublicQueueDetails === 'function'
          ? await queueRepository.lookupPublicQueueDetails(result.code)
          : null;

      if (details?.store?.queueMode === 'product_menu') {
        if (
          !details.matchedSubQueue &&
          details.subQueuePickerEnabled &&
          details.availableSubQueues.length > 0
        ) {
          setJoinSheetOpen(false);
          setPickerInviteToken(result.inviteToken);
          setPickerState(details);
          return;
        }
        await openJoinMenu(details, result.code, details.matchedSubQueue ?? null, result.inviteToken);
        return;
      }

      const guestDeviceId = await getOrCreateGuestDeviceId();
      const joined = await queueRepository.joinQueueAsGuest({
        code: result.code,
        guestDeviceId,
        ...(result.inviteToken ? { inviteToken: result.inviteToken } : {}),
        ...(guestName.trim() ? { guestName: guestName.trim() } : {}),
        locale,
      });
      ticketTokenRef.current = joined.ticketToken;
      updateLastSeenVersion(joined.queue.version);
      setTicketState(joined);
      await saveGuestTicketSession({
        ticketId: joined.ticket.id,
        ticketToken: joined.ticketToken,
      });
      setJoinSheetOpen(false);
      setView('pass');
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleScanQr = async () => {
    setError(null);
    setScanNotice(null);
    setCameraDenied(false);
    setScannerTorch(false);
    setScannerPhase('prompt');
    setIsScanning(true);
    let result: QrScanResult | null = null;
    try {
      result = await qrScannerBridge.scanJoinCode({
        promptText: t(locale, 'scanner.prompt'),
        invalidQrText: t(locale, 'scanner.invalidQr'),
        manualFallbackText: t(locale, 'scanner.manualFallback'),
        torchText: t(locale, 'scanner.torch'),
        closeText: t(locale, 'scanner.close'),
      });
    } finally {
      setIsScanning(false);
    }
    if (result) await applyScanResult(result);
  };

  const handleScannerFrameTap = () => {
    if (!qrScannerBridge.captureFrame) {
      if (!isScanning) void handleScanQr();
      return;
    }
    const result = qrScannerBridge.captureFrame();
    if (result) void applyScanResult(result);
  };

  const handleScannerManualFallback = () => {
    setScannerPhase(null);
    setScannerTorch(false);
    codeInputRef.current?.focus();
  };

  useEffect(() => {
    if (openJoinRequestSeq > 0) {
      setError(null);
      setJoinSheetOpen(true);
      onConsumeJoinRequest?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openJoinRequestSeq]);

  useEffect(() => {
    if (openPassRequestSeq > 0) {
      setView('pass');
      onConsumePassRequest?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPassRequestSeq, setView]);

  useEffect(() => {
    if (openScanRequestSeq > 0) {
      void handleScanQr();
      onConsumeScanRequest?.();
    }
    // Trigger strictly when parent increments openScanRequestSeq.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openScanRequestSeq]);

  // Hand off confirmed external deep links requiring Sub-Queue Picker or Product Menu Mode
  // so Guest completes selection before creating any Ticket (zero ghost tickets).
  useEffect(() => {
    if (!pendingDeepLinkJoin) return;
    const { details, inviteToken } = pendingDeepLinkJoin;
    onConsumeDeepLinkJoin?.();
    setError(null);
    setJoinSheetOpen(false);
    if (
      !details.matchedSubQueue &&
      details.subQueuePickerEnabled &&
      details.availableSubQueues.length > 0
    ) {
      setView('home');
      setPickerInviteToken(inviteToken);
      setPickerState(details);
      return;
    }
    if (details.store?.queueMode === 'product_menu') {
      setBusy(true);
      void openJoinMenu(
        details,
        details.matchedSubQueue?.code ?? details.queue.code,
        details.matchedSubQueue ?? null,
        inviteToken,
      )
        .catch((err) => {
          setError(mapGuestError(localeRef.current, err));
        })
        .finally(() => {
          setBusy(false);
        });
    }
    // Trigger strictly when a new pendingDeepLinkJoin handoff arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDeepLinkJoin, onConsumeDeepLinkJoin]);

  const completeJoin = async (
    targetCode: string,
    subQueueId?: string,
    orderItems?: OrderItemInput[],
    inviteToken?: string,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const guestDeviceId = await getOrCreateGuestDeviceId();
      const joined = await queueRepository.joinQueueAsGuest({
        code: targetCode,
        guestDeviceId,
        ...(inviteToken ? { inviteToken } : {}),
        ...(guestName.trim() ? { guestName: guestName.trim() } : {}),
        ...(subQueueId ? { subQueueId } : {}),
        ...(orderItems && orderItems.length > 0 ? { orderItems } : {}),
        locale,
      });
      ticketTokenRef.current = joined.ticketToken;
      updateLastSeenVersion(joined.queue.version);
      setTicketState(joined);
      try {
        await saveGuestTicketSession({
          ticketId: joined.ticket.id,
          ticketToken: joined.ticketToken,
        });
      } finally {
        // Together with the new view, so the list does not flash up between menu and ticket.
        setPickerState(null);
        setPickerInviteToken(undefined);
        setPendingMenu(null);
      }
      setJoinSheetOpen(false);
      setView('pass');
    } catch (err) {
      setPickerState(null);
      setPickerInviteToken(undefined);
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  /** Browse Catalog first in Product Menu Mode — creates ZERO ghost tickets until confirmed. */
  const openJoinMenu = async (
    details: PublicQueueLookupResponse,
    targetCode: string,
    subQueue: PublicSubQueue | null,
    inviteToken?: string,
  ) => {
    const cachedCatalog = catalogCacheRef.current.get(targetCode);
    const fetchCatalog = queueRepository.getPublicCatalogByQueueCode?.bind(queueRepository);
    const catalog =
      cachedCatalog ??
      (fetchCatalog
        ? ((await fetchCatalog(targetCode)) ?? {
            operatorId: details.queue.code,
            categories: [],
            items: [],
          })
        : { operatorId: details.queue.code, categories: [], items: [] });
    if (!cachedCatalog && catalog) catalogCacheRef.current.set(targetCode, catalog);
    setPickerState(null);
    setPickerInviteToken(undefined);
    setJoinSheetOpen(false);
    setPendingMenu({
      mode: 'join',
      lookup: details,
      targetCode,
      subQueue,
      catalog,
      inviteToken,
    });
    setView('menu');
  };

  const openChangeRequestMenu = async () => {
    if (!ticketState) return;
    setError(null);
    setBusy(true);
    try {
      const cachedCatalog = catalogCacheRef.current.get(ticketState.queue.code);
      const fetchCatalog = queueRepository.getPublicCatalogByQueueCode?.bind(queueRepository);
      const catalog =
        cachedCatalog ??
        (fetchCatalog
          ? ((await fetchCatalog(ticketState.queue.code)) ?? {
              operatorId: ticketState.queue.code,
              categories: [],
              items: [],
            })
          : { operatorId: ticketState.queue.code, categories: [], items: [] });
      if (!cachedCatalog && catalog) catalogCacheRef.current.set(ticketState.queue.code, catalog);
      setPendingMenu({
        mode: 'change_request',
        lookup: null,
        targetCode: ticketState.queue.code,
        subQueue: ticketState.subQueue ?? null,
        catalog,
      });
      setView('menu');
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitChangeRequest = async (items: OrderItemInput[]) => {
    if (!ticketState || typeof queueRepository.submitTicketChangeRequest !== 'function') return;
    setError(null);
    setBusy(true);
    try {
      const updated = await queueRepository.submitTicketChangeRequest(
        ticketState.ticket.id,
        ticketState.ticketToken,
        items,
      );
      ticketTokenRef.current = updated.ticketToken;
      sseRef.current?.updateLastSeenVersion(updated.queue.version);
      setTicketState(updated);
      setPendingMenu(null);
      setView('pass');
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelChangeRequest = async () => {
    if (!ticketState || typeof queueRepository.cancelTicketChangeRequest !== 'function') return;
    setError(null);
    setBusy(true);
    try {
      pendingChangeRef.current = null;
      const updated = await queueRepository.cancelTicketChangeRequest(
        ticketState.ticket.id,
        ticketState.ticketToken,
      );
      ticketTokenRef.current = updated.ticketToken;
      sseRef.current?.updateLastSeenVersion(updated.queue.version);
      pendingChangeRef.current = null;
      setTicketState(updated);
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = normalizeQueueCode(code);
    if (!normalized) {
      setError(t(locale, 'guest.errorInvalidCode'));
      return;
    }
    setBusy(true);
    try {
      const details =
        typeof queueRepository.lookupPublicQueueDetails === 'function'
          ? await queueRepository.lookupPublicQueueDetails(normalized)
          : null;

      // The server reopens an active ticket even while its queue is paused.
      const holdsTicketHere = ticketStatesRef.current.some(
        (entry) =>
          entry.queue.id === details?.queue.id &&
          ['waiting', 'called', 'en_route'].includes(entry.ticket.status),
      );
      if (details?.queue.status === 'paused' && !holdsTicketHere) {
        setError(t(locale, 'guest.errorPaused'));
        return;
      }
      if (details?.queue.status === 'closed') {
        setError(t(locale, 'guest.errorClosed'));
        return;
      }

      // If waiting Guest enters another Sub-Queue code of the same Main Queue,
      // route through the fair move-to-back switch confirmation instead of reopening silently.
      if (
        ticketState?.ticket.status === 'waiting' &&
        details?.matchedSubQueue &&
        details.queue.id === ticketState.queue.id &&
        details.matchedSubQueue.id !== ticketState.ticket.subQueueId
      ) {
        setJoinSheetOpen(false);
        setView('pass');
        setPendingSwitch({
          label: details.matchedSubQueue.name,
          input: { targetSubQueueCode: details.matchedSubQueue.code },
        });
        return;
      }

      if (
        details &&
        !details.matchedSubQueue &&
        details.subQueuePickerEnabled &&
        details.availableSubQueues.length > 0
      ) {
        setJoinSheetOpen(false);
        setPickerInviteToken(undefined);
        setPickerState(details);
        return;
      }

      if (details?.store?.queueMode === 'product_menu') {
        await openJoinMenu(details, normalized, details.matchedSubQueue ?? null);
        return;
      }

      await completeJoin(normalized);
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSwitch = async () => {
    if (!ticketState || !pendingSwitch) return;
    setError(null);
    setBusy(true);
    try {
      const switched = await queueRepository.switchTicketSubQueue(
        ticketState.ticket.id,
        ticketState.ticketToken,
        pendingSwitch.input,
      );
      ticketTokenRef.current = switched.ticketToken;
      updateLastSeenVersion(switched.queue.version);
      setTicketState(switched);
      await saveGuestTicketSession({
        ticketId: switched.ticket.id,
        ticketToken: switched.ticketToken,
      });
      setPendingSwitch(null);
      setSwitchOpen(false);
      setSwitchCode('');
      setCode('');
      setJoinSheetOpen(false);
      setView('pass');
    } catch (err) {
      setPendingSwitch(null);
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    if (!ticketState) return;
    setError(null);
    setBusy(true);
    try {
      const refreshed = await queueRepository.getGuestTicketState(
        ticketState.ticket.id,
        ticketState.ticketToken,
      );
      ticketTokenRef.current = refreshed.ticketToken;
      updateLastSeenVersion(refreshed.queue.version);
      setTicketState(refreshed);
      await saveGuestTicketSession({
        ticketId: refreshed.ticket.id,
        ticketToken: refreshed.ticketToken,
      });
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!ticketState) return;
    setError(null);
    setBusy(true);
    try {
      const cancelled = await queueRepository.cancelGuestTicket(
        ticketState.ticket.id,
        ticketState.ticketToken,
      );
      setTicketState(cancelled);
      await removeGuestTicketSession(cancelled.ticket.id);
      setConfirmCancel(false);
    } catch (err) {
      setError(mapGuestError(locale, err));
    } finally {
      setBusy(false);
    }
  };

  const activeTicket = ticketState?.ticket ?? null;
  const activeQueue = ticketState?.queue ?? null;
  const activeStore = ticketState?.store ?? null;
  const specMeta = getSpecialtyMeta(activeStore?.specialty);
  const activeSubQueue = ticketState?.subQueue ?? null;
  const isWaiting = activeTicket?.status === 'waiting';
  const pickerEnabled = Boolean(ticketState?.subQueuePickerEnabled);
  const canSwitchSubQueue = isWaiting;
  const switchOptions: PublicSubQueue[] = pickerEnabled
    ? (ticketState?.availableSubQueues ?? [])
    : [];
  const isTerminal =
    activeTicket?.status === 'completed' || activeTicket?.status === 'cancelled';

  const clearPassPressTimer = useCallback(() => {
    if (passPressTimerRef.current !== null) {
      clearTimeout(passPressTimerRef.current);
      passPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearPassPressTimer(), [clearPassPressTimer]);

  const confirmCancelVisible = Boolean(
    view === 'pass' && ticketState && activeTicket && activeQueue && confirmCancel,
  );
  const pendingSwitchVisible = Boolean(canSwitchSubQueue && pendingSwitch);
  const switchSheetVisible = Boolean(canSwitchSubQueue && switchOpen && !pendingSwitch);
  const pickerSheetVisible = Boolean(pickerState);
  const activeCatalogCode = pickerSheetVisible
    ? (pickerState?.queue.code ?? null)
    : switchSheetVisible
      ? (activeQueue?.code ?? null)
      : null;
  activeCatalogCodeRef.current = activeCatalogCode;

  useEffect(() => {
    if (!activeCatalogCode) return;
    if (catalogCacheRef.current.has(activeCatalogCode)) return;
    const fetchCatalog = queueRepository.getPublicCatalogByQueueCode?.bind(queueRepository);
    if (!fetchCatalog) return;
    let cancelled = false;
    void fetchCatalog(activeCatalogCode)
      .then((response) => {
        if (cancelled || activeCatalogCodeRef.current !== activeCatalogCode) return;
        catalogCacheRef.current.set(activeCatalogCode, response ?? null);
        setCatalogTick((n) => n + 1);
      })
      .catch(() => {
        if (cancelled || activeCatalogCodeRef.current !== activeCatalogCode) return;
        catalogCacheRef.current.set(activeCatalogCode, null);
        setCatalogTick((n) => n + 1);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCatalogCode, queueRepository]);

  const turnOverlayState =
    (turnOverlayTicketId
      ? ticketStates.find((s) => s.ticket.id === turnOverlayTicketId)
      : undefined) ??
    ticketStates.find((s) => s.ticket.status === 'called') ??
    ticketState;
  const turnOverlayVisible = Boolean(
    turnOverlayOpen && turnOverlayState && turnOverlayState.ticket.status === 'called',
  );
  // The alert lies above every page, so it answers the back button before them.
  useEffect(() => {
    if (!turnOverlayVisible) return undefined;
    return registerBackHandler(() => {
      alertsBridge.stopAlertFeedback();
      setTurnOverlayOpen(false);
      return true;
    });
  }, [alertsBridge, turnOverlayVisible]);
  // The scanner lies over the join sheet, so back closes it first.
  useBackHandler(scannerOpen, () => {
    setScannerPhase(null);
    setScannerTorch(false);
  });
  const hasOpenSheet =
    scannerOpen ||
    confirmCancelVisible ||
    passMenuOpen ||
    pendingSwitchVisible ||
    switchSheetVisible ||
    pickerSheetVisible ||
    joinSheetOpen;

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (scannerOpen) {
        setScannerPhase(null);
        setScannerTorch(false);
        return true;
      }
      if (confirmCancelVisible) {
        setConfirmCancel(false);
        return true;
      }
      if (passMenuOpen) {
        setPassMenuOpen(false);
        return true;
      }
      if (pendingSwitchVisible) {
        setPendingSwitch(null);
        return true;
      }
      if (switchSheetVisible) {
        setSwitchOpen(false);
        return true;
      }
      if (pickerSheetVisible) {
        setPickerState(null);
        setPickerInviteToken(undefined);
        return true;
      }
      if (joinSheetOpen) {
        setJoinSheetOpen(false);
        return true;
      }
      if (turnOverlayVisible) {
        alertsBridge.stopAlertFeedback();
        setTurnOverlayOpen(false);
        return true;
      }
      if (view === 'menu') {
        setPendingMenu(null);
        setError(null);
        setView(pendingMenu?.mode === 'join' ? 'home' : 'pass');
        return true;
      }
      if (view === 'pass') {
        setView('home');
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [
    alertsBridge,
    backHandlerRef,
    confirmCancelVisible,
    joinSheetOpen,
    passMenuOpen,
    pendingMenu?.mode,
    pendingSwitchVisible,
    pickerSheetVisible,
    scannerOpen,
    setView,
    switchSheetVisible,
    turnOverlayVisible,
    view,
  ]);

  useEffect(() => {
    if (!hasOpenSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy || turnOverlayVisible) return;
      if (scannerOpen) {
        setScannerPhase(null);
        setScannerTorch(false);
      } else if (confirmCancelVisible) {
        setConfirmCancel(false);
      } else if (passMenuOpen) {
        setPassMenuOpen(false);
      } else if (pendingSwitchVisible) {
        setPendingSwitch(null);
      } else if (switchSheetVisible) {
        setSwitchOpen(false);
      } else if (pickerSheetVisible) {
        setPickerState(null);
        setPickerInviteToken(undefined);
      } else if (joinSheetOpen) {
        setJoinSheetOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    busy,
    confirmCancelVisible,
    hasOpenSheet,
    joinSheetOpen,
    passMenuOpen,
    pendingSwitchVisible,
    pickerSheetVisible,
    scannerOpen,
    switchSheetVisible,
    turnOverlayVisible,
  ]);

  // Sync native Kotlin specialUse Foreground Service strictly while Guest holds an active Ticket.
  const activeTrackingId = activeTicket && !isTerminal ? activeTicket.id : null;
  const activeTrackingCode = activeTicket?.code ?? '';
  const activeTrackingAhead = ticketState?.aheadCount ?? 0;
  const activePassFlag = Boolean(
    activeTicket &&
      (activeTicket.status === 'waiting' ||
        activeTicket.status === 'called' ||
        activeTicket.status === 'en_route'),
  );
  const canOrderMenuFlag = Boolean(
    activeTicket?.status === 'waiting' && ticketState?.store?.queueMode === 'product_menu',
  );
  useEffect(() => {
    onGuestActivityChange?.({
      isScanning: isScanning || scannerOpen,
      isJoining: busy,
      hasActiveSubQueuePicker: pickerSheetVisible,
      hasTurnAlert: turnOverlayVisible,
      hasOpenOverlay: hasOpenSheet,
      hasActivePass: activePassFlag,
      canOrderMenu: canOrderMenuFlag,
    });
  }, [
    activePassFlag,
    busy,
    canOrderMenuFlag,
    hasOpenSheet,
    isScanning,
    onGuestActivityChange,
    pickerSheetVisible,
    scannerOpen,
    turnOverlayVisible,
  ]);

  // The owner's answer to a change request only makes the "pending" block go away, so say which
  // answer it was. A request the guest took back needs no message.
  useEffect(() => {
    const sign = (items: ReadonlyArray<{ itemId: string; variantId?: string | null; qty: number }>) =>
      items
        .map((it) => `${it.itemId}|${it.variantId ?? ''}|${it.qty}`)
        .sort()
        .join(',');
    const pending = pendingChangeRef.current;
    if (activeTicket?.pendingChange) {
      pendingChangeRef.current = {
        id: activeTicket.id,
        items: sign(activeTicket.pendingChange.items ?? []),
      };
      return;
    }
    pendingChangeRef.current = null;
    if (!pending || !activeTicket || pending.id !== activeTicket.id) return;
    if (activeTicket.status === 'completed' || activeTicket.status === 'cancelled') return;
    setChangeAnswer(
      sign(activeTicket.orderItems ?? []) === pending.items
        ? t(locale, 'order.changeAccepted')
        : t(locale, 'order.changeRefused'),
    );
  }, [activeTicket, locale]);

  // Persist completed/cancelled/closed passes locally for Guest Archive (bounded last 50 passes)
  // and report completed Tickets once per ID for lifecycle prompt cadence.
  useEffect(() => {
    if (!activeTicket || !activeQueue) {
      prevTicketStatusRef.current = null;
      return;
    }
    const prev = prevTicketStatusRef.current;
    prevTicketStatusRef.current = { id: activeTicket.id, status: activeTicket.status };

    const endedStatus: 'completed' | 'cancelled' | 'closed' | null =
      activeTicket.status === 'completed'
        ? 'completed'
        : activeTicket.status === 'cancelled'
          ? 'cancelled'
          : activeQueue.status === 'closed'
            ? 'closed'
            : null;
    if (!endedStatus) return;

    const saveKey = `${activeTicket.id}:${endedStatus}`;
    if (!archivedSavedRef.current.has(saveKey)) {
      archivedSavedRef.current.add(saveKey);
      void saveGuestArchivedPass({
        id: activeTicket.id,
        ticketCode: activeTicket.code,
        queueCode: activeQueue.code,
        queueName: activeQueue.name,
        storeName: activeStore?.displayName ?? activeQueue.name,
        subQueueName: activeSubQueue?.name ?? null,
        guestName: activeTicket.guestName,
        status: endedStatus,
        calledByIdentity: activeTicket.calledByIdentity ?? null,
        orderItems: activeTicket.orderItems ?? [],
        orderTotalMinor: activeTicket.orderTotalMinor ?? 0,
        currency: activeStore?.currency ?? 'USD',
        createdAtMs: activeTicket.createdAtMs,
        endedAtMs:
          activeTicket.completedAtMs ??
          activeTicket.cancelledAtMs ??
          Date.now(),
      });
    }

    const isLiveCompletionTransition =
      prev !== null && prev.id === activeTicket.id && prev.status !== 'completed';

    if (
      endedStatus === 'completed' &&
      !completedRecordedRef.current.has(activeTicket.id)
    ) {
      completedRecordedRef.current.add(activeTicket.id);
      if (isLiveCompletionTransition) {
        launchConfettiRain();
        onTicketCompleted?.();
      }
    }
  }, [
    activeQueue,
    activeStore?.currency,
    activeStore?.displayName,
    activeSubQueue?.name,
    activeTicket,
    locale,
    onTicketCompleted,
  ]);

  const activeTrackedList = useMemo(
    () =>
      ticketStates
        .filter(
          (s) =>
            (s.ticket.status === 'waiting' ||
              s.ticket.status === 'called' ||
              s.ticket.status === 'en_route') &&
            s.queue.status !== 'closed' &&
            Boolean(s.ticketToken),
        )
        .slice(0, 10),
    [ticketStates],
  );

  const activeTrackedSignature = useMemo(
    () =>
      activeTrackedList
        .map(
          (s) =>
            `${s.ticket.id}:${s.ticket.code}:${s.queue.name}:${s.aheadCount}:${s.ticket.status}:${alarmMode ? '1' : '0'}:${JSON.stringify(turnLookForNative(s, locale))}`,
        )
        .join('|'),
    [activeTrackedList, alarmMode, locale],
  );

  useEffect(() => {
    if (!sessionResolved) return;
    if (activeTrackedList.length === 0) {
      void alertsBridge.stopTicketTracking();
      return;
    }
    if (typeof alertsBridge.syncTrackedTickets === 'function') {
      void alertsBridge.syncTrackedTickets(
        activeTrackedList.map((s) => ({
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
      return;
    }
    const primary = activeTrackedList[0]!;
    void alertsBridge.startTicketTracking({
      ticketId: primary.ticket.id,
      ticketToken: primary.ticketToken,
      ticketCode: primary.ticket.code,
      queueName: primary.queue.name,
      aheadCount: primary.aheadCount ?? 0,
      status: primary.ticket.status,
      alarmMode,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrackedSignature, alertsBridge, sessionResolved]);

  // Register FCM token, alarmMode, and locale on EVERY active waiting/called/en_route Ticket (C-2).
  useEffect(() => {
    if (typeof queueRepository.updateGuestAlertPrefs !== 'function') return;
    for (const st of activeTrackedList) {
      const tid = st.ticket.id;
      const key = `${tid}|${fcmToken ?? ''}|${alarmMode ? '1' : '0'}|${locale}`;
      const prevKey = registeredAlertKeysRef.current.get(tid);
      if (prevKey === key) continue;
      if (!fcmToken && prevKey === undefined) {
        registeredAlertKeysRef.current.set(tid, key);
        continue;
      }
      registeredAlertKeysRef.current.set(tid, key);
      void queueRepository
        .updateGuestAlertPrefs(tid, st.ticketToken, {
          ...(fcmToken ? { fcmToken } : {}),
          alarmMode,
          locale,
        })
        .then((updated) => {
          if (ticketState?.ticket.id === updated.ticket.id) {
            ticketTokenRef.current = updated.ticketToken;
          }
          setTicketState(updated, false);
          void saveGuestTicketSession({
            ticketId: updated.ticket.id,
            ticketToken: updated.ticketToken,
          });
        })
        .catch(() => {
          if (registeredAlertKeysRef.current.get(tid) === key) {
            registeredAlertKeysRef.current.delete(tid);
          }
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTrackedSignature, alarmMode, fcmToken, locale, queueRepository]);

  // Listen for lock-screen "I'm on my way" broadcast events emitted by QalartAlertsPlugin.
  useEffect(() => {
    return alertsBridge.onEnRouteFromNotification((ev) => {
      setTurnOverlayOpen(false);
      setTurnOverlayTicketId(null);
      alertsBridge.stopAlertFeedback();
      if (ev.ticketId) {
        void silentRefreshGuestTicket(ev.ticketId);
      }
    });
  }, [alertsBridge, silentRefreshGuestTicket]);

  // Always show the Turn Alarm popup modal + chime/vibration whenever ANY active ticket is called (H-4).
  useEffect(() => {
    const firstEffectRun = !turnAlertMountedRef.current;
    turnAlertMountedRef.current = true;
    const calledEntry = ticketStates.find((s) => s.ticket.status === 'called');
    if (!calledEntry) {
      setTurnOverlayOpen(false);
      setTurnOverlayTicketId(null);
      setTurnReveal(false);
      return;
    }
    const callKey = `${calledEntry.ticket.id}|${calledEntry.ticket.eventSeq}`;
    if (seenCallKeysRef.current.has(callKey)) return;
    seenCallKeysRef.current.add(callKey);
    if (!firstEffectRun) {
      setTurnReveal(true);
      if (turnRevealTimerRef.current !== null) {
        clearTimeout(turnRevealTimerRef.current);
      }
      turnRevealTimerRef.current = setTimeout(() => {
        turnRevealTimerRef.current = null;
        setTurnReveal(false);
      }, 1900);
    }
    setTurnOverlayTicketId(calledEntry.ticket.id);
    setTurnOverlayOpen(true);
    if (notificationsEnabled) {
      playTurnChime(alertsBridge, alarmMode, {
        sound: notifSound,
        vibration: notifVib,
        ...(alertSound ? { soundId: alertSound } : {}),
      });
    }
  }, [alertSound, alertsBridge, notifSound, notifVib, notificationsEnabled, ticketStates]);

  // Served or removed while the app was closed: its "your turn" notification goes away on opening.
  const clearedAlertIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const { ticket } of ticketStates) {
      if (ticket.status !== 'completed' && ticket.status !== 'cancelled') continue;
      if (clearedAlertIdsRef.current.has(ticket.id)) continue;
      clearedAlertIdsRef.current.add(ticket.id);
      void alertsBridge.markEnRoute(ticket.id);
    }
  }, [alertsBridge, ticketStates]);

  const handleOnMyWay = async () => {
    const targetState = turnOverlayState ?? ticketState;
    if (!targetState) {
      setTurnOverlayOpen(false);
      setTurnOverlayTicketId(null);
      return;
    }
    const targetTicket = targetState.ticket;
    alertsBridge.stopAlertFeedback();
    setEnRouteBusy(true);
    setError(null);
    try {
      void alertsBridge.markEnRoute(targetTicket.id);
      if (typeof queueRepository.markTicketEnRoute === 'function') {
        const updated = await queueRepository.markTicketEnRoute(
          targetTicket.id,
          targetState.ticketToken,
        );
        ticketTokenRef.current = updated.ticketToken;
        updateLastSeenVersion(updated.queue.version);
        setTicketState(updated);
        await saveGuestTicketSession({
          ticketId: updated.ticket.id,
          ticketToken: updated.ticketToken,
        });
      }
      setTurnOverlayOpen(false);
      setTurnOverlayTicketId(null);
      setView('pass');
    } catch (err) {
      setError(mapGuestError(locale, err));
      setTurnOverlayOpen(false);
      setTurnOverlayTicketId(null);
    } finally {
      setEnRouteBusy(false);
    }
  };

  const renderScannerOverlay = () => {
    if (!scannerPhase) return null;
    const scannerMessage =
      scannerPhase === 'invalid'
        ? t(locale, 'scanner.invalidQr')
        : scannerPhase === 'unavailable'
          ? t(locale, 'scanner.unavailable')
          : t(locale, 'scanner.prompt');
    const scannerSpecialty =
      activeStore?.specialty ?? pendingMenu?.lookup?.store?.specialty ?? 'cafe_bakery';
    const scannerBackdropUrl = `/assets/library/c_${getSpecialtyMeta(scannerSpecialty).bizKey}0.webp`;
    return (
      <GuestScannerView
        locale={locale}
        phase={scannerPhase}
        backdropUrl={scannerBackdropUrl}
        message={scannerMessage}
        closeLabel={t(locale, 'scanner.close')}
        torchLabel={t(locale, 'scanner.torch')}
        manualFallbackLabel={t(locale, 'scanner.manualFallback')}
        torchOn={scannerTorch}
        onToggleTorch={() => setScannerTorch((value) => !value)}
        onFrameTap={handleScannerFrameTap}
        onManualFallback={handleScannerManualFallback}
        onClose={() => {
          setScannerPhase(null);
          setScannerTorch(false);
        }}
      />
    );
  };

  const renderTurnOverlay = () => {
    if (!turnOverlayOpen || !turnOverlayState || turnOverlayState.ticket.status !== 'called') {
      return null;
    }
    const tk = turnOverlayState.ticket;
    const q = turnOverlayState.queue;
    const st = turnOverlayState.store;
    return (
      <TurnAlertOverlay
        locale={locale}
        ticketCode={tk.code}
        callerIdentity={tk.calledByIdentity}
        queueName={q.name}
        storeName={st?.displayName ?? null}
        busy={enRouteBusy}
        specialty={st?.specialty ?? null}
        standard={st?.queueMode === 'standard'}
        reveal={turnReveal}
        ticketId={tk.id}
        ticketSeq={tk.ticketSeq}
        orderItems={tk.orderItems ?? null}
        onOnMyWay={() => void handleOnMyWay()}
        onDismiss={() => {
          alertsBridge.stopAlertFeedback();
          setTurnOverlayOpen(false);
          setTurnOverlayTicketId(null);
        }}
      />
    );
  };

  // Self-healing Guest SSE stream while Ticket is active (zero /api polling).
  const activeStreamTicketId = activeTicket && !isTerminal ? activeTicket.id : null;
  const hasAnyActiveTracked = activeTrackedList.length > 0;
  useEffect(() => {
    if (!hasAnyActiveTracked) {
      lastSeenVersionRef.current = null;
      return;
    }

    lastSeenVersionRef.current = activeQueue?.version ?? null;

    // On native Android, TicketLiveTrackingService is the SOLE Guest SSE owner for all 1..10 tickets.
    if (alertsBridge.isNativeAndroid()) {
      const unsubscribe = alertsBridge.onTicketStreamEvent((event) => {
        const targetId = event.ticketId || activeStreamTicketId;
        if (!targetId) return;
        const known = ticketStatesRef.current.some((s) => s.ticket.id === targetId);
        if (!known) return;
        if (event.type === 'ticket_called' || event.reason === 'reconnected') {
          cancelScheduledRefresh();
          void silentRefreshGuestTicket(targetId);
          return;
        }
        if (targetId === activeStreamTicketId && typeof event.version === 'number' && Number.isFinite(event.version)) {
          const last = lastSeenVersionRef.current;
          if (last !== null && event.version <= last) {
            return;
          }
          if (last !== null && event.version > last + 1) {
            lastSeenVersionRef.current = event.version;
            cancelScheduledRefresh();
            void silentRefreshGuestTicket(targetId);
            return;
          }
          lastSeenVersionRef.current = event.version;
        }
        scheduleSilentRefresh(targetId);
      });

      return () => {
        cancelScheduledRefresh();
        unsubscribe();
      };
    }

    if (!activeStreamTicketId) {
      return;
    }

    const baseUrl = getApiBaseUrl();
    if (!baseUrl) {
      return;
    }

    const handle = createSseClient({
      url: `${baseUrl}/v2/stream/tickets/${encodeURIComponent(activeStreamTicketId)}`,
      initialVersion: activeQueue?.version ?? null,
      skipInitialSync: true,
      getToken: async () => ticketTokenRef.current,
      onEvent: (event) => {
        if (typeof event.version === 'number' && Number.isFinite(event.version)) {
          lastSeenVersionRef.current = event.version;
        }
        scheduleSilentRefresh(activeStreamTicketId);
      },
      onSyncRequired: () => {
        cancelScheduledRefresh();
        void silentRefreshGuestTicket(activeStreamTicketId);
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
    // Keep stream open across sliding token refreshes & state updates for the same active ticket.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStreamTicketId, alertsBridge, cancelScheduledRefresh, scheduleSilentRefresh, silentRefreshGuestTicket]);

  const statusText = activeTicket
    ? activeTicket.status === 'called'
      ? t(locale, 'guest.statusCalled')
      : activeTicket.status === 'en_route'
        ? t(locale, 'guest.statusEnRoute')
        : activeTicket.status === 'completed'
          ? t(locale, 'guest.statusCompleted')
          : activeTicket.status === 'cancelled'
            ? t(locale, 'guest.statusCancelled')
            : t(locale, 'guest.statusWaiting')
    : '';

  const aheadCount = ticketState?.aheadCount ?? 0;
  const shownPeople = Math.min(aheadCount, 5);

  const renderJoinSheet = () => {
    if (!joinSheetOpen) return null;
    return (
      <GuestJoinSheetView
        open={joinSheetOpen}
        locale={locale}
        title={t(locale, 'guest.joinTitle')}
        scanQrLabel={t(locale, 'guest.scanQrBtn')}
        scanNotice={scanNotice}
        scanNoticeAction={
          cameraDenied
            ? {
                label: t(locale, 'scanner.openSettings'),
                onPress: () => void alertsBridge.openNotificationSettings('app_details'),
              }
            : null
        }
        codeLabel={t(locale, 'guest.codeLabel')}
        codePlaceholder={t(locale, 'guest.codePlaceholder')}
        nameLabel={t(locale, 'guest.nameLabel')}
        namePlaceholder={t(locale, 'guest.namePlaceholder')}
        joinLabel={t(locale, 'guest.joinBtn')}
        joiningLabel={t(locale, 'guest.joining')}
        code={code}
        guestName={guestName}
        busy={busy}
        error={error}
        codeInputRef={codeInputRef}
        onCodeChange={setCode}
        onNameChange={setGuestName}
        onScanQr={() => void handleScanQr()}
        onSubmit={(e) => void handleJoin(e)}
        onClose={() => setJoinSheetOpen(false)}
      />
    );
  };

  const renderSubQueueSheets = () => {
    const availabilityLabel = (av: 'open' | 'full' | 'occupied' | 'hidden') =>
      t(
        locale,
        av === 'full'
          ? 'subq.availabilityFull'
          : av === 'occupied'
            ? 'subq.availabilityOccupied'
            : av === 'hidden'
              ? 'subq.availabilityHidden'
              : 'subq.availabilityOpen',
      );
    const pickerQueues = (pickerState?.availableSubQueues ?? []).filter(
      (sq) => (sq.effectiveAvailability ?? sq.availability ?? 'open') !== 'hidden',
    );
    const pickerStandard = pickerState?.store?.queueMode === 'standard';
    const pickerCatalog = pickerState
      ? catalogCacheRef.current.get(pickerState.queue.code)
      : undefined;
    const pickerLooks = looksForBands(
      pickerQueues.map((sq) => sq.id),
      pickerStandard ? [] : (pickerCatalog?.items ?? []),
      pickerState?.store?.specialty,
    );
    const pickerHasPictures = !pickerStandard && Boolean(pickerCatalog);
    const pickerItems = pickerQueues.map((sq, index) => {
      const availability = sq.effectiveAvailability ?? sq.availability ?? 'open';
      const look = pickerLooks[index]!;
      return {
        id: sq.id,
        name: sq.name,
        code: sq.code,
        colorKey: look.colorKey,
        cutout: pickerHasPictures ? look.cutout : null,
        framed: look.framed,
        fallbackSrc: pickerHasPictures ? look.fallbackSrc : undefined,
        availability,
        availabilityLabel: availabilityLabel(availability),
        onSelect: () => {
          if (!pickerState) return;
          if (pickerState.store?.queueMode === 'product_menu') {
            void openJoinMenu(pickerState, pickerState.queue.code, sq, pickerInviteToken);
          } else {
            void completeJoin(pickerState.queue.code, sq.id, undefined, pickerInviteToken);
          }
        },
      };
    });
    const currentSubQueueId =
      ticketState?.ticket.subQueueId ?? ticketState?.subQueue?.id ?? null;
    const switchQueues = switchOptions.filter(
      (sq) => (sq.effectiveAvailability ?? sq.availability ?? 'open') !== 'hidden',
    );
    const switchStandard = activeStore?.queueMode === 'standard';
    const switchCatalog = activeQueue
      ? catalogCacheRef.current.get(activeQueue.code)
      : undefined;
    const switchLooks = looksForBands(
      switchQueues.map((sq) => sq.id),
      switchStandard ? [] : (switchCatalog?.items ?? []),
      activeStore?.specialty,
    );
    const switchHasPictures = !switchStandard && Boolean(switchCatalog);
    const switchItems = switchQueues.map((sq, index) => {
      const availability = sq.effectiveAvailability ?? sq.availability ?? 'open';
      const look = switchLooks[index]!;
      return {
        id: sq.id,
        name: sq.name,
        code: sq.code,
        colorKey: look.colorKey,
        cutout: switchHasPictures ? look.cutout : null,
        framed: look.framed,
        fallbackSrc: switchHasPictures ? look.fallbackSrc : undefined,
        availability,
        availabilityLabel: availabilityLabel(availability),
        current: sq.id === currentSubQueueId,
        onSelect: () => {
          setError(null);
          setPendingSwitch({
            label: sq.name,
            input: { targetSubQueueId: sq.id },
          });
        },
      };
    });
    const pickerStoreName =
      pickerState?.store?.displayName ||
      t(locale, getSpecialtyMeta(pickerState?.store?.specialty).nameKey);
    return (
      <>
        <GuestSubQueuePickerPage
          open={Boolean(pickerState)}
          locale={locale}
          title={t(locale, 'subq.pickerTitle')}
          subtitle={
            pickerState ? `${pickerStoreName} · ${pickerState.queue.name}` : ''
          }
          backLabel={t(locale, 'common.back')}
          items={pickerItems}
          onClose={() => {
            setPickerState(null);
            setPickerInviteToken(undefined);
          }}
        />

        <GuestSwitchSubQueuePage
          open={Boolean(canSwitchSubQueue && switchOpen && !pendingSwitch)}
          locale={locale}
          title={t(locale, 'subq.switchTitle')}
          backLabel={t(locale, 'common.back')}
          pickerEnabled={pickerEnabled}
          items={switchItems}
          codeLabel={t(locale, 'subq.switchCodeLabel')}
          codePlaceholder={t(locale, 'guest.codePlaceholder')}
          code={switchCode}
          error={error}
          submitLabel={pickerEnabled ? t(locale, 'subq.changeBtn') : t(locale, 'subq.switchByCodeBtn')}
          busy={busy}
          onCodeChange={setSwitchCode}
          onSubmitCode={() => {
            const normalized = normalizeQueueCode(switchCode);
            if (!normalized || normalized.length !== 6) {
              setError(t(locale, 'guest.errorInvalidCode'));
              return;
            }
            setError(null);
            const matched = (ticketState?.availableSubQueues ?? []).find(
              (sq) => sq.code.toUpperCase() === normalized,
            );
            setPendingSwitch({
              label: matched?.name ?? normalized,
              input: { targetSubQueueCode: normalized },
            });
          }}
          onClose={() => {
            setSwitchOpen(false);
            setError(null);
          }}
        />

        <GuestConfirmSwitchSheet
          open={Boolean(canSwitchSubQueue && pendingSwitch)}
          locale={locale}
          title={t(locale, 'subq.switchConfirmTitle')}
          highlight={pendingSwitch?.label ?? ''}
          body={t(locale, 'subq.switchConfirmBody')}
          cancelLabel={t(locale, 'common.cancel')}
          confirmLabel={t(locale, 'subq.switchConfirmBtn')}
          busy={busy}
          onCancel={() => setPendingSwitch(null)}
          onConfirm={() => void handleConfirmSwitch()}
        />
      </>
    );
  };

  // A live ticket stays in the queue, so it can only be left; filing it away is for finished ones.
  const canArchivePass = isTerminal || activeQueue?.status === 'closed';
  const renderPassMenuSheet = () => (
    <GuestPassMenuSheet
      open={Boolean(passMenuOpen && ticketState && activeTicket && activeQueue)}
      locale={locale}
      title={activeTicket ? PASS_MENU_LABELS[locale].title(activeTicket.code) : ''}
      openLabel={view === 'pass' ? undefined : PASS_MENU_LABELS[locale].open}
      archiveLabel={canArchivePass ? PASS_MENU_LABELS[locale].archive : undefined}
      leaveLabel={PASS_MENU_LABELS[locale].leave}
      showLeave={!isTerminal && view !== 'pass'}
      onOpen={() => {
        setPassMenuOpen(false);
        setView('pass');
      }}
      onArchive={() => {
        if (!activeTicket || !activeQueue) return;
        setPassMenuOpen(false);
        const archivedStatus: 'completed' | 'cancelled' | 'closed' =
          activeTicket.status === 'completed'
            ? 'completed'
            : activeTicket.status === 'cancelled'
              ? 'cancelled'
              : 'closed';
        void saveGuestArchivedPass({
          id: activeTicket.id,
          ticketCode: activeTicket.code,
          queueCode: activeQueue.code,
          queueName: activeQueue.name,
          storeName: activeStore?.displayName ?? activeQueue.name,
          subQueueName: activeSubQueue?.name ?? null,
          guestName: activeTicket.guestName,
          status: archivedStatus,
          calledByIdentity: activeTicket.calledByIdentity ?? null,
          orderItems: activeTicket.orderItems ?? [],
          orderTotalMinor: activeTicket.orderTotalMinor ?? 0,
          currency: activeStore?.currency ?? 'USD',
          createdAtMs: activeTicket.createdAtMs,
          endedAtMs:
            activeTicket.completedAtMs ??
            activeTicket.cancelledAtMs ??
            Date.now(),
        });
        removeTicketState(activeTicket.id);
        setCode('');
        setView('home');
        void removeGuestTicketSession(activeTicket.id);
      }}
      onLeave={() => {
        setPassMenuOpen(false);
        setView('pass');
        setConfirmCancel(true);
      }}
      onClose={() => setPassMenuOpen(false)}
    />
  );

  const shownView = view === 'menu' && !pendingMenu ? 'home' : view;
  if (shownViewRef.current !== shownView) {
    viewMoveRef.current = VIEW_DEPTH[shownView] > VIEW_DEPTH[shownViewRef.current] ? 'forward' : 'back';
    shownViewRef.current = shownView;
  }
  const stage = (shown: 'home' | 'menu' | 'pass', screen: ReactNode) => (
    <ScreenStage
      stageKey={`guest:${shown}`}
      direction={viewMoveRef.current}
      onSwipeBack={shown === 'home' ? undefined : () => void backHandlerRef?.current?.()}
    >
      {screen}
    </ScreenStage>
  );

  // ---------- GUEST MENU SUB-VIEW (1:1 renderGuestMenu, ZERO ghost tickets) ----------
  if (view === 'menu' && pendingMenu) {
    const isJoin = pendingMenu.mode === 'join';
    const menuCurrency =
      (isJoin ? pendingMenu.lookup?.store?.currency : activeStore?.currency) ?? 'USD';
    const menuQueueName = isJoin
      ? (pendingMenu.lookup?.queue.name ?? pendingMenu.targetCode)
      : (activeQueue?.name ?? pendingMenu.targetCode);
    const menuStoreName = isJoin
      ? (pendingMenu.lookup?.store?.displayName ?? menuQueueName)
      : (activeStore?.displayName ?? menuQueueName);
    const allowEmptyJoin = pendingMenu.lookup?.store?.allowJoinWithoutOrdering !== false;
    const canEditSubQueue =
      isJoin &&
      Boolean(pendingMenu.lookup?.subQueuePickerEnabled) &&
      (pendingMenu.lookup?.availableSubQueues.length ?? 0) > 0;

    return stage(
      'menu',
      <>
        <GuestMenuView
          mode={pendingMenu.mode}
          locale={locale}
          currency={menuCurrency}
          queueName={menuQueueName}
          storeName={menuStoreName}
          subQueueName={pendingMenu.subQueue?.name ?? null}
          specialty={isJoin ? pendingMenu.lookup?.store?.specialty : activeStore?.specialty}
          categories={pendingMenu.catalog.categories}
          items={pendingMenu.catalog.items}
          initialOrderItems={isJoin ? [] : (activeTicket?.orderItems ?? [])}
          allowJoinWithoutOrdering={allowEmptyJoin}
          busy={busy}
          error={error}
          onEditSubQueue={
            canEditSubQueue && pendingMenu.lookup
              ? () => {
                  const lookup = pendingMenu.lookup!;
                  const savedInviteToken = pendingMenu.inviteToken;
                  setView('home');
                  setPickerInviteToken(savedInviteToken);
                  setPickerState(lookup);
                }
              : undefined
          }
          onConfirm={(orderItems) => {
            if (isJoin) {
              void completeJoin(
                pendingMenu.targetCode,
                pendingMenu.subQueue?.id,
                orderItems,
                pendingMenu.inviteToken,
              );
            } else {
              void handleSubmitChangeRequest(orderItems);
            }
          }}
          onJoinWithoutOrdering={
            isJoin && allowEmptyJoin
              ? () =>
                  void completeJoin(
                    pendingMenu.targetCode,
                    pendingMenu.subQueue?.id,
                    undefined,
                    pendingMenu.inviteToken,
                  )
              : undefined
          }
          onBack={() => {
            setPendingMenu(null);
            setError(null);
            setView(isJoin ? 'home' : 'pass');
          }}
        />
        {renderSubQueueSheets()}
        {renderScannerOverlay()}
      </>,
    );
  }

  // ---------- GUEST PASS SUB-VIEW (v3 full-screen pass) ----------
  if (view === 'pass') {
    if (!ticketState || !activeTicket || !activeQueue) {
      const noTicketLook = lookForTicket(null, [], null, { standard: false });
      return stage(
        'pass',
        <GuestPassNoTicketView
          locale={locale}
          colorKey={noTicketLook.colorKey}
          textureUrl={noTicketLook.texture}
          backLabel={t(locale, 'common.back')}
          titleLabel={t(locale, 'nav.pass')}
          appName={t(locale, 'app.name')}
          headline={t(locale, 'guest.noTicketTitle')}
          body={t(locale, 'guest.noTicketBody')}
          showJoin={isOperatorJoinTab}
          joinLabel={t(locale, 'guest.joinBtn')}
          onBack={() => setView('home')}
          onJoin={() => {
            setError(null);
            setJoinSheetOpen(true);
          }}
        >
          {renderSubQueueSheets()}
          {renderJoinSheet()}
          {renderScannerOverlay()}
          {renderTurnOverlay()}
        </GuestPassNoTicketView>,
      );
    }

    const isStandard = activeStore?.queueMode === 'standard';
    const menuMode = activeStore?.queueMode === 'product_menu';
    const passLook = lookForTicket(
      {
        id: activeTicket.id,
        ticketSeq: activeTicket.ticketSeq,
        subQueueId: activeSubQueue?.id ?? null,
        orderItems: activeTicket.orderItems ?? null,
      },
      [],
      activeStore?.specialty ?? null,
      { standard: isStandard },
    );

    const soundChecked = onToggleSound ? notifSound : notificationsEnabled;
    const handleSoundToggle = (checked: boolean) => {
      if (onToggleSound) onToggleSound(checked);
      else onToggleNotifications?.(checked);
    };

    const statusTone: 'waiting' | 'called' | 'en_route' | 'completed' | 'cancelled' =
      activeTicket.status === 'called'
        ? 'called'
        : activeTicket.status === 'en_route'
          ? 'en_route'
          : activeTicket.status === 'completed'
            ? 'completed'
            : activeTicket.status === 'cancelled'
              ? 'cancelled'
              : 'waiting';

    const peopleAheadAria = t(locale, 'guest.peopleAheadAria').replace(
      '{count}',
      String(aheadCount),
    );

    const byeKey =
      specMeta.bizKey === 'clinic'
        ? 'guest.byeClinic'
        : specMeta.bizKey === 'salon'
          ? 'guest.byeSalon'
          : specMeta.bizKey === 'office' || specMeta.bizKey === 'retail'
            ? 'guest.byeThanks'
            : 'guest.byeFood';

    const headline: ReactNode =
      statusTone === 'called'
        ? t(locale, 'turn.title')
        : statusTone === 'en_route'
          ? t(locale, 'turn.onTheWayBanner')
          : statusTone === 'completed'
            ? t(locale, byeKey)
            : statusTone === 'cancelled'
              ? t(locale, 'guest.statusCancelled')
              : aheadCount === 0
                ? t(locale, 'v3.youNext')
                : (
                    <span aria-label={peopleAheadAria}>
                      {t(locale, 'guest.aheadLabel')} <b className="num">{aheadCount}</b>
                    </span>
                  );

    const subline =
      statusTone === 'waiting' && aheadCount > 0
        ? `${t(locale, 'guest.waitTimeLabel')} ${
            waitMinutesLabel(aheadCount * 2, locale)
          }`
        : statusTone === 'completed' || statusTone === 'cancelled'
          ? menuMode && (activeTicket.orderItems?.length ?? 0) > 0
            ? summarizeOrder(activeTicket.orderItems, locale, 3)
            : activeQueue.name
          : '';

    const guestSpecialty = activeStore?.specialty ?? null;
    const guestLineLook = (it: {
      itemId: string;
      name: string;
      imagePath?: string | null;
      foodArt?: string | null;
    }) => {
      const look = lookForItem(
        { id: it.itemId, name: it.name, imagePath: it.imagePath, foodArt: it.foodArt },
        guestSpecialty,
      );
      const framed = look.framed === true;
      const fallbackCutout = look.kind === 'uploaded'
        ? lookForItem(
            { id: it.itemId, name: it.name, imagePath: null, foodArt: it.foodArt },
            guestSpecialty,
          ).cutout
        : null;
      return { look, framed, fallbackCutout };
    };

    const orderLines: GuestPassOrderLine[] = (activeTicket.orderItems ?? []).map((it, idx) => {
      const { look: itemLook, framed, fallbackCutout } = guestLineLook(it);
      return {
        key: `${it.itemId}::${it.variantId ?? ''}::${idx}`,
        qty: it.qty,
        name: it.name,
        variantLabel: it.variantLabel ?? null,
        lineTotalMinor: it.lineTotalMinor,
        colorKey: itemLook.colorKey,
        cutoutUrl: itemLook.cutout,
        framed,
        fallbackCutout,
      };
    });

    const pendingDiffLines: GuestPassDiffLine[] = [];
    if (activeTicket.pendingChange) {
      const oldMap = new Map(
        (activeTicket.orderItems ?? []).map((it) => [
          `${it.itemId}::${it.variantId ?? ''}`,
          it,
        ]),
      );
      const newMap = new Map(
        (activeTicket.pendingChange.items ?? []).map((it) => [
          `${it.itemId}::${it.variantId ?? ''}`,
          it,
        ]),
      );
      for (const [k, prev] of oldMap) {
        const next = newMap.get(k);
        if (!next) {
          const { look, framed, fallbackCutout } = guestLineLook(prev);
          pendingDiffLines.push({
            key: `del-${k}`,
            qtyLabel: `${prev.qty}×`,
            name: prev.name,
            variantLabel: prev.variantLabel ?? null,
            colorKey: look.colorKey,
            cutoutUrl: look.cutout,
            framed,
            fallbackCutout,
            kind: 'del',
          });
        } else if (prev.qty !== next.qty) {
          const { look, framed, fallbackCutout } = guestLineLook(next);
          pendingDiffLines.push({
            key: `upd-${k}`,
            qtyLabel: `${next.qty}×`,
            name: next.name,
            variantLabel: next.variantLabel ?? null,
            colorKey: look.colorKey,
            cutoutUrl: look.cutout,
            framed,
            fallbackCutout,
            kind: 'upd',
            wasQty: prev.qty,
          });
        }
      }
      for (const [k, next] of newMap) {
        if (oldMap.has(k)) continue;
        const { look, framed, fallbackCutout } = guestLineLook(next);
        pendingDiffLines.push({
          key: `add-${k}`,
          qtyLabel: `${next.qty}×`,
          name: next.name,
          variantLabel: next.variantLabel ?? null,
          colorKey: look.colorKey,
          cutoutUrl: look.cutout,
          framed,
          fallbackCutout,
          kind: 'add',
        });
      }
    }

    const showOrderSection =
      (activeTicket.orderItems?.length ?? 0) > 0 ||
      Boolean(activeTicket.pendingChange) ||
      (activeTicket.status === 'waiting' && activeStore?.queueMode === 'product_menu');

    const nowServingCode =
      activeQueue.nowServingSeq > 0 ? String(activeQueue.nowServingSeq).padStart(3, '0') : null;

    return stage(
      'pass',
      <GuestPassDetailView
        locale={locale}
        colorKey={passLook.colorKey}
        textureUrl={passLook.texture}
        storeName={activeStore?.displayName ?? activeQueue.name}
        queueName={activeQueue.name}
        queueCode={activeQueue.code}
        ticketId={activeTicket.id}
        ticketCode={activeTicket.code}
        guestName={activeTicket.guestName?.trim() || t(locale, 'drawer.guest')}
        joinedTime={formatJoinedTime(activeTicket.createdAtMs)}
        statusLabel={statusText}
        statusTone={statusTone}
        headline={headline}
        subline={subline}
        aheadCount={aheadCount}
        nowServingCode={nowServingCode}
        callerIdentity={activeTicket.calledByIdentity?.trim() || null}
        callerLabel={t(locale, 'guest.calledByLabel')}
        stepIndex={statusTone === 'waiting' ? 1 : 2}
        stepLabels={[
          t(locale, 'guest.stepJoined'),
          t(locale, 'guest.stepWaiting'),
          t(locale, 'guest.stepReady'),
        ]}
        progressAria={t(locale, 'guest.progressAria')}
        peopleAheadAria={peopleAheadAria}
        specialtyId={specMeta.id}
        nowServingLabel={t(locale, 'guest.nowServingLabel')}
        backLabel={t(locale, 'common.back')}
        moreLabel={t(locale, 'queue.menuTitle')}
        livePassLabel={t(locale, 'guest.livePass')}
        yourPassLabel={t(locale, 'guest.yourPass')}
        refreshLabel={t(locale, 'queue.refreshBtn')}
        codeShortLabel={t(locale, 'guest.codeShort')}
        nameLabel={t(locale, 'guest.nameLabel').replace(/\s*\(.*/, '')}
        joinedLabel={t(locale, 'guest.joinedLabel')}
        soundChimeLabel={t(locale, 'guest.soundChime')}
        soundChecked={soundChecked}
        showSoundToggle={Boolean(onToggleSound || onToggleNotifications)}
        reopenedBanner={ticketState.reopened ? t(locale, 'guest.reopenedBanner') : null}
        errorMessage={error}
        onMyWayLabel={t(locale, 'turn.onMyWay')}
        sendingLabel={t(locale, 'turn.sending')}
        showNewJoin={isOperatorJoinTab}
        newJoinLabel={t(locale, 'guest.newJoinBtn')}
        onNewJoin={() => {
          setError(null);
          setJoinSheetOpen(true);
        }}
        menuMode={menuMode}
        requestChangeLabel={
          (activeTicket.orderItems?.length ?? 0) > 0
            ? t(locale, 'order.requestChange')
            : t(locale, 'order.requestAddItems')
        }
        yourOrderLabel={t(locale, 'order.yourOrder')}
        pendingTitle={
          activeTicket.pendingChange ? t(locale, 'order.pendingBannerTitle') : undefined
        }
        pendingBody={
          activeTicket.pendingChange ? t(locale, 'order.pendingBannerBody') : undefined
        }
        pendingDiffLines={pendingDiffLines}
        cancelRequestLabel={t(locale, 'order.cancelRequest')}
        wasLabel={t(locale, 'v3.was')}
        addedLabel={t(locale, 'v3.added')}
        removedLabel={t(locale, 'v3.removed')}
        currency={activeStore?.currency ?? 'USD'}
        orderTotalMinor={activeTicket.orderTotalMinor ?? 0}
        orderLines={orderLines}
        showOrderSection={showOrderSection}
        showEditOrderBtn={activeTicket.status === 'waiting' && activeStore?.queueMode === 'product_menu'}
        canSwitchSubQueue={canSwitchSubQueue}
        switchLabel={
          pickerEnabled ? t(locale, 'subq.changeBtn') : t(locale, 'subq.switchByCodeBtn')
        }
        subQueueName={activeSubQueue?.name ?? null}
        leaveLabel={t(locale, 'guest.leaveQueue')}
        keepTicketLabel={t(locale, 'guest.keepTicketBtn')}
        cancelConfirmTitle={t(locale, 'guest.cancelConfirmTitle')}
        cancelConfirmBody={t(locale, 'guest.cancelConfirmBody')}
        confirmLeaveOpen={confirmCancel}
        busy={busy}
        enRouteBusy={enRouteBusy}
        onBack={() => setView('home')}
        onOpenMenu={canArchivePass ? () => setPassMenuOpen(true) : undefined}
        onRefresh={() => void handleRefresh()}
        onOnMyWay={() => void handleOnMyWay()}
        onToggleSound={handleSoundToggle}
        onOpenEditOrder={() => void openChangeRequestMenu()}
        onCancelChangeRequest={() => void handleCancelChangeRequest()}
        onOpenSwitchSubQueue={() => {
          setError(null);
          setSwitchOpen(true);
        }}
        onOpenLeaveConfirm={() => setConfirmCancel(true)}
        onCloseLeaveConfirm={() => setConfirmCancel(false)}
        onConfirmLeave={() => void handleConfirmCancel()}
      >
        {renderPassMenuSheet()}
        {renderSubQueueSheets()}
        {renderJoinSheet()}
        {renderScannerOverlay()}
        {renderTurnOverlay()}
        <TextToast text={changeAnswer} onDismiss={() => setChangeAnswer(null)} />
      </GuestPassDetailView>,
    );
  }

  // ---------- GUEST HOME (v3 full-width coloured bands list) ----------
  const trimmedSearch = searchOpen ? effectiveSearch.trim().toLowerCase() : '';
  const matchesPassSearch = (st: GuestTicketStateResponse) =>
    !trimmedSearch ||
    `${st.ticket.code} ${st.queue.name} ${st.queue.code} ${st.store?.displayName ?? ''} ${st.subQueue?.name ?? ''}`
      .toLowerCase()
      .includes(trimmedSearch);

  const allActivePasses = ticketStates.filter(
    (st) =>
      st.ticket.status === 'waiting' ||
      st.ticket.status === 'called' ||
      st.ticket.status === 'en_route',
  );
  const activePassList = allActivePasses.filter(matchesPassSearch);
  const completedPassList = ticketStates
    .filter((st) => st.ticket.status === 'completed' && !trimmedSearch)
    .sort((a, b) => (b.ticket.completedAtMs ?? 0) - (a.ticket.completedAtMs ?? 0));

  const toBandItem = (st: GuestTicketStateResponse): GuestBandItem => {
    const tk = st.ticket;
    const q = st.queue;
    const sq = st.subQueue ?? null;
    const isDone = tk.status === 'completed';
    const isStd = st.store?.queueMode === 'standard';
    const look = lookForTicket(
      {
        id: tk.id,
        ticketSeq: tk.ticketSeq,
        subQueueId: sq?.id ?? null,
        orderItems: tk.orderItems ?? null,
      },
      [],
      st.store?.specialty ?? null,
      { standard: isStd },
    );
    const cardStatusText =
      tk.status === 'called'
        ? t(locale, 'guest.statusCalled')
        : tk.status === 'en_route'
          ? t(locale, 'guest.statusEnRoute')
          : tk.status === 'completed'
            ? t(locale, 'guest.statusCompleted')
            : tk.status === 'cancelled'
              ? t(locale, 'guest.statusCancelled')
              : t(locale, 'guest.statusWaiting');

    return {
      id: tk.id,
      code: formatStageDigits(tk.code),
      colorKey: look.colorKey,
      textureUrl: look.texture,
      statusLine: cardStatusText,
      title: st.store?.displayName || q.name,
      subtitle: isDone
        ? undefined
        : tk.status === 'en_route'
          ? t(locale, 'turn.onTheWayBanner')
          : tk.status === 'called'
            ? t(locale, 'turn.title')
            : st.aheadCount === 0
              ? t(locale, 'v3.youNext')
              : (
                <>
                  {t(locale, 'guest.aheadLabel')} <b className="num">{st.aheadCount}</b>
                </>
              ),
      subQueueName: isDone ? null : (sq?.name ?? null),
      done: isDone,
      onTap: () => {
        setSelectedTicketId(tk.id);
        setView('pass');
      },
      onHold: () => {
        setSelectedTicketId(tk.id);
        setPassMenuOpen(true);
      },
    };
  };

  return stage(
    'home',
    <GuestPassBandsView
      locale={locale}
      headerTitle={isOperatorJoinTab ? (operatorJoinTitle || t(locale, 'nav.joinQueue')) : t(locale, 'app.name')}
      headerSubtitle={isOperatorJoinTab ? t(locale, 'drawer.guestMode') : t(locale, 'drawer.guest')}
      menuLabel={t(locale, 'nav.menu')}
      searchBtnLabel={t(locale, 'common.search')}
      closeSearchLabel={t(locale, 'nav.closeSearch')}
      searchPlaceholder={t(locale, 'nav.searchPasses')}
      showSearchBtn={allActivePasses.length > 1}
      searchOpen={searchOpen}
      searchQuery={effectiveSearch}
      onOpenMenu={onOpenDrawer}
      onOpenSearch={() => setSearchOpen(true)}
      onCloseSearch={() => {
        setSearchOpen(false);
        setEffectiveSearch('');
      }}
      onSearchQueryChange={setEffectiveSearch}
      operatorJoinMode={isOperatorJoinTab}
      completedHeading={t(locale, 'guest.statusCompleted')}
      emptyTitle={t(locale, 'guest.noActivePasses')}
      emptyBody={t(locale, 'guest.noTicketBody')}
      activeBands={activePassList.map(toBandItem)}
      completedBands={completedPassList.map(toBandItem)}
      errorMessage={!joinSheetOpen ? error : null}
      lifecycleSlot={lifecycleSlot}
    >
      {renderPassMenuSheet()}

      {renderSubQueueSheets()}
      {renderJoinSheet()}
      {renderScannerOverlay()}
      {renderTurnOverlay()}
    </GuestPassBandsView>,
  );
}
