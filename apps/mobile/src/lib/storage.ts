import { Preferences } from '@capacitor/preferences';
import {
  ARCHIVE_LIMITS,
  SUPPORTED_LOCALES,
  THEME_MODES,
  THEME_PALETTES,
  type GuestArchivedPass,
  type LocaleCode,
  type ThemeMode,
  type ThemePalette,
} from '@qalart/shared';
import {
  DEFAULT_ALERT_SOUND_ID,
  isValidAlertSoundId,
  type AlertSoundId,
} from './alert-sounds';
import {
  INITIAL_LIFECYCLE_STATE,
  normalizeLifecycleState,
  type LifecycleState,
} from './lifecycle-prompts';

export interface AppPreferences {
  onboardingDone: boolean;
  notificationsEnabled: boolean;
  notifSound: boolean;
  notifVib: boolean;
  alarmMode: boolean;
  alertSound: AlertSoundId;
  locale: LocaleCode;
  themeMode: ThemeMode;
  theme: ThemePalette;
  queueListView: boolean;
  role: 'signed_out' | 'operator' | 'guest';
}

const STORAGE_KEYS = {
  onboardingDone: 'qalart.v2.onboardingDone',
  notificationsEnabled: 'qalart.v2.notificationsEnabled',
  notifSound: 'qalart.v2.notifSound',
  notifVib: 'qalart.v2.notifVib',
  alarmMode: 'qalart.v2.alarmMode',
  alertSound: 'qalart.v2.alertSound',
  locale: 'qalart.v2.locale',
  themeMode: 'qalart.v2.themeMode',
  theme: 'qalart.v2.theme',
  queueListView: 'qalart.v2.queueListView',
  role: 'qalart.v2.role',
  guestDeviceId: 'qalart.v2.guestDeviceId',
  operatorDeviceId: 'qalart.v2.operatorDeviceId',
  activeTicketId: 'qalart.v2.activeTicketId',
  activeTicketToken: 'qalart.v2.activeTicketToken',
  guestTicketSessions: 'qalart.v2.guestTicketSessions',
  printerIp: 'qalart.v2.printerIp',
  printerPort: 'qalart.v2.printerPort',
  guestArchivedPasses: 'qalart.v2.guestArchivedPasses',
  lifecycleState: 'qalart.v2.lifecycleState',
} as const;

export interface LocalPrinterConfig {
  printerIp: string;
  printerPort: number;
}

export interface SavedGuestTicketSession {
  ticketId: string;
  ticketToken: string;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  onboardingDone: false,
  notificationsEnabled: false,
  notifSound: true,
  notifVib: true,
  alarmMode: false,
  alertSound: DEFAULT_ALERT_SOUND_ID,
  locale: 'en',
  themeMode: 'light',
  theme: 'clay',
  queueListView: false,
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

/** The phone's language when the app has it, English otherwise. Used until a language is chosen in Settings. */
export function deviceLocale(): LocaleCode {
  const tag = typeof navigator === 'undefined' ? '' : (navigator.language ?? '');
  const code = tag.toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LOCALES.find((supported) => supported === code) ?? DEFAULT_PREFERENCES.locale;
}

export async function loadPreferences(): Promise<AppPreferences> {
  const [
    onboardingDone,
    notificationsEnabled,
    notifSound,
    notifVib,
    alarmMode,
    alertSound,
    locale,
    themeMode,
    theme,
    queueListView,
    role,
  ] = await Promise.all([
    readKey(STORAGE_KEYS.onboardingDone),
    readKey(STORAGE_KEYS.notificationsEnabled),
    readKey(STORAGE_KEYS.notifSound),
    readKey(STORAGE_KEYS.notifVib),
    readKey(STORAGE_KEYS.alarmMode),
    readKey(STORAGE_KEYS.alertSound),
    readKey(STORAGE_KEYS.locale),
    readKey(STORAGE_KEYS.themeMode),
    readKey(STORAGE_KEYS.theme),
    readKey(STORAGE_KEYS.queueListView),
    readKey(STORAGE_KEYS.role),
  ]);

  const validAlertSound = isValidAlertSoundId(alertSound)
    ? alertSound
    : DEFAULT_PREFERENCES.alertSound;

  const validLocale =
    locale && (SUPPORTED_LOCALES as readonly string[]).includes(locale)
      ? (locale as LocaleCode)
      : deviceLocale();

  const validThemeMode =
    themeMode && (THEME_MODES as readonly string[]).includes(themeMode)
      ? (themeMode as ThemeMode)
      : DEFAULT_PREFERENCES.themeMode;

  const validTheme =
    theme && (THEME_PALETTES as readonly string[]).includes(theme)
      ? (theme as ThemePalette)
      : DEFAULT_PREFERENCES.theme;

  const validRole =
    role === 'operator' || role === 'guest' || role === 'signed_out'
      ? role
      : DEFAULT_PREFERENCES.role;

  return {
    onboardingDone: onboardingDone === 'true',
    notificationsEnabled: notificationsEnabled === 'true',
    notifSound: notifSound !== 'false',
    notifVib: notifVib !== 'false',
    alarmMode: alarmMode === 'true',
    alertSound: validAlertSound,
    locale: validLocale,
    themeMode: validThemeMode,
    theme: validTheme,
    queueListView: queueListView === 'true',
    role: validRole,
  };
}

export async function savePreference<K extends keyof AppPreferences>(
  key: K,
  value: AppPreferences[K],
): Promise<void> {
  await writeKey(STORAGE_KEYS[key], String(value));
}

async function removeKey(key: string): Promise<void> {
  try {
    await Preferences.remove({ key });
  } catch {
    // Ignore when Preferences bridge is unavailable.
  }
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted WebView storage errors.
  }
}

