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

export const TICKET_STATUSES = [
  'waiting',
  'called',
  'en_route',
  'no_show',
  'completed',
  'cancelled',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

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

export interface MainQueue {
  id: string;
  storeId: string;
  name: string;
  joinCode: string;
  version: number;
  isPaused: boolean;
  isArchived: boolean;
  createdAtMs: number;
  updatedAtMs: number;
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

export interface Ticket {
  id: string;
  mainQueueId: string;
  subQueueId: string | null;
  displayNumber: string;
  guestName: string;
  status: TicketStatus;
  callerIdentity: string | null;
  eventSeq: number;
  note: string;
  createdAtMs: number;
  calledAtMs: number | null;
  enRouteAtMs: number | null;
  completedAtMs: number | null;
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
