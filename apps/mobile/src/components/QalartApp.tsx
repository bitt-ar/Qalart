'use client';

import {
  getLocaleDirection,
  t,
  type CatalogRepository,
  type LocaleCode,
  type QueueRepository,
  type Store,
  type StoreRepository,
  type StoreUpdateInput,
  type ThemeMode,
} from '@qalart/shared';
import { useEffect, useMemo, useState } from 'react';
import { capacitorAuthBridge, type AuthBridge } from '@/lib/auth';
import { D1Adapter, D1AdapterError } from '@/lib/d1-adapter';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreference,
} from '@/lib/storage';
import { AppShell } from './AppShell';
import { OnboardingFlow } from './OnboardingFlow';
import { SignInScreen } from './SignInScreen';

export interface QalartAppProps {
  authBridge?: AuthBridge;
  storeRepository?: StoreRepository;
  queueRepository?: QueueRepository;
  catalogRepository?: CatalogRepository;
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
  catalogRepository,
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

  const defaultAdapter = useMemo(
    () =>
      new D1Adapter({
        getIdToken: () => authBridge.getIdToken(false),
      }),
    [authBridge],
  );

  const repo = storeRepository ?? defaultAdapter;
  const qRepo = queueRepository ?? defaultAdapter;
  const cRepo = catalogRepository ?? defaultAdapter;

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
      document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    }
  }, [dir, isDark, locale]);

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
    } catch {
      setStoreStatus('offline');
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
          onBack={() => setOnboardingDone(false)}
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
          catalogRepository={cRepo}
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
    </div>
  );
}
