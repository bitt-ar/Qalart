import {
  QUEUE_CODE_LENGTH,
  QUEUE_MODES,
  QUEUE_STATUSES,
  STORE_SPECIALTIES,
  SUB_QUEUE_AVAILABILITIES,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LOCALES,
  THEME_MODES,
  type CreateQueueInput,
  type CreateSubQueueInput,
  type CurrencyCode,
  type GuestAlertPrefsInput,
  type GuestJoinInput,
  type LocaleCode,
  type OperatorDeviceRegistrationInput,
  type ParsedJoinPayload,
  type QueueMode,
  type QueueStatus,
  type StoreSpecialty,
  type StoreUpdateInput,
  type SubQueueAvailability,
  type SwitchSubQueueInput,
  type ThemeMode,
  type UpdateQueueInput,
  type UpdateSubQueueInput,
} from './domain.js';

export const INPUT_LIMITS = {
  guestName: 60,
  itemName: 80,
  note: 200,
  storeName: 80,
  queueName: 80,
  callerIdentity: 48,
  phone: 40,
  address: 160,
  openingHours: 80,
  receiptFooter: 200,
  teamName: 60,
  teamDescription: 120,
  guestDeviceId: 128,
  inviteToken: 128,
  banReason: 200,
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
  'phone',
  'address',
  'openingHours',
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

  if ('phone' in record) {
    if (typeof record.phone !== 'string') {
      return { ok: false, error: 'phone must be a string.' };
    }
    const stripped = cleanSingleLine(record.phone);
    if (stripped.length > INPUT_LIMITS.phone) {
      return { ok: false, error: `phone must be at most ${INPUT_LIMITS.phone} characters.` };
    }
    value.phone = stripped;
  }

  if ('address' in record) {
    if (typeof record.address !== 'string') {
      return { ok: false, error: 'address must be a string.' };
    }
    const stripped = cleanSingleLine(record.address);
    if (stripped.length > INPUT_LIMITS.address) {
      return { ok: false, error: `address must be at most ${INPUT_LIMITS.address} characters.` };
    }
    value.address = stripped;
  }

  if ('openingHours' in record) {
    if (typeof record.openingHours !== 'string') {
      return { ok: false, error: 'openingHours must be a string.' };
    }
    const stripped = cleanSingleLine(record.openingHours);
    if (stripped.length > INPUT_LIMITS.openingHours) {
      return {
        ok: false,
        error: `openingHours must be at most ${INPUT_LIMITS.openingHours} characters.`,
      };
    }
    value.openingHours = stripped;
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

const QUEUE_CODE_RE = new RegExp(`^[A-Z0-9]{${QUEUE_CODE_LENGTH}}$`);
const ALLOWED_QUEUE_CREATE_KEYS = new Set<string>(['name', 'capacity']);
const ALLOWED_QUEUE_UPDATE_KEYS = new Set<string>(['name', 'status', 'capacity']);
const ALLOWED_GUEST_JOIN_KEYS = new Set<string>([
  'code',
  'guestDeviceId',
  'guestName',
  'inviteToken',
  'locale',
  'subQueueId',
]);
const ALLOWED_SUB_QUEUE_CREATE_KEYS = new Set<string>([
  'name',
  'capacity',
  'manualRelease',
  'availability',
]);
const ALLOWED_SUB_QUEUE_UPDATE_KEYS = new Set<string>([
  'name',
  'capacity',
  'manualRelease',
  'availability',
]);
const ALLOWED_SWITCH_SUB_QUEUE_KEYS = new Set<string>([
  'targetSubQueueId',
  'targetSubQueueCode',
]);
const ENTITY_ID_RE = /^[A-Za-z0-9_-]{3,80}$/;
const DEVICE_ID_RE = /^[A-Za-z0-9._:-]+$/;
const MAX_QUEUE_CAPACITY = 100_000;

const MAX_JOIN_PAYLOAD_BYTES = 256;
const STRICT_JOIN_URI_RE =
  /^qalart:\/\/join\?code=([A-Z0-9]{6,16})(?:&t=([A-Za-z0-9_-]{8,64}))?$/;
const utf8Encoder = new TextEncoder();

/**
 * TypeScript mirror of Kotlin `JoinPayloadParser.parseJoinPayload()`.
 * Enforces raw UTF-8 length <= 256 bytes, zero URL pre-decoding (rejects `%`),
 * rejects control characters / whitespace, and never accepts bare codes.
 */
export function parseJoinPayload(raw: string | null | undefined): ParsedJoinPayload | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  if (utf8Encoder.encode(raw).byteLength > MAX_JOIN_PAYLOAD_BYTES) return null;

  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x25 /* '%' */) return null;
  }

  const match = STRICT_JOIN_URI_RE.exec(raw);
  if (!match || !match[1]) return null;

  return {
    code: match[1],
    ...(match[2] ? { inviteToken: match[2] } : {}),
    rawPayload: raw,
  };
}

