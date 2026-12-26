'use client';

import {
  getLocaleDirection,
  parseJoinPayload,
  t,
  type GuestTicketStateResponse,
  type LocaleCode,
  type ParsedJoinPayload,
  type PublicQueue,
  type PublicStore,
  type QueueRepository,
  type Store,
  type StoreRepository,
  type StoreUpdateInput,
  type ThemeMode,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { capacitorAuthBridge, type AuthBridge } from '@/lib/auth';
import { D1Adapter, D1AdapterError } from '@/lib/d1-adapter';
import { capacitorQrScannerBridge, type QrScannerBridge } from '@/lib/qr-scanner';
import {
  DEFAULT_PREFERENCES,
  getOrCreateGuestDeviceId,
  loadPreferences,
  saveGuestTicketSession,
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
  qrScannerBridge?: QrScannerBridge;
  initialOnboardingDone?: boolean;
  initialRole?: 'signed_out' | 'operator' | 'guest';
  initialLocale?: LocaleCode;
  initialThemeMode?: ThemeMode;
  skipPreferencesLoad?: boolean;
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
  qrScannerBridge = capacitorQrScannerBridge,
  initialOnboardingDone,
  initialRole,
  initialLocale,
  initialThemeMode,
  skipPreferencesLoad = false,
}: QalartAppProps) {
  const [ready, setReady] = useState(skipPreferencesLoad);
  const [onboardingDone, setOnboardingDone] = useState(
    initialOnboardingDone ?? DEFAULT_PREFERENCES.onboardingDone,
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    DEFAULT_PREFERENCES.notificationsEnabled,
  );
  const [locale, setLocale] = useState<LocaleCode>(
    initialLocale ?? DEFAULT_PREFERENCES.locale,
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    initialThemeMode ?? DEFAULT_PREFERENCES.themeMode,
  );
  const [role, setRole] = useState<'signed_out' | 'operator' | 'guest'>(
    initialRole ?? DEFAULT_PREFERENCES.role,
  );
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [storeStatus, setStoreStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline'>(
    'idle',
  );
  const [guestTicketSeed, setGuestTicketSeed] = useState<GuestTicketStateResponse | null>(
    null,
  );

  // External `qalart://join` deep-link state (always requires store-name confirmation).
  const [deepLinkPayload, setDeepLinkPayload] = useState<ParsedJoinPayload | null>(null);
  const [deepLinkLoading, setDeepLinkLoading] = useState(false);
  const [deepLinkJoining, setDeepLinkJoining] = useState(false);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [deepLinkQueue, setDeepLinkQueue] = useState<PublicQueue | null>(null);
  const [deepLinkStore, setDeepLinkStore] = useState<PublicStore | null>(null);

  const defaultAdapter = useMemo(
    () =>
      new D1Adapter({
        getIdToken: () => authBridge.getIdToken(false),
      }),
    [authBridge],
  );

  const repo = storeRepository ?? defaultAdapter;
  const qRepo = queueRepository ?? defaultAdapter;

  const openExternalDeepLink = useCallback(
    async (incoming: ParsedJoinPayload) => {
      const verified = parseJoinPayload(incoming.rawPayload);
      if (!verified) return;

      setDeepLinkPayload(verified);
      setDeepLinkLoading(true);
      setDeepLinkJoining(false);
      setDeepLinkError(null);
      setDeepLinkQueue(null);
      setDeepLinkStore(null);

      try {
        if (qRepo.lookupPublicQueueDetails) {
          const details = await qRepo.lookupPublicQueueDetails(verified.code);
          if (!details) {
            setDeepLinkError(t(locale, 'deeplink.invalid'));
          } else {
            setDeepLinkQueue(details.queue);
            setDeepLinkStore(details.store);
          }
        } else {
          const queue = await qRepo.lookupPublicQueue(verified.code);
          if (!queue) {
            setDeepLinkError(t(locale, 'deeplink.invalid'));
          } else {
            setDeepLinkQueue(queue);
          }
        }
      } catch {
        setDeepLinkError(t(locale, 'deeplink.invalid'));
      } finally {
        setDeepLinkLoading(false);
      }
    },
    [locale, qRepo],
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
    if (!deepLinkPayload || !deepLinkQueue) return;
    setDeepLinkJoining(true);
    setDeepLinkError(null);
    try {
      const guestDeviceId = await getOrCreateGuestDeviceId();
      const joined = await qRepo.joinQueueAsGuest({
        code: deepLinkPayload.code,
        guestDeviceId,
        ...(deepLinkPayload.inviteToken ? { inviteToken: deepLinkPayload.inviteToken } : {}),
        locale,
      });
      await saveGuestTicketSession({
        ticketId: joined.ticket.id,
        ticketToken: joined.ticketToken,
      });
      setGuestTicketSeed(joined);
      setOnboardingDone(true);
      setRole('guest');
      void savePreference('onboardingDone', true);
      void savePreference('role', 'guest');
      setDeepLinkPayload(null);
    } catch {
      setDeepLinkError(t(locale, 'queue.errorGeneric'));
    } finally {
      setDeepLinkJoining(false);
    }
  };

  const handleCancelDeepLink = () => {
    setDeepLinkPayload(null);
    setDeepLinkQueue(null);
    setDeepLinkStore(null);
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
      setLocale(prefs.locale);
      setThemeMode(prefs.themeMode);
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
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = dir;
    }
  }, [dir, locale]);

  const syncMyStore = async () => {
    setStoreStatus('syncing');
    try {
      const loaded = await repo.getMyStore();
      setStore(loaded);
      setStoreStatus('synced');
    } catch (err) {
      if (err instanceof D1AdapterError && err.status === 401) {
        void authBridge.signOut();
        setStore(null);
        setStoreStatus('idle');
        setRole('signed_out');
        void savePreference('role', 'signed_out');
        setAuthError(t(locale, 'auth.sessionExpired'));
        return;
      }
      setStoreStatus('offline');
    }
  };

  useEffect(() => {
    if (ready && role === 'operator' && !store && storeStatus === 'idle') {
      void syncMyStore();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, role]);

  const handleCompleteOnboarding = (allowNotif: boolean) => {
    setNotificationsEnabled(allowNotif);
    setOnboardingDone(true);
    void savePreference('notificationsEnabled', allowNotif);
    void savePreference('onboardingDone', true);
  };

  const handleToggleNotifications = (enabled: boolean) => {
    setNotificationsEnabled(enabled);
    void savePreference('notificationsEnabled', enabled);
  };

  const handleChangeLocale = (nextLocale: LocaleCode) => {
    setLocale(nextLocale);
    void savePreference('locale', nextLocale);
  };

  const handleChangeTheme = (nextTheme: ThemeMode) => {
    setThemeMode(nextTheme);
    void savePreference('themeMode', nextTheme);
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    const result = await authBridge.signInWithGoogle();
    setSigningIn(false);

    if (!result.ok) {
      setAuthError(
        result.code === 'native_only'
          ? t(locale, 'auth.errorNative')
          : t(locale, 'auth.errorGeneric'),
      );
      return;
    }

    setRole('operator');
    void savePreference('role', 'operator');
    void syncMyStore();
  };

  const handleContinueAsGuest = () => {
    setAuthError(null);
    setRole('guest');
    void savePreference('role', 'guest');
  };

  const handleSwitchRole = (nextRole: 'operator' | 'guest' | 'signed_out') => {
    if (nextRole === 'signed_out') {
      void authBridge.signOut();
      setStore(null);
      setStoreStatus('idle');
    }
    setRole(nextRole);
    void savePreference('role', nextRole);
  };

  const handleUpdateStore = async (patch: StoreUpdateInput) => {
    try {
      const updated = await repo.updateMyStore(patch);
      setStore(updated);
      setStoreStatus('synced');
    } catch (err) {
      setStoreStatus('offline');
      throw err;
    }
  };

  return (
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
          onToggleNotifications={handleToggleNotifications}
          onComplete={handleCompleteOnboarding}
        />
      ) : role === 'signed_out' ? (
        <SignInScreen
          locale={locale}
          signingIn={signingIn}
          errorMessage={authError}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onContinueAsGuest={handleContinueAsGuest}
        />
      ) : (
        <AppShell
          role={role}
          locale={locale}
          themeMode={themeMode}
          notificationsEnabled={notificationsEnabled}
          store={store}
          storeStatus={storeStatus}
          queueRepository={qRepo}
          qrScannerBridge={qrScannerBridge}
          guestTicketSeed={guestTicketSeed}
          onChangeLocale={handleChangeLocale}
          onChangeTheme={handleChangeTheme}
          onToggleNotifications={handleToggleNotifications}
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
        />
      )}
    </div>
  );
}
