'use client';

import {
  ARCHIVE_LIMITS,
  t,
  type ArchiveRepository,
  type ArchivedQueue,
  type ArchivedTicket,
  type CurrencyCode,
  type GuestArchivedPass,
  type LocaleCode,
  type ThemePalette,
  type Ticket,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  buildReceiptOptionsFromTicket,
  capacitorPrinterBridge,
  pickPrinter,
  type QalartPrinterBridge,
} from '@/lib/printer';
import { useBackHandler } from '@/lib/motion';
import {
  deleteGuestArchivedPasses,
  loadGuestArchivedPasses,
  loadPrinterConfig,
} from '@/lib/storage';
import {
  clearCachedArchive,
  readCachedArchiveEntry,
  writeCachedArchiveEntry,
  type ArchiveCacheEntry,
} from '@/lib/screen-cache';
import {
  V3ArchiveScreen,
  type ArchiveTab,
  type V3ArchiveInspector,
} from '@/v3/screens/archive';

export type { ArchiveCacheEntry, ArchiveTab };

const ARCHIVE_CACHE_TTL_MS = 5 * 60_000;

export interface ArchiveViewProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  currency: CurrencyCode;
  storeName: string;
  storePhone?: string;
  storeAddress?: string;
  receiptFooter?: string;
  /** The store's shared printer, used when this phone has none of its own. */
  storePrinter?: { printerIp?: string | null; printerPort?: number | null } | null;
  archiveRepository?: ArchiveRepository;
  archiveCacheRef?: MutableRefObject<Map<string, ArchiveCacheEntry>>;
  cacheOwnerKey?: string | null;
  printerBridge?: QalartPrinterBridge;
  theme?: ThemePalette;
  isDark?: boolean;
  specialty?: string;
  onBack: () => void;
}

function normSearch(value: string): string {
  return value.trim().toLowerCase();
}

function archivedTicketToTicket(at: ArchivedTicket): Ticket {
  return {
    id: at.id,
    queueId: at.queueId,
    subQueueId: at.subQueueId,
    ticketSeq: at.ticketSeq,
    eventSeq: 1,
    code: at.code,
    status: at.status,
    guestDeviceId: 'archived',
    guestName: at.guestName,
    locale: 'en',
    alarmMode: false,
    calledByIdentity: at.calledByIdentity,
    orderItems: at.orderItems,
    orderTotalMinor: at.orderTotalMinor,
    createdAtMs: at.createdAtMs,
    calledAtMs: at.calledAtMs,
    enRouteAtMs: at.enRouteAtMs,
    completedAtMs: at.completedAtMs,
    cancelledAtMs: at.cancelledAtMs,
    sortOrder: at.ticketSeq,
  };
}

function guestPassToTicket(pass: GuestArchivedPass): Ticket {
  return {
    id: pass.id,
    queueId: pass.queueCode,
    subQueueId: null,
    ticketSeq: 1,
    eventSeq: 1,
    code: pass.ticketCode,
    status: pass.status === 'cancelled' ? 'cancelled' : 'completed',
    guestDeviceId: 'guest',
    guestName: pass.guestName,
    locale: 'en',
    alarmMode: false,
    calledByIdentity: pass.calledByIdentity,
    orderItems: pass.orderItems,
    orderTotalMinor: pass.orderTotalMinor,
    createdAtMs: pass.createdAtMs,
    calledAtMs: null,
    enRouteAtMs: null,
    completedAtMs: pass.status === 'completed' ? pass.endedAtMs : null,
    cancelledAtMs: pass.status === 'cancelled' ? pass.endedAtMs : null,
    sortOrder: 1,
  };
}

/**
 * Thin container owning Archive repository fetching, caching, search debounce,
 * deletion, and receipt printing; markup lives in `V3ArchiveScreen`.
 */
