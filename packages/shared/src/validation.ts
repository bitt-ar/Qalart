import {
  ARCHIVE_LIMITS,
  BURDEN_KINDS,
  BURDEN_LIMITS,
  CATALOG_LIMITS,
  IMAGE_PATH_RE,
  ORDER_LIMITS,
  QUEUE_CODE_LENGTH,
  QUEUE_MODES,
  QUEUE_STATUSES,
  STANDARD_BURDEN_CATEGORIES,
  STORE_SPECIALTIES,
  SUB_QUEUE_AVAILABILITIES,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LOCALES,
  TEAM_LIMITS,
  TEAM_PERMISSIONS,
  isWalkInDeviceId,
  THEME_MODES,
  type BurdenKind,
  type CatalogBulkActionInput,
  type CatalogCsvRow,
  type CatalogDuplicatePolicy,
  type CatalogImportInput,
  type CatalogItemVariant,
  type CreateBurdenInput,
  type CreateBurdenPresetInput,
  type CreateCatalogCategoryInput,
  type CreateCatalogItemInput,
  type CreateQueueInput,
  type CreateSubQueueInput,
  type CreateTeamInput,
  type CreateTeamInvitationInput,
  type CurrencyCode,
  type GuestAlertPrefsInput,
  type GuestJoinInput,
  type LocaleCode,
  type OperatorDeviceRegistrationInput,
  type OrderItemInput,
  type ParsedJoinPayload,
  type QueueMode,
  type QueueStatus,
  type StoreSpecialty,
  type StoreUpdateInput,
  type SubQueueAvailability,
  type SwitchSubQueueInput,
  type TeamMemberPermissions,
  type ThemeMode,
  type UpdateCatalogCategoryInput,
  type UpdateCatalogItemInput,
  type UpdateQueueInput,
  type UpdateSubQueueInput,
  type UpdateTeamInput,
  type UpdateTeamMemberByOwnerInput,
  type UpdateTeamMemberInput,
  type WalkInTicketInput,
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
  'allowJoinWithoutOrdering',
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

  if ('allowJoinWithoutOrdering' in record) {
    if (typeof record.allowJoinWithoutOrdering !== 'boolean') {
      return { ok: false, error: 'allowJoinWithoutOrdering must be a boolean.' };
    }
    value.allowJoinWithoutOrdering = record.allowJoinWithoutOrdering;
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
const ALLOWED_QUEUE_CREATE_KEYS = new Set<string>(['name', 'capacity', 'teamId']);
const ALLOWED_QUEUE_UPDATE_KEYS = new Set<string>(['name', 'status', 'capacity']);
const ALLOWED_GUEST_JOIN_KEYS = new Set<string>([
  'code',
  'guestDeviceId',
  'guestName',
  'inviteToken',
  'locale',
  'subQueueId',
  'orderItems',
  'client',
]);
const ALLOWED_WALK_IN_KEYS = new Set<string>([
  'clientRequestId',
  'guestName',
  'subQueueId',
  'orderItems',
  'locale',
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
export const VARIANT_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
export const DEVICE_ID_RE = /^[A-Za-z0-9._:-]{4,128}$/;
const MAX_QUEUE_CAPACITY = 100_000;

const MAX_JOIN_PAYLOAD_BYTES = 256;
const STRICT_JOIN_URI_RE =
  /^(?:qalart:\/\/join\?code=([A-Z0-9]{6,16})(?:&t=([A-Za-z0-9_-]{8,64}))?|https:\/\/qalart\.quantomatter\.uk\/j\/([A-Z0-9]{6,16}))$/;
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
  const code = match?.[1] ?? match?.[3];
  if (!match || !code) return null;

  return {
    code,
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

  let teamId: string | null | undefined;
  if ('teamId' in record && record.teamId !== undefined) {
    if (record.teamId === null) {
      teamId = null;
    } else if (typeof record.teamId === 'string') {
      const cleaned = record.teamId.trim();
      if (!ENTITY_ID_RE.test(cleaned)) {
        return { ok: false, error: 'teamId is invalid.' };
      }
      teamId = cleaned;
    } else {
      return { ok: false, error: 'teamId must be a string or null.' };
    }
  }

  const value: CreateQueueInput = { name, capacity };
  if (teamId !== undefined) value.teamId = teamId;
  return { ok: true, value };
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
    !DEVICE_ID_RE.test(guestDeviceId) ||
    isWalkInDeviceId(guestDeviceId)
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

  if ('orderItems' in record && record.orderItems !== undefined && record.orderItems !== null) {
    const orderValidation = validateOrderItemsInput(record.orderItems, { allowEmpty: true });
    if (!orderValidation.ok) {
      return orderValidation;
    }
    value.orderItems = orderValidation.value;
  }

  if ('client' in record && record.client !== undefined) {
    if (record.client !== 'web') {
      return { ok: false, error: 'client must be "web".' };
    }
    value.client = 'web';
  }

  return { ok: true, value };
}

export function validateWalkInTicketInput(raw: unknown): ValidationResult<WalkInTicketInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_WALK_IN_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (typeof record.clientRequestId !== 'string' || !UUID_RE.test(record.clientRequestId.trim())) {
    return { ok: false, error: 'clientRequestId must be a UUID.' };
  }
  const value: WalkInTicketInput = { clientRequestId: record.clientRequestId.trim() };

  if ('guestName' in record && record.guestName !== undefined && record.guestName !== null) {
    if (typeof record.guestName !== 'string') {
      return { ok: false, error: 'guestName must be a string.' };
    }
    const cleaned = sanitizeText(record.guestName, INPUT_LIMITS.guestName);
    if (cleaned.length > 0) value.guestName = cleaned;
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
  if ('orderItems' in record && record.orderItems !== undefined && record.orderItems !== null) {
    const orderValidation = validateOrderItemsInput(record.orderItems, { allowEmpty: true });
    if (!orderValidation.ok) {
      return orderValidation;
    }
    value.orderItems = orderValidation.value;
  }
  return { ok: true, value };
}

/**
 * Validate client-supplied Order line items strictly (ignores any client prices, names, or totals).
 * Duplicates with the same (itemId, variantId) are merged and checked against per-line qty limits.
 */
export function validateOrderItemsInput(
  raw: unknown,
  options: { allowEmpty?: boolean } = {},
): ValidationResult<OrderItemInput[]> {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'orderItems must be an array.' };
  }
  if (raw.length === 0) {
    if (options.allowEmpty) return { ok: true, value: [] };
    return { ok: false, error: 'orderItems must contain at least one item.' };
  }
  if (raw.length > ORDER_LIMITS.maxOrderLines) {
    return {
      ok: false,
      error: `orderItems must contain at most ${ORDER_LIMITS.maxOrderLines} lines.`,
    };
  }

  const merged = new Map<string, OrderItemInput>();
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: `orderItems[${i}] must be an object.` };
    }
    const rec = entry as Record<string, unknown>;
    // Strictly pick only { itemId, variantId, qty }; silently ignore any client-supplied price/total/name fields
    // so the server always recomputes authoritative pricing from D1.
    if (typeof rec.itemId !== 'string') {
      return { ok: false, error: `orderItems[${i}].itemId must be a string.` };
    }
    const itemId = rec.itemId.trim();
    if (!ENTITY_ID_RE.test(itemId)) {
      return { ok: false, error: `orderItems[${i}].itemId is invalid.` };
    }

    let variantId: string | null = null;
    if (rec.variantId !== undefined && rec.variantId !== null) {
      if (typeof rec.variantId !== 'string') {
        return { ok: false, error: `orderItems[${i}].variantId must be a string or null.` };
      }
      const trimmedVar = rec.variantId.trim();
      if (trimmedVar.length > 0) {
        if (!VARIANT_ID_RE.test(trimmedVar)) {
          return { ok: false, error: `orderItems[${i}].variantId is invalid.` };
        }
        variantId = trimmedVar;
      }
    }

    if (
      typeof rec.qty !== 'number' ||
      !Number.isInteger(rec.qty) ||
      rec.qty < 1 ||
      rec.qty > ORDER_LIMITS.maxLineQty
    ) {
      return {
        ok: false,
        error: `orderItems[${i}].qty must be an integer between 1 and ${ORDER_LIMITS.maxLineQty}.`,
      };
    }

    const key = `${itemId}::${variantId ?? ''}`;
    const existing = merged.get(key);
    if (existing) {
      const nextQty = existing.qty + rec.qty;
      if (nextQty > ORDER_LIMITS.maxLineQty) {
        return {
          ok: false,
          error: `Total quantity for item "${itemId}" exceeds ${ORDER_LIMITS.maxLineQty}.`,
        };
      }
      existing.qty = nextQty;
    } else {
      merged.set(key, { itemId, variantId, qty: rec.qty });
    }
  }

  return { ok: true, value: Array.from(merged.values()) };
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

