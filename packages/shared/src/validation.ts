import {
  QUEUE_MODES,
  STORE_SPECIALTIES,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LOCALES,
  THEME_MODES,
  type CurrencyCode,
  type LocaleCode,
  type QueueMode,
  type StoreSpecialty,
  type StoreUpdateInput,
  type ThemeMode,
} from './domain.js';

export const INPUT_LIMITS = {
  guestName: 60,
  itemName: 80,
  note: 200,
  storeName: 80,
  callerIdentity: 48,
  receiptFooter: 200,
  teamName: 60,
  teamDescription: 120,
} as const;

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const LINE_BREAK_TAB_RE = /[\r\n\t]+/g;
const MULTI_SPACE_RE = /\s{2,}/g;

/** Strip ASCII control characters, collapse line breaks/tabs, trim, and clamp length. */
export function sanitizeText(value: string, maxLength: number): string {
  const cleaned = value
    .replace(CONTROL_CHARS_RE, '')
    .replace(LINE_BREAK_TAB_RE, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trim() : cleaned;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const ALLOWED_STORE_PATCH_KEYS = new Set<string>([
  'displayName',
  'specialty',
  'locale',
  'currency',
  'queueMode',
  'themeMode',
  'subQueuePickerEnabled',
  'allowGuestOrders',
  'receiptFooter',
]);

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

export function validateStorePatch(raw: unknown): ValidationResult<StoreUpdateInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }

  for (const key of keys) {
    if (!ALLOWED_STORE_PATCH_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not editable.` };
    }
  }

  const value: StoreUpdateInput = {};

  if ('displayName' in record) {
    if (typeof record.displayName !== 'string') {
      return { ok: false, error: 'displayName must be a string.' };
    }
    const stripped = record.displayName
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (stripped.length === 0 || stripped.length > INPUT_LIMITS.storeName) {
      return {
        ok: false,
        error: `displayName must be between 1 and ${INPUT_LIMITS.storeName} characters.`,
      };
    }
    value.displayName = stripped;
  }

  if ('specialty' in record) {
    if (!isOneOf<StoreSpecialty>(STORE_SPECIALTIES, record.specialty)) {
      return { ok: false, error: 'Unsupported store specialty.' };
    }
    value.specialty = record.specialty;
  }

  if ('locale' in record) {
    if (!isOneOf<LocaleCode>(SUPPORTED_LOCALES, record.locale)) {
      return { ok: false, error: 'Unsupported locale.' };
    }
    value.locale = record.locale;
  }

  if ('currency' in record) {
    if (!isOneOf<CurrencyCode>(SUPPORTED_CURRENCIES, record.currency)) {
      return { ok: false, error: 'Unsupported currency.' };
    }
    value.currency = record.currency;
  }

  if ('queueMode' in record) {
    if (!isOneOf<QueueMode>(QUEUE_MODES, record.queueMode)) {
      return { ok: false, error: 'Unsupported queueMode.' };
    }
    value.queueMode = record.queueMode;
  }

  if ('themeMode' in record) {
    if (!isOneOf<ThemeMode>(THEME_MODES, record.themeMode)) {
      return { ok: false, error: 'Unsupported themeMode.' };
    }
    value.themeMode = record.themeMode;
  }

  if ('subQueuePickerEnabled' in record) {
    if (typeof record.subQueuePickerEnabled !== 'boolean') {
      return { ok: false, error: 'subQueuePickerEnabled must be a boolean.' };
    }
    value.subQueuePickerEnabled = record.subQueuePickerEnabled;
  }

  if ('allowGuestOrders' in record) {
    if (typeof record.allowGuestOrders !== 'boolean') {
      return { ok: false, error: 'allowGuestOrders must be a boolean.' };
    }
    value.allowGuestOrders = record.allowGuestOrders;
  }

  if ('receiptFooter' in record) {
    if (typeof record.receiptFooter !== 'string') {
      return { ok: false, error: 'receiptFooter must be a string.' };
    }
    const stripped = record.receiptFooter
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (stripped.length > INPUT_LIMITS.receiptFooter) {
      return {
        ok: false,
        error: `receiptFooter must be at most ${INPUT_LIMITS.receiptFooter} characters.`,
      };
    }
    value.receiptFooter = stripped;
  }

  return { ok: true, value };
}
