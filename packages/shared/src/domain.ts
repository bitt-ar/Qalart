export const SUPPORTED_LOCALES = ['en', 'ar', 'fr', 'es', 'de', 'tr'] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];
export type TextDirection = 'ltr' | 'rtl';

export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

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
  phone: string;
  address: string;
  openingHours: string;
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

export interface PublicQueueLookupResponse {
  queue: PublicQueue;
  store: PublicStore | null;
}

export interface ParsedJoinPayload {
  code: string;
  inviteToken?: string;
  rawPayload: string;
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
  store?: PublicStore | null;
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

export interface CatalogItemVariant {
  id: string;
  name: string;
  priceMinor: number;
}

export interface CatalogItem {
  id: string;
  storeId: string;
  categoryId: string;
  name: string;
  description: string;
  priceMinor: number;
  costMinor: number | null;
  trackStock: boolean;
  stockCount: number | null;
  isPaused: boolean;
  variants: CatalogItemVariant[];
  imageUrl: string | null;
  updatedAtMs: number;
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