// ============================================================
// Catalog v2 validation helpers (Ticket #22)
// ============================================================

const SAFE_ART_KEY_RE = /^[a-z0-9_]{1,40}$/;

function roundCatalogMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isValidImagePath(value: unknown): value is string {
  return typeof value === 'string' && IMAGE_PATH_RE.test(value) && !value.includes('..');
}

function validateVariantsArray(
  raw: unknown,
): ValidationResult<CatalogItemVariant[]> {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'variants must be an array.' };
  }
  if (raw.length > CATALOG_LIMITS.maxVariants) {
    return { ok: false, error: `At most ${CATALOG_LIMITS.maxVariants} variants are allowed.` };
  }
  const out: CatalogItemVariant[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: 'Each variant must be an object.' };
    }
    const obj = entry as Record<string, unknown>;
    if (typeof obj.label !== 'string') {
      return { ok: false, error: 'Variant label must be a string.' };
    }
    const label = sanitizeText(obj.label, CATALOG_LIMITS.maxVariantLabel);
    if (!label) {
      return { ok: false, error: 'Variant label is required.' };
    }
    if (
      typeof obj.price !== 'number' ||
      !Number.isFinite(obj.price) ||
      obj.price < 0 ||
      obj.price > CATALOG_LIMITS.maxPrice
    ) {
      return {
        ok: false,
        error: `Variant "${label}" price must be between 0 and ${CATALOG_LIMITS.maxPrice}.`,
      };
    }
    const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
    const id = VARIANT_ID_RE.test(rawId) ? rawId : `var_${i + 1}`;
    out.push({ id, label, price: roundCatalogMoney(obj.price) });
  }
  return { ok: true, value: out };
}

export function validateCreateCategoryInput(
  raw: unknown,
): ValidationResult<CreateCatalogCategoryInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.name !== 'string') {
    return { ok: false, error: 'name must be a string.' };
  }
  const name = sanitizeText(obj.name, CATALOG_LIMITS.maxCategoryName);
  if (!name) {
    return { ok: false, error: 'Category name is required.' };
  }
  let sortOrder: number | undefined;
  if (obj.sortOrder !== undefined) {
    if (typeof obj.sortOrder !== 'number' || !Number.isInteger(obj.sortOrder) || obj.sortOrder < 0) {
      return { ok: false, error: 'sortOrder must be a non-negative integer.' };
    }
    sortOrder = obj.sortOrder;
  }
  return { ok: true, value: sortOrder === undefined ? { name } : { name, sortOrder } };
}

export function validateUpdateCategoryInput(
  raw: unknown,
): ValidationResult<UpdateCatalogCategoryInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const patch: UpdateCatalogCategoryInput = {};
  if ('name' in obj) {
    if (typeof obj.name !== 'string') {
      return { ok: false, error: 'name must be a string.' };
    }
    const name = sanitizeText(obj.name, CATALOG_LIMITS.maxCategoryName);
    if (!name) {
      return { ok: false, error: 'Category name is required.' };
    }
    patch.name = name;
  }
  if ('sortOrder' in obj) {
    if (typeof obj.sortOrder !== 'number' || !Number.isInteger(obj.sortOrder) || obj.sortOrder < 0) {
      return { ok: false, error: 'sortOrder must be a non-negative integer.' };
    }
    patch.sortOrder = obj.sortOrder;
  }
  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }
  return { ok: true, value: patch };
}

