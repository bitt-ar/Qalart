import type {
  ArchivedQueue,
  ArchivedTicket,
  BurdensListResponse,
  CatalogSnapshot,
  GuestArchivedPass,
  HubSummaryResponse,
  MainQueue,
  QueueStateResponse,
  Store,
  TeamDetailResponse,
  TeamsListResponse,
} from '@qalart/shared';

export interface HubCacheEntry {
  summary: HubSummaryResponse;
  burdensData: BurdensListResponse;
  fetchedAt: number;
}

export interface ArchiveCacheEntry {
  queues?: ArchivedQueue[];
  tickets?: ArchivedTicket[];
  guestPasses?: GuestArchivedPass[];
  fetchedAt: number;
}

export const SCREEN_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const SCREEN_CACHE_MAX_ENTRY_BYTES = 256 * 1024; // 256 KB per entry
const STORAGE_PREFIX = 'qalart.screen-cache.v1.';

interface CacheEnvelope<T> {
  v: 1;
  savedAt: number;
  data: T;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();
let persistenceOverride: boolean | null = null;

function isJsdomEnvironment(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.userAgent === 'string' &&
    /jsdom/i.test(navigator.userAgent)
  );
}

function isSharedCacheEnabled(): boolean {
  if (persistenceOverride !== null) {
    return persistenceOverride;
  }
  return !isJsdomEnvironment();
}

/**
 * Enable or disable shared in-memory + localStorage screen cache in Vitest/jsdom tests.
 * Pass `null` to restore automatic runtime detection.
 */
export function setScreenCachePersistenceForTest(enabled: boolean | null): void {
  persistenceOverride = enabled;
}

function getLocalStorageSafe(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

export function resolveScreenCacheOwnerKey(
  role: 'operator' | 'guest',
  currentUserUid?: string | null,
): string | null {
  if (role === 'guest') return 'guest';
  const trimmed = currentUserUid?.trim();
  return trimmed ? trimmed : null;
}

function buildCompositeKey(ownerKey: string, key: string): string {
  return `${encodeURIComponent(ownerKey)}:${key}`;
}

function buildStorageKey(compositeKey: string): string {
  return `${STORAGE_PREFIX}${compositeKey}`;
}

function removeFromStorage(storageKey: string): void {
  const storage = getLocalStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(storageKey);
  } catch {
    // Ignore storage access errors in restricted WebViews.
  }
}

function readEntry<T>(
  ownerKey: string | null | undefined,
  key: string,
  ttlMs: number = SCREEN_CACHE_TTL_MS,
): T | null {
  if (!ownerKey || !isSharedCacheEnabled()) return null;
  const compositeKey = buildCompositeKey(ownerKey, key);
  const storageKey = buildStorageKey(compositeKey);
  const now = Date.now();

  const mem = memoryCache.get(compositeKey);
  if (mem) {
    if (now - mem.savedAt <= ttlMs) {
      return mem.data as T;
    }
    memoryCache.delete(compositeKey);
    removeFromStorage(storageKey);
    return null;
  }

  const storage = getLocalStorageSafe();
  if (!storage) return null;

  let raw: string | null = null;
  try {
    raw = storage.getItem(storageKey);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<CacheEnvelope<T>>;
    if (
      !parsed ||
      parsed.v !== 1 ||
      typeof parsed.savedAt !== 'number' ||
      !Number.isFinite(parsed.savedAt) ||
      parsed.data === undefined
    ) {
      removeFromStorage(storageKey);
      return null;
    }
    if (now - parsed.savedAt > ttlMs) {
      removeFromStorage(storageKey);
      return null;
    }
    const env: CacheEnvelope<T> = {
      v: 1,
      savedAt: parsed.savedAt,
      data: parsed.data,
    };
    memoryCache.set(compositeKey, env);
    return env.data;
  } catch {
    removeFromStorage(storageKey);
    return null;
  }
}

function writeEntry<T>(
  ownerKey: string | null | undefined,
  key: string,
  data: T,
): void {
  if (!ownerKey || !isSharedCacheEnabled()) return;
  const compositeKey = buildCompositeKey(ownerKey, key);
  const storageKey = buildStorageKey(compositeKey);
  const env: CacheEnvelope<T> = {
    v: 1,
    savedAt: Date.now(),
    data,
  };
  memoryCache.set(compositeKey, env);

  const storage = getLocalStorageSafe();
  if (!storage) return;

  try {
    const serialized = JSON.stringify(env);
    if (serialized.length > SCREEN_CACHE_MAX_ENTRY_BYTES) {
      // Avoid blowing localStorage quota with oversized payloads.
      removeFromStorage(storageKey);
      return;
    }
    storage.setItem(storageKey, serialized);
  } catch {
    // Ignore quota / private-browsing / serialization errors.
  }
}

function removeEntry(ownerKey: string | null | undefined, key: string): void {
  if (!ownerKey) return;
  const compositeKey = buildCompositeKey(ownerKey, key);
  memoryCache.delete(compositeKey);
  removeFromStorage(buildStorageKey(compositeKey));
}

function clearByPrefix(compositePrefix: string): void {
  for (const k of Array.from(memoryCache.keys())) {
    if (k.startsWith(compositePrefix)) {
      memoryCache.delete(k);
    }
  }
  const storage = getLocalStorageSafe();
  if (!storage) return;
  const fullPrefix = `${STORAGE_PREFIX}${compositePrefix}`;
  try {
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const k = storage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        storage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage access errors.
  }
}

