export const SUPPORTED_LOCALES = ['en', 'ar', 'fr', 'es', 'de', 'tr'] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];
export type TextDirection = 'ltr' | 'rtl';

export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const THEME_PALETTES = [
  'forest',
  'ocean',
  'lavender',
  'rose',
  'clay',
  'graphite',
] as const;
export type ThemePalette = (typeof THEME_PALETTES)[number];

export const QUEUE_MODES = ['standard', 'product_menu'] as const;
export type QueueMode = (typeof QUEUE_MODES)[number];

export const CANONICAL_SPECIALTIES = [
  'cafe_bakery',
  'restaurant_dining',
  'clinic_pharmacy',
  'barber_salon',
  'bank_service',
  'retail_general',
] as const;
export type CanonicalSpecialty = (typeof CANONICAL_SPECIALTIES)[number];

export const STORE_SPECIALTIES = [
  ...CANONICAL_SPECIALTIES,
  'cafe',
  'bakery',
  'restaurant',
  'clinic',
  'pharmacy',
  'salon',
  'barbershop',
  'service_desk',
  'retail',
  'general',
] as const;
export type StoreSpecialty = (typeof STORE_SPECIALTIES)[number];

/** Normalize canonical or legacy specialty IDs to one of the 6 bespoke visual specialties. */
export function normalizeStoreSpecialty(value: string | null | undefined): CanonicalSpecialty {
  switch (value) {
    case 'cafe_bakery':
    case 'cafe':
    case 'bakery':
      return 'cafe_bakery';
    case 'restaurant_dining':
    case 'restaurant':
      return 'restaurant_dining';
    case 'clinic_pharmacy':
    case 'clinic':
    case 'pharmacy':
      return 'clinic_pharmacy';
    case 'barber_salon':
    case 'salon':
    case 'barbershop':
      return 'barber_salon';
    case 'bank_service':
    case 'service_desk':
      return 'bank_service';
    case 'retail_general':
    case 'retail':
    case 'general':
    default:
      return 'retail_general';
  }
}

export const SUB_QUEUE_AVAILABILITIES = ['open', 'full', 'occupied', 'hidden'] as const;
export type SubQueueAvailability = (typeof SUB_QUEUE_AVAILABILITIES)[number];