/** Trim, uppercase, and validate a 6-character alphanumeric Main Queue join code. */
export function normalizeQueueCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toUpperCase();
  return QUEUE_CODE_RE.test(normalized) ? normalized : null;
}

/** Format a numeric ticket sequence as `#001` (or wider for sequences >= 1000). */
export function formatTicketCode(seq: number): string {
  const safe = Number.isInteger(seq) && seq > 0 ? seq : 0;
  return `#${String(safe).padStart(3, '0')}`;
}

function cleanSingleLine(value: string): string {
  return value
    .replace(CONTROL_CHARS_RE, '')
    .replace(LINE_BREAK_TAB_RE, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}

export function validateCreateQueueInput(raw: unknown): ValidationResult<CreateQueueInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_QUEUE_CREATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (typeof record.name !== 'string') {
    return { ok: false, error: 'name must be a string.' };
  }
  const name = cleanSingleLine(record.name);
  if (name.length === 0 || name.length > INPUT_LIMITS.queueName) {
    return {
      ok: false,
      error: `name must be between 1 and ${INPUT_LIMITS.queueName} characters.`,
    };
  }

  let capacity: number | null = null;
  if ('capacity' in record && record.capacity !== undefined && record.capacity !== null) {
    if (
      typeof record.capacity !== 'number' ||
      !Number.isInteger(record.capacity) ||
      record.capacity < 1 ||
      record.capacity > MAX_QUEUE_CAPACITY
    ) {
      return {
        ok: false,
        error: `capacity must be a positive integer up to ${MAX_QUEUE_CAPACITY}, or null.`,
      };
    }
    capacity = record.capacity;
  }

  return { ok: true, value: { name, capacity } };
}

