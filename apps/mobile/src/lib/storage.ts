import { Preferences } from '@capacitor/preferences';
import {
  SUPPORTED_LOCALES,
  THEME_MODES,
  type LocaleCode,
  type ThemeMode,
} from '@qalart/shared';

export interface AppPreferences {
  onboardingDone: boolean;
  notificationsEnabled: boolean;
  locale: LocaleCode;
  themeMode: ThemeMode;
  role: 'signed_out' | 'operator' | 'guest';
}

const STORAGE_KEYS = {
  onboardingDone: 'qalart.v2.onboardingDone',
  notificationsEnabled: 'qalart.v2.notificationsEnabled',
  locale: 'qalart.v2.locale',
  themeMode: 'qalart.v2.themeMode',
  role: 'qalart.v2.role',
} as const;

export const DEFAULT_PREFERENCES: AppPreferences = {
  onboardingDone: false,
  notificationsEnabled: false,
  locale: 'en',
  themeMode: 'light',
  role: 'signed_out',
};

async function readKey(key: string): Promise<string | null> {
  try {
    const result = await Preferences.get({ key });
    if (result.value !== null && result.value !== undefined) {
      return result.value;
    }
  } catch {
    // Fallback to localStorage on non-native environments or tests.
  }
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

async function writeKey(key: string, value: string): Promise<void> {
  try {
    await Preferences.set({ key, value });
  } catch {
    // Ignore when Preferences bridge is unavailable.
  }
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota errors in restricted WebViews.
  }
}

export async function loadPreferences(): Promise<AppPreferences> {
  const [onboardingDone, notificationsEnabled, locale, themeMode, role] =
    await Promise.all([
      readKey(STORAGE_KEYS.onboardingDone),
      readKey(STORAGE_KEYS.notificationsEnabled),
      readKey(STORAGE_KEYS.locale),
      readKey(STORAGE_KEYS.themeMode),
      readKey(STORAGE_KEYS.role),
    ]);

  const validLocale =
    locale && (SUPPORTED_LOCALES as readonly string[]).includes(locale)
      ? (locale as LocaleCode)
      : DEFAULT_PREFERENCES.locale;

  const validTheme =
    themeMode && (THEME_MODES as readonly string[]).includes(themeMode)
      ? (themeMode as ThemeMode)
      : DEFAULT_PREFERENCES.themeMode;

  const validRole =
    role === 'operator' || role === 'guest' || role === 'signed_out'
      ? role
      : DEFAULT_PREFERENCES.role;

  return {
    onboardingDone: onboardingDone === 'true',
    notificationsEnabled: notificationsEnabled === 'true',
    locale: validLocale,
    themeMode: validTheme,
    role: validRole,
  };
}

export async function savePreference<K extends keyof AppPreferences>(
  key: K,
  value: AppPreferences[K],
): Promise<void> {
  await writeKey(STORAGE_KEYS[key], String(value));
}
