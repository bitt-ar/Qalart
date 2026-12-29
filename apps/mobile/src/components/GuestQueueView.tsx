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
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import { getApiBaseUrl } from '@/lib/config';
import { D1AdapterError } from '@/lib/d1-adapter';
import { closeSubScreen } from '@/lib/motion';
import { capacitorQrScannerBridge, type QrScannerBridge } from '@/lib/qr-scanner';
import { createSseClient, type SseClientHandle } from '@/lib/sse-client';
import {
  getOrCreateGuestDeviceId,
  loadGuestTicketSessions,
  removeGuestTicketSession,
  saveGuestArchivedPass,
  saveGuestTicketSession,
} from '@/lib/storage';
import { celebrateServed } from '@/lib/celebrate';
import { getSpecialtyMeta } from '@/lib/specialty';
import { GuestMenuView } from './GuestMenuView';
import { QFoodArt as QFood, QFxCounter, QIcon, QScene, QTicketArt, type QalartFoodName } from './QalartArt';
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

const VALID_GUEST_FOODS = new Set<string>([
  'matcha_cup',
  'coffee_cup',
  'tea_pot',
  'croissant',
  'bread_loaf',
  'baguette',
  'burger',
  'layer_cake',
  'juice_glass',
]);

function resolveGuestFood(art: string | null | undefined): QalartFoodName {
  return art && VALID_GUEST_FOODS.has(art) ? (art as QalartFoodName) : 'coffee_cup';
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
  onToggleNotifications?: (enabled: boolean) => void;
  onToggleSound?: (enabled: boolean) => void;
  openJoinRequestSeq?: number;
  openMenuRequestSeq?: number;
  openPassRequestSeq?: number;
  openScanRequestSeq?: number;
  onConsumeJoinRequest?: () => void;
  onConsumeMenuRequest?: () => void;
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

const MINUTE_UNIT: Record<LocaleCode, string> = {
  en: 'min',
  ar: 'د',
  fr: 'min',
  es: 'min',
  de: 'min',
  tr: 'dk',
};

function formatWaitEstimate(aheadCount: number, locale: LocaleCode): string {
  const mins = aheadCount <= 0 ? 0 : aheadCount * 2;
  return `${mins} ${MINUTE_UNIT[locale]}`;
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
      if (msg.includes('capacity')) return t(locale, 'guest.errorFull');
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
  onToggleNotifications,
  onToggleSound,
  openJoinRequestSeq = 0,
  openMenuRequestSeq = 0,
  openPassRequestSeq = 0,
  openScanRequestSeq = 0,
  onConsumeJoinRequest,
  onConsumeMenuRequest,
  onConsumePassRequest,
  onConsumeScanRequest,
  onViewChange,
  onTicketCompleted,
  onGuestActivityChange,
  lifecycleSlot,
  backHandlerRef,
}: GuestQueueViewProps) {
  const [view, setViewState] = useState<'home' | 'menu' | 'pass'>(
    initialTicketState ? 'pass' : 'home',
  );
  const passScreenRef = useRef<HTMLDivElement | null>(null);
  const setView = useCallback(
    (next: 'home' | 'menu' | 'pass') => {
      setViewState(next);
      onViewChange?.(next);
    },
    [onViewChange],
  );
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
  const seenCallKeysRef = useRef<Set<string>>(new Set());
  const ticketStatesRef = useRef<GuestTicketStateResponse[]>(ticketStates);
  ticketStatesRef.current = ticketStates;
  const registeredAlertKeysRef = useRef<Map<string, string>>(new Map());
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const [pickerState, setPickerState] = useState<PublicQueueLookupResponse | null>(null);
  const [pickerInviteToken, setPickerInviteToken] = useState<string | undefined>(undefined);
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

  const [isScanning, setIsScanning] = useState(false);
  const completedRecordedRef = useRef<Set<string>>(new Set());
  const archivedSavedRef = useRef<Set<string>>(new Set());
  const prevTicketStatusRef = useRef<{ id: string; status: string } | null>(null);

  const handleScanQr = async () => {
    setError(null);
    setScanNotice(null);
    setIsScanning(true);
    let result;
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
    if (result.cancelled) return;
    if (result.fallbackToManual) {
      if ('unavailable' in result && result.unavailable) {
        setScanNotice(t(locale, 'scanner.unavailable'));
      }
      codeInputRef.current?.focus();
      return;
    }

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

  useEffect(() => {
    if (openJoinRequestSeq > 0) {
      setError(null);
      setJoinSheetOpen(true);
      onConsumeJoinRequest?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openJoinRequestSeq]);

  useEffect(() => {
    if (openMenuRequestSeq > 0) {
      setError(null);
      if (
        ticketState?.ticket.status === 'waiting' &&
        ticketState.store?.queueMode === 'product_menu'
      ) {
        void openChangeRequestMenu();
      } else {
        setJoinSheetOpen(true);
      }
      onConsumeMenuRequest?.();
    }
    // Trigger strictly when parent increments openMenuRequestSeq.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMenuRequestSeq]);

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
      setPickerState(null);
      setPickerInviteToken(undefined);
      setPendingMenu(null);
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
    const fetchCatalog = queueRepository.getPublicCatalogByQueueCode?.bind(queueRepository);
    const catalog = fetchCatalog
      ? ((await fetchCatalog(targetCode)) ?? {
          operatorId: details.queue.code,
          categories: [],
          items: [],
        })
      : { operatorId: details.queue.code, categories: [], items: [] };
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
      const fetchCatalog = queueRepository.getPublicCatalogByQueueCode?.bind(queueRepository);
      const catalog = fetchCatalog
        ? ((await fetchCatalog(ticketState.queue.code)) ?? {
            operatorId: ticketState.queue.code,
            categories: [],
            items: [],
          })
        : { operatorId: ticketState.queue.code, categories: [], items: [] };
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
      const updated = await queueRepository.cancelTicketChangeRequest(
        ticketState.ticket.id,
        ticketState.ticketToken,
      );
      ticketTokenRef.current = updated.ticketToken;
      sseRef.current?.updateLastSeenVersion(updated.queue.version);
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
  const turnOverlayState =
    (turnOverlayTicketId
      ? ticketStates.find((s) => s.ticket.id === turnOverlayTicketId)
      : undefined) ??
    ticketStates.find((s) => s.ticket.status === 'called') ??
    ticketState;
  const turnOverlayVisible = Boolean(
    turnOverlayOpen && turnOverlayState && turnOverlayState.ticket.status === 'called',
  );
  const hasOpenSheet =
    confirmCancelVisible ||
    passMenuOpen ||
    pendingSwitchVisible ||
    switchSheetVisible ||
    pickerSheetVisible ||
    joinSheetOpen;

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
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
        const isJoinMenu = pendingMenu?.mode === 'join';
        closeSubScreen(document.getElementById('screen-guest-menu'), () => {
          setPendingMenu(null);
          setError(null);
          setView(isJoinMenu ? 'home' : 'pass');
        });
        return true;
      }
      if (view === 'pass') {
        closeSubScreen(passScreenRef.current, () => setView('home'));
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
    setView,
    switchSheetVisible,
    turnOverlayVisible,
    view,
  ]);

  useEffect(() => {
    if (!hasOpenSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy || turnOverlayVisible) return;
      if (confirmCancelVisible) {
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
      isScanning,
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
    turnOverlayVisible,
  ]);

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
        const card = document.querySelector('[data-testid="guest-ticket-card"]');
        celebrateServed(card, activeTicket.code, t(locale, 'guest.statusCompleted'));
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
            `${s.ticket.id}:${s.ticket.code}:${s.queue.name}:${s.aheadCount}:${s.ticket.status}:${alarmMode ? '1' : '0'}`,
        )
        .join('|'),
    [activeTrackedList, alarmMode],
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
    const calledEntry = ticketStates.find((s) => s.ticket.status === 'called');
    if (!calledEntry) {
      setTurnOverlayOpen(false);
      setTurnOverlayTicketId(null);
      return;
    }
    const callKey = `${calledEntry.ticket.id}|${calledEntry.ticket.eventSeq}`;
    if (seenCallKeysRef.current.has(callKey)) return;
    seenCallKeysRef.current.add(callKey);
    setTurnOverlayTicketId(calledEntry.ticket.id);
    setTurnOverlayOpen(true);
    if (notificationsEnabled) {
      alertsBridge.playChimePreview({
        sound: notifSound,
        vibration: notifVib,
        ...(alertSound ? { soundId: alertSound } : {}),
      });
    }
  }, [alertSound, alertsBridge, notifSound, notifVib, notificationsEnabled, ticketStates]);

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

  const stepIndex =
    activeTicket?.status === 'completed'
      ? 3
      : activeTicket?.status === 'called' || activeTicket?.status === 'en_route'
        ? 2
        : 1;

  const aheadCount = ticketState?.aheadCount ?? 0;
  const shownPeople = Math.min(aheadCount, 5);

  const renderJoinSheet = () => {
    if (!joinSheetOpen) return null;
    return (
      <div
        className="q-scrim open"
        role="dialog"
        aria-modal="true"
        aria-label={t(locale, 'guest.joinTitle')}
        onClick={(e) => {
          if (e.target === e.currentTarget) setJoinSheetOpen(false);
        }}
      >
        <div className="q-sheet open">
          <div className="sheet-grip" />
          <div className="sheet-head">
            <div className="sheet-head-left">
              <h2 className="sheet-title">{t(locale, 'guest.joinTitle')}</h2>
            </div>
          </div>

          <form className="jn" onSubmit={(e) => void handleJoin(e)}>
            <div className="empty-art" style={{ width: 132, marginBottom: 4 }}>
              <QScene name="tour_queue" />
            </div>
            <p className="jn-sub">{t(locale, 'guest.noTicketBody')}</p>

            <button
              type="button"
              className="btn soft sheet-full aui-ripple"
              style={{ marginBottom: 12 }}
              disabled={busy}
              onClick={() => void handleScanQr()}
            >
              <QIcon name="qr" size={17} />
              <span>{t(locale, 'guest.scanQrBtn')}</span>
            </button>

            {scanNotice && (
              <div className="info-banner" role="status" style={{ width: '100%', textAlign: 'start' }}>
                {scanNotice}
              </div>
            )}

            <label
              className="label"
              htmlFor="guestQueueCode"
              style={{ alignSelf: 'flex-start' }}
            >
              {t(locale, 'guest.codeLabel')}
            </label>
            <div className="jn-code" style={{ marginBottom: 12 }}>
              <input
                ref={codeInputRef}
                id="guestQueueCode"
                className="jn-input"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={6}
                placeholder={t(locale, 'guest.codePlaceholder')}
                value={code}
                onChange={(e) =>
                  setCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 6),
                  )
                }
              />
              <div className="jn-boxes" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, idx) => {
                  const ch = code[idx] ?? '';
                  const isNext = idx === code.length && code.length < 6;
                  return (
                    <span
                      key={idx}
                      className={`jn-box num${ch ? ' on' : ''}${isNext ? ' next' : ''}${idx === 3 ? ' split' : ''}`}
                    >
                      {ch}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="field" style={{ width: '100%', textAlign: 'start' }}>
              <label className="label" htmlFor="guestNameInput">
                {t(locale, 'guest.nameLabel')}
              </label>
              <input
                id="guestNameInput"
                className="input"
                maxLength={60}
                placeholder={t(locale, 'guest.namePlaceholder')}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
            </div>

            {error && (
              <div
                className="form-err jn-err"
                role="alert"
                style={{ width: '100%', textAlign: 'start' }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn forest sheet-full jn-go aui-ripple"
              disabled={busy || code.length !== 6}
            >
              <QIcon name="ticket" size={17} />
              <span>{busy ? t(locale, 'guest.joining') : t(locale, 'guest.joinBtn')}</span>
            </button>
          </form>
        </div>
      </div>
    );
  };

  const renderSubQueueSheets = () => (
    <>
      {pickerState && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'subq.pickerTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPickerState(null);
              setPickerInviteToken(undefined);
            }
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h2 className="sheet-title">{t(locale, 'subq.pickerTitle')}</h2>
              </div>
            </div>
            <div className="card-group" data-testid="subqueue-picker-list">
              {pickerState.availableSubQueues.map((sq) => (
                <button
                  key={sq.id}
                  type="button"
                  className="set-row"
                  disabled={busy}
                  onClick={() => {
                    if (pickerState.store?.queueMode === 'product_menu') {
                      void openJoinMenu(pickerState, pickerState.queue.code, sq, pickerInviteToken);
                    } else {
                      void completeJoin(pickerState.queue.code, sq.id, undefined, pickerInviteToken);
                    }
                  }}
                >
                  <span className="row-sq bg-mint">
                    <QIcon name="ticket" size={18} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{sq.name}</span>
                  </span>
                  <span className="code-chip num">{sq.code}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {canSwitchSubQueue && switchOpen && !pendingSwitch && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'subq.switchTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSwitchOpen(false);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h2 className="sheet-title">{t(locale, 'subq.switchTitle')}</h2>
              </div>
            </div>
            {pickerEnabled && switchOptions.length > 0 && (
              <div
                className="card-group"
                data-testid="switch-subqueue-list"
                style={{ marginBottom: 14 }}
              >
                {switchOptions.map((sq) => (
                  <button
                    key={sq.id}
                    type="button"
                    className="set-row"
                    disabled={busy}
                    onClick={() =>
                      setPendingSwitch({
                        label: sq.name,
                        input: { targetSubQueueId: sq.id },
                      })
                    }
                  >
                    <span className="row-sq bg-mint">
                      <QIcon name="ticket" size={18} />
                    </span>
                    <span className="row-txt">
                      <span className="row-title">{sq.name}</span>
                    </span>
                    <span className="code-chip num">{sq.code}</span>
                  </button>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const normalized = normalizeQueueCode(switchCode);
                if (!normalized) {
                  setError(t(locale, 'guest.errorInvalidCode'));
                  return;
                }
                setPendingSwitch({
                  label: normalized,
                  input: { targetSubQueueCode: normalized },
                });
              }}
            >
              <div className="field">
                <label className="label" htmlFor="switchSubQueueCode">
                  {t(locale, 'subq.switchCodeLabel')}
                </label>
                <input
                  id="switchSubQueueCode"
                  className="input num"
                  autoCapitalize="characters"
                  maxLength={6}
                  placeholder={t(locale, 'guest.codePlaceholder')}
                  value={switchCode}
                  onChange={(e) =>
                    setSwitchCode(
                      e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 6),
                    )
                  }
                />
              </div>
              <button
                type="submit"
                className="btn forest sheet-full aui-ripple"
                disabled={busy || switchCode.length !== 6}
              >
                {pickerEnabled ? t(locale, 'subq.changeBtn') : t(locale, 'subq.switchByCodeBtn')}
              </button>
            </form>
          </div>
        </div>
      )}

      {canSwitchSubQueue && pendingSwitch && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'subq.switchConfirmTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingSwitch(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h2 className="sheet-title">{t(locale, 'subq.switchConfirmTitle')}</h2>
              </div>
            </div>
            <p className="dlg-text" style={{ marginBottom: 14 }}>
              {pendingSwitch.label} — {t(locale, 'subq.switchConfirmBody')}
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn well"
                disabled={busy}
                onClick={() => setPendingSwitch(null)}
              >
                {t(locale, 'common.cancel')}
              </button>
              <button
                type="button"
                className="btn forest aui-ripple"
                disabled={busy}
                onClick={() => void handleConfirmSwitch()}
              >
                {t(locale, 'subq.switchConfirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ---------- GUEST MENU SUB-VIEW (1:1 renderGuestMenu, ZERO ghost tickets) ----------
  if (view === 'menu' && pendingMenu) {
    const isJoin = pendingMenu.mode === 'join';
    const menuCurrency =
      (isJoin ? pendingMenu.lookup?.store?.currency : activeStore?.currency) ?? 'USD';
    const menuQueueName = isJoin
      ? (pendingMenu.lookup?.queue.name ?? pendingMenu.targetCode)
      : (activeQueue?.name ?? pendingMenu.targetCode);
    const allowEmptyJoin = pendingMenu.lookup?.store?.allowJoinWithoutOrdering !== false;
    const canEditSubQueue =
      isJoin &&
      Boolean(pendingMenu.lookup?.subQueuePickerEnabled) &&
      (pendingMenu.lookup?.availableSubQueues.length ?? 0) > 0;

    return (
      <>
        <GuestMenuView
          mode={pendingMenu.mode}
          locale={locale}
          currency={menuCurrency}
          queueName={menuQueueName}
          subQueueName={pendingMenu.subQueue?.name ?? null}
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
      </>
    );
  }

  // ---------- GUEST PASS SUB-VIEW (1:1 renderGuestPass L5370-5508) ----------
  if (view === 'pass') {
    if (!ticketState || !activeTicket || !activeQueue) {
      return (
        <div ref={passScreenRef} className="guest-sub">
          <div className="sub-top">
            <button
              type="button"
              className="icon-btn flat"
              aria-label={t(locale, 'common.back')}
              onClick={() => closeSubScreen(passScreenRef.current, () => setView('home'))}
            >
              <QIcon name="back" size={18} className="q-flip-rtl" />
            </button>
            <div className="sub-title">{t(locale, 'nav.pass')}</div>
            <div className="sub-act">
              <span className="sub-spacer" />
            </div>
          </div>

          <div className="screen guest-pass-body">
            <div className="empty-state aui-stagger">
              <div className="empty-art">
                <QScene name="empty_tickets" />
              </div>
              <div className="empty-title">{t(locale, 'guest.noTicketTitle')}</div>
              <p className="empty-sub">{t(locale, 'guest.noTicketBody')}</p>
              <button
                type="button"
                className="btn soft aui-ripple"
                onClick={() => closeSubScreen(passScreenRef.current, () => setView('home'))}
              >
                <QIcon name="back" size={16} className="q-flip-rtl" />
                <span>{t(locale, 'common.back')}</span>
              </button>
            </div>
          </div>

          {renderSubQueueSheets()}
          {renderJoinSheet()}
          {renderTurnOverlay()}
        </div>
      );
    }
    const isCalled =
      activeTicket.status === 'called' || activeTicket.status === 'en_route';
    const isCompleted = activeTicket.status === 'completed';
    const isCancelled = activeTicket.status === 'cancelled';
    const note: readonly ['bell' | 'check' | 'archive', string, string] | null = isCalled
      ? [
          'bell',
          'mint',
          activeTicket.status === 'en_route'
            ? t(locale, 'guest.statusEnRoute')
            : t(locale, 'guest.statusCalled'),
        ]
      : isCompleted
        ? ['check', 'sky', t(locale, 'guest.statusCompleted')]
        : isCancelled
          ? ['archive', '', t(locale, 'guest.statusCancelled')]
          : null;
    const soundChecked = onToggleSound ? notifSound : notificationsEnabled;
    const handleSoundToggle = (checked: boolean) => {
      if (onToggleSound) onToggleSound(checked);
      else onToggleNotifications?.(checked);
    };

    return (
      <div ref={passScreenRef} className="guest-sub">
        <div className="sub-top">
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={() => closeSubScreen(passScreenRef.current, () => setView('home'))}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <div className="sub-title">{t(locale, 'guest.yourPass')}</div>
          <div className="sub-act">
            <span className="sub-spacer" />
          </div>
        </div>

        <div className="screen guest-pass-body">
          <div className="aui-stagger">
            {/* 3-Step Animated Stepper */}
            {!isCancelled && (
              <div className="step-bar" aria-label={t(locale, 'guest.progressAria')}>
                {[
                  t(locale, 'guest.stepJoined'),
                  t(locale, 'guest.stepWaiting'),
                  t(locale, 'guest.stepReady'),
                ].map((label, idx) => (
                  <div
                    key={label}
                    className={`step${idx === stepIndex ? ' active' : idx < stepIndex ? ' done' : ''}`}
                  >
                    <span className="step-dot num">
                      {idx < stepIndex ? <QIcon name="check" size={15} /> : idx + 1}
                    </span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="info-banner danger" role="alert">
                {error}
              </div>
            )}
            {ticketState.reopened && !isTerminal && (
              <div className="info-banner">{t(locale, 'guest.reopenedBanner')}</div>
            )}
            {activeTicket.status === 'called' && (
              <div className="info-banner mint" role="status" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span>{t(locale, 'guest.calledBanner')}</span>
                <button
                  type="button"
                  className="btn forest aui-ripple block"
                  data-testid="guest-on-my-way-btn"
                  disabled={enRouteBusy}
                  onClick={() => void handleOnMyWay()}
                >
                  {enRouteBusy ? t(locale, 'turn.sending') : t(locale, 'turn.onMyWay')}
                </button>
              </div>
            )}
            {activeTicket.status === 'en_route' && (
              <div className="info-banner mint" role="status" data-testid="guest-en-route-banner">
                {t(locale, 'turn.onTheWayBanner')}
              </div>
            )}

            <div
              className={`ticket-card pass-ticket${isCompleted ? ' is-done' : ''}`}
              data-testid="guest-ticket-card"
              data-specialty={specMeta.id}
            >
              <div className="pass-biz-art" data-specialty-art={specMeta.bizKey}>
                <QTicketArt bizType={specMeta.bizKey} />
                <span className="pass-biz-lbl">{t(locale, specMeta.nameKey)}</span>
              </div>

              <div className="tk-head">
                <div>
                  {(!isTerminal || activeSubQueue) && (
                    <div className="tk-label">
                      {!isTerminal ? t(locale, 'guest.livePass') : null}
                      {activeSubQueue && (
                        <span
                          className="subq-tag light"
                          data-testid="guest-subqueue-badge"
                        >
                          {activeSubQueue.name}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="tk-code num">{activeTicket.code}</div>
                  <div className="tk-name">
                    {activeQueue.name}
                    {activeStore?.displayName ? ` · ${activeStore.displayName}` : ''}
                  </div>
                </div>
                {isCompleted ? (
                  <span className="pass-done" data-testid="guest-pass-done-stamp">
                    ✓ {statusText}
                  </span>
                ) : (
                  <button
                    type="button"
                    className={`chip ${statusChipTone(activeTicket.status)}`}
                    aria-label={`${statusText} — ${t(locale, 'queue.refreshBtn')}`}
                    disabled={busy}
                    onClick={() => void handleRefresh()}
                  >
                    {statusText}
                  </button>
                )}
              </div>

              <div className="tk-dash" />

              {note ? (
                <div className={`pass-note${note[1] ? ` ${note[1]}` : ''}`}>
                  <QIcon name={note[0]} size={20} />
                  <span>
                    {note[2]}
                    {isCalled && activeTicket.calledByIdentity?.trim() ? (
                      <>
                        {' · '}
                        <strong data-testid="guest-caller-identity">
                          {t(locale, 'guest.calledByLabel')}: {activeTicket.calledByIdentity.trim()}
                        </strong>
                      </>
                    ) : null}
                  </span>
                </div>
              ) : (
                <>
                  <div
                    className="fx-queue"
                    role="img"
                    aria-label={t(locale, 'guest.peopleAheadAria').replace('{count}', String(aheadCount))}
                  >
                    <span className="fx-path" />
                    <span className="fx-you">{t(locale, 'guest.you')}</span>
                    {aheadCount > shownPeople && (
                      <b className="num">+{aheadCount - shownPeople}</b>
                    )}
                    {Array.from({ length: shownPeople }).map((_, i) => (
                      <i key={i} style={{ ['--n' as string]: shownPeople - i }} />
                    ))}
                    <span className="fx-counter">
                      <QFxCounter size={26} />
                    </span>
                  </div>

                  <div className="pass-nums">
                    <div>
                      <div className="v num aui-num">{aheadCount}</div>
                      <div className="k">{t(locale, 'guest.aheadLabel')}</div>
                    </div>
                    <div>
                      <div className="v num aui-num">
                        <bdi dir={getLocaleDirection(locale)}>{formatWaitEstimate(aheadCount, locale)}</bdi>
                      </div>
                      <div className="k">{t(locale, 'guest.waitTimeLabel')}</div>
                    </div>
                  </div>
                </>
              )}

              <div className="pass-line">
                <span>
                  {t(locale, 'guest.codeShort')}{' '}
                  <strong className="num">{activeTicket.code}</strong>
                </span>
                <span>
                  {t(locale, 'guest.joinedLabel')}{' '}
                  <strong className="num">{formatJoinedTime(activeTicket.createdAtMs)}</strong>
                </span>
              </div>

              {!isTerminal && (onToggleSound || onToggleNotifications) && (
                <div className="pass-line pass-chime">
                  <span className="pass-chime-t">
                    <QIcon name="volume" size={17} /> {t(locale, 'guest.soundChime')}
                  </span>
                  <label className="q-sw">
                    <input
                      type="checkbox"
                      checked={soundChecked}
                      aria-label={t(locale, 'guest.soundChime')}
                      onChange={(e) => handleSoundToggle(e.target.checked)}
                    />
                    <span />
                  </label>
                </div>
              )}

              {canSwitchSubQueue && (
                <button
                  type="button"
                  className="pass-line"
                  data-testid="guest-change-subq-btn"
                  disabled={busy}
                  style={{ width: '100%', background: 'transparent', border: 'none', borderTop: '1px solid var(--line)', padding: '11px 0 0', textAlign: 'start', cursor: 'pointer' }}
                  onClick={() => {
                    setError(null);
                    setSwitchOpen(true);
                  }}
                >
                  <span className="pass-chime-t">
                    <QIcon name={pickerEnabled ? 'users' : 'qr'} size={17} />{' '}
                    {pickerEnabled
                      ? t(locale, 'subq.changeBtn')
                      : t(locale, 'subq.switchByCodeBtn')}
                  </span>
                  <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
                </button>
              )}
            </div>

            {((activeTicket.orderItems?.length ?? 0) > 0 ||
              activeTicket.pendingChange ||
              (activeTicket.status === 'waiting' && activeStore?.queueMode === 'product_menu')) && (
              <>
                <div className="section-head">
                  <h3 className="section-title">{t(locale, 'order.yourOrder')}</h3>
                  {(activeTicket.orderItems?.length ?? 0) > 0 && (
                    <span className="q-total num">
                      {formatGuestMoney(
                        activeTicket.orderTotalMinor ?? 0,
                        activeStore?.currency ?? 'USD',
                      )}
                    </span>
                  )}
                </div>

                {activeTicket.pendingChange && (
                  <div
                    className="chg-card"
                    style={{ marginTop: 0, marginBottom: 10, display: 'block' }}
                    data-testid="guest-pending-change-banner"
                  >
                    <div className="chg-head">
                      <span>{t(locale, 'order.pendingBannerTitle')}</span>
                      <span className="num">
                        {formatGuestMoney(
                          activeTicket.pendingChange.totalMinor,
                          activeStore?.currency ?? 'USD',
                        )}
                      </span>
                    </div>
                    <div className="row-sub" style={{ marginBottom: 8 }}>
                      {t(locale, 'order.pendingBannerBody')}
                    </div>
                    {activeTicket.status === 'waiting' && (
                      <button
                        type="button"
                        className="btn soft sm"
                        disabled={busy}
                        onClick={() => void handleCancelChangeRequest()}
                      >
                        {t(locale, 'order.cancelRequest')}
                      </button>
                    )}
                  </div>
                )}

                <div className="card-group" data-testid="guest-order-items">
                  {(activeTicket.orderItems ?? []).map((it, idx) => (
                    <div className="row-card" key={`${it.itemId}::${it.variantId ?? ''}::${idx}`}>
                      <span
                        className={`row-sq ${['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'][idx % 4]}`}
                      >
                        <QFood name={resolveGuestFood(it.foodArt)} size={28} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">
                          {it.variantLabel ? `${it.name} (${it.variantLabel})` : it.name}
                        </span>
                        <span className="row-sub num">
                          {it.qty} ×{' '}
                          {formatGuestMoney(it.unitPriceMinor, activeStore?.currency ?? 'USD')}
                        </span>
                      </span>
                      <span className="guest-tray-price num">
                        {formatGuestMoney(it.lineTotalMinor, activeStore?.currency ?? 'USD')}
                      </span>
                    </div>
                  ))}
                  {activeTicket.status === 'waiting' && (
                    <button
                      type="button"
                      className="row-card q-add-row"
                      data-testid="guest-request-change-btn"
                      disabled={busy}
                      onClick={() => void openChangeRequestMenu()}
                    >
                      <QIcon name="edit" size={16} />{' '}
                      {(activeTicket.orderItems?.length ?? 0) > 0
                        ? t(locale, 'order.requestChange')
                        : t(locale, 'order.requestAddItems')}
                    </button>
                  )}
                </div>
              </>
            )}

            {!isTerminal ? (
              <div className="guest-leave-wrap">
                <button
                  type="button"
                  className="q-quiet-danger"
                  disabled={busy}
                  onClick={() => setConfirmCancel(true)}
                >
                  {t(locale, 'guest.leaveQueue')}
                </button>
              </div>
            ) : (
              <div className="guest-leave-wrap">
                <button
                  type="button"
                  className="btn forest sheet-full aui-ripple"
                  onClick={() => {
                    setCode('');
                    setError(null);
                    setJoinSheetOpen(true);
                  }}
                >
                  {t(locale, 'guest.newJoinBtn')}
                </button>
              </div>
            )}
          </div>
        </div>

        {confirmCancel && (
          <div
            className="q-scrim open"
            role="dialog"
            aria-modal="true"
            aria-label={t(locale, 'guest.cancelConfirmTitle')}
            onClick={(e) => {
              if (e.target === e.currentTarget) setConfirmCancel(false);
            }}
          >
            <div className="q-sheet open">
              <div className="sheet-grip" />
              <div className="sheet-head">
                <div className="sheet-head-left">
                  <h2 className="sheet-title">{t(locale, 'guest.cancelConfirmTitle')}</h2>
                </div>
              </div>
              <p className="dlg-text" style={{ marginBottom: 14 }}>
                {t(locale, 'guest.cancelConfirmBody')}
              </p>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn well"
                  disabled={busy}
                  onClick={() => setConfirmCancel(false)}
                >
                  {t(locale, 'guest.keepTicketBtn')}
                </button>
                <button
                  type="button"
                  className="btn danger aui-ripple"
                  disabled={busy}
                  onClick={() => void handleConfirmCancel()}
                >
                  {t(locale, 'guest.leaveQueue')}
                </button>
              </div>
            </div>
          </div>
        )}

        {renderSubQueueSheets()}
        {renderJoinSheet()}
        {renderTurnOverlay()}
      </div>
    );
  }

  // ---------- GUEST HOME (1:1 renderGuestHome — ALL active & completed passes) ----------
  const trimmedSearch = searchQuery.trim().toLowerCase();
  const matchesPassSearch = (st: GuestTicketStateResponse) =>
    !trimmedSearch ||
    `${st.ticket.code} ${st.queue.name} ${st.queue.code} ${st.store?.displayName ?? ''} ${st.subQueue?.name ?? ''}`
      .toLowerCase()
      .includes(trimmedSearch);

  const activePassList = ticketStates.filter(
    (st) =>
      (st.ticket.status === 'waiting' ||
        st.ticket.status === 'called' ||
        st.ticket.status === 'en_route') &&
      matchesPassSearch(st),
  );
  const completedPassList = ticketStates.filter(
    (st) => st.ticket.status === 'completed' && matchesPassSearch(st),
  );
  const hasAnyHomePass = activePassList.length > 0 || completedPassList.length > 0;

  const renderHomePassCard = (st: GuestTicketStateResponse) => {
    const tk = st.ticket;
    const q = st.queue;
    const sq = st.subQueue ?? null;
    const isDone = tk.status === 'completed';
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

    return (
      <article
        key={tk.id}
        className={`ticket-card guest-ticket-btn${isDone ? ' is-done' : ''}`}
        role="button"
        tabIndex={0}
        data-testid="guest-ticket-card"
        style={{ WebkitUserSelect: 'none', userSelect: 'none' }}
        onPointerDown={() => {
          passLongPressedRef.current = false;
          clearPassPressTimer();
          passPressTimerRef.current = setTimeout(() => {
            passLongPressedRef.current = true;
            setSelectedTicketId(tk.id);
            setPassMenuOpen(true);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={clearPassPressTimer}
        onPointerCancel={clearPassPressTimer}
        onPointerLeave={clearPassPressTimer}
        onContextMenu={(e) => {
          e.preventDefault();
          clearPassPressTimer();
          passLongPressedRef.current = false;
          setSelectedTicketId(tk.id);
          setPassMenuOpen(true);
        }}
        onClick={() => {
          if (passLongPressedRef.current) {
            passLongPressedRef.current = false;
            return;
          }
          setSelectedTicketId(tk.id);
          setView('pass');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSelectedTicketId(tk.id);
            setView('pass');
          }
        }}
      >
        <div className="tk-head">
          <div className="tk-code num">{tk.code}</div>
          <div className="guest-tk-side">
            {isDone ? (
              <span className="pass-done" data-testid="guest-pass-done-stamp">
                <QIcon name="check" size={14} /> {cardStatusText}
              </span>
            ) : (
              <span className={`chip ${statusChipTone(tk.status)}`}>{cardStatusText}</span>
            )}
          </div>
        </div>
        <div className="tk-name" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span>
            {q.name} · {q.code}
          </span>
          {sq && (
            <span
              className="chip mint"
              style={{ padding: '2px 8px', fontSize: 10.5 }}
              data-testid="guest-subqueue-badge"
            >
              {sq.name}
            </span>
          )}
        </div>
        <div className="tk-dash" />
        <div className="guest-tk-foot">
          <div className="guest-tk-meta">
            <span className="tk-ico">
              <QIcon name={isDone ? 'check' : 'clock'} size={14} />
              <span className="num">
                {isDone ? cardStatusText : `${st.aheadCount} ${t(locale, 'guest.aheadLabel')}`}
              </span>
            </span>
          </div>
          <span className="guest-tk-chev">
            <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
          </span>
        </div>
      </article>
    );
  };

  return (
    <div className="screen guest-home" id="screen-guest-home" data-tour="guest-join-area">
      {error && !joinSheetOpen && (
        <div className="info-banner danger" role="alert">
          {error}
        </div>
      )}

      {hasAnyHomePass ? (
        <>
          {activePassList.length > 0 && (
            <>
              <div className="section-head">
                <h2 className="section-title">{t(locale, 'guest.activePasses')}</h2>
                <span className="count-pill num">{activePassList.length}</span>
              </div>
              <div className="aui-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {activePassList.map(renderHomePassCard)}
              </div>
            </>
          )}
          {completedPassList.length > 0 && (
            <>
              <div
                className="section-head"
                style={activePassList.length > 0 ? { marginTop: 18 } : undefined}
              >
                <h2 className="section-title">{t(locale, 'guest.statusCompleted')}</h2>
              </div>
              <div className="aui-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {completedPassList.map(renderHomePassCard)}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="empty-state guest-empty-hero aui-stagger">
          <div className="empty-art">
            <QScene name="tour_queue" />
          </div>
          <div className="empty-title">{t(locale, 'guest.noActivePasses')}</div>
          <button
            type="button"
            className="btn forest aui-ripple"
            onClick={() => {
              setError(null);
              setJoinSheetOpen(true);
            }}
          >
            <QIcon name="plus" size={17} />
            <span>{t(locale, 'guest.joinBtn')}</span>
          </button>
        </div>
      )}

      {passMenuOpen && ticketState && activeTicket && activeQueue && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={PASS_MENU_LABELS[locale].title(activeTicket.code)}
          data-testid="guest-pass-menu-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPassMenuOpen(false);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h2 className="sheet-title">
                  {PASS_MENU_LABELS[locale].title(activeTicket.code)}
                </h2>
              </div>
            </div>
            <div className="sheet-list aui-stagger">
              <button
                type="button"
                className="sheet-opt aui-ripple"
                onClick={() => {
                  setPassMenuOpen(false);
                  setView('pass');
                }}
              >
                <span className="row-sq bg-mint">
                  <QIcon name="ticket" size={20} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{PASS_MENU_LABELS[locale].open}</span>
                  <span className="row-sub">{activeQueue.name}</span>
                </span>
                <span className="act-circle soft">
                  <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                </span>
              </button>
              <button
                type="button"
                className="sheet-opt aui-ripple"
                onClick={() => {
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
              >
                <span className="row-sq bg-butter">
                  <QIcon name="archive" size={20} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{PASS_MENU_LABELS[locale].archive}</span>
                  <span className="row-sub num">{activeTicket.code}</span>
                </span>
                <span className="act-circle soft">
                  <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                </span>
              </button>
              {!isTerminal && (
                <button
                  type="button"
                  className="sheet-opt aui-ripple"
                  onClick={() => {
                    setPassMenuOpen(false);
                    setView('pass');
                    setConfirmCancel(true);
                  }}
                >
                  <span className="row-sq bg-peach">
                    <QIcon name="logout" size={20} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title" style={{ color: 'var(--danger)' }}>
                      {PASS_MENU_LABELS[locale].leave}
                    </span>
                    <span className="row-sub">{activeQueue.name}</span>
                  </span>
                  <span className="act-circle soft">
                    <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {lifecycleSlot}
      {renderSubQueueSheets()}
      {renderJoinSheet()}
      {renderTurnOverlay()}
    </div>
  );
}
