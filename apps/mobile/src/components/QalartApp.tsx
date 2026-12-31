'use client';

import { useKeyboardInset } from '@/v3/motion';
import { BootSplash, useBootSplash } from '@/v3/ui/BootSplash';
import {
  getLocaleDirection,
  parseJoinPayload,
  t,
  type ArchiveRepository,
  type BgPattern,
  type CatalogRepository,
  type GuestTicketStateResponse,
  type LedgerRepository,
  type LocaleCode,
  type ParsedJoinPayload,
  type PublicQueue,
  type PublicQueueLookupResponse,
  type PublicStore,
  type QueueRepository,
  type Store,
  type StoreRepository,
  type StoreUpdateInput,
  type SuggestedCostUpdate,
  type TeamRepository,
  type ThemeMode,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { capacitorAlertsBridge, type QalartAlertsBridge } from '@/lib/alerts';
import type { QalartTvBoardBridge } from '@/lib/tv-board';
import type { AlertSoundId } from '@/lib/alert-sounds';
import { capacitorAuthBridge, type AuthBridge } from '@/lib/auth';
import { D1Adapter, D1AdapterError } from '@/lib/d1-adapter';
import {
  useDragScroll,
  dispatchBackHandler,
} from '@/lib/motion';
import { capacitorQrScannerBridge, type QrScannerBridge } from '@/lib/qr-scanner';
import { stopAnyActiveTvBoard } from '@/lib/tv-board';
import { clearCachedStore, readCachedStore, writeCachedStore } from '@/lib/screen-cache';
import {
  INITIAL_LIFECYCLE_STATE,
  acceptSupportBanner,
  dismissRatingPrompt,
  dismissSupportBanner,
  getEligibleLifecyclePrompt,
  markAppRated,
  recordAppLaunch,
  recordCompletedTicket,
  type LifecyclePromptKind,
  type LifecycleState,
} from '@/lib/lifecycle-prompts';
import {
  DEFAULT_PREFERENCES,
  getOrCreateGuestDeviceId,
  loadLifecycleState,
  loadPreferences,
  saveGuestTicketSession,
  saveLifecycleState,
  savePreference,
} from '@/lib/storage';
import { AppShell } from './AppShell';
import { DeepLinkConfirmModal } from './DeepLinkConfirmModal';
import { OnboardingFlow } from './OnboardingFlow';
import { SignInScreen } from './SignInScreen';

export interface QalartAppProps {
  authBridge?: AuthBridge;
  storeRepository?: StoreRepository;
  queueRepository?: QueueRepository;
  catalogRepository?: CatalogRepository;
  teamRepository?: TeamRepository;
  ledgerRepository?: LedgerRepository;
  archiveRepository?: ArchiveRepository;
  qrScannerBridge?: QrScannerBridge;
  alertsBridge?: QalartAlertsBridge;
  tvBoardBridge?: QalartTvBoardBridge;
  initialOnboardingDone?: boolean;
  initialNotificationsEnabled?: boolean;
  initialRole?: 'signed_out' | 'operator' | 'guest';
  initialLocale?: LocaleCode;
  initialThemeMode?: ThemeMode;
  initialTheme?: ThemePalette;
  initialBg?: BgPattern;
  initialQueueListView?: boolean;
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
  initialGuestPassOpen?: boolean;
  initialTab?: 'home' | 'counter_sign';
  initialMobileOrderOpen?: boolean;
  initialOrderCategoryId?: string | null;
  skipPreferencesLoad?: boolean;
  /** Logo opening before the first screen; on by default when preferences are loaded from the phone. */
  bootSplash?: boolean;
}

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function QalartApp({
  authBridge = capacitorAuthBridge,
  storeRepository,
  queueRepository,
  catalogRepository,
  teamRepository,
  ledgerRepository,
  archiveRepository,
  qrScannerBridge = capacitorQrScannerBridge,
  alertsBridge = capacitorAlertsBridge,
  tvBoardBridge,
  initialOnboardingDone,
  initialNotificationsEnabled,
  initialRole,
  initialLocale,
  initialThemeMode,
  initialTheme,
  initialBg,
  initialQueueListView,
  initialStageIndex,
  todayStatsOverride,
  initialHubPeriod,
  initialTvAnnouncement,
  initialSuggestedCost,
  allowDemoOpenFile,
  initialGuestPassOpen = false,
  initialTab = 'home',
  initialMobileOrderOpen = false,
  initialOrderCategoryId = null,
  skipPreferencesLoad = false,
  bootSplash,
}: QalartAppProps) {
  const [ready, setReady] = useState(skipPreferencesLoad);
  const bootPhase = useBootSplash(bootSplash ?? !skipPreferencesLoad, ready);
  useDragScroll();
  const [onboardingDone, setOnboardingDone] = useState(
    initialOnboardingDone ?? DEFAULT_PREFERENCES.onboardingDone,
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    initialNotificationsEnabled ?? DEFAULT_PREFERENCES.notificationsEnabled,
  );
  const [notifSound, setNotifSound] = useState(DEFAULT_PREFERENCES.notifSound);
  const [notifVib, setNotifVib] = useState(DEFAULT_PREFERENCES.notifVib);
  const [alarmMode, setAlarmMode] = useState(DEFAULT_PREFERENCES.alarmMode);
  const [alertSound, setAlertSound] = useState<AlertSoundId>(DEFAULT_PREFERENCES.alertSound);
  const [locale, setLocale] = useState<LocaleCode>(
    initialLocale ?? DEFAULT_PREFERENCES.locale,
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    initialThemeMode ?? DEFAULT_PREFERENCES.themeMode,
  );
  const [theme, setTheme] = useState<ThemePalette>(
    initialTheme ?? DEFAULT_PREFERENCES.theme,
  );
  useKeyboardInset();
  const [bg, setBg] = useState<BgPattern>(
    initialBg ?? DEFAULT_PREFERENCES.bg,
  );
  const [queueListView, setQueueListView] = useState<boolean>(
    initialQueueListView ?? DEFAULT_PREFERENCES.queueListView,
  );
  const [role, setRole] = useState<'signed_out' | 'operator' | 'guest'>(
    initialRole ?? DEFAULT_PREFERENCES.role,
  );
  const [signingIn, setSigningIn] = useState(false);
  const [signInPushed, setSignInPushed] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [store, setStore] = useState<Store | null>(() => readCachedStore());
  const [storeStatus, setStoreStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline'>(
    'idle',
  );
  const [guestTicketSeed, setGuestTicketSeed] = useState<GuestTicketStateResponse | null>(
    null,
  );

  // External `qalart://join` deep-link state (always requires store-name confirmation).
  const deepLinkReqIdRef = useRef(0);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const [deepLinkPayload, setDeepLinkPayload] = useState<ParsedJoinPayload | null>(null);
  const [deepLinkLoading, setDeepLinkLoading] = useState(false);
  const [deepLinkJoining, setDeepLinkJoining] = useState(false);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [deepLinkQueue, setDeepLinkQueue] = useState<PublicQueue | null>(null);
  const [deepLinkStore, setDeepLinkStore] = useState<PublicStore | null>(null);
  const [deepLinkDetails, setDeepLinkDetails] = useState<PublicQueueLookupResponse | null>(null);
  const [pendingDeepLinkJoin, setPendingDeepLinkJoin] = useState<{
    details: PublicQueueLookupResponse;
    inviteToken?: string;
  } | null>(null);

  const handleConsumeDeepLinkJoin = useCallback(() => {
    setPendingDeepLinkJoin(null);
  }, []);

  const defaultAdapter = useMemo(
    () =>
      new D1Adapter({
        getIdToken: (forceRefresh) => authBridge.getIdToken(Boolean(forceRefresh)),
      }),
    [authBridge],
  );

  const repo = storeRepository ?? defaultAdapter;
  const qRepo = queueRepository ?? defaultAdapter;
  const cRepo = catalogRepository ?? defaultAdapter;
  const tRepo = teamRepository ?? defaultAdapter;
  const lRepo = ledgerRepository ?? defaultAdapter;
  const aRepo = archiveRepository ?? defaultAdapter;

  // Respectful non-stacking lifecycle prompt state (max 1 prompt per app session).
  const [lifecycleState, setLifecycleState] = useState<LifecycleState>(INITIAL_LIFECYCLE_STATE);
  const [lifecycleReady, setLifecycleReady] = useState(false);
  const [activeLifecyclePrompt, setActiveLifecyclePrompt] = useState<LifecyclePromptKind | null>(null);
  const promptShownThisSessionRef = useRef(false);
  const [idleCtx, setIdleCtx] = useState({
    isIdleHome: true,
    isScanning: false,
    isJoining: false,
    hasActiveSubQueuePicker: false,
    hasTurnAlert: false,
    hasOpenOverlay: false,
  });

  useEffect(() => {
    let cancelled = false;
    void loadLifecycleState().then((loaded) => {
      if (cancelled) return;
      const launched = recordAppLaunch(loaded, Date.now());
      setLifecycleState(launched);
      setLifecycleReady(true);
      void saveLifecycleState(launched);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The shell answers the back button; before it is there, open sheets and pages still must.
  const hasShell = onboardingDone && role !== 'signed_out';
  useEffect(() => {
    if (hasShell) return undefined;
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const back = () => dispatchBackHandler();
    win.__QALART_HANDLE_BACK__ = back;
    return () => {
      if (win.__QALART_HANDLE_BACK__ === back) delete win.__QALART_HANDLE_BACK__;
    };
  }, [hasShell]);

  useEffect(() => {
    if (!lifecycleReady || !onboardingDone || role === 'signed_out') {
      return;
    }
    if (activeLifecyclePrompt !== null) {
      // Hide immediately if user starts scanning, joining, opens a sheet, or gets a turn alert.
      if (
        !idleCtx.isIdleHome ||
        idleCtx.isScanning ||
        idleCtx.isJoining ||
        idleCtx.hasActiveSubQueuePicker ||
        idleCtx.hasTurnAlert ||
        idleCtx.hasOpenOverlay ||
        Boolean(deepLinkPayload)
      ) {
        setActiveLifecyclePrompt(null);
      }
      return;
    }
    const eligible = getEligibleLifecyclePrompt(lifecycleState, Date.now(), {
      ...idleCtx,
      hasDeepLinkModal: Boolean(deepLinkPayload),
      promptShownThisSession: promptShownThisSessionRef.current,
    });
    if (eligible) {
      promptShownThisSessionRef.current = true;
      setActiveLifecyclePrompt(eligible);
    }
  }, [
    activeLifecyclePrompt,
    deepLinkPayload,
    idleCtx,
    lifecycleReady,
    lifecycleState,
    onboardingDone,
    role,
  ]);

  const handleAcceptLifecyclePrompt = useCallback((kind: LifecyclePromptKind) => {
    promptShownThisSessionRef.current = true;
    setActiveLifecyclePrompt(null);
    setLifecycleState((prev) => {
      const next = kind === 'rating' ? markAppRated(prev, Date.now()) : acceptSupportBanner(prev, Date.now());
      void saveLifecycleState(next);
      return next;
    });
  }, []);

  const handleDismissLifecyclePrompt = useCallback((kind: LifecyclePromptKind) => {
    promptShownThisSessionRef.current = true;
    setActiveLifecyclePrompt(null);
    setLifecycleState((prev) => {
      const next = kind === 'rating' ? dismissRatingPrompt(prev, Date.now()) : dismissSupportBanner(prev, Date.now());
      void saveLifecycleState(next);
      return next;
    });
  }, []);

  const handleTicketCompleted = useCallback(() => {
    setLifecycleState((prev) => {
      const next = recordCompletedTicket(prev, 1);
      void saveLifecycleState(next);
      return next;
    });
  }, []);

  const openExternalDeepLink = useCallback(
    async (incoming: ParsedJoinPayload) => {
      const verified = parseJoinPayload(incoming.rawPayload);
      if (!verified) return;

      const reqId = ++deepLinkReqIdRef.current;
      setDeepLinkPayload(verified);
      setDeepLinkLoading(true);
      setDeepLinkJoining(false);
      setDeepLinkError(null);
      setDeepLinkQueue(null);
      setDeepLinkStore(null);
      setDeepLinkDetails(null);

      try {
        if (qRepo.lookupPublicQueueDetails) {
          const details = await qRepo.lookupPublicQueueDetails(verified.code);
          if (reqId !== deepLinkReqIdRef.current) return;
          if (
            !details ||
            details.queue.code.toUpperCase() !== verified.code.toUpperCase()
          ) {
            setDeepLinkError(t(localeRef.current, 'deeplink.invalid'));
          } else {
            setDeepLinkQueue(details.queue);
            setDeepLinkStore(details.store ?? null);
            setDeepLinkDetails(details);
          }
        } else {
          const queue = await qRepo.lookupPublicQueue(verified.code);
          if (reqId !== deepLinkReqIdRef.current) return;
          if (!queue || queue.code.toUpperCase() !== verified.code.toUpperCase()) {
            setDeepLinkError(t(localeRef.current, 'deeplink.invalid'));
          } else {
            setDeepLinkQueue(queue);
          }
        }
      } catch {
        if (reqId !== deepLinkReqIdRef.current) return;
        setDeepLinkError(t(localeRef.current, 'deeplink.invalid'));
      } finally {
        if (reqId === deepLinkReqIdRef.current) {
          setDeepLinkLoading(false);
        }
      }
    },
    [qRepo],
  );

  useEffect(() => {
    let active = true;
    void qrScannerBridge.getPendingDeepLink().then((pending) => {
      if (active && pending) {
        void openExternalDeepLink(pending);
      }
    });
    const unsubscribe = qrScannerBridge.onPendingExternalJoin((pending) => {
      if (active) {
        void openExternalDeepLink(pending);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [openExternalDeepLink, qrScannerBridge]);

  const handleConfirmDeepLink = async () => {
    if (!deepLinkPayload || !deepLinkQueue || deepLinkLoading || deepLinkError) return;
    const verifiedPayload = parseJoinPayload(deepLinkPayload.rawPayload);
    if (
      !verifiedPayload ||
      verifiedPayload.code.toUpperCase() !== deepLinkQueue.code.toUpperCase()
    ) {
      setDeepLinkError(t(localeRef.current, 'deeplink.invalid'));
      return;
    }

    const needsSubQueuePicker = Boolean(
      deepLinkDetails &&
        !deepLinkDetails.matchedSubQueue &&
        deepLinkDetails.subQueuePickerEnabled &&
        deepLinkDetails.availableSubQueues.length > 0,
    );
    const needsProductMenu = deepLinkDetails?.store?.queueMode === 'product_menu';

    if (deepLinkDetails && (needsSubQueuePicker || needsProductMenu)) {
      deepLinkReqIdRef.current += 1;
      setGuestTicketSeed(null);
      setPendingDeepLinkJoin({
        details: deepLinkDetails,
        ...(verifiedPayload.inviteToken ? { inviteToken: verifiedPayload.inviteToken } : {}),
      });
      setOnboardingDone(true);
      if (role !== 'operator') {
        setRole('guest');
        void savePreference('role', 'guest');
      }
      void savePreference('onboardingDone', true);
      setDeepLinkPayload(null);
      setDeepLinkQueue(null);
      setDeepLinkStore(null);
      setDeepLinkDetails(null);
      setDeepLinkJoining(false);
      setDeepLinkLoading(false);
      return;
    }

    const reqId = deepLinkReqIdRef.current;
    setDeepLinkJoining(true);
    setDeepLinkError(null);
    try {
      const guestDeviceId = await getOrCreateGuestDeviceId();
      const joined = await qRepo.joinQueueAsGuest({
        code: verifiedPayload.code,
        guestDeviceId,
        ...(verifiedPayload.inviteToken ? { inviteToken: verifiedPayload.inviteToken } : {}),
        locale: localeRef.current,
      });
      if (reqId !== deepLinkReqIdRef.current) return;
      await saveGuestTicketSession({
        ticketId: joined.ticket.id,
        ticketToken: joined.ticketToken,
      });
      if (reqId !== deepLinkReqIdRef.current) return;
      deepLinkReqIdRef.current += 1;
      setGuestTicketSeed(joined);
      setOnboardingDone(true);
      if (role !== 'operator') {
        setRole('guest');
        void savePreference('role', 'guest');
      }
      void savePreference('onboardingDone', true);
      setDeepLinkPayload(null);
      setDeepLinkQueue(null);
      setDeepLinkStore(null);
      setDeepLinkDetails(null);
    } catch {
      if (reqId !== deepLinkReqIdRef.current) return;
      setDeepLinkError(t(localeRef.current, 'queue.errorGeneric'));
    } finally {
      if (reqId === deepLinkReqIdRef.current) {
        setDeepLinkJoining(false);
      }
    }
  };

  const handleCancelDeepLink = () => {
    deepLinkReqIdRef.current += 1;
    setDeepLinkPayload(null);
    setDeepLinkQueue(null);
    setDeepLinkStore(null);
    setDeepLinkDetails(null);
    setDeepLinkError(null);
    setDeepLinkLoading(false);
    setDeepLinkJoining(false);
  };

  useEffect(() => {
    if (skipPreferencesLoad) return;
    let cancelled = false;
    void loadPreferences().then((prefs) => {
      if (cancelled) return;
      setOnboardingDone(prefs.onboardingDone);
      setNotificationsEnabled(prefs.notificationsEnabled);
      setNotifSound(prefs.notifSound);
      setNotifVib(prefs.notifVib);
      setAlarmMode(prefs.alarmMode);
      setAlertSound(prefs.alertSound);
      void alertsBridge.setAlertSound?.(prefs.alertSound);
      setLocale(prefs.locale);
      setThemeMode(prefs.themeMode);
      setTheme(prefs.theme);
      setBg(prefs.bg);
      setQueueListView(prefs.queueListView);
      setRole(prefs.role);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [skipPreferencesLoad]);

  const dir = getLocaleDirection(locale);
  const isDark = resolveDark(themeMode);

  useEffect(() => {
    void alertsBridge.initChannels();
  }, [alertsBridge]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = dir;
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.setAttribute('data-bg', bg);
    }
    void alertsBridge.setStatusBarStyle(isDark || bootPhase === 'hold');
  }, [alertsBridge, bg, bootPhase, dir, isDark, locale, theme]);

  const syncMyStore = async () => {
    setStoreStatus('syncing');
    try {
      const loaded = await repo.getMyStore();
      setStore(loaded);
      writeCachedStore(loaded);
      setStoreStatus('synced');
    } catch (err) {
      if (err instanceof D1AdapterError && err.status === 401) {
        stopAnyActiveTvBoard();
        void authBridge.signOut();
        clearCachedStore();
        setStore(null);
        setStoreStatus('idle');
        setRole('signed_out');
        setSignInPushed(false);
        void savePreference('role', 'signed_out');
        setAuthError(t(locale, 'auth.sessionExpired'));
        return;
      }
      setStoreStatus('offline');
    }
  };

  useEffect(() => {
    if (ready && role === 'operator' && storeStatus === 'idle') {
      void syncMyStore();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, role]);

  const handleCompleteOnboarding = (allowNotif: boolean) => {
    setNotificationsEnabled(allowNotif);
    setOnboardingDone(true);
    setSignInPushed(false);
    void savePreference('notificationsEnabled', allowNotif);
    void savePreference('onboardingDone', true);
    if (allowNotif) {
      setAlarmMode(true);
      void savePreference('alarmMode', true);
    }
  };

  const handleToggleNotifications = (enabled: boolean) => {
    setNotificationsEnabled(enabled);
    void savePreference('notificationsEnabled', enabled);
  };

  const handleToggleNotifSound = (enabled: boolean) => {
    setNotifSound(enabled);
    void savePreference('notifSound', enabled);
  };

  const handleToggleNotifVib = (enabled: boolean) => {
    setNotifVib(enabled);
    void savePreference('notifVib', enabled);
  };

  const handleToggleAlarmMode = (enabled: boolean) => {
    setAlarmMode(enabled);
    void savePreference('alarmMode', enabled);
  };

  const handleChangeAlertSound = (soundId: AlertSoundId) => {
    setAlertSound(soundId);
    void savePreference('alertSound', soundId);
    void alertsBridge.setAlertSound?.(soundId);
  };

  const handleChangeLocale = (nextLocale: LocaleCode) => {
    setLocale(nextLocale);
    void savePreference('locale', nextLocale);
  };

  const handleChangeTheme = (nextTheme: ThemeMode) => {
    setThemeMode(nextTheme);
    void savePreference('themeMode', nextTheme);
  };

  const handleChangePalette = (nextPalette: ThemePalette) => {
    setTheme(nextPalette);
    void savePreference('theme', nextPalette);
  };

  const handleChangeBg = (nextBg: BgPattern) => {
    setBg(nextBg);
    void savePreference('bg', nextBg);
  };

  const handleToggleQueueListView = (next: boolean) => {
    setQueueListView(next);
    void savePreference('queueListView', next);
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    const result = await authBridge.signInWithGoogle();
    setSigningIn(false);

    if (!result.ok) {
      if (result.code === 'cancelled') {
        return;
      }
      setAuthError(
        result.code === 'native_only'
          ? t(locale, 'auth.errorNative')
          : t(locale, 'auth.errorGeneric'),
      );
      return;
    }

    setRole('operator');
    setSignInPushed(false);
    void savePreference('role', 'operator');
    void syncMyStore();
  };

  const handleContinueAsGuest = () => {
    setAuthError(null);
    setRole('guest');
    setSignInPushed(false);
    void savePreference('role', 'guest');
  };

  const handleSwitchRole = (nextRole: 'operator' | 'guest' | 'signed_out') => {
    if (nextRole !== 'operator') {
      stopAnyActiveTvBoard();
    }
    if (nextRole !== 'guest') {
      setGuestTicketSeed(null);
    }
    if (nextRole === 'signed_out') {
      void authBridge.signOut();
      clearCachedStore();
      setStore(null);
      setStoreStatus('idle');
      setSignInPushed(role !== 'signed_out');
    } else {
      setSignInPushed(false);
    }
    setRole(nextRole);
    void savePreference('role', nextRole);
  };

  const handleUpdateStore = async (patch: StoreUpdateInput) => {
    try {
      const updated = await repo.updateMyStore(patch);
      setStore(updated);
      writeCachedStore(updated);
      setStoreStatus('synced');
    } catch (err) {
      setStoreStatus('offline');
      throw err;
    }
  };

  return (
    <>
    <BootSplash phase={bootPhase} />
    <div
      className={`q-root${isDark ? ' q-dark' : ''}`}
      dir={dir}
      lang={locale}
      data-testid="qalart-root"
    >
      {!ready ? null : !onboardingDone ? (
        <OnboardingFlow
          locale={locale}
          notificationsEnabled={notificationsEnabled}
          alertsBridge={alertsBridge}
          onToggleNotifications={handleToggleNotifications}
          onToggleAlarmMode={handleToggleAlarmMode}
          onComplete={handleCompleteOnboarding}
          theme={theme}
          isDark={isDark}
        />
      ) : role === 'signed_out' ? (
        <SignInScreen
          locale={locale}
          signingIn={signingIn}
          errorMessage={authError}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onContinueAsGuest={handleContinueAsGuest}
          onBack={signInPushed ? () => setOnboardingDone(false) : undefined}
          theme={theme}
          isDark={isDark}
        />
      ) : (
        <AppShell
          role={role}
          locale={locale}
          themeMode={themeMode}
          theme={theme}
          bg={bg}
          queueListView={queueListView}
          initialStageIndex={initialStageIndex}
          initialTab={initialTab}
          todayStatsOverride={todayStatsOverride}
          initialHubPeriod={initialHubPeriod}
          initialTvAnnouncement={initialTvAnnouncement}
          initialSuggestedCost={initialSuggestedCost}
          allowDemoOpenFile={allowDemoOpenFile}
          notificationsEnabled={notificationsEnabled}
          notifSound={notifSound}
          notifVib={notifVib}
          alarmMode={alarmMode}
          alertSound={alertSound}
          store={store}
          storeStatus={storeStatus}
          storeRepository={repo}
          queueRepository={qRepo}
          catalogRepository={cRepo}
          teamRepository={tRepo}
          ledgerRepository={lRepo}
          archiveRepository={aRepo}
          currentUserUid={store?.ownerUid ?? null}
          qrScannerBridge={qrScannerBridge}
          alertsBridge={alertsBridge}
          tvBoardBridge={tvBoardBridge}
          guestTicketSeed={guestTicketSeed}
          initialGuestPassOpen={initialGuestPassOpen}
          initialMobileOrderOpen={initialMobileOrderOpen}
          initialOrderCategoryId={initialOrderCategoryId}
          pendingDeepLinkJoin={pendingDeepLinkJoin}
          onConsumeDeepLinkJoin={handleConsumeDeepLinkJoin}
          activeLifecyclePrompt={activeLifecyclePrompt}
          onAcceptLifecyclePrompt={handleAcceptLifecyclePrompt}
          onDismissLifecyclePrompt={handleDismissLifecyclePrompt}
          onTicketCompleted={handleTicketCompleted}
          onLifecycleIdleChange={setIdleCtx}
          onChangeLocale={handleChangeLocale}
          onChangeTheme={handleChangeTheme}
          onChangePalette={handleChangePalette}
          onChangeBg={handleChangeBg}
          onToggleQueueListView={handleToggleQueueListView}
          onToggleNotifications={handleToggleNotifications}
          onToggleNotifSound={handleToggleNotifSound}
          onToggleNotifVib={handleToggleNotifVib}
          onToggleAlarmMode={handleToggleAlarmMode}
          onChangeAlertSound={handleChangeAlertSound}
          onUpdateStore={handleUpdateStore}
          onSwitchRole={handleSwitchRole}
          onReplayOnboarding={() => {
            setOnboardingDone(false);
            void savePreference('onboardingDone', false);
          }}
        />
      )}

      {deepLinkPayload && (
        <DeepLinkConfirmModal
          locale={locale}
          payload={deepLinkPayload}
          loading={deepLinkLoading}
          joining={deepLinkJoining}
          lookupError={deepLinkError}
          queue={deepLinkQueue}
          store={deepLinkStore}
          onConfirm={() => void handleConfirmDeepLink()}
          onCancel={handleCancelDeepLink}
          theme={theme}
          isDark={isDark}
        />
      )}
    </div>
    </>
  );
}