export function validateCreateCatalogItemInput(
  raw: unknown,
): ValidationResult<CreateCatalogItemInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.categoryId !== 'string' || obj.categoryId.trim().length === 0) {
    return { ok: false, error: 'categoryId is required.' };
  }
  if (typeof obj.name !== 'string') {
    return { ok: false, error: 'name must be a string.' };
  }
  const rawName = obj.name
    .replace(CONTROL_CHARS_RE, '')
    .replace(LINE_BREAK_TAB_RE, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
  if (rawName.length === 0 || rawName.length > CATALOG_LIMITS.maxItemName) {
    return {
      ok: false,
      error: `name must be between 1 and ${CATALOG_LIMITS.maxItemName} characters.`,
    };
  }

  let description = '';
  if (obj.description !== undefined && obj.description !== null) {
    if (typeof obj.description !== 'string') {
      return { ok: false, error: 'description must be a string.' };
    }
    const rawDesc = obj.description
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (rawDesc.length > CATALOG_LIMITS.maxDescription) {
      return {
        ok: false,
        error: `description must be at most ${CATALOG_LIMITS.maxDescription} characters.`,
      };
    }
    description = rawDesc;
  }

  if (
    typeof obj.price !== 'number' ||
    !Number.isFinite(obj.price) ||
    obj.price < 0 ||
    obj.price > CATALOG_LIMITS.maxPrice
  ) {
    return { ok: false, error: `price must be between 0 and ${CATALOG_LIMITS.maxPrice}.` };
  }

  let costPrice: number | null = null;
  if (obj.costPrice !== undefined && obj.costPrice !== null) {
    if (
      typeof obj.costPrice !== 'number' ||
      !Number.isFinite(obj.costPrice) ||
      obj.costPrice < 0 ||
      obj.costPrice > CATALOG_LIMITS.maxPrice
    ) {
      return {
        ok: false,
        error: `costPrice must be between 0 and ${CATALOG_LIMITS.maxPrice}, or null.`,
      };
    }
    costPrice = roundCatalogMoney(obj.costPrice);
  }

  const trackStock = obj.trackStock === undefined ? false : obj.trackStock;
  if (typeof trackStock !== 'boolean') {
    return { ok: false, error: 'trackStock must be a boolean.' };
  }

  let stock: number | null = null;
  if (trackStock) {
    if (obj.stock === undefined || obj.stock === null) {
      stock = 0;
    } else if (
      typeof obj.stock === 'number' &&
      Number.isInteger(obj.stock) &&
      obj.stock >= 0 &&
      obj.stock <= CATALOG_LIMITS.maxStock
    ) {
      stock = obj.stock;
    } else {
      return { ok: false, error: 'stock must be a non-negative integer.' };
    }
  } else if (obj.stock !== undefined && obj.stock !== null) {
    stock = null;
  }

  let lowStockThreshold: number | null = null;
  if (trackStock && obj.lowStockThreshold !== undefined && obj.lowStockThreshold !== null) {
    if (
      typeof obj.lowStockThreshold !== 'number' ||
      !Number.isInteger(obj.lowStockThreshold) ||
      obj.lowStockThreshold < 0 ||
      obj.lowStockThreshold > CATALOG_LIMITS.maxStock
    ) {
      return { ok: false, error: 'lowStockThreshold must be a non-negative integer or null.' };
    }
    lowStockThreshold = obj.lowStockThreshold;
  }

  const isAvailable = obj.isAvailable === undefined ? true : obj.isAvailable;
  if (typeof isAvailable !== 'boolean') {
    return { ok: false, error: 'isAvailable must be a boolean.' };
  }

  let variants: CatalogItemVariant[] = [];
  if (obj.variants !== undefined) {
    const vRes = validateVariantsArray(obj.variants);
    if (!vRes.ok) return vRes;
    variants = vRes.value;
  }

  let imagePath: string | null = null;
  if (obj.imagePath !== undefined && obj.imagePath !== null && obj.imagePath !== '') {
    if (!isValidImagePath(obj.imagePath)) {
      return {
        ok: false,
        error: 'imagePath must match /v1/images/:operatorId/:imageId.',
      };
    }
    imagePath = obj.imagePath;
  }

  let foodArt: string | null = null;
  if (obj.foodArt !== undefined && obj.foodArt !== null && obj.foodArt !== '') {
    if (typeof obj.foodArt !== 'string' || !SAFE_ART_KEY_RE.test(obj.foodArt)) {
      return { ok: false, error: 'foodArt key is invalid.' };
    }
    foodArt = obj.foodArt;
  }

  let sortOrder = 0;
  if (obj.sortOrder !== undefined) {
    if (typeof obj.sortOrder !== 'number' || !Number.isInteger(obj.sortOrder) || obj.sortOrder < 0) {
      return { ok: false, error: 'sortOrder must be a non-negative integer.' };
    }
    sortOrder = obj.sortOrder;
  }

  return {
    ok: true,
    value: {
      categoryId: obj.categoryId.trim(),
      name: rawName,
      description,
      price: roundCatalogMoney(obj.price),
      costPrice,
      trackStock,
      stock,
      lowStockThreshold,
      isAvailable,
      variants,
      imagePath,
      foodArt,
      sortOrder,
    },
  };
}