export function validateQueueUpdateInput(raw: unknown): ValidationResult<UpdateQueueInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }
  for (const key of keys) {
    if (!ALLOWED_QUEUE_UPDATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not editable.` };
    }
  }

  const value: UpdateQueueInput = {};
  if ('name' in record) {
    if (typeof record.name !== 'string') {
      return { ok: false, error: 'name must be a string.' };
    }
    const name = cleanSingleLine(record.name);
    if (name.length === 0 || name.length > INPUT_LIMITS.queueName) {
      return {
        ok: false,
        error: `name must be between 1 and ${INPUT_LIMITS.queueName} characters.`,
      };
    }
    value.name = name;
  }

  if ('status' in record) {
    if (!isOneOf<QueueStatus>(QUEUE_STATUSES, record.status)) {
      return { ok: false, error: 'Unsupported queue status.' };
    }
    value.status = record.status;
  }

  if ('capacity' in record) {
    if (record.capacity === null) {
      value.capacity = null;
    } else if (
      typeof record.capacity === 'number' &&
      Number.isInteger(record.capacity) &&
      record.capacity >= 1 &&
      record.capacity <= MAX_QUEUE_CAPACITY
    ) {
      value.capacity = record.capacity;
    } else {
      return {
        ok: false,
        error: `capacity must be a positive integer up to ${MAX_QUEUE_CAPACITY}, or null.`,
      };
    }
  }

  return { ok: true, value };
}

export function validateGuestJoinInput(raw: unknown): ValidationResult<GuestJoinInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_GUEST_JOIN_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }

  const code = normalizeQueueCode(record.code);
  if (!code) {
    return { ok: false, error: `code must be ${QUEUE_CODE_LENGTH} alphanumeric characters.` };
  }

  if (typeof record.guestDeviceId !== 'string') {
    return { ok: false, error: 'guestDeviceId is required.' };
  }
  const guestDeviceId = record.guestDeviceId.trim();
  if (
    guestDeviceId.length < 4 ||
    guestDeviceId.length > INPUT_LIMITS.guestDeviceId ||
    !DEVICE_ID_RE.test(guestDeviceId)
  ) {
    return { ok: false, error: 'guestDeviceId is invalid.' };
  }

  const value: GuestJoinInput = { code, guestDeviceId };

  if ('guestName' in record && record.guestName !== undefined && record.guestName !== null) {
    if (typeof record.guestName !== 'string') {
      return { ok: false, error: 'guestName must be a string.' };
    }
    const cleaned = sanitizeText(record.guestName, INPUT_LIMITS.guestName);
    if (cleaned.length > 0) value.guestName = cleaned;
  }

  if (record.inviteToken !== undefined) {
    if (typeof record.inviteToken !== 'string') {
      return { ok: false, error: 'inviteToken must be a string.' };
    }
    const token = record.inviteToken.trim();
    if (token.length === 0) {
      return { ok: false, error: 'inviteToken must not be empty.' };
    }
    if (token.length > INPUT_LIMITS.inviteToken) {
      return { ok: false, error: 'inviteToken is too long.' };
    }
    value.inviteToken = token;
  }

  if ('locale' in record && record.locale !== undefined && record.locale !== null) {
    if (!isOneOf<LocaleCode>(SUPPORTED_LOCALES, record.locale)) {
      return { ok: false, error: 'Unsupported locale.' };
    }
    value.locale = record.locale;
  }

  if ('subQueueId' in record && record.subQueueId !== undefined && record.subQueueId !== null) {
    if (typeof record.subQueueId !== 'string') {
      return { ok: false, error: 'subQueueId must be a string.' };
    }
    const subQueueId = record.subQueueId.trim();
    if (!ENTITY_ID_RE.test(subQueueId)) {
      return { ok: false, error: 'subQueueId is invalid.' };
    }
    value.subQueueId = subQueueId;
  }

  return { ok: true, value };
}

export function validateCreateSubQueueInput(
  raw: unknown,
): ValidationResult<CreateSubQueueInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_SUB_QUEUE_CREATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (typeof record.name !== 'string') {
    return { ok: false, error: 'name must be a string.' };
  }
  const name = cleanSingleLine(record.name);
  if (name.length === 0 || name.length > INPUT_LIMITS.queueName) {
    return {
      ok: false,
      error: `name must be between 1 and ${INPUT_LIMITS.queueName} characters.`,
    };
  }

  const value: CreateSubQueueInput = {
    name,
    capacity: null,
    manualRelease: false,
    availability: 'open',
  };

  if ('capacity' in record && record.capacity !== undefined && record.capacity !== null) {
    if (
      typeof record.capacity !== 'number' ||
      !Number.isInteger(record.capacity) ||
      record.capacity < 1 ||
      record.capacity > MAX_QUEUE_CAPACITY
    ) {
      return {
        ok: false,
        error: `capacity must be a positive integer up to ${MAX_QUEUE_CAPACITY}, or null.`,
      };
    }
    value.capacity = record.capacity;
  }

  if ('manualRelease' in record && record.manualRelease !== undefined) {
    if (typeof record.manualRelease !== 'boolean') {
      return { ok: false, error: 'manualRelease must be a boolean.' };
    }
    value.manualRelease = record.manualRelease;
  }

  if ('availability' in record && record.availability !== undefined) {
    if (!isOneOf<SubQueueAvailability>(SUB_QUEUE_AVAILABILITIES, record.availability)) {
      return { ok: false, error: 'Unsupported sub-queue availability.' };
    }
    value.availability = record.availability;
  }

  return { ok: true, value };
}

export function validateUpdateSubQueueInput(
  raw: unknown,
): ValidationResult<UpdateSubQueueInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }
  for (const key of keys) {
    if (!ALLOWED_SUB_QUEUE_UPDATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not editable.` };
    }
  }

  const value: UpdateSubQueueInput = {};
  if ('name' in record) {
    if (typeof record.name !== 'string') {
      return { ok: false, error: 'name must be a string.' };
    }
    const name = cleanSingleLine(record.name);
    if (name.length === 0 || name.length > INPUT_LIMITS.queueName) {
      return {
        ok: false,
        error: `name must be between 1 and ${INPUT_LIMITS.queueName} characters.`,
      };
    }
    value.name = name;
  }

  if ('capacity' in record) {
    if (record.capacity === null) {
      value.capacity = null;
    } else if (
      typeof record.capacity === 'number' &&
      Number.isInteger(record.capacity) &&
      record.capacity >= 1 &&
      record.capacity <= MAX_QUEUE_CAPACITY
    ) {
      value.capacity = record.capacity;
    } else {
      return {
        ok: false,
        error: `capacity must be a positive integer up to ${MAX_QUEUE_CAPACITY}, or null.`,
      };
    }
  }

  if ('manualRelease' in record) {
    if (typeof record.manualRelease !== 'boolean') {
      return { ok: false, error: 'manualRelease must be a boolean.' };
    }
    value.manualRelease = record.manualRelease;
  }

  if ('availability' in record) {
    if (!isOneOf<SubQueueAvailability>(SUB_QUEUE_AVAILABILITIES, record.availability)) {
      return { ok: false, error: 'Unsupported sub-queue availability.' };
    }
    value.availability = record.availability;
  }

  return { ok: true, value };
}