/** A random UUID, also on old WebViews without `crypto.randomUUID`. */
export function randomUuid(): string {
  const hex = randomHexId();
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function randomHexId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateGuestDeviceId(): string {
  return `dev_${randomHexId()}`;
}

export async function getOrCreateGuestDeviceId(): Promise<string> {
  const existing = await readKey(STORAGE_KEYS.guestDeviceId);
  if (existing && existing.trim().length >= 4) {
    return existing.trim();
  }
  const created = generateGuestDeviceId();
  await writeKey(STORAGE_KEYS.guestDeviceId, created);
  return created;
}

export async function getOrCreateOperatorDeviceId(): Promise<string> {
  const existing = await readKey(STORAGE_KEYS.operatorDeviceId);
  if (existing && existing.trim().length >= 4) {
    return existing.trim();
  }
  const created = `op_${generateGuestDeviceId().replace(/^dev_/, '')}`;
  await writeKey(STORAGE_KEYS.operatorDeviceId, created);
  return created;
}

const MAX_SAVED_GUEST_TICKET_SESSIONS = 20;

export async function loadGuestTicketSessions(): Promise<SavedGuestTicketSession[]> {
  const raw = await readKey(STORAGE_KEYS.guestTicketSessions);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const list = parsed
          .filter(
            (entry): entry is SavedGuestTicketSession =>
              Boolean(entry) &&
              typeof entry === 'object' &&
              typeof (entry as SavedGuestTicketSession).ticketId === 'string' &&
              typeof (entry as SavedGuestTicketSession).ticketToken === 'string' &&
              (entry as SavedGuestTicketSession).ticketId.length > 0 &&
              (entry as SavedGuestTicketSession).ticketToken.length > 0,
          )
          .slice(0, MAX_SAVED_GUEST_TICKET_SESSIONS);
        if (list.length > 0) return list;
      }
    } catch {
      // Fall back to legacy singular keys below.
    }
  }
  const [ticketId, ticketToken] = await Promise.all([
    readKey(STORAGE_KEYS.activeTicketId),
    readKey(STORAGE_KEYS.activeTicketToken),
  ]);
  if (!ticketId || !ticketToken) return [];
  return [{ ticketId, ticketToken }];
}

export async function loadGuestTicketSession(): Promise<SavedGuestTicketSession | null> {
  const list = await loadGuestTicketSessions();
  return list[0] ?? null;
}

// The list is read, changed and written back, so two changes at once would drop one of them
// (a new ticket could vanish while an old one refreshes). They run one after the other.
let guestSessionQueue: Promise<unknown> = Promise.resolve();
function inGuestSessionQueue<T>(change: () => Promise<T>): Promise<T> {
  const run = guestSessionQueue.then(change, change);
  guestSessionQueue = run.catch(() => undefined);
  return run;
}