export function ArchiveView({
  role,
  locale,
  currency,
  storeName,
  storePhone,
  storeAddress,
  receiptFooter,
  storePrinter,
  archiveRepository,
  archiveCacheRef,
  cacheOwnerKey = null,
  printerBridge = capacitorPrinterBridge,
  theme,
  isDark,
  specialty,
  onBack,
}: ArchiveViewProps) {
  const isGuest = role === 'guest';
  const [tab, setTab] = useState<ArchiveTab>('queues');
  const [drillQueue, setDrillQueue] = useState<ArchivedQueue | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const loadSeqRef = useRef(0);

  const initialCacheKey = isGuest ? 'guest' : 'queues:';
  const initialArchiveCache =
    archiveCacheRef?.current.get(initialCacheKey) ??
    readCachedArchiveEntry(cacheOwnerKey, initialCacheKey) ??
    undefined;
  const initialTicketsCache = !isGuest
    ? (archiveCacheRef?.current.get('tickets:') ??
        readCachedArchiveEntry(cacheOwnerKey, 'tickets:') ??
        undefined)
    : undefined;
  const [queues, setQueues] = useState<ArchivedQueue[]>(
    () => initialArchiveCache?.queues ?? [],
  );
  const [queuesTotalCount, setQueuesTotalCount] = useState<number | undefined>(() =>
    !isGuest && initialArchiveCache?.queues ? initialArchiveCache.queues.length : undefined,
  );
  const [tickets, setTickets] = useState<ArchivedTicket[]>(
    () => initialArchiveCache?.tickets ?? initialTicketsCache?.tickets ?? [],
  );
  const [ticketsTotalCount, setTicketsTotalCount] = useState<number | undefined>(() =>
    !isGuest && (initialArchiveCache?.tickets ?? initialTicketsCache?.tickets)
      ? (initialArchiveCache?.tickets ?? initialTicketsCache?.tickets)!.length
      : undefined,
  );
  const [guestPasses, setGuestPasses] = useState<GuestArchivedPass[]>(
    () => initialArchiveCache?.guestPasses ?? [],
  );

  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [inspector, setInspector] = useState<V3ArchiveInspector>(null);

  const activeDeleteKind: ArchiveTab = isGuest
    ? 'tickets'
    : drillQueue
      ? 'tickets'
      : tab;

  // Debounce server-side archive search so archives beyond the initial 50/100 page stay searchable.
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [debouncedSearch, search]);

  const loadData = useCallback(async (force = false) => {
    const seq = ++loadSeqRef.current;
    const query = debouncedSearch || undefined;
    const cacheKey = isGuest
      ? 'guest'
      : drillQueue
        ? `q:${drillQueue.id}:${query ?? ''}`
        : `${tab}:${query ?? ''}`;
    const cached =
      archiveCacheRef?.current.get(cacheKey) ??
      readCachedArchiveEntry(cacheOwnerKey, cacheKey) ??
      undefined;
    if (!force && cached && Date.now() - cached.fetchedAt < ARCHIVE_CACHE_TTL_MS) {
      if (isGuest && cached.guestPasses) setGuestPasses(cached.guestPasses);
      else if (drillQueue && cached.tickets) setTickets(cached.tickets);
      else if (tab === 'queues' && cached.queues) {
        setQueues(cached.queues);
        if (!query) setQueuesTotalCount(cached.queues.length);
      } else if (cached.tickets) {
        setTickets(cached.tickets);
        if (!query) setTicketsTotalCount(cached.tickets.length);
      }
      setError(null);
      setLoading(false);
      return;
    }

    if (cached) {
      if (isGuest && cached.guestPasses) setGuestPasses(cached.guestPasses);
      else if (drillQueue && cached.tickets) setTickets(cached.tickets);
      else if (tab === 'queues' && cached.queues) {
        setQueues(cached.queues);
        if (!query) setQueuesTotalCount(cached.queues.length);
      } else if (cached.tickets) {
        setTickets(cached.tickets);
        if (!query) setTicketsTotalCount(cached.tickets.length);
      }
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      if (isGuest) {
        const localPasses = await loadGuestArchivedPasses();
        if (seq !== loadSeqRef.current) return;
        const entry: ArchiveCacheEntry = { guestPasses: localPasses, fetchedAt: Date.now() };
        archiveCacheRef?.current.set(cacheKey, entry);
        writeCachedArchiveEntry(cacheOwnerKey, cacheKey, entry);
        setGuestPasses(localPasses);
      } else if (archiveRepository) {
        if (drillQueue) {
          const res = await archiveRepository.listArchivedQueueTickets(drillQueue.id, {
            ...(query ? { q: query } : {}),
            limit: ARCHIVE_LIMITS.defaultTicketListLimit,
          });
          if (seq !== loadSeqRef.current) return;
          const entry: ArchiveCacheEntry = { tickets: res.tickets, fetchedAt: Date.now() };
          archiveCacheRef?.current.set(cacheKey, entry);
          writeCachedArchiveEntry(cacheOwnerKey, cacheKey, entry);
          setTickets(res.tickets);
        } else if (tab === 'queues') {
          const res = await archiveRepository.listArchivedQueues({
            ...(query ? { q: query } : {}),
            limit: ARCHIVE_LIMITS.defaultQueueListLimit,
          });
          if (seq !== loadSeqRef.current) return;
          const entry: ArchiveCacheEntry = { queues: res.queues, fetchedAt: Date.now() };
          archiveCacheRef?.current.set(cacheKey, entry);
          writeCachedArchiveEntry(cacheOwnerKey, cacheKey, entry);
          setQueues(res.queues);
          if (!query) setQueuesTotalCount(res.queues.length);
        } else {
          const res = await archiveRepository.listArchivedTickets({
            ...(query ? { q: query } : {}),
            limit: ARCHIVE_LIMITS.defaultTicketListLimit,
          });
          if (seq !== loadSeqRef.current) return;
          const entry: ArchiveCacheEntry = { tickets: res.tickets, fetchedAt: Date.now() };
          archiveCacheRef?.current.set(cacheKey, entry);
          writeCachedArchiveEntry(cacheOwnerKey, cacheKey, entry);
          setTickets(res.tickets);
          if (!query) setTicketsTotalCount(res.tickets.length);
        }
      }
    } catch {
      if (seq !== loadSeqRef.current) return;
      if (!cached) {
        setError(t(locale, 'archive.loadError'));
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [archiveCacheRef, archiveRepository, cacheOwnerKey, debouncedSearch, drillQueue, isGuest, locale, tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Keep both tab chip counts populated on initial operator load.
  useEffect(() => {
    if (isGuest || !archiveRepository || drillQueue) return;
    if (tab === 'queues' && ticketsTotalCount === undefined) {
      if (typeof archiveRepository.listArchivedTickets !== 'function') return undefined;
      let active = true;
      void archiveRepository
        .listArchivedTickets({ limit: ARCHIVE_LIMITS.defaultTicketListLimit })
        .then((res) => {
          if (!active) return;
          const entry: ArchiveCacheEntry = { tickets: res.tickets, fetchedAt: Date.now() };
          archiveCacheRef?.current.set('tickets:', entry);
          writeCachedArchiveEntry(cacheOwnerKey, 'tickets:', entry);
          setTicketsTotalCount(res.tickets.length);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }
    if (tab === 'tickets' && queuesTotalCount === undefined) {
      if (typeof archiveRepository.listArchivedQueues !== 'function') return undefined;
      let active = true;
      void archiveRepository
        .listArchivedQueues({ limit: ARCHIVE_LIMITS.defaultQueueListLimit })
        .then((res) => {
          if (!active) return;
          const entry: ArchiveCacheEntry = { queues: res.queues, fetchedAt: Date.now() };
          archiveCacheRef?.current.set('queues:', entry);
          writeCachedArchiveEntry(cacheOwnerKey, 'queues:', entry);
          setQueuesTotalCount(res.queues.length);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [archiveCacheRef, archiveRepository, cacheOwnerKey, drillQueue, isGuest, queuesTotalCount, tab, ticketsTotalCount]);

  const needle = normSearch(search);

  const visibleQueues = useMemo(() => {
    if (!needle) return queues;
    return queues.filter(
      (q) =>
        normSearch(q.code).includes(needle) ||
        normSearch(q.name).includes(needle),
    );
  }, [needle, queues]);

  const visibleTickets = useMemo(() => {
    if (!needle) return tickets;
    return tickets.filter(
      (tk) =>
        normSearch(tk.code).includes(needle) ||
        normSearch(tk.queueCode).includes(needle) ||
        normSearch(tk.guestName).includes(needle) ||
        normSearch(tk.queueName).includes(needle),
    );
  }, [needle, tickets]);

  const visibleGuestPasses = useMemo(() => {
    if (!needle) return guestPasses;
    return guestPasses.filter(
      (p) =>
        normSearch(p.ticketCode).includes(needle) ||
        normSearch(p.queueCode).includes(needle) ||
        normSearch(p.queueName).includes(needle) ||
        normSearch(p.storeName).includes(needle) ||
        normSearch(p.guestName).includes(needle),
    );
  }, [guestPasses, needle]);

  const currentListCount = isGuest
    ? guestPasses.length
    : drillQueue || tab === 'tickets'
      ? tickets.length
      : queues.length;

  const visibleListIds = isGuest
    ? visibleGuestPasses.map((p) => p.id)
    : drillQueue || tab === 'tickets'
      ? visibleTickets.map((tk) => tk.id)
      : visibleQueues.map((q) => q.id);

  const allVisibleSelected =
    visibleListIds.length > 0 && visibleListIds.every((id) => selectedIds.includes(id));

  const switchTab = (next: ArchiveTab) => {
    if (next === tab && !drillQueue) return;
    setTab(next);
    setDrillQueue(null);
    setSelecting(false);
    setSelectedIds([]);
    setSearch('');
    setDebouncedSearch('');
    setToastMsg(null);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const enterSelectWith = (id: string) => {
    setSelecting(true);
    setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleListIds);
    }
    setSelecting(true);
  };

  const handleConfirmDelete = async () => {
    if (selectedIds.length === 0) {
      setConfirmDeleteOpen(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (isGuest) {
        const next = await deleteGuestArchivedPasses(selectedIds);
        setGuestPasses(next);
        archiveCacheRef?.current.clear();
        clearCachedArchive(cacheOwnerKey);
      } else if (archiveRepository) {
        if (activeDeleteKind === 'queues') {
          const res = await archiveRepository.deleteArchivedQueues(selectedIds);
          const deletedSet = new Set(res.deletedIds);
          setQueues((prev) => prev.filter((q) => !deletedSet.has(q.id)));
          setQueuesTotalCount((prev) =>
            prev === undefined ? prev : Math.max(0, prev - deletedSet.size),
          );
          archiveCacheRef?.current.clear();
          clearCachedArchive(cacheOwnerKey);
        } else {
          const res = await archiveRepository.deleteArchivedTickets(selectedIds);
          const deletedSet = new Set(res.deletedIds);
          setTickets((prev) => prev.filter((tk) => !deletedSet.has(tk.id)));
          setTicketsTotalCount((prev) =>
            prev === undefined ? prev : Math.max(0, prev - deletedSet.size),
          );
          archiveCacheRef?.current.clear();
          clearCachedArchive(cacheOwnerKey);
        }
      }
      setToastMsg({
        kind: 'ok',
        text: `${selectedIds.length} · ${t(locale, 'archive.deletedToast')}`,
      });
      setSelectedIds([]);
      setSelecting(false);
      setConfirmDeleteOpen(false);
    } catch {
      setError(t(locale, 'archive.deleteError'));
      setConfirmDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handlePrintTicket = async (tk: ArchivedTicket) => {
    setBusy(true);
    setToastMsg(null);
    try {
      const printerCfg = await loadPrinterConfig();
      const opts = buildReceiptOptionsFromTicket({
        storeName: storeName || t(locale, 'app.name'),
        ...(storePhone ? { storePhone } : {}),
        ...(storeAddress ? { storeAddress } : {}),
        ...(receiptFooter ? { receiptFooter } : {}),
        queueName: tk.queueName,
        subQueueName: tk.subQueueName,
        currency,
        locale,
        ticket: archivedTicketToTicket(tk),
        ...pickPrinter(printerCfg, storePrinter),
      });
      const res = await printerBridge.printReceipt(opts);
      // Without a thermal printer Android's print page is open now, and nothing was printed yet.
      if (res.ok && res.mode === 'pdf') return;
      setToastMsg({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `${t(locale, 'archive.receiptReady')} · \u2068${tk.code.replace(/^#/, '')}\u2069`
          : res.error || t(locale, 'archive.receiptFailed'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePrintGuestPass = async (pass: GuestArchivedPass) => {
    setBusy(true);
    setToastMsg(null);
    try {
      const printerCfg = await loadPrinterConfig();
      const opts = buildReceiptOptionsFromTicket({
        storeName: pass.storeName || pass.queueName,
        queueName: pass.queueName,
        subQueueName: pass.subQueueName,
        currency: pass.currency || currency,
        locale,
        ticket: guestPassToTicket(pass),
        ...pickPrinter(printerCfg, storePrinter),
      });
      const res = await printerBridge.printReceipt(opts);
      // Without a thermal printer Android's print page is open now, and nothing was printed yet.
      if (res.ok && res.mode === 'pdf') return;
      setToastMsg({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `${t(locale, 'archive.receiptReady')} · \u2068${pass.ticketCode.replace(/^#/, '')}\u2069`
          : res.error || t(locale, 'archive.receiptFailed'),
      });
    } finally {
      setBusy(false);
    }
  };

  useBackHandler(selecting, () => {
    setSelecting(false);
    setSelectedIds([]);
  });

  const handleBack = () => {
    if (drillQueue) {
      setDrillQueue(null);
      setSelecting(false);
      setSelectedIds([]);
      setSearch('');
      setDebouncedSearch('');
      setToastMsg(null);
      return;
    }
    onBack();
  };

  return (
    <V3ArchiveScreen
      role={role}
      locale={locale}
      currency={currency}
      tab={tab}
      drillQueue={drillQueue}
      search={search}
      debouncedSearch={debouncedSearch}
      loading={loading}
      busy={busy}
      error={error}
      toastMsg={toastMsg}
      visibleQueues={visibleQueues}
      visibleTickets={visibleTickets}
      visibleGuestPasses={visibleGuestPasses}
      allQueuesCount={queuesTotalCount}
      allTicketsCount={ticketsTotalCount}
      currentListCount={currentListCount}
      visibleListIds={visibleListIds}
      allVisibleSelected={allVisibleSelected}
      selecting={selecting}
      selectedIds={selectedIds}
      confirmDeleteOpen={confirmDeleteOpen}
      inspector={inspector}
      activeDeleteKind={activeDeleteKind}
      theme={theme}
      isDark={isDark}
      specialty={specialty}
      onBack={handleBack}
      onSwitchTab={switchTab}
      onSearchChange={setSearch}
      onClearSearch={() => {
        setSearch('');
        setDebouncedSearch('');
      }}
      onEnterSelect={() => setSelecting(true)}
      onDoneSelect={() => {
        setSelecting(false);
        setSelectedIds([]);
      }}
      onEnterSelectWith={enterSelectWith}
      onToggleSelectId={toggleSelectId}
      onSetSelectedIds={setSelectedIds}
      onToggleSelectAll={toggleSelectAll}
      onOpenConfirmDelete={() => setConfirmDeleteOpen(true)}
      onCloseConfirmDelete={() => setConfirmDeleteOpen(false)}
      onConfirmDelete={() => void handleConfirmDelete()}
      onInspect={setInspector}
      onDrillIntoQueue={(target) => {
        setInspector(null);
        setDrillQueue(target);
        setSelecting(false);
        setSelectedIds([]);
        setSearch('');
      }}
      onPrintTicket={(tk) => void handlePrintTicket(tk)}
      onPrintGuestPass={(pass) => void handlePrintGuestPass(pass)}
    />
  );
}