export function validateUpdateCatalogItemInput(
  raw: unknown,
): ValidationResult<UpdateCatalogItemInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const patch: UpdateCatalogItemInput = {};

  if ('categoryId' in obj) {
    if (typeof obj.categoryId !== 'string' || obj.categoryId.trim().length === 0) {
      return { ok: false, error: 'categoryId must be a non-empty string.' };
    }
    patch.categoryId = obj.categoryId.trim();
  }
  if ('name' in obj) {
    if (typeof obj.name !== 'string') {
      return { ok: false, error: 'name must be a string.' };
    }
    const rawName = obj.name
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (rawName.length === 0 || rawName.length > CATALOG_LIMITS.maxItemName) {
      return {
        ok: false,
        error: `name must be between 1 and ${CATALOG_LIMITS.maxItemName} characters.`,
      };
    }
    patch.name = rawName;
  }
  if ('description' in obj) {
    if (typeof obj.description !== 'string') {
      return { ok: false, error: 'description must be a string.' };
    }
    const rawDesc = obj.description
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (rawDesc.length > CATALOG_LIMITS.maxDescription) {
      return {
        ok: false,
        error: `description must be at most ${CATALOG_LIMITS.maxDescription} characters.`,
      };
    }
    patch.description = rawDesc;
  }
  if ('price' in obj) {
    if (
      typeof obj.price !== 'number' ||
      !Number.isFinite(obj.price) ||
      obj.price < 0 ||
      obj.price > CATALOG_LIMITS.maxPrice
    ) {
      return { ok: false, error: `price must be between 0 and ${CATALOG_LIMITS.maxPrice}.` };
    }
    patch.price = roundCatalogMoney(obj.price);
  }
  if ('costPrice' in obj) {
    if (obj.costPrice === null) {
      patch.costPrice = null;
    } else if (
      typeof obj.costPrice === 'number' &&
      Number.isFinite(obj.costPrice) &&
      obj.costPrice >= 0 &&
      obj.costPrice <= CATALOG_LIMITS.maxPrice
    ) {
      patch.costPrice = roundCatalogMoney(obj.costPrice);
    } else {
      return {
        ok: false,
        error: `costPrice must be between 0 and ${CATALOG_LIMITS.maxPrice}, or null.`,
      };
    }
  }
  if ('trackStock' in obj) {
    if (typeof obj.trackStock !== 'boolean') {
      return { ok: false, error: 'trackStock must be a boolean.' };
    }
    patch.trackStock = obj.trackStock;
  }
  if ('stock' in obj) {
    if (obj.stock === null) {
      patch.stock = null;
    } else if (
      typeof obj.stock === 'number' &&
      Number.isInteger(obj.stock) &&
      obj.stock >= 0 &&
      obj.stock <= CATALOG_LIMITS.maxStock
    ) {
      patch.stock = obj.stock;
    } else {
      return { ok: false, error: 'stock must be a non-negative integer or null.' };
    }
  }
  if ('stockDelta' in obj) {
    if (
      typeof obj.stockDelta !== 'number' ||
      !Number.isInteger(obj.stockDelta) ||
      Math.abs(obj.stockDelta) > 10_000
    ) {
      return { ok: false, error: 'stockDelta must be a bounded integer.' };
    }
    patch.stockDelta = obj.stockDelta;
  }
  if ('lowStockThreshold' in obj) {
    if (obj.lowStockThreshold === null) {
      patch.lowStockThreshold = null;
    } else if (
      typeof obj.lowStockThreshold === 'number' &&
      Number.isInteger(obj.lowStockThreshold) &&
      obj.lowStockThreshold >= 0 &&
      obj.lowStockThreshold <= CATALOG_LIMITS.maxStock
    ) {
      patch.lowStockThreshold = obj.lowStockThreshold;
    } else {
      return { ok: false, error: 'lowStockThreshold must be a non-negative integer or null.' };
    }
  }
  if ('isAvailable' in obj) {
    if (typeof obj.isAvailable !== 'boolean') {
      return { ok: false, error: 'isAvailable must be a boolean.' };
    }
    patch.isAvailable = obj.isAvailable;
  }
  if ('variants' in obj) {
    const vRes = validateVariantsArray(obj.variants);
    if (!vRes.ok) return vRes;
    patch.variants = vRes.value;
  }
  if ('imagePath' in obj) {
    if (obj.imagePath === null || obj.imagePath === '') {
      patch.imagePath = null;
    } else if (isValidImagePath(obj.imagePath)) {
      patch.imagePath = obj.imagePath;
    } else {
      return { ok: false, error: 'imagePath must match /v1/images/:operatorId/:imageId.' };
    }
  }
  if ('foodArt' in obj) {
    if (obj.foodArt === null || obj.foodArt === '') {
      patch.foodArt = null;
    } else if (typeof obj.foodArt === 'string' && SAFE_ART_KEY_RE.test(obj.foodArt)) {
      patch.foodArt = obj.foodArt;
    } else {
      return { ok: false, error: 'foodArt key is invalid.' };
    }
  }
  if ('sortOrder' in obj) {
    if (typeof obj.sortOrder !== 'number' || !Number.isInteger(obj.sortOrder) || obj.sortOrder < 0) {
      return { ok: false, error: 'sortOrder must be a non-negative integer.' };
    }
    patch.sortOrder = obj.sortOrder;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }
  return { ok: true, value: patch };
}

export function validateBulkCatalogAction(
  raw: unknown,
): ValidationResult<CatalogBulkActionInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.itemIds) || obj.itemIds.length === 0) {
    return { ok: false, error: 'itemIds must be a non-empty array.' };
  }
  if (obj.itemIds.length > CATALOG_LIMITS.maxItems) {
    return { ok: false, error: `itemIds exceeds limit of ${CATALOG_LIMITS.maxItems}.` };
  }
  const seen = new Set<string>();
  const itemIds: string[] = [];
  for (const id of obj.itemIds) {
    if (typeof id !== 'string' || !id.trim()) {
      return { ok: false, error: 'Each itemId must be a non-empty string.' };
    }
    const clean = id.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      itemIds.push(clean);
    }
  }

  if (obj.action === 'move_category') {
    if (typeof obj.categoryId !== 'string' || !obj.categoryId.trim()) {
      return { ok: false, error: 'categoryId is required for move_category.' };
    }
    return { ok: true, value: { action: 'move_category', itemIds, categoryId: obj.categoryId.trim() } };
  }
  if (obj.action === 'set_available') {
    if (typeof obj.isAvailable !== 'boolean') {
      return { ok: false, error: 'isAvailable boolean is required for set_available.' };
    }
    return { ok: true, value: { action: 'set_available', itemIds, isAvailable: obj.isAvailable } };
  }
  if (obj.action === 'delete') {
    return { ok: true, value: { action: 'delete', itemIds } };
  }
  return { ok: false, error: 'Unsupported bulk catalog action.' };
}

export function validateCatalogImportInput(
  raw: unknown,
): ValidationResult<CatalogImportInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const duplicatePolicy: CatalogDuplicatePolicy =
    obj.duplicatePolicy === 'skip' ? 'skip' : obj.duplicatePolicy === undefined || obj.duplicatePolicy === 'update' ? 'update' : ('' as CatalogDuplicatePolicy);
  if (duplicatePolicy !== 'update' && duplicatePolicy !== 'skip') {
    return { ok: false, error: 'duplicatePolicy must be "update" or "skip".' };
  }

  if (!Array.isArray(obj.rows) || obj.rows.length === 0) {
    return { ok: false, error: 'rows must be a non-empty array.' };
  }
  if (obj.rows.length > CATALOG_LIMITS.maxImportRows) {
    return { ok: false, error: `At most ${CATALOG_LIMITS.maxImportRows} rows can be imported at once.` };
  }

  const rows: CatalogCsvRow[] = [];
  for (let i = 0; i < obj.rows.length; i += 1) {
    const entry = obj.rows[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: `Row ${i + 1} must be an object.` };
    }
    const r = entry as Record<string, unknown>;
    if (typeof r.category !== 'string' || typeof r.name !== 'string') {
      return { ok: false, error: `Row ${i + 1} requires string category and name.` };
    }
    const category = sanitizeText(r.category, CATALOG_LIMITS.maxCategoryName);
    const name = sanitizeText(r.name, CATALOG_LIMITS.maxItemName);
    if (!category || !name) {
      return { ok: false, error: `Row ${i + 1} requires non-empty category and name.` };
    }
    if (
      typeof r.price !== 'number' ||
      !Number.isFinite(r.price) ||
      r.price < 0 ||
      r.price > CATALOG_LIMITS.maxPrice
    ) {
      return { ok: false, error: `Row ${i + 1} price must be between 0 and ${CATALOG_LIMITS.maxPrice}.` };
    }
    const trackStock = r.trackStock === true;
    let stock: number | null = null;
    if (trackStock) {
      if (r.stock === undefined || r.stock === null) {
        stock = 0;
      } else if (
        typeof r.stock === 'number' &&
        Number.isInteger(r.stock) &&
        r.stock >= 0 &&
        r.stock <= CATALOG_LIMITS.maxStock
      ) {
        stock = r.stock;
      } else {
        return { ok: false, error: `Row ${i + 1} stock must be a non-negative integer.` };
      }
    }
    let lowStockThreshold: number | null = null;
    if (trackStock && r.lowStockThreshold !== undefined && r.lowStockThreshold !== null) {
      if (
        typeof r.lowStockThreshold === 'number' &&
        Number.isInteger(r.lowStockThreshold) &&
        r.lowStockThreshold >= 0 &&
        r.lowStockThreshold <= CATALOG_LIMITS.maxStock
      ) {
        lowStockThreshold = r.lowStockThreshold;
      } else {
        return { ok: false, error: `Row ${i + 1} lowStockThreshold must be a non-negative integer.` };
      }
    }
    let costPrice: number | null = null;
    if (r.costPrice !== undefined && r.costPrice !== null) {
      if (
        typeof r.costPrice === 'number' &&
        Number.isFinite(r.costPrice) &&
        r.costPrice >= 0 &&
        r.costPrice <= CATALOG_LIMITS.maxPrice
      ) {
        costPrice = roundCatalogMoney(r.costPrice);
      } else {
        return {
          ok: false,
          error: `Row ${i + 1} costPrice must be between 0 and ${CATALOG_LIMITS.maxPrice}, or null.`,
        };
      }
    }
    let variants: CatalogItemVariant[] = [];
    if (r.variants !== undefined) {
      const vRes = validateVariantsArray(r.variants);
      if (!vRes.ok) return { ok: false, error: `Row ${i + 1}: ${vRes.error}` };
      variants = vRes.value;
    }
    const isAvailable = r.isAvailable === undefined ? true : r.isAvailable;
    if (typeof isAvailable !== 'boolean') {
      return { ok: false, error: `Row ${i + 1} isAvailable must be a boolean.` };
    }
    const description =
      typeof r.description === 'string'
        ? sanitizeText(r.description, CATALOG_LIMITS.maxDescription)
        : '';

    rows.push({
      category,
      name,
      price: roundCatalogMoney(r.price),
      trackStock,
      stock,
      lowStockThreshold,
      costPrice,
      variants,
      isAvailable,
      description,
    });
  }

  return { ok: true, value: { rows, duplicatePolicy } };
}