export const QUEUE_STATUSES = ['open', 'paused', 'closed'] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export const TICKET_STATUSES = [
  'waiting',
  'called',
  'en_route',
  'completed',
  'cancelled',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
export const UNDO_SUB_QUEUE_TOKEN_TTL_MS = 5 * 60 * 1000;
export const STREAM_TOKEN_TTL_MS = 15 * 60 * 1000;
export const DISPATCH_CLOCK_SKEW_MS = 60 * 1000;
export const QUEUE_CODE_LENGTH = 6;
export const QUEUE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Prefix of the synthetic device id of a Walk-In Ticket (never a real Guest device). */
export const WALK_IN_DEVICE_PREFIX = 'walkin_';
export function isWalkInDeviceId(deviceId: string | null | undefined): boolean {
  return typeof deviceId === 'string' && deviceId.startsWith(WALK_IN_DEVICE_PREFIX);
}

export const ORDER_CHANGE_REQUEST_STATUSES = ['pending', 'approved', 'declined'] as const;
export type OrderChangeRequestStatus = (typeof ORDER_CHANGE_REQUEST_STATUSES)[number];

export type CurrencyCode =
  | 'USD' | 'EUR' | 'GBP' | 'SAR' | 'AED' | 'EGP' | 'DZD' | 'MAD'
  | 'TND' | 'IQD' | 'JOD' | 'KWD' | 'QAR' | 'BHD' | 'OMR' | 'LBP'
  | 'LYD' | 'SYP' | 'TRY' | 'CAD' | 'AUD' | 'CHF' | 'JPY' | 'KRW'
  | 'IDR' | 'VND' | 'INR' | 'PKR' | 'BRL' | 'MXN' | 'NGN' | 'ZAR';

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = [
  'USD', 'EUR', 'GBP', 'SAR', 'AED', 'EGP', 'DZD', 'MAD',
  'TND', 'IQD', 'JOD', 'KWD', 'QAR', 'BHD', 'OMR', 'LBP',
  'LYD', 'SYP', 'TRY', 'CAD', 'AUD', 'CHF', 'JPY', 'KRW',
  'IDR', 'VND', 'INR', 'PKR', 'BRL', 'MXN', 'NGN', 'ZAR',
] as const;

/** Private Operator-owned store profile stored in D1 `stores`. */
export interface Store {
  id: string;
  ownerUid: string;
  displayName: string;
  specialty: StoreSpecialty;
  phone: string;
  address: string;
  openingHours: string;
  locale: LocaleCode;
  currency: CurrencyCode;
  queueMode: QueueMode;
  themeMode: ThemeMode;
  subQueuePickerEnabled: boolean;
  allowGuestOrders: boolean;
  allowJoinWithoutOrdering: boolean;
  printerIp: string | null;
  printerPort: number;
  receiptFooter: string;
  monthlyGoalMinor?: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

/** Public-safe projection exposed via D1 `v_public_stores` (no ownerUid, phone, address, or printer config). */
export interface PublicStore {
  id: string;
  displayName: string;
  specialty: StoreSpecialty;
  locale: LocaleCode;
  currency: CurrencyCode;
  openingHours: string;
  queueMode: QueueMode;
  subQueuePickerEnabled: boolean;
  allowGuestOrders: boolean;
  allowJoinWithoutOrdering: boolean;
}

export interface StoreUpdateInput {
  displayName?: string;
  specialty?: StoreSpecialty;
  phone?: string;
  address?: string;
  openingHours?: string;
  locale?: LocaleCode;
  currency?: CurrencyCode;
  queueMode?: QueueMode;
  themeMode?: ThemeMode;
  subQueuePickerEnabled?: boolean;
  allowGuestOrders?: boolean;
  allowJoinWithoutOrdering?: boolean;
  receiptFooter?: string;
}

export interface OperatorDevice {
  id: string;
  storeId: string;
  operatorUid: string;
  callerIdentity: string;
  fcmToken: string | null;
  platform: 'android';
  locale: LocaleCode;
  alarmMode: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GuestAlertPrefsInput {
  fcmToken?: string | null;
  locale?: LocaleCode;
  alarmMode?: boolean;
}

export interface OperatorDeviceRegistrationInput {
  deviceId: string;
  callerIdentity?: string;
  fcmToken?: string | null;
  locale?: LocaleCode;
  alarmMode?: boolean;
}

export type AlertSettingsTarget =
  | 'app_notifications'
  | 'channel_turn_alert'
  | 'channel_turn_alarm'
  | 'full_screen_intent'
  | 'app_details'
  | 'dnd'
  | 'oem_battery'
  | 'none';

export interface AlertDiagnosticsResult {
  hasIssue: boolean;
  issues: string[];
  settingsTarget: AlertSettingsTarget;
  manufacturer?: string;
  notificationsEnabled?: boolean;
  turnChannelBlocked?: boolean;
  alarmChannelBlocked?: boolean;
  dndActive?: boolean;
  canUseFullScreenIntent?: boolean;
  /** A "your turn" notification is on the phone now, so it is already ringing on its own. */
  turnAlertShown?: boolean;
}

/** Private Operator-owned Main Queue stored in D1 `queues`. */
export interface MainQueue {
  id: string;
  operatorId: string;
  teamId: string | null;
  name: string;
  code: string;
  inviteToken: string;
  status: QueueStatus;
  capacity: number | null;
  version: number;
  nextTicketSeq: number;
  nowServingSeq: number;
  createdAtMs: number;
  closedAtMs: number | null;
  waitingCount?: number;
  servingCount?: number;
}

/** Public-safe projection exposed via D1 `v_public_queues` (no operatorId or inviteToken). */
export interface PublicQueue {
  id: string;
  name: string;
  code: string;
  status: QueueStatus;
  capacity: number | null;
  version: number;
  nowServingSeq: number;
  createdAtMs: number;
  subQueuePickerEnabled?: boolean;
}

export interface ParsedJoinPayload {
  code: string;
  inviteToken?: string;
  rawPayload: string;
}

export interface CreateQueueInput {
  name: string;
  capacity?: number | null;
  teamId?: string | null;
}

export interface UpdateQueueInput {
  name?: string;
  status?: QueueStatus;
  capacity?: number | null;
}

export interface QueueStateResponse {
  queue: MainQueue;
  tickets: Ticket[];
  subQueues?: SubQueue[];
  waitingCount: number;
  servingCount: number;
}

/** Private Operator-owned Sub-Queue stored in D1 `sub_queues`. */
export interface SubQueue {
  id: string;
  queueId: string;
  operatorId: string;
  name: string;
  code: string;
  capacity: number | null;
  manualRelease: boolean;
  availability: SubQueueAvailability;
  effectiveAvailability: SubQueueAvailability;
  activeCount: number;
  waitingCount: number;
  deletedAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

/** Public-safe projection exposed via D1 `v_public_sub_queues` (no operatorId or deletedAtMs). */
export interface PublicSubQueue {
  id: string;
  queueId: string;
  name: string;
  code: string;
  capacity: number | null;
  manualRelease: boolean;
  availability: SubQueueAvailability;
  effectiveAvailability: SubQueueAvailability;
  activeCount: number;
  createdAtMs: number;
}

export interface CreateSubQueueInput {
  name: string;
  capacity?: number | null;
  manualRelease?: boolean;
  availability?: SubQueueAvailability;
}

export interface UpdateSubQueueInput {
  name?: string;
  capacity?: number | null;
  manualRelease?: boolean;
  availability?: SubQueueAvailability;
}

export interface DeleteSubQueueResponse {
  subQueueId: string;
  undoToken: string;
  deletedAtMs: number;
  queueVersion: number;
}

export interface UndoSubQueueTokenPayload {
  [key: string]: unknown;
  scope: 'undo_sub_queue';
  queueId: string;
  subQueueId: string;
  operatorId: string;
  exp: number;
}

export interface PublicQueueLookupResponse {
  queue: PublicQueue;
  store?: PublicStore | null;
  matchedSubQueue?: PublicSubQueue | null;
  subQueuePickerEnabled: boolean;
  availableSubQueues: PublicSubQueue[];
}

export interface SwitchSubQueueInput {
  targetSubQueueId?: string;
  targetSubQueueCode?: string;
}

/** Full Ticket record returned to authenticated Operators. */
export interface Ticket {
  id: string;
  queueId: string;
  subQueueId: string | null;
  ticketSeq: number;
  eventSeq: number;
  code: string;
  status: TicketStatus;
  guestDeviceId: string;
  guestName: string;
  locale: LocaleCode;
  alarmMode: boolean;
  calledByIdentity: string | null;
  orderItems?: TicketOrderItem[];
  orderTotalMinor: number;
  pendingChange?: TicketPendingChange | null;
  sortOrder: number;
  createdAtMs: number;
  calledAtMs: number | null;
  enRouteAtMs: number | null;
  completedAtMs: number | null;
  cancelledAtMs: number | null;
  walkIn?: boolean;
}

/** Privacy-safe Ticket projection returned to Guests (no internal device/FCM fields). */
export interface PublicTicket {
  id: string;
  queueId: string;
  subQueueId: string | null;
  ticketSeq: number;
  eventSeq: number;
  code: string;
  status: TicketStatus;
  guestName: string;
  locale: LocaleCode;
  calledByIdentity: string | null;
  orderItems?: TicketOrderItem[];
  orderTotalMinor?: number;
  pendingChange?: TicketPendingChange | null;
  sortOrder: number;
  createdAtMs: number;
  calledAtMs: number | null;
  enRouteAtMs: number | null;
  completedAtMs: number | null;
  cancelledAtMs: number | null;
}

export interface GuestJoinInput {
  code: string;
  guestDeviceId: string;
  guestName?: string;
  inviteToken?: string;
  locale?: LocaleCode;
  subQueueId?: string;
  orderItems?: OrderItemInput[];
  client?: 'web';
}

export interface WalkInTicketInput {
  clientRequestId: string;
  guestName?: string;
  subQueueId?: string;
  orderItems?: OrderItemInput[];
  locale?: LocaleCode;
}

export interface WebPushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface WebPushKeyResponse {
  publicKey: string | null;
}

export interface GuestTicketStateResponse {
  ticket: PublicTicket;
  queue: PublicQueue;
  store?: PublicStore | null;
  subQueue?: PublicSubQueue | null;
  availableSubQueues?: PublicSubQueue[];
  subQueuePickerEnabled?: boolean;
  aheadCount: number;
  ticketToken: string;
  reopened?: boolean;
}

export interface QueueBanRecord {
  queueId: string;
  guestDeviceId: string;
  deviceTag: string;
  guestName: string;
  ticketCode: string;
  reason: string;
  bannedByUid: string;
  bannedAtMs: number;
  subQueueId?: string | null;
  subQueueName?: string;
}

export interface QueueBansResponse {
  bans: QueueBanRecord[];
  truncated?: boolean;
  nextCursor?: number | null;
}

export interface UnbanDeviceResponse {
  unbanned: boolean;
  guestDeviceId: string;
  queue: MainQueue;
}

export interface TicketMutationResponse {
  ticket: Ticket;
  queue: MainQueue;
  subQueue?: SubQueue | null;
  bannedDevice?: QueueBanRecord;
}

export interface TicketTokenPayload {
  [key: string]: unknown;
  typ: 'ticket';
  ticketId: string;
  queueId: string;
  guestDeviceId: string;
  iat: number;
  exp: number;
}

export interface StreamTokenPayload {
  [key: string]: unknown;
  typ: 'stream';
  scope: 'stream';
  queueId: string;
  operatorId: string;
  memberUid?: string;
  iat: number;
  exp: number;
}

export interface StreamTokenResponse {
  streamToken: string;
  expiresAtMs: number;
  queueId: string;
}

export const USER_STREAM_TOKEN_TTL_MS = 5 * 60 * 1000;

export interface UserStreamTokenPayload {
  typ: 'user_stream';
  scope: 'user_stream';
  sub: string;
  email?: string;
  iat: number;
  exp: number;
  [key: string]: unknown;
}

export interface UserStreamTokenResponse {
  streamToken: string;
  expiresAtMs: number;
}

export const QUEUE_DELTA_EVENT_TYPES = [
  'queue_updated',
  'queue_closed',
  'ticket_joined',
  'ticket_updated',
  'ticket_called',
  'ticket_en_route',
  'ticket_completed',
  'ticket_moved_to_back',
  'ticket_cancelled',
  'ticket_banned',
  'team_kicked',
  'team_invited',
  'team_invitation_cancelled',
  'team_invitation_responded',
  'team_updated',
  'team_member_updated',
  'team_member_left',
  'change_request_submitted',
  'change_request_resolved',
] as const;

export type QueueDeltaEventType = (typeof QUEUE_DELTA_EVENT_TYPES)[number];

export interface QueueDeltaEvent {
  type: QueueDeltaEventType;
  queueId: string;
  ticketId?: string;
  teamId?: string;
  targetUid?: string;
  targetUids?: string[];
  targetEmails?: string[];
  version: number;
  eventSeq?: number;
  payload?: Record<string, unknown>;
}

export const CATALOG_LIMITS = {
  maxCategories: 20,
  maxItems: 200,
  maxVariants: 5,
  maxImportRows: 100,
  maxCsvBytes: 512 * 1024,
  maxCsvColumns: 10,
  maxCategoryName: 40,
  maxItemName: 80,
  maxDescription: 200,
  maxVariantLabel: 24,
  maxPrice: 999_999_999,
  maxStock: 9_999_999,
} as const;

export const IMAGE_PATH_RE = /^\/v1\/images\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/;
export const SAFE_IMAGE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export const CATALOG_FOOD_ARTS = [
  'matcha_cup',
  'coffee_cup',
  'tea_pot',
  'croissant',
  'bread_loaf',
  'baguette',
  'burger',
  'layer_cake',
  'juice_glass',
] as const;

export type CatalogFoodArt = (typeof CATALOG_FOOD_ARTS)[number];

export interface CatalogCategory {
  id: string;
  operatorId: string;
  name: string;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PublicCatalogCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface CatalogItemVariant {
  id: string;
  label: string;
  price: number;
}

export interface CatalogItem {
  id: string;
  operatorId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  costPrice: number | null;
  trackStock: boolean;
  stock: number | null;
  lowStockThreshold: number | null;
  isAvailable: boolean;
  variants: CatalogItemVariant[];
  imagePath: string | null;
  foodArt: string | null;
  sortOrder: number;
  createdAtMs: number;
  updatedAtMs: number;
}

/** Public Guest Catalog projection read strictly from `v_public_catalog_items` (never exposes `costPrice`). */
export interface PublicCatalogItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  trackStock: boolean;
  stock: number | null;
  isAvailable: boolean;
  variants: CatalogItemVariant[];
  imagePath: string | null;
  foodArt: string | null;
  sortOrder: number;
}

export interface CatalogSnapshot {
  categories: CatalogCategory[];
  items: CatalogItem[];
}

export interface PublicCatalogResponse {
  operatorId: string;
  categories: PublicCatalogCategory[];
  items: PublicCatalogItem[];
}

export interface CreateCatalogCategoryInput {
  name: string;
  sortOrder?: number;
}

export interface UpdateCatalogCategoryInput {
  name?: string;
  sortOrder?: number;
}

export interface CreateCatalogItemInput {
  categoryId: string;
  name: string;
  description?: string;
  price: number;
  costPrice?: number | null;
  trackStock?: boolean;
  stock?: number | null;
  lowStockThreshold?: number | null;
  isAvailable?: boolean;
  variants?: Array<{ id?: string; label: string; price: number }>;
  imagePath?: string | null;
  foodArt?: string | null;
  sortOrder?: number;
}

export interface UpdateCatalogItemInput {
  categoryId?: string;
  name?: string;
  description?: string;
  price?: number;
  costPrice?: number | null;
  trackStock?: boolean;
  stock?: number | null;
  stockDelta?: number;
  lowStockThreshold?: number | null;
  isAvailable?: boolean;
  variants?: Array<{ id?: string; label: string; price: number }>;
  imagePath?: string | null;
  foodArt?: string | null;
  sortOrder?: number;
}

export type CatalogBulkActionInput =
  | { action: 'move_category'; itemIds: string[]; categoryId: string }
  | { action: 'set_available'; itemIds: string[]; isAvailable: boolean }
  | { action: 'delete'; itemIds: string[] };

export type CatalogDuplicatePolicy = 'update' | 'skip';

export interface CatalogCsvRow {
  category: string;
  name: string;
  price: number;
  trackStock: boolean;
  stock: number | null;
  lowStockThreshold: number | null;
  costPrice: number | null;
  variants: CatalogItemVariant[];
  isAvailable: boolean;
  description: string;
}

export interface CatalogImportInput {
  rows: CatalogCsvRow[];
  duplicatePolicy: CatalogDuplicatePolicy;
}

export interface CatalogImportResult {
  createdCategories: number;
  createdItems: number;
  updatedItems: number;
  skippedItems: number;
}

export interface ImageUploadTokenPayload {
  [key: string]: unknown;
  typ: 'stream';
  scope: 'image_upload';
  operatorId: string;
  iat: number;
  exp: number;
}

export interface ImageUploadTokenResponse {
  streamToken: string;
  expiresAtMs: number;
  operatorId: string;
}

export interface UploadedImageResponse {
  id: string;
  path: string;
}

export const ORDER_LIMITS = {
  maxOrderLines: 50,
  maxLineQty: 99,
} as const;

/** Client-sent Order line input (server ALWAYS computes authoritative prices & names from D1). */
export interface OrderItemInput {
  itemId: string;
  variantId?: string | null;
  qty: number;
}

/** Authoritative server-priced line item stored in D1 `tickets.order_json` / `pending_change_json`. */
export interface TicketOrderItem {
  itemId: string;
  variantId: string | null;
  variantLabel: string | null;
  name: string;
  foodArt: string | null;
  imagePath: string | null;
  qty: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  /**
   * Frozen unit cost in integer minor units (owner-only; stripped on public/guest responses).
   * - `undefined` = legacy pre-0012 line (key absent in JSON)
   * - `null` = item had no `costPrice` set at order time
   * - `number` = frozen unit cost in integer minor units
   */
  unitCostMinor?: number | null;
}

export interface TicketPendingChange {
  items: TicketOrderItem[];
  totalMinor: number;
  submittedAtMs: number;
}

export interface OrderItem {
  catalogItemId: string;
  variantId: string | null;
  name: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface Order {
  id: string;
  ticketId: string;
  items: OrderItem[];
  totalMinor: number;
  updatedAtMs: number;
}

export interface ChangeRequest {
  id: string;
  orderId: string;
  ticketId: string;
  proposedItems: OrderItem[];
  status: OrderChangeRequestStatus;
  createdAtMs: number;
  resolvedAtMs: number | null;
}

export interface OperationalBurden {
  id: string;
  storeId: string;
  category: string;
  isCustomCategory: boolean;
  amountMinor: number;
  isFixedMonthly: boolean;
  note: string;
  recordedAtMs: number;
}

export interface StockPurchase {
  id: string;
  storeId: string;
  catalogItemId: string | null;
  itemName: string;
  quantity: number;
  unitCostMinor: number;
  totalMinor: number;
  recordedAtMs: number;
}

export interface BurdenPreset {
  id: string;
  storeId: string;
  label: string;
  category: string;
  amountMinor: number;
  isFixedMonthly: boolean;
}

// =========================================================================
// Ticket #25: Operational Burdens, Stock Purchases, Presets, Hub & Export
// =========================================================================

export const STANDARD_BURDEN_CATEGORIES = [
  'rent',
  'utilities',
  'staff',
  'supplies',
  'equipment',
  'marketing',
  'transport',
  'other',
] as const;

export type StandardBurdenCategoryKey = (typeof STANDARD_BURDEN_CATEGORIES)[number];

export const BURDEN_KINDS = ['operational', 'stock_purchase'] as const;
export type BurdenKind = (typeof BURDEN_KINDS)[number];

export const BURDEN_LIMITS = {
  maxCustomCategories: 10,
  maxCustomCategoryName: 32,
  maxTitle: 80,
  maxNote: 200,
  maxAmountMinor: 99_999_999_900,
  maxQuantity: 100_000,
  maxPresets: 50,
  maxWindowDays: 366,
  maxWindowMs: 366 * 24 * 60 * 60 * 1000,
  maxExportRows: 5000,
} as const;

export const EXPORT_SHEET_IDS = [
  'exec',
  'queue',
  'sales',
  'burdens',
  'catalog',
  'trend',
] as const;
export type ExportSheetId = (typeof EXPORT_SHEET_IDS)[number];

export interface CustomBurdenCategory {
  id: string;
  operatorId: string;
  name: string;
  createdAtMs: number;
}

export interface BurdenEntry {
  id: string;
  operatorId: string;
  kind: BurdenKind;
  categoryKey: string;
  title: string;
  amountMinor: number;
  quantity: number | null;
  unitPriceMinor: number | null;
  catalogItemId: string | null;
  isFixedMonthly: boolean;
  incurredAtMs: number;
  note: string;
  presetId: string | null;
  createdAtMs: number;
}

export interface BurdenPresetRecord {
  id: string;
  operatorId: string;
  kind: BurdenKind;
  categoryKey: string;
  title: string;
  amountMinor: number;
  quantity: number | null;
  unitPriceMinor: number | null;
  catalogItemId: string | null;
  isFixedMonthly: boolean;
  dueDay: number | null;
  lastConfirmedMonth: string | null;
  lastDismissedMonth: string | null;
  note: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SuggestedCostUpdate {
  catalogItemId: string;
  itemName: string;
  currentCostPriceMinor: number | null;
  suggestedCostPriceMinor: number;
}

export interface CreateBurdenInput {
  kind: BurdenKind;
  categoryKey?: string;
  title?: string;
  amountMinor?: number;
  quantity?: number | null;
  unitPriceMinor?: number | null;
  catalogItemId?: string | null;
  replenishStock?: boolean;
  updateCostPrice?: boolean;
  isFixedMonthly?: boolean;
  incurredAtMs?: number;
  note?: string;
  saveAsPreset?: boolean;
  dueDay?: number | null;
}

export interface CreateBurdenResponse {
  burden: BurdenEntry;
  preset?: BurdenPresetRecord | null;
  replenishedStock?: { catalogItemId: string; newStock: number } | null;
  updatedCostPrice?: { catalogItemId: string; newCostPriceMinor: number } | null;
  suggestedCostUpdate?: SuggestedCostUpdate | null;
}

export interface CreateBurdenPresetInput {
  kind: BurdenKind;
  categoryKey?: string;
  title: string;
  amountMinor?: number;
  quantity?: number | null;
  unitPriceMinor?: number | null;
  catalogItemId?: string | null;
  isFixedMonthly?: boolean;
  dueDay?: number | null;
  note?: string;
}

export interface BurdensListResponse {
  burdens: BurdenEntry[];
  customCategories: CustomBurdenCategory[];
  presets: BurdenPresetRecord[];
  pendingReminders: BurdenPresetRecord[];
  currentMonth: string;
}

export interface HubCategoryBreakdown {
  categoryKey: string;
  label: string;
  amountMinor: number;
  count: number;
  sharePercent: number;
}

export interface HubTopCatalogItem {
  itemId: string;
  name: string;
  foodArt: string | null;
  unitsSold: number;
  revenueMinor: number;
  grossMarginMinor: number | null;
  hasCostPrice: boolean;
}

export interface HubDailyTrendPoint {
  date: string;
  salesMinor: number;
  burdensMinor: number;
  stockPurchasesMinor: number;
  netCashProfitMinor: number;
  servedCount: number;
}

export interface HubSubQueueStat {
  subQueueId: string | null;
  name: string;
  ticketCount: number;
  servedCount: number;
  avgWaitSeconds: number;
}

export interface HubCallerIdentityStat {
  callerIdentity: string;
  calledCount: number;
  servedCount: number;
  avgServiceSeconds: number;
}

export interface HubFinanceSummary {
  totalSalesMinor: number;
  operationalBurdensMinor: number;
  stockPurchasesMinor: number;
  totalCostsMinor: number;
  netCashProfitMinor: number;
  productGrossMarginMinor: number;
  productCostMinor?: number;
  legacyCostedTicketCount?: number;
  costedSalesMinor: number;
  marginCoverageRatio: number;
  monthlyFixedBurdensMinor: number;
  daysInReferenceMonth: number;
  dailyFixedOverheadMinor: number;
  monthlyGoalMinor: number | null;
  completedTicketCount: number;
  orderedTicketCount: number;
  emptyTicketCount: number;
  trueAovMinor: number;
  burdensByCategory: HubCategoryBreakdown[];
  topCatalogItems: HubTopCatalogItem[];
  dailyTrend: HubDailyTrendPoint[];
}

export interface HubQueueOpsSummary {
  queueName: string;
  servedCount: number;
  noShowCount: number;
  cancelledCount: number;
  enRouteCount: number;
  avgWaitSeconds: number;
  avgServiceSeconds: number;
  peakHours: number[];
  tzOffsetMinutes?: number;
  subQueueDistribution: HubSubQueueStat[];
  callerIdentityStats: HubCallerIdentityStat[];
}

export interface HubSummaryResponse {
  fromMs: number;
  toMs: number;
  currency: CurrencyCode;
  storeName: string;
  finance: HubFinanceSummary;
  queueOps: HubQueueOpsSummary;
}

export interface HubExportSaleRow {
  ticketId: string;
  ticketCode: string;
  queueName: string;
  subQueueName: string;
  guestName: string;
  callerIdentity: string;
  completedAtMs: number;
  orderTotalMinor: number;
  itemsSummary: string;
}

export interface HubExportResponse {
  fromMs: number;
  toMs: number;
  currency: CurrencyCode;
  storeName: string;
  summary: HubSummaryResponse;
  salesLedger: HubExportSaleRow[];
  burdensLedger: BurdenEntry[];
  customCategories: CustomBurdenCategory[];
  truncated: boolean;
}

export const TEAM_LIMITS = {
  maxOwnedTeams: 2,
  maxMembersPerTeam: 20,
  maxName: 60,
  maxDescription: 120,
  maxDisplayName: 48,
  maxCallerIdentity: 48,
  maxLogoKey: 80,
  maxEmail: 254,
} as const;

export const TEAM_ROLES = ['owner', 'member'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const TEAM_PERMISSIONS = ['editOrders', 'removeGuests', 'manageQueue', 'manageSubQueues', 'addGuests'] as const;
export type TeamPermission = (typeof TEAM_PERMISSIONS)[number];
export type TeamMemberPermissions = Record<TeamPermission, boolean>;
export const DEFAULT_TEAM_MEMBER_PERMISSIONS: TeamMemberPermissions = {
  editOrders: true,
  removeGuests: true,
  manageQueue: false,
  manageSubQueues: false,
  addGuests: false,
};
export const TEAM_PERMISSION_DENIED_CODE = 'TEAM_PERMISSION_DENIED';

export const TEAM_INVITATION_STATUSES = [
  'pending',
  'accepted',
  'rejected',
  'cancelled',
] as const;
export type TeamInvitationStatus = (typeof TEAM_INVITATION_STATUSES)[number];

export const TEAM_EMBLEMS = [
  'users',
  'store',
  'coffee',
  'bag',
  'ticket',
  'bell',
  'sparkle',
  'chart',
] as const;
export type TeamEmblemKey = (typeof TEAM_EMBLEMS)[number];

export interface TeamMember {
  teamId: string;
  memberUid: string;
  email: string;
  displayName: string;
  callerIdentity: string;
  role: TeamRole;
  permissions?: TeamMemberPermissions;
  joinedAtMs: number;
}

export interface TeamInvitation {
  id: string;
  teamId: string;
  teamName?: string;
  teamDescription?: string;
  teamLogoKey?: string;
  ownerName?: string;
  memberCount?: number;
  activeQueueCode?: string | null;
  inviterUid: string;
  inviteeEmail: string;
  role: 'member';
  status: TeamInvitationStatus;
  createdAtMs: number;
  respondedAtMs: number | null;
}

export interface Team {
  id: string;
  ownerUid: string;
  name: string;
  description: string;
  logoKey: string;
  role: TeamRole;
  permissions?: TeamMemberPermissions;
  ownerName?: string;
  memberCount: number;
  activeQueue: MainQueue | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TeamsListResponse {
  teams: Team[];
  invitations: TeamInvitation[];
  ownedCount: number;
  maxOwned: number;
}

export interface TeamDetailResponse {
  team: Team;
  members: TeamMember[];
  invitations: TeamInvitation[];
  activeQueue: MainQueue | null;
  subQueues: SubQueue[];
}

export interface CreateTeamInput {
  name: string;
  description?: string;
  logoKey?: string;
}

export interface UpdateTeamInput {
  name?: string;
  description?: string;
  logoKey?: string;
}

export interface CreateTeamInvitationInput {
  email: string;
}

export interface UpdateTeamMemberInput {
  displayName?: string;
  callerIdentity?: string;
}

export interface UpdateTeamMemberByOwnerInput extends UpdateTeamMemberInput {
  permissions?: Partial<TeamMemberPermissions>;
}

export interface AuthSession {
  idToken: string;
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface ApiHealthResponse {
  status: 'ok';
  service: 'qalart-worker';
  version: string;
}

// =========================================================================
// Ticket #27: Read-Only Archive & Guest Local Archive
// =========================================================================

export const ARCHIVE_LIMITS = {
  maxQueueListLimit: 100,
  defaultQueueListLimit: 50,
  maxTicketListLimit: 200,
  defaultTicketListLimit: 100,
  maxQueueDeleteIds: 50,
  maxTicketDeleteIds: 100,
  maxSearchLength: 40,
  maxGuestLocalPasses: 50,
  defaultRetentionDays: 90,
  sqlInChunkSize: 40,
} as const;

export interface ArchivedQueue {
  id: string;
  operatorId: string;
  teamId: string | null;
  name: string;
  code: string;
  status: 'closed';
  capacity: number | null;
  nextTicketSeq: number;
  nowServingSeq: number;
  servedCount: number;
  cancelledCount: number;
  issuedCount: number;
  revenueTotalMinor: number;
  createdAtMs: number;
  closedAtMs: number | null;
}

export interface ArchivedTicket {
  id: string;
  queueId: string;
  queueName: string;
  queueCode: string;
  subQueueId: string | null;
  subQueueName: string | null;
  ticketSeq: number;
  code: string;
  status: 'completed' | 'cancelled';
  guestName: string;
  calledByIdentity: string | null;
  orderItems: TicketOrderItem[];
  orderTotalMinor: number;
  createdAtMs: number;
  calledAtMs: number | null;
  enRouteAtMs: number | null;
  completedAtMs: number | null;
  cancelledAtMs: number | null;
}

export interface ArchiveQueuesResponse {
  queues: ArchivedQueue[];
}

export interface ArchiveTicketsResponse {
  tickets: ArchivedTicket[];
  queue?: ArchivedQueue;
}

export interface ArchiveDeleteResponse {
  deletedCount: number;
  deletedIds: string[];
}

export interface GuestArchivedPass {
  id: string;
  ticketCode: string;
  queueCode: string;
  queueName: string;
  storeName: string;
  subQueueName: string | null;
  guestName: string;
  status: 'completed' | 'cancelled' | 'closed';
  calledByIdentity: string | null;
  orderItems: TicketOrderItem[];
  orderTotalMinor: number;
  currency: CurrencyCode;
  createdAtMs: number;
  endedAtMs: number;
}