/**
 * Clear cached screen data for a single owner, or for all owners when omitted.
 */
export function clearScreenCache(ownerKey?: string | null): void {
  if (ownerKey && ownerKey.trim()) {
    clearByPrefix(`${encodeURIComponent(ownerKey.trim())}:`);
    return;
  }
  memoryCache.clear();
  const storage = getLocalStorageSafe();
  if (!storage) return;
  try {
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const k = storage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        storage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage access errors.
  }
}

/**
 * Clear cached archive entries for a specific owner (used after permanent deletions).
 */
export function clearCachedArchive(ownerKey: string | null | undefined): void {
  if (!ownerKey) return;
  clearByPrefix(`${encodeURIComponent(ownerKey)}:archive:`);
}

// --- Operator Store ---

const OPERATOR_STORE_CACHE_OWNER = '@operator';

export function readCachedStore(): Store | null {
  return readEntry<Store>(OPERATOR_STORE_CACHE_OWNER, 'store');
}

export function writeCachedStore(store: Store): void {
  writeEntry(OPERATOR_STORE_CACHE_OWNER, 'store', store);
}

export function clearCachedStore(): void {
  removeEntry(OPERATOR_STORE_CACHE_OWNER, 'store');
}

// --- Queues & Active Queue ID ---

export function readCachedQueues(ownerKey: string | null | undefined): MainQueue[] | null {
  return readEntry<MainQueue[]>(ownerKey, 'queues');
}

export function writeCachedQueues(
  ownerKey: string | null | undefined,
  queues: MainQueue[],
): void {
  writeEntry(ownerKey, 'queues', queues);
}

export function readCachedActiveQueueId(ownerKey: string | null | undefined): string | null {
  return readEntry<string | null>(ownerKey, 'activeQueueId');
}

export function writeCachedActiveQueueId(
  ownerKey: string | null | undefined,
  queueId: string | null,
): void {
  writeEntry(ownerKey, 'activeQueueId', queueId);
}

// --- Queue State ---

export function readCachedQueueState(
  ownerKey: string | null | undefined,
  queueId: string,
): QueueStateResponse | null {
  if (!queueId) return null;
  return readEntry<QueueStateResponse>(ownerKey, `queueState:${queueId}`);
}

export function writeCachedQueueState(
  ownerKey: string | null | undefined,
  queueId: string,
  state: QueueStateResponse,
): void {
  if (!queueId) return;
  writeEntry(ownerKey, `queueState:${queueId}`, state);
}

// --- Catalog ---

export function readCachedCatalog(ownerKey: string | null | undefined): CatalogSnapshot | null {
  return readEntry<CatalogSnapshot>(ownerKey, 'catalog');
}

export function writeCachedCatalog(
  ownerKey: string | null | undefined,
  catalog: CatalogSnapshot,
): void {
  writeEntry(ownerKey, 'catalog', catalog);
}

// --- Teams & Team Detail ---

export function readCachedTeams(ownerKey: string | null | undefined): TeamsListResponse | null {
  return readEntry<TeamsListResponse>(ownerKey, 'teams');
}

export function writeCachedTeams(
  ownerKey: string | null | undefined,
  teams: TeamsListResponse,
): void {
  writeEntry(ownerKey, 'teams', teams);
}

export function readCachedTeamDetail(
  ownerKey: string | null | undefined,
  teamId: string,
): TeamDetailResponse | null {
  if (!teamId) return null;
  return readEntry<TeamDetailResponse>(ownerKey, `teamDetail:${teamId}`);
}

export function writeCachedTeamDetail(
  ownerKey: string | null | undefined,
  teamId: string,
  detail: TeamDetailResponse,
): void {
  if (!teamId) return;
  writeEntry(ownerKey, `teamDetail:${teamId}`, detail);
}

export function removeCachedTeamDetail(
  ownerKey: string | null | undefined,
  teamId: string,
): void {
  if (!teamId) return;
  removeEntry(ownerKey, `teamDetail:${teamId}`);
}

// --- Hub (Reports) ---

export function readCachedHubEntry(
  ownerKey: string | null | undefined,
  periodOrKey: string,
): HubCacheEntry | null {
  if (!periodOrKey) return null;
  return readEntry<HubCacheEntry>(ownerKey, `hub:${periodOrKey}`);
}

export function writeCachedHubEntry(
  ownerKey: string | null | undefined,
  periodOrKey: string,
  entry: HubCacheEntry,
): void {
  if (!periodOrKey) return;
  writeEntry(ownerKey, `hub:${periodOrKey}`, entry);
}

/**
 * Clear cached Hub/Reports entries for a specific owner (used after completing
 * or mutating tickets so Reports immediately reflects fresh sales & served counts).
 */
export function clearCachedHub(ownerKey: string | null | undefined): void {
  if (!ownerKey) return;
  clearByPrefix(`${encodeURIComponent(ownerKey)}:hub:`);
}

// --- Archive ---

export function readCachedArchiveEntry(
  ownerKey: string | null | undefined,
  key: string,
): ArchiveCacheEntry | null {
  if (!key) return null;
  return readEntry<ArchiveCacheEntry>(ownerKey, `archive:${key}`);
}

export function writeCachedArchiveEntry(
  ownerKey: string | null | undefined,
  key: string,
  entry: ArchiveCacheEntry,
): void {
  if (!key) return;
  writeEntry(ownerKey, `archive:${key}`, entry);
}