// ---------------------------------------------------------------------------
// Teams, Invitations & Caller Identity Validation (Ticket #24)
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;
const SAFE_LOGO_KEY_RE = /^[a-z0-9_:-]{1,80}$/;

const ALLOWED_TEAM_CREATE_KEYS = new Set<string>(['name', 'description', 'logoKey']);
const ALLOWED_TEAM_UPDATE_KEYS = new Set<string>(['name', 'description', 'logoKey']);
const ALLOWED_TEAM_INVITE_KEYS = new Set<string>(['email']);
const ALLOWED_TEAM_MEMBER_UPDATE_KEYS = new Set<string>(['displayName', 'callerIdentity']);

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned.length < 3 || cleaned.length > TEAM_LIMITS.maxEmail) return null;
  if (/[\u0000-\u0020\u007F]/.test(cleaned)) return null;
  return EMAIL_RE.test(cleaned) ? cleaned : null;
}

export function validateCreateTeamInput(raw: unknown): ValidationResult<CreateTeamInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_TEAM_CREATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (typeof record.name !== 'string') {
    return { ok: false, error: 'name must be a string.' };
  }
  const name = cleanSingleLine(record.name);
  if (name.length === 0 || name.length > TEAM_LIMITS.maxName) {
    return {
      ok: false,
      error: `name must be between 1 and ${TEAM_LIMITS.maxName} characters.`,
    };
  }

  let description = '';
  if ('description' in record && record.description !== undefined && record.description !== null) {
    if (typeof record.description !== 'string') {
      return { ok: false, error: 'description must be a string.' };
    }
    const cleanedDesc = record.description
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (cleanedDesc.length > TEAM_LIMITS.maxDescription) {
      return {
        ok: false,
        error: `description must be at most ${TEAM_LIMITS.maxDescription} characters.`,
      };
    }
    description = cleanedDesc;
  }

  let logoKey = 'users';
  if ('logoKey' in record && record.logoKey !== undefined && record.logoKey !== null) {
    if (typeof record.logoKey !== 'string') {
      return { ok: false, error: 'logoKey must be a string.' };
    }
    const trimmed = record.logoKey.trim().toLowerCase();
    if (!SAFE_LOGO_KEY_RE.test(trimmed)) {
      return { ok: false, error: 'logoKey is invalid.' };
    }
    logoKey = trimmed;
  }

  return { ok: true, value: { name, description, logoKey } };
}

export function validateUpdateTeamInput(raw: unknown): ValidationResult<UpdateTeamInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }
  for (const key of keys) {
    if (!ALLOWED_TEAM_UPDATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not editable.` };
    }
  }

  const value: UpdateTeamInput = {};
  if ('name' in record) {
    if (typeof record.name !== 'string') {
      return { ok: false, error: 'name must be a string.' };
    }
    const name = cleanSingleLine(record.name);
    if (name.length === 0 || name.length > TEAM_LIMITS.maxName) {
      return {
        ok: false,
        error: `name must be between 1 and ${TEAM_LIMITS.maxName} characters.`,
      };
    }
    value.name = name;
  }
  if ('description' in record) {
    if (typeof record.description !== 'string') {
      return { ok: false, error: 'description must be a string.' };
    }
    const cleanedDesc = record.description
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (cleanedDesc.length > TEAM_LIMITS.maxDescription) {
      return {
        ok: false,
        error: `description must be at most ${TEAM_LIMITS.maxDescription} characters.`,
      };
    }
    value.description = cleanedDesc;
  }
  if ('logoKey' in record) {
    if (typeof record.logoKey !== 'string') {
      return { ok: false, error: 'logoKey must be a string.' };
    }
    const trimmed = record.logoKey.trim().toLowerCase();
    if (!SAFE_LOGO_KEY_RE.test(trimmed)) {
      return { ok: false, error: 'logoKey is invalid.' };
    }
    value.logoKey = trimmed;
  }

  return { ok: true, value };
}

export function validateTeamInviteInput(
  raw: unknown,
): ValidationResult<CreateTeamInvitationInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_TEAM_INVITE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  const email = normalizeEmail(record.email);
  if (!email) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  return { ok: true, value: { email } };
}

function validateTeamMemberProfileFields(
  record: Record<string, unknown>,
): ValidationResult<UpdateTeamMemberInput> {
  const value: UpdateTeamMemberInput = {};
  if ('displayName' in record) {
    if (typeof record.displayName !== 'string') {
      return { ok: false, error: 'displayName must be a string.' };
    }
    const cleaned = record.displayName
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (cleaned.length > TEAM_LIMITS.maxDisplayName) {
      return {
        ok: false,
        error: `displayName must be at most ${TEAM_LIMITS.maxDisplayName} characters.`,
      };
    }
    value.displayName = cleaned;
  }

  if ('callerIdentity' in record) {
    if (typeof record.callerIdentity !== 'string') {
      return { ok: false, error: 'callerIdentity must be a string.' };
    }
    const cleaned = record.callerIdentity
      .replace(CONTROL_CHARS_RE, '')
      .replace(LINE_BREAK_TAB_RE, ' ')
      .replace(MULTI_SPACE_RE, ' ')
      .trim();
    if (cleaned.length > TEAM_LIMITS.maxCallerIdentity) {
      return {
        ok: false,
        error: `callerIdentity must be at most ${TEAM_LIMITS.maxCallerIdentity} characters.`,
      };
    }
    value.callerIdentity = cleaned;
  }

  return { ok: true, value };
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null;
}

export function validateUpdateTeamMemberInput(
  raw: unknown,
): ValidationResult<UpdateTeamMemberInput> {
  const record = asRecord(raw);
  if (!record) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }
  for (const key of keys) {
    if (!ALLOWED_TEAM_MEMBER_UPDATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not editable.` };
    }
  }
  return validateTeamMemberProfileFields(record);
}