export function validateSwitchSubQueueInput(
  raw: unknown,
): ValidationResult<SwitchSubQueueInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_SWITCH_SUB_QUEUE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }

  const value: SwitchSubQueueInput = {};
  if (
    'targetSubQueueId' in record &&
    record.targetSubQueueId !== undefined &&
    record.targetSubQueueId !== null
  ) {
    if (typeof record.targetSubQueueId !== 'string') {
      return { ok: false, error: 'targetSubQueueId must be a string.' };
    }
    const id = record.targetSubQueueId.trim();
    if (!ENTITY_ID_RE.test(id)) {
      return { ok: false, error: 'targetSubQueueId is invalid.' };
    }
    value.targetSubQueueId = id;
  }

  if (
    'targetSubQueueCode' in record &&
    record.targetSubQueueCode !== undefined &&
    record.targetSubQueueCode !== null
  ) {
    const code = normalizeQueueCode(record.targetSubQueueCode);
    if (!code) {
      return {
        ok: false,
        error: `targetSubQueueCode must be ${QUEUE_CODE_LENGTH} alphanumeric characters.`,
      };
    }
    value.targetSubQueueCode = code;
  }

  if (!value.targetSubQueueId && !value.targetSubQueueCode) {
    return { ok: false, error: 'targetSubQueueId or targetSubQueueCode is required.' };
  }

  return { ok: true, value };
}

const MAX_FCM_TOKEN_LENGTH = 4096;
const ALLOWED_ALERT_PREFS_KEYS = new Set<string>([
  'fcmToken',
  'fcm_token',
  'locale',
  'alarmMode',
  'alarm_mode',
]);
const ALLOWED_OPERATOR_DEVICE_KEYS = new Set<string>([
  'deviceId',
  'device_id',
  'callerIdentity',
  'caller_identity',
  'fcmToken',
  'fcm_token',
  'locale',
  'alarmMode',
  'alarm_mode',
]);

/** Validate an FCM registration token (printable ASCII without control chars or whitespace). */
export function validateFcmToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 16 || trimmed.length > MAX_FCM_TOKEN_LENGTH) return null;
  if (/[\u0000-\u0020\u007F]/.test(trimmed)) return null;
  return trimmed;
}

function parseAlarmModeFlag(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (raw === 1 || raw === '1' || raw === 'true') return true;
  if (raw === 0 || raw === '0' || raw === 'false') return false;
  return null;
}

