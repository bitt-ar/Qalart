export const SUPPORTED_LOCALES = ['en', 'ar', 'fr', 'es', 'de', 'tr'] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];
export type TextDirection = 'ltr' | 'rtl';

export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const QUEUE_MODES = ['standard', 'product_menu'] as const;
export type QueueMode = (typeof QUEUE_MODES)[number];

export const STORE_SPECIALTIES = [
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
export const STREAM_TOKEN_TTL_MS = 15 * 60 * 1000;
export const DISPATCH_CLOCK_SKEW_MS = 60 * 1000;
export const QUEUE_CODE_LENGTH = 6;
export const QUEUE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const ORDER_CHANGE_REQUEST_STATUSES = ['pending', 'approved', 'declined'] as const;
export type OrderChangeRequestStatus = (typeof ORDER_CHANGE_REQUEST_STATUSES)[number];

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'SAR' | 'AED' | 'EGP' | 'TRY' | 'MAD' | 'CAD';

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = [
  'USD',
  'EUR',
  'GBP',
  'SAR',
  'AED',
  'EGP',
  'TRY',
  'MAD',
  'CAD',
] as const;

/** Private Operator-owned store profile stored in D1 `stores`. */
export interface Store {
  id: string;
  ownerUid: string;
  displayName: string;
  specialty: StoreSpecialty;
  locale: LocaleCode;
  currency: CurrencyCode;
  queueMode: QueueMode;
  themeMode: ThemeMode;
  subQueuePickerEnabled: boolean;
  allowGuestOrders: boolean;
  printerIp: string | null;
  printerPort: number;
  receiptFooter: string;
  createdAtMs: number;
  updatedAtMs: number;
}

/** Public-safe projection exposed via D1 `v_public_stores` (no ownerUid or printer config). */
export interface PublicStore {
  id: string;
  displayName: string;
  specialty: StoreSpecialty;
  locale: LocaleCode;
  currency: CurrencyCode;
  queueMode: QueueMode;
  subQueuePickerEnabled: boolean;
  allowGuestOrders: boolean;
}

export interface StoreUpdateInput {
  displayName?: string;
  specialty?: StoreSpecialty;
  locale?: LocaleCode;
  currency?: CurrencyCode;
  queueMode?: QueueMode;
  themeMode?: ThemeMode;
  subQueuePickerEnabled?: boolean;
  allowGuestOrders?: boolean;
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
  createdAtMs: number;
  updatedAtMs: number;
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
}

export interface CreateQueueInput {
  name: string;
  capacity?: number | null;
}

export interface UpdateQueueInput {
  name?: string;
  status?: QueueStatus;
  capacity?: number | null;
}

export interface QueueStateResponse {
  queue: MainQueue;
  tickets: Ticket[];
  waitingCount: number;
  servingCount: number;
}

export interface SubQueue {
  id: string;
  mainQueueId: string;
  name: string;
  joinCode: string;
  capacity: number | null;
  manualRelease: boolean;
  availability: SubQueueAvailability;
  createdAtMs: number;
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
  orderTotalMinor: number;
  sortOrder: number;
  createdAtMs: number;
  calledAtMs: number | null;
  enRouteAtMs: number | null;
  completedAtMs: number | null;
  cancelledAtMs: number | null;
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
}

export interface GuestTicketStateResponse {
  ticket: PublicTicket;
  queue: PublicQueue;
  aheadCount: number;
  ticketToken: string;
  reopened?: boolean;
}

export interface TicketMutationResponse {
  ticket: Ticket;
  queue: MainQueue;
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
  iat: number;
  exp: number;
}

export interface StreamTokenResponse {
  streamToken: string;
  expiresAtMs: number;
  queueId: string;
}

export const QUEUE_DELTA_EVENT_TYPES = [
  'queue_updated',
  'queue_closed',
  'ticket_joined',
  'ticket_called',
  'ticket_completed',
  'ticket_moved_to_back',
  'ticket_cancelled',
  'ticket_banned',
] as const;

export type QueueDeltaEventType = (typeof QUEUE_DELTA_EVENT_TYPES)[number];

export interface QueueDeltaEvent {
  type: QueueDeltaEventType;
  queueId: string;
  ticketId?: string;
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
  maxPrice: 1_000_000,
  maxStock: 1_000_000,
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

export interface TeamMember {
  id: string;
  teamId: string;
  operatorUid: string;
  email: string;
  callerIdentity: string;
  role: 'owner' | 'member';
  joinedAtMs: number;
}

export interface Team {
  id: string;
  storeId: string;
  ownerUid: string;
  name: string;
  description: string;
  inviteCode: string;
  activeMainQueueId: string | null;
  createdAtMs: number;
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