const ALLOWED_TEAM_MEMBER_BY_OWNER_KEYS = new Set<string>([
  ...ALLOWED_TEAM_MEMBER_UPDATE_KEYS,
  'permissions',
]);

export function validateUpdateTeamMemberByOwnerInput(
  raw: unknown,
): ValidationResult<UpdateTeamMemberByOwnerInput> {
  const record = asRecord(raw);
  if (!record) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const keys = Object.keys(record);
  if (keys.length === 0) {
    return { ok: false, error: 'At least one field must be provided.' };
  }
  for (const key of keys) {
    if (!ALLOWED_TEAM_MEMBER_BY_OWNER_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not editable.` };
    }
  }

  const profile = validateTeamMemberProfileFields(record);
  if (!profile.ok) return profile;

  const value: UpdateTeamMemberByOwnerInput = { ...profile.value };
  if ('permissions' in record) {
    const permissions = record.permissions;
    if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) {
      return { ok: false, error: 'permissions must be a JSON object.' };
    }
    const permRecord = permissions as Record<string, unknown>;
    const permKeys = Object.keys(permRecord);
    if (permKeys.length === 0) {
      return { ok: false, error: 'permissions must not be empty.' };
    }
    const parsed: Partial<TeamMemberPermissions> = {};
    for (const key of permKeys) {
      if (!(TEAM_PERMISSIONS as readonly string[]).includes(key)) {
        return { ok: false, error: `Field "${key}" is not a known permission.` };
      }
      const permValue = permRecord[key];
      if (typeof permValue !== 'boolean') {
        return { ok: false, error: `permissions.${key} must be a boolean.` };
      }
      parsed[key as keyof TeamMemberPermissions] = permValue;
    }
    value.permissions = parsed;
  }
  return { ok: true, value };
}

// =========================================================================
// Ticket #25: Operational Burdens, Stock Purchases, Presets & Hub Validation
// =========================================================================

const STANDARD_BURDEN_CAT_SET = new Set<string>(STANDARD_BURDEN_CATEGORIES);
const CUSTOM_BURDEN_CAT_RE = /^custom:[A-Za-z0-9_-]{3,64}$/;

const ALLOWED_CREATE_BURDEN_KEYS = new Set<string>([
  'kind',
  'categoryKey',
  'title',
  'amountMinor',
  'quantity',
  'unitPriceMinor',
  'catalogItemId',
  'replenishStock',
  'updateCostPrice',
  'isFixedMonthly',
  'incurredAtMs',
  'note',
  'saveAsPreset',
  'dueDay',
]);

const ALLOWED_CREATE_CUSTOM_CAT_KEYS = new Set<string>(['name']);

const ALLOWED_CREATE_PRESET_KEYS = new Set<string>([
  'kind',
  'categoryKey',
  'title',
  'amountMinor',
  'quantity',
  'unitPriceMinor',
  'catalogItemId',
  'isFixedMonthly',
  'dueDay',
  'note',
]);

const ALLOWED_GOAL_UPDATE_KEYS = new Set<string>(['monthlyGoalMinor']);

export function isValidBurdenCategoryKey(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  return STANDARD_BURDEN_CAT_SET.has(key) || CUSTOM_BURDEN_CAT_RE.test(key);
}

export function validateHubDateRange(
  rawFrom: string | number | null | undefined,
  rawTo: string | number | null | undefined,
): ValidationResult<{ fromMs: number; toMs: number }> {
  const fromMs = typeof rawFrom === 'number' ? rawFrom : Number(rawFrom);
  const toMs = typeof rawTo === 'number' ? rawTo : Number(rawTo);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
    return { ok: false, error: 'from and to must be valid epoch-millisecond timestamps.' };
  }
  const safeFrom = Math.floor(fromMs);
  const safeTo = Math.floor(toMs);
  if (safeFrom < 0 || safeTo < 0) {
    return { ok: false, error: 'Date range timestamps must be non-negative.' };
  }
  if (safeFrom > safeTo) {
    return { ok: false, error: 'from must be less than or equal to to.' };
  }
  if (safeTo - safeFrom > BURDEN_LIMITS.maxWindowMs) {
    return {
      ok: false,
      error: `Date range cannot exceed 12 months (${BURDEN_LIMITS.maxWindowDays} days).`,
    };
  }
  return { ok: true, value: { fromMs: safeFrom, toMs: safeTo } };
}

export function validateCustomBurdenCategoryInput(
  raw: unknown,
): ValidationResult<{ name: string }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_CREATE_CUSTOM_CAT_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (typeof record.name !== 'string') {
    return { ok: false, error: 'name must be a string.' };
  }
  const name = cleanSingleLine(record.name);
  if (name.length === 0 || name.length > BURDEN_LIMITS.maxCustomCategoryName) {
    return {
      ok: false,
      error: `name must be between 1 and ${BURDEN_LIMITS.maxCustomCategoryName} characters.`,
    };
  }
  return { ok: true, value: { name } };
}

export function validateGoalUpdateInput(
  raw: unknown,
): ValidationResult<{ monthlyGoalMinor: number | null }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_GOAL_UPDATE_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (!('monthlyGoalMinor' in record)) {
    return { ok: false, error: 'monthlyGoalMinor is required.' };
  }
  if (record.monthlyGoalMinor === null) {
    return { ok: true, value: { monthlyGoalMinor: null } };
  }
  if (
    typeof record.monthlyGoalMinor !== 'number' ||
    !Number.isInteger(record.monthlyGoalMinor) ||
    record.monthlyGoalMinor <= 0 ||
    record.monthlyGoalMinor > BURDEN_LIMITS.maxAmountMinor
  ) {
    return {
      ok: false,
      error: `monthlyGoalMinor must be a positive integer up to ${BURDEN_LIMITS.maxAmountMinor}, or null.`,
    };
  }
  return { ok: true, value: { monthlyGoalMinor: record.monthlyGoalMinor } };
}

export function validateCreateBurdenInput(raw: unknown): ValidationResult<CreateBurdenInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_CREATE_BURDEN_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (!isOneOf<BurdenKind>(BURDEN_KINDS, record.kind)) {
    return { ok: false, error: 'kind must be "operational" or "stock_purchase".' };
  }
  const kind = record.kind;

  let categoryKey = kind === 'stock_purchase' ? 'supplies' : 'other';
  if ('categoryKey' in record && record.categoryKey !== undefined && record.categoryKey !== null) {
    if (!isValidBurdenCategoryKey(record.categoryKey)) {
      return { ok: false, error: 'Invalid burden categoryKey.' };
    }
    categoryKey = record.categoryKey;
  }

  let title = '';
  if ('title' in record && record.title !== undefined && record.title !== null) {
    if (typeof record.title !== 'string') {
      return { ok: false, error: 'title must be a string.' };
    }
    title = cleanSingleLine(record.title);
    if (title.length > BURDEN_LIMITS.maxTitle) {
      return {
        ok: false,
        error: `title must be at most ${BURDEN_LIMITS.maxTitle} characters.`,
      };
    }
  }

  let note = '';
  if ('note' in record && record.note !== undefined && record.note !== null) {
    if (typeof record.note !== 'string') {
      return { ok: false, error: 'note must be a string.' };
    }
    note = cleanSingleLine(record.note);
    if (note.length > BURDEN_LIMITS.maxNote) {
      return {
        ok: false,
        error: `note must be at most ${BURDEN_LIMITS.maxNote} characters.`,
      };
    }
  }

  let incurredAtMs = Date.now();
  if ('incurredAtMs' in record && record.incurredAtMs !== undefined && record.incurredAtMs !== null) {
    if (
      typeof record.incurredAtMs !== 'number' ||
      !Number.isFinite(record.incurredAtMs) ||
      record.incurredAtMs < 0
    ) {
      return { ok: false, error: 'incurredAtMs must be a valid non-negative timestamp.' };
    }
    incurredAtMs = Math.floor(record.incurredAtMs);
  }

  let isFixedMonthly = false;
  if ('isFixedMonthly' in record && record.isFixedMonthly !== undefined) {
    if (typeof record.isFixedMonthly !== 'boolean') {
      return { ok: false, error: 'isFixedMonthly must be a boolean.' };
    }
    isFixedMonthly = kind === 'operational' ? record.isFixedMonthly : false;
  }

  let dueDay: number | null = null;
  if ('dueDay' in record && record.dueDay !== undefined && record.dueDay !== null) {
    if (
      typeof record.dueDay !== 'number' ||
      !Number.isInteger(record.dueDay) ||
      record.dueDay < 1 ||
      record.dueDay > 28
    ) {
      return { ok: false, error: 'dueDay must be an integer between 1 and 28.' };
    }
    dueDay = record.dueDay;
  }

  let saveAsPreset = false;
  if ('saveAsPreset' in record && record.saveAsPreset !== undefined) {
    if (typeof record.saveAsPreset !== 'boolean') {
      return { ok: false, error: 'saveAsPreset must be a boolean.' };
    }
    saveAsPreset = record.saveAsPreset;
  }

  if (kind === 'operational') {
    if (
      typeof record.amountMinor !== 'number' ||
      !Number.isInteger(record.amountMinor) ||
      record.amountMinor <= 0 ||
      record.amountMinor > BURDEN_LIMITS.maxAmountMinor
    ) {
      return {
        ok: false,
        error: `amountMinor must be a positive integer up to ${BURDEN_LIMITS.maxAmountMinor}.`,
      };
    }
    return {
      ok: true,
      value: {
        kind,
        categoryKey,
        title: title || categoryKey,
        amountMinor: record.amountMinor,
        quantity: null,
        unitPriceMinor: null,
        catalogItemId: null,
        replenishStock: false,
        updateCostPrice: false,
        isFixedMonthly,
        incurredAtMs,
        note,
        saveAsPreset,
        dueDay: isFixedMonthly ? (dueDay ?? 1) : null,
      },
    };
  }

  // Stock purchase mode: amountMinor is ALWAYS computed server-side from quantity * unitPriceMinor.
  if (
    typeof record.quantity !== 'number' ||
    !Number.isInteger(record.quantity) ||
    record.quantity <= 0 ||
    record.quantity > BURDEN_LIMITS.maxQuantity
  ) {
    return {
      ok: false,
      error: `quantity must be a positive integer up to ${BURDEN_LIMITS.maxQuantity}.`,
    };
  }
  if (
    typeof record.unitPriceMinor !== 'number' ||
    !Number.isInteger(record.unitPriceMinor) ||
    record.unitPriceMinor <= 0 ||
    record.unitPriceMinor > BURDEN_LIMITS.maxAmountMinor
  ) {
    return {
      ok: false,
      error: `unitPriceMinor must be a positive integer up to ${BURDEN_LIMITS.maxAmountMinor}.`,
    };
  }
  const computedAmountMinor = Math.round(record.quantity * record.unitPriceMinor);
  if (
    !Number.isSafeInteger(computedAmountMinor) ||
    computedAmountMinor <= 0 ||
    computedAmountMinor > BURDEN_LIMITS.maxAmountMinor
  ) {
    return { ok: false, error: 'Calculated total exceeds allowed limit.' };
  }

  let catalogItemId: string | null = null;
  if ('catalogItemId' in record && record.catalogItemId !== undefined && record.catalogItemId !== null) {
    if (typeof record.catalogItemId !== 'string') {
      return { ok: false, error: 'catalogItemId must be a string or null.' };
    }
    const trimmed = record.catalogItemId.trim();
    if (trimmed.length > 0) {
      if (!ENTITY_ID_RE.test(trimmed)) {
        return { ok: false, error: 'catalogItemId is invalid.' };
      }
      catalogItemId = trimmed;
    }
  }

  let replenishStock = false;
  if ('replenishStock' in record && record.replenishStock !== undefined) {
    if (typeof record.replenishStock !== 'boolean') {
      return { ok: false, error: 'replenishStock must be a boolean.' };
    }
    replenishStock = Boolean(catalogItemId && record.replenishStock);
  }

  let updateCostPrice = false;
  if ('updateCostPrice' in record && record.updateCostPrice !== undefined) {
    if (typeof record.updateCostPrice !== 'boolean') {
      return { ok: false, error: 'updateCostPrice must be a boolean.' };
    }
    updateCostPrice = Boolean(catalogItemId && record.updateCostPrice);
  }

  return {
    ok: true,
    value: {
      kind,
      categoryKey: 'supplies',
      title: title || 'Stock Purchase',
      amountMinor: computedAmountMinor,
      quantity: record.quantity,
      unitPriceMinor: record.unitPriceMinor,
      catalogItemId,
      replenishStock,
      updateCostPrice,
      isFixedMonthly: false,
      incurredAtMs,
      note,
      saveAsPreset,
      dueDay: null,
    },
  };
}

export function validateCreateBurdenPresetInput(
  raw: unknown,
): ValidationResult<CreateBurdenPresetInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_CREATE_PRESET_KEYS.has(key)) {
      return { ok: false, error: `Field "${key}" is not allowed.` };
    }
  }
  if (!isOneOf<BurdenKind>(BURDEN_KINDS, record.kind)) {
    return { ok: false, error: 'kind must be "operational" or "stock_purchase".' };
  }
  const kind = record.kind;

  if (typeof record.title !== 'string') {
    return { ok: false, error: 'title must be a string.' };
  }
  const title = cleanSingleLine(record.title);
  if (title.length === 0 || title.length > BURDEN_LIMITS.maxTitle) {
    return {
      ok: false,
      error: `title must be between 1 and ${BURDEN_LIMITS.maxTitle} characters.`,
    };
  }

  let categoryKey = kind === 'stock_purchase' ? 'supplies' : 'other';
  if ('categoryKey' in record && record.categoryKey !== undefined && record.categoryKey !== null) {
    if (!isValidBurdenCategoryKey(record.categoryKey)) {
      return { ok: false, error: 'Invalid burden categoryKey.' };
    }
    categoryKey = record.categoryKey;
  }

  let note = '';
  if ('note' in record && record.note !== undefined && record.note !== null) {
    if (typeof record.note !== 'string') {
      return { ok: false, error: 'note must be a string.' };
    }
    note = cleanSingleLine(record.note);
    if (note.length > BURDEN_LIMITS.maxNote) {
      return {
        ok: false,
        error: `note must be at most ${BURDEN_LIMITS.maxNote} characters.`,
      };
    }
  }

  let dueDay: number | null = null;
  if ('dueDay' in record && record.dueDay !== undefined && record.dueDay !== null) {
    if (
      typeof record.dueDay !== 'number' ||
      !Number.isInteger(record.dueDay) ||
      record.dueDay < 1 ||
      record.dueDay > 28
    ) {
      return { ok: false, error: 'dueDay must be an integer between 1 and 28.' };
    }
    dueDay = record.dueDay;
  }

  if (kind === 'operational') {
    if (
      typeof record.amountMinor !== 'number' ||
      !Number.isInteger(record.amountMinor) ||
      record.amountMinor <= 0 ||
      record.amountMinor > BURDEN_LIMITS.maxAmountMinor
    ) {
      return {
        ok: false,
        error: `amountMinor must be a positive integer up to ${BURDEN_LIMITS.maxAmountMinor}.`,
      };
    }
    const isFixedMonthly = record.isFixedMonthly === true;
    return {
      ok: true,
      value: {
        kind,
        categoryKey,
        title,
        amountMinor: record.amountMinor,
        quantity: null,
        unitPriceMinor: null,
        catalogItemId: null,
        isFixedMonthly,
        dueDay: isFixedMonthly ? (dueDay ?? 1) : null,
        note,
      },
    };
  }

  if (
    typeof record.quantity !== 'number' ||
    !Number.isInteger(record.quantity) ||
    record.quantity <= 0 ||
    record.quantity > BURDEN_LIMITS.maxQuantity
  ) {
    return {
      ok: false,
      error: `quantity must be a positive integer up to ${BURDEN_LIMITS.maxQuantity}.`,
    };
  }
  if (
    typeof record.unitPriceMinor !== 'number' ||
    !Number.isInteger(record.unitPriceMinor) ||
    record.unitPriceMinor <= 0 ||
    record.unitPriceMinor > BURDEN_LIMITS.maxAmountMinor
  ) {
    return {
      ok: false,
      error: `unitPriceMinor must be a positive integer up to ${BURDEN_LIMITS.maxAmountMinor}.`,
    };
  }
  const amountMinor = Math.round(record.quantity * record.unitPriceMinor);
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > BURDEN_LIMITS.maxAmountMinor
  ) {
    return { ok: false, error: 'Calculated total exceeds allowed limit.' };
  }

  let catalogItemId: string | null = null;
  if ('catalogItemId' in record && record.catalogItemId !== undefined && record.catalogItemId !== null) {
    if (typeof record.catalogItemId !== 'string') {
      return { ok: false, error: 'catalogItemId must be a string or null.' };
    }
    const trimmed = record.catalogItemId.trim();
    if (trimmed.length > 0) {
      if (!ENTITY_ID_RE.test(trimmed)) {
        return { ok: false, error: 'catalogItemId is invalid.' };
      }
      catalogItemId = trimmed;
    }
  }

  return {
    ok: true,
    value: {
      kind,
      categoryKey: 'supplies',
      title,
      amountMinor,
      quantity: record.quantity,
      unitPriceMinor: record.unitPriceMinor,
      catalogItemId,
      isFixedMonthly: false,
      dueDay: null,
      note,
    },
  };
}

export function sanitizeArchiveSearch(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return sanitizeText(raw, ARCHIVE_LIMITS.maxSearchLength);
}

export function validateArchiveDeleteIds(
  raw: unknown,
  maxIds: number,
): ValidationResult<string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.ids)) {
    return { ok: false, error: 'ids must be an array of identifiers.' };
  }
  if (record.ids.length === 0) {
    return { ok: false, error: 'At least one identifier is required.' };
  }
  if (record.ids.length > maxIds) {
    return { ok: false, error: `Maximum ${maxIds} identifiers allowed per request.` };
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const entry of record.ids) {
    if (typeof entry !== 'string') {
      return { ok: false, error: 'All ids must be strings.' };
    }
    const trimmed = entry.trim();
    if (!ENTITY_ID_RE.test(trimmed)) {
      return { ok: false, error: 'Invalid identifier format.' };
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
  }
  return { ok: true, value: cleaned };
}