export function validateAlertPrefsInput(raw: unknown): ValidationResult<GuestAlertPrefsInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one alert preference field must be provided.' };
  }
  for (const key of keys) {
    if (!ALLOWED_ALERT_PREFS_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }

  const value: GuestAlertPrefsInput = {};
  const hasFcm = 'fcmToken' in record || 'fcm_token' in record;
  if (hasFcm) {
    const rawToken = 'fcmToken' in record ? record.fcmToken : record.fcm_token;
    if (rawToken === null || rawToken === '') {
      value.fcmToken = null;
    } else {
      const cleaned = validateFcmToken(rawToken);
      if (!cleaned) {
        return { ok: false, error: 'fcmToken is invalid.' };
      }
      value.fcmToken = cleaned;
    }
  }

  if ('locale' in record && record.locale !== undefined) {
    if (!isOneOf<LocaleCode>(SUPPORTED_LOCALES, record.locale)) {
      return { ok: false, error: 'Unsupported locale.' };
    }
    value.locale = record.locale;
  }

  const hasAlarm = 'alarmMode' in record || 'alarm_mode' in record;
  if (hasAlarm) {
    const rawAlarm = 'alarmMode' in record ? record.alarmMode : record.alarm_mode;
    const parsedAlarm = parseAlarmModeFlag(rawAlarm);
    if (parsedAlarm === null) {
      return { ok: false, error: 'alarmMode must be a boolean or 0/1.' };
    }
    value.alarmMode = parsedAlarm;
  }

  return { ok: true, value };
}

export function validateOperatorDeviceInput(
  raw: unknown,
): ValidationResult<OperatorDeviceRegistrationInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_OPERATOR_DEVICE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }

  const rawDeviceId = 'deviceId' in record ? record.deviceId : record.device_id;
  if (typeof rawDeviceId !== 'string') {
    return { ok: false, error: 'deviceId is required.' };
  }
  const deviceId = rawDeviceId.trim();
  if (
    deviceId.length < 4 ||
    deviceId.length > INPUT_LIMITS.guestDeviceId ||
    !DEVICE_ID_RE.test(deviceId)
  ) {
    return { ok: false, error: 'deviceId is invalid.' };
  }

  const value: OperatorDeviceRegistrationInput = { deviceId };

  const hasCaller = 'callerIdentity' in record || 'caller_identity' in record;
  if (hasCaller) {
    const rawCaller = 'callerIdentity' in record ? record.callerIdentity : record.caller_identity;
    if (typeof rawCaller !== 'string') {
      return { ok: false, error: 'callerIdentity must be a string.' };
    }
    const cleaned = sanitizeText(rawCaller, INPUT_LIMITS.callerIdentity);
    if (cleaned.length === 0) {
      return { ok: false, error: 'callerIdentity must not be empty.' };
    }
    value.callerIdentity = cleaned;
  }

  const hasFcm = 'fcmToken' in record || 'fcm_token' in record;
  if (hasFcm) {
    const rawToken = 'fcmToken' in record ? record.fcmToken : record.fcm_token;
    if (rawToken === null || rawToken === '') {
      value.fcmToken = null;
    } else {
      const cleaned = validateFcmToken(rawToken);
      if (!cleaned) {
        return { ok: false, error: 'fcmToken is invalid.' };
      }
      value.fcmToken = cleaned;
    }
  }

  if ('locale' in record && record.locale !== undefined) {
    if (!isOneOf<LocaleCode>(SUPPORTED_LOCALES, record.locale)) {
      return { ok: false, error: 'Unsupported locale.' };
    }
    value.locale = record.locale;
  }

  const hasAlarm = 'alarmMode' in record || 'alarm_mode' in record;
  if (hasAlarm) {
    const rawAlarm = 'alarmMode' in record ? record.alarmMode : record.alarm_mode;
    const parsedAlarm = parseAlarmModeFlag(rawAlarm);
    if (parsedAlarm === null) {
      return { ok: false, error: 'alarmMode must be a boolean or 0/1.' };
    }
    value.alarmMode = parsedAlarm;
  }

  return { ok: true, value };
}