export function saveGuestTicketSession(session: SavedGuestTicketSession): Promise<void> {
  return inGuestSessionQueue(async () => {
    const existing = await loadGuestTicketSessions();
    // A known ticket keeps its place, a new one goes first.
    const next = (
      existing.some((s) => s.ticketId === session.ticketId)
        ? existing.map((s) => (s.ticketId === session.ticketId ? session : s))
        : [session, ...existing]
    ).slice(0, MAX_SAVED_GUEST_TICKET_SESSIONS);
    await Promise.all([
      writeKey(STORAGE_KEYS.guestTicketSessions, JSON.stringify(next)),
      writeKey(STORAGE_KEYS.activeTicketId, session.ticketId),
      writeKey(STORAGE_KEYS.activeTicketToken, session.ticketToken),
    ]);
  });
}

export function removeGuestTicketSession(ticketId: string): Promise<SavedGuestTicketSession[]> {
  return inGuestSessionQueue(async () => {
    const existing = await loadGuestTicketSessions();
    const next = existing.filter((s) => s.ticketId !== ticketId);
    if (next.length === 0) {
      await Promise.all([
        removeKey(STORAGE_KEYS.guestTicketSessions),
        removeKey(STORAGE_KEYS.activeTicketId),
        removeKey(STORAGE_KEYS.activeTicketToken),
      ]);
      return [];
    }
    await Promise.all([
      writeKey(STORAGE_KEYS.guestTicketSessions, JSON.stringify(next)),
      writeKey(STORAGE_KEYS.activeTicketId, next[0]!.ticketId),
      writeKey(STORAGE_KEYS.activeTicketToken, next[0]!.ticketToken),
    ]);
    return next;
  });
}

export function clearGuestTicketSession(): Promise<void> {
  return inGuestSessionQueue(async () => {
    await Promise.all([
      removeKey(STORAGE_KEYS.guestTicketSessions),
      removeKey(STORAGE_KEYS.activeTicketId),
      removeKey(STORAGE_KEYS.activeTicketToken),
    ]);
  });
}

export async function loadPrinterConfig(): Promise<LocalPrinterConfig> {
  const [ip, portRaw] = await Promise.all([
    readKey(STORAGE_KEYS.printerIp),
    readKey(STORAGE_KEYS.printerPort),
  ]);
  const parsedPort = portRaw ? Number.parseInt(portRaw, 10) : 9100;
  const printerPort =
    Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 9100;
  return {
    printerIp: (ip ?? '').trim(),
    printerPort,
  };
}

export async function savePrinterConfig(config: LocalPrinterConfig): Promise<void> {
  const safePort =
    Number.isInteger(config.printerPort) && config.printerPort >= 1 && config.printerPort <= 65535
      ? config.printerPort
      : 9100;
  await Promise.all([
    writeKey(STORAGE_KEYS.printerIp, config.printerIp.trim()),
    writeKey(STORAGE_KEYS.printerPort, String(safePort)),
  ]);
}

export async function loadGuestArchivedPasses(): Promise<GuestArchivedPass[]> {
  const raw = await readKey(STORAGE_KEYS.guestArchivedPasses);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is GuestArchivedPass =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as GuestArchivedPass).id === 'string' &&
          typeof (entry as GuestArchivedPass).ticketCode === 'string',
      )
      .slice(0, ARCHIVE_LIMITS.maxGuestLocalPasses);
  } catch {
    return [];
  }
}

export async function saveGuestArchivedPass(pass: GuestArchivedPass): Promise<GuestArchivedPass[]> {
  const existing = await loadGuestArchivedPasses();
  const deduped = existing.filter((item) => item.id !== pass.id);
  const next = [pass, ...deduped]
    .sort((a, b) => b.endedAtMs - a.endedAtMs)
    .slice(0, ARCHIVE_LIMITS.maxGuestLocalPasses);
  await writeKey(STORAGE_KEYS.guestArchivedPasses, JSON.stringify(next));
  return next;
}

export async function deleteGuestArchivedPasses(ids: string[]): Promise<GuestArchivedPass[]> {
  const idSet = new Set(ids);
  const existing = await loadGuestArchivedPasses();
  const next = existing.filter((item) => !idSet.has(item.id));
  await writeKey(STORAGE_KEYS.guestArchivedPasses, JSON.stringify(next));
  return next;
}

export async function loadLifecycleState(): Promise<LifecycleState> {
  const raw = await readKey(STORAGE_KEYS.lifecycleState);
  if (!raw) return { ...INITIAL_LIFECYCLE_STATE };
  try {
    return normalizeLifecycleState(JSON.parse(raw));
  } catch {
    return { ...INITIAL_LIFECYCLE_STATE };
  }
}

export async function saveLifecycleState(state: LifecycleState): Promise<void> {
  await writeKey(STORAGE_KEYS.lifecycleState, JSON.stringify(state));
}
