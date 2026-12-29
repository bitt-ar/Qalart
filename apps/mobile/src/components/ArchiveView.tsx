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
  type Ticket,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  buildReceiptOptionsFromTicket,
  capacitorPrinterBridge,
  formatMoneyText,
  type QalartPrinterBridge,
} from '@/lib/printer';
import {
  deleteGuestArchivedPasses,
  loadGuestArchivedPasses,
  loadPrinterConfig,
} from '@/lib/storage';
import { closeSubScreen } from '@/lib/motion';
import {
  clearCachedArchive,
  readCachedArchiveEntry,
  writeCachedArchiveEntry,
  type ArchiveCacheEntry,
} from '@/lib/screen-cache';
import { QFoodArt, QIcon, QScene } from './QalartArt';
import { RealQrCode } from './RealQrCode';
import { buildJoinQrPayload } from '@/lib/qr-encode';

export type ArchiveTab = 'queues' | 'tickets';

export type { ArchiveCacheEntry };

const ARCHIVE_CACHE_TTL_MS = 5 * 60_000;

export interface ArchiveViewProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  currency: CurrencyCode;
  storeName: string;
  storePhone?: string;
  storeAddress?: string;
  receiptFooter?: string;
  archiveRepository?: ArchiveRepository;
  archiveCacheRef?: MutableRefObject<Map<string, ArchiveCacheEntry>>;
  cacheOwnerKey?: string | null;
  printerBridge?: QalartPrinterBridge;
  onBack: () => void;
}

type InspectorState =
  | { kind: 'queue'; queue: ArchivedQueue }
  | { kind: 'queue_qr'; code: string; name: string }
  | { kind: 'ticket'; ticket: ArchivedTicket }
  | { kind: 'guest_pass'; pass: GuestArchivedPass }
  | null;

function formatShortStamp(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function normSearch(value: string): string {
  return value.trim().toLowerCase();
}

const VALID_ARCHIVE_FOODS = new Set([
  'matcha_cup',
  'coffee_cup',
  'tea_pot',
  'croissant',
  'bread_loaf',
  'baguette',
  'burger',
  'layer_cake',
  'juice_glass',
] as const);

function resolveFoodArt(raw: string | null | undefined) {
  return raw && VALID_ARCHIVE_FOODS.has(raw as never)
    ? (raw as
        | 'matcha_cup'
        | 'coffee_cup'
        | 'tea_pot'
        | 'croissant'
        | 'bread_loaf'
        | 'baguette'
        | 'burger'
        | 'layer_cake'
        | 'juice_glass')
    : 'coffee_cup';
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
 * Exact 1:1 `renderArchive` sub-screen from `E:\code\Qalart\qalart-app.html` (L10660–10920, L11320–11440).
 * - Hides `.top-bar` & `.bottom-nav`; renders `.sub-top` (`← Archive`) only.
 * - ZERO `×` close buttons on bottom sheets/dialogs (scrim + Escape dismiss).
 * - Operator: read-only closed Main Queues & past Tickets via `ArchiveRepository`,
 *   drill-down per queue, offline QR view, 80mm receipt reprint via `QalartPrinter`,
 *   and multi-select permanent delete with confirmation sheet.
 * - Guest: local read-only past passes from `@capacitor/preferences` with search & multi-select delete.
 */
export function ArchiveView({
  role,
  locale,
  currency,
  storeName,
  storePhone,
  storeAddress,
  receiptFooter,
  archiveRepository,
  archiveCacheRef,
  cacheOwnerKey = null,
  printerBridge = capacitorPrinterBridge,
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
  const [tickets, setTickets] = useState<ArchivedTicket[]>(
    () => initialArchiveCache?.tickets ?? initialTicketsCache?.tickets ?? [],
  );
  const [guestPasses, setGuestPasses] = useState<GuestArchivedPass[]>(
    () => initialArchiveCache?.guestPasses ?? [],
  );

  const [selecting, setSelecting] = useState(false);
  const screenRef = useRef<HTMLElement | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [inspector, setInspector] = useState<InspectorState>(null);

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
      else if (tab === 'queues' && cached.queues) setQueues(cached.queues);
      else if (cached.tickets) setTickets(cached.tickets);
      setError(null);
      setLoading(false);
      return;
    }

    if (cached) {
      if (isGuest && cached.guestPasses) setGuestPasses(cached.guestPasses);
      else if (drillQueue && cached.tickets) setTickets(cached.tickets);
      else if (tab === 'queues' && cached.queues) setQueues(cached.queues);
      else if (cached.tickets) setTickets(cached.tickets);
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

  // Escape closes dialogs/sheets strictly in top-down order.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDeleteOpen) {
        if (!busy) setConfirmDeleteOpen(false);
      } else if (inspector) {
        setInspector(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, confirmDeleteOpen, inspector]);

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
          archiveCacheRef?.current.clear();
          clearCachedArchive(cacheOwnerKey);
        } else {
          const res = await archiveRepository.deleteArchivedTickets(selectedIds);
          const deletedSet = new Set(res.deletedIds);
          setTickets((prev) => prev.filter((tk) => !deletedSet.has(tk.id)));
          archiveCacheRef?.current.clear();
          clearCachedArchive(cacheOwnerKey);
        }
      }
      setToastMsg({ kind: 'ok', text: `${selectedIds.length} · ${t(locale, 'archive.deletedToast')}` });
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
        ...(printerCfg.printerIp ? { printerIp: printerCfg.printerIp } : {}),
        printerPort: printerCfg.printerPort,
      });
      const res = await printerBridge.printReceipt(opts);
      setToastMsg({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `${t(locale, 'archive.receiptReady')} · ${tk.code}`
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
        ...(printerCfg.printerIp ? { printerIp: printerCfg.printerIp } : {}),
        printerPort: printerCfg.printerPort,
      });
      const res = await printerBridge.printReceipt(opts);
      setToastMsg({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `${t(locale, 'archive.receiptReady')} · ${pass.ticketCode}`
          : res.error || t(locale, 'archive.receiptFailed'),
      });
    } finally {
      setBusy(false);
    }
  };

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
    closeSubScreen(screenRef.current, onBack);
  };

  const isTicketList = Boolean(isGuest || drillQueue || tab === 'tickets');
  const itemWord =
    locale === 'en' && visibleListIds.length === 1
      ? isTicketList
        ? 'ticket'
        : 'queue'
      : isTicketList
        ? t(locale, 'archive.tabTickets').toLowerCase()
        : t(locale, 'archive.tabQueues').toLowerCase();

  return (
    <section ref={screenRef} className="screen" id="screen-archive" data-testid="archive-screen">
      <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr auto' }}>
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={handleBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">
          {drillQueue ? drillQueue.name : t(locale, 'drawer.archive')}
        </h2>
        <div className="sub-act">
          {selecting ? (
            <button
              type="button"
              className="mini-pill hub-pill-on"
              style={{ height: 36, padding: '0 12px' }}
              data-testid="archive-done-select"
              onClick={() => {
                setSelecting(false);
                setSelectedIds([]);
              }}
            >
              {t(locale, 'archive.done')}
            </button>
          ) : currentListCount > 0 ? (
            <button
              type="button"
              className="mini-pill"
              style={{ height: 36, padding: '0 12px' }}
              data-testid="archive-enter-select"
              onClick={() => setSelecting(true)}
            >
              {t(locale, 'archive.select')}
            </button>
          ) : null}
        </div>
      </div>

      {!isGuest && !drillQueue && (
        <div className="aui-tabs" id="archiveTabs" role="tablist" style={{ marginBottom: 10 }}>
          <span
            className="aui-thumb"
            style={{
              width: 'calc(50% - 4px)',
              transform: tab === 'tickets' ? 'translateX(100%)' : 'translateX(0%)',
            }}
          />
          <button
            type="button"
            role="tab"
            className={`aui-tab${tab === 'queues' ? ' active' : ''}`}
            aria-selected={tab === 'queues'}
            data-testid="archive-tab-queues"
            onClick={() => switchTab('queues')}
          >
            {t(locale, 'archive.tabQueues')}
          </button>
          <button
            type="button"
            role="tab"
            className={`aui-tab${tab === 'tickets' ? ' active' : ''}`}
            aria-selected={tab === 'tickets'}
            data-testid="archive-tab-tickets"
            onClick={() => switchTab('tickets')}
          >
            {t(locale, 'archive.tabTickets')}
          </button>
        </div>
      )}

      {drillQueue && (
        <div className="card" style={{ marginBottom: 10 }}>
          <div className="row-between">
            <span className="code-chip num">{drillQueue.code}</span>
            <span className="chip">{t(locale, 'archive.readOnly')}</span>
          </div>
          <div className="tk-grid" style={{ margin: '10px 0 8px' }}>
            <div className="tk-stat">
              <div className="k">{t(locale, 'archive.servedLabel')}</div>
              <div className="v num">{drillQueue.servedCount}</div>
            </div>
            <div className="tk-stat">
              <div className="k">{t(locale, 'archive.capacityLabel')}</div>
              <div className="v num">{drillQueue.capacity ?? '∞'}</div>
            </div>
            <div className="tk-stat">
              <div className="k">{t(locale, 'archive.issuedLabel')}</div>
              <div className="v num">{drillQueue.issuedCount}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn soft sheet-full aui-ripple"
            data-testid="archive-drill-qr-btn"
            onClick={() =>
              setInspector({ kind: 'queue_qr', code: drillQueue.code, name: drillQueue.name })
            }
          >
            <QIcon name="qr" size={16} />
            <span>{t(locale, 'archive.queueQr')}</span>
          </button>
        </div>
      )}

      <div className="search-pill hub-search">
        <QIcon name="search" size={18} />
        <input
          id="archiveSearch"
          type="text"
          maxLength={ARCHIVE_LIMITS.maxSearchLength}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={t(locale, 'archive.searchPlaceholder')}
          aria-label={t(locale, 'archive.searchPlaceholder')}
          data-testid="archive-search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          type="button"
          className={`hub-search-x${search ? '' : ' is-hidden'}`}
          aria-label={t(locale, 'archive.clearSearch')}
          data-testid="archive-search-clear"
          onClick={() => {
            setSearch('');
            setDebouncedSearch('');
          }}
        >
          <QIcon name="close" size={15} />
        </button>
      </div>

      {error && (
        <div className="info-banner danger" role="alert" style={{ marginBottom: 10 }}>
          {error}
        </div>
      )}

      {toastMsg && (
        <div
          className={`info-banner ${toastMsg.kind === 'ok' ? 'mint' : 'danger'}`}
          role="status"
          data-testid="archive-status-banner"
          style={{ marginBottom: 10 }}
        >
          {toastMsg.text}
        </div>
      )}

      {loading ? (
        <div className="card well empty-mini" role="status">
          …
        </div>
      ) : currentListCount === 0 && !debouncedSearch ? (
        <div className="empty-state aui-stagger">
          <div className="empty-art">
            <QScene name="empty_archive" />
          </div>
          <div className="empty-title">
            {isGuest
              ? t(locale, 'archive.emptyPassesTitle')
              : drillQueue || tab === 'tickets'
                ? t(locale, 'archive.emptyTicketsTitle')
                : t(locale, 'archive.emptyTitle')}
          </div>
          <div className="empty-text">{t(locale, 'archive.emptyBody')}</div>
        </div>
      ) : (
        <>
          {selecting && (
            <div className="hub-bulk aui-stagger" data-testid="archive-bulk-bar">
              <button
                type="button"
                className="mini-pill"
                data-testid="archive-select-all-btn"
                onClick={toggleSelectAll}
              >
                {allVisibleSelected
                  ? t(locale, 'archive.clearAll')
                  : t(locale, 'archive.selectAll')}
              </button>
              <button
                type="button"
                className="btn danger aui-ripple"
                data-testid="archive-delete-selected-btn"
                disabled={selectedIds.length === 0 || busy}
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <QIcon name="trash" size={14} />
                <span>
                  {t(locale, 'archive.deleteSelected')} ({selectedIds.length})
                </span>
              </button>
            </div>
          )}

          <p className="q-meta num">
            <span id="archiveCount">
              {visibleListIds.length} {itemWord}
            </span>{' '}
            ·{' '}
            {selecting
              ? `${selectedIds.length} ${t(locale, 'archive.selectedLabel')}`
              : t(locale, 'archive.holdToSelect')}
          </p>

          <div className="stack aui-stagger" id="archiveItems" style={{ gap: 10 }}>
            {isGuest
              ? visibleGuestPasses.map((pass) => {
                  const isSel = selectedIds.includes(pass.id);
                  return (
                    <button
                      key={pass.id}
                      type="button"
                      className="row-card archive-row"
                      data-testid={`archive-pass-row-${pass.id}`}
                      onClick={() => {
                        if (selecting) toggleSelectId(pass.id);
                        else setInspector({ kind: 'guest_pass', pass });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        enterSelectWith(pass.id);
                      }}
                    >
                      <span className="row-sq bg-butter">
                        <QIcon name="ticket" size={20} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">
                          {pass.ticketCode} · {pass.storeName || pass.queueName}
                        </span>
                        <span className="row-sub">
                          {pass.queueCode} · {formatShortStamp(pass.endedAtMs)} ·{' '}
                          {pass.status === 'cancelled'
                            ? t(locale, 'archive.statusCancelled')
                            : pass.status === 'closed'
                              ? t(locale, 'archive.statusClosed')
                              : t(locale, 'archive.statusCompleted')}
                        </span>
                      </span>
                      {selecting ? (
                        <span className={`aui-chk${isSel ? ' on' : ''}`} data-on={isSel}>
                          <svg viewBox="0 0 24 24">
                            <path d="M5 12.5 9.5 17 19 7.5" />
                          </svg>
                        </span>
                      ) : pass.orderTotalMinor > 0 ? (
                        <span className="hub-amt num" style={{ color: 'var(--forest-deep)' }}>
                          {formatMoneyText(pass.orderTotalMinor, pass.currency || currency)}
                        </span>
                      ) : (
                        <span className="chip">{t(locale, 'archive.readOnly')}</span>
                      )}
                    </button>
                  );
                })
              : drillQueue || tab === 'tickets'
                ? visibleTickets.map((tk) => {
                    const isSel = selectedIds.includes(tk.id);
                    return (
                      <button
                        key={tk.id}
                        type="button"
                        className="row-card archive-row"
                        data-testid={`archive-ticket-row-${tk.id}`}
                        onClick={() => {
                          if (selecting) toggleSelectId(tk.id);
                          else setInspector({ kind: 'ticket', ticket: tk });
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          enterSelectWith(tk.id);
                        }}
                      >
                        <span className="row-sq bg-butter">
                          <QIcon name="ticket" size={20} />
                        </span>
                        <span className="row-txt">
                          <span className="row-title">
                            {tk.code} · {tk.guestName || t(locale, 'drawer.guest')}
                          </span>
                          <span className="row-sub">
                            {tk.queueCode} · {formatShortStamp(tk.completedAtMs ?? tk.cancelledAtMs ?? tk.createdAtMs)} · {tk.queueName}
                          </span>
                        </span>
                        {selecting ? (
                          <span className={`aui-chk${isSel ? ' on' : ''}`} data-on={isSel}>
                            <svg viewBox="0 0 24 24">
                              <path d="M5 12.5 9.5 17 19 7.5" />
                            </svg>
                          </span>
                        ) : (
                          <span className="hub-amt num" style={{ color: 'var(--forest-deep)' }}>
                            {formatMoneyText(tk.orderTotalMinor, currency)}
                          </span>
                        )}
                      </button>
                    );
                  })
                : visibleQueues.map((q) => {
                    const isSel = selectedIds.includes(q.id);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        className="row-card archive-row"
                        data-testid={`archive-queue-row-${q.id}`}
                        onClick={() => {
                          if (selecting) toggleSelectId(q.id);
                          else setInspector({ kind: 'queue', queue: q });
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          enterSelectWith(q.id);
                        }}
                      >
                        <span className="row-sq bg-lav">
                          <QIcon name="archive" size={20} />
                        </span>
                        <span className="row-txt">
                          <span className="row-title">{q.name}</span>
                          <span className="row-sub">
                            {q.code} · {formatShortStamp(q.closedAtMs ?? q.createdAtMs)}
                          </span>
                        </span>
                        {selecting ? (
                          <span className={`aui-chk${isSel ? ' on' : ''}`} data-on={isSel}>
                            <svg viewBox="0 0 24 24">
                              <path d="M5 12.5 9.5 17 19 7.5" />
                            </svg>
                          </span>
                        ) : (
                          <span className="chip mint num">
                            {q.servedCount} {t(locale, 'archive.servedLabel').toLowerCase()}
                          </span>
                        )}
                      </button>
                    );
                  })}
          </div>

          {visibleListIds.length === 0 && (
            <div className="card well empty-mini" data-testid="archive-no-match">
              {t(locale, 'archive.noMatch')}
            </div>
          )}
        </>
      )}

      {/* Queue Inspector Bottom Sheet — ZERO × close button */}
      {inspector?.kind === 'queue' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={inspector.queue.name}
          data-testid="archive-queue-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspector(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title">{inspector.queue.name}</h3>
            </div>
            <div className="card" style={{ marginBottom: 12 }}>
              <div className="row-between" style={{ marginBottom: 10 }}>
                <span className="code-chip num">{inspector.queue.code}</span>
                <span className="chip">{t(locale, 'archive.readOnly')}</span>
              </div>
              <div className="tk-grid" style={{ margin: '4px 0 10px' }}>
                <div className="tk-stat">
                  <div className="k">{t(locale, 'archive.servedLabel')}</div>
                  <div className="v num">{inspector.queue.servedCount}</div>
                </div>
                <div className="tk-stat">
                  <div className="k">{t(locale, 'archive.capacityLabel')}</div>
                  <div className="v num">{inspector.queue.capacity ?? '∞'}</div>
                </div>
                <div className="tk-stat">
                  <div className="k">{t(locale, 'archive.issuedLabel')}</div>
                  <div className="v num">{inspector.queue.issuedCount}</div>
                </div>
              </div>
              <div className="row-between">
                <span className="row-sub">{t(locale, 'archive.openedLabel')}</span>
                <span className="row-sub num">{formatShortStamp(inspector.queue.createdAtMs)}</span>
              </div>
              <div className="row-between" style={{ marginTop: 4 }}>
                <span className="row-sub">{t(locale, 'archive.closedLabel')}</span>
                <span className="row-sub num">{formatShortStamp(inspector.queue.closedAtMs)}</span>
              </div>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn soft aui-ripple"
                data-testid="archive-open-qr-btn"
                onClick={() =>
                  setInspector({
                    kind: 'queue_qr',
                    code: inspector.queue.code,
                    name: inspector.queue.name,
                  })
                }
              >
                <QIcon name="qr" size={16} />
                <span>{t(locale, 'archive.queueQr')}</span>
              </button>
              <button
                type="button"
                className="btn forest aui-ripple"
                data-testid="archive-view-tickets-btn"
                onClick={() => {
                  const target = inspector.queue;
                  setInspector(null);
                  setDrillQueue(target);
                  setSelecting(false);
                  setSelectedIds([]);
                  setSearch('');
                }}
              >
                <QIcon name="ticket" size={16} />
                <span>{t(locale, 'archive.viewTickets')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Archived Queue QR Bottom Sheet — offline QR SVG, ZERO × close button */}
      {inspector?.kind === 'queue_qr' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'archive.queueQr')}
          data-testid="archive-qr-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspector(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title">{t(locale, 'archive.queueQr')}</h3>
            </div>
            <div
              className="card well"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                padding: 14,
              }}
            >
              <RealQrCode
                payload={buildJoinQrPayload(inspector.code)}
                size={180}
                label={t(locale, 'archive.queueQr')}
              />
              <div
                className="num"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: 22,
                  letterSpacing: '0.04em',
                  color: 'var(--ink)',
                }}
              >
                {inspector.code}
              </div>
              <div className="row-sub">{inspector.name}</div>
            </div>
          </div>
        </div>
      )}

      {/* Archived Ticket Inspector Bottom Sheet — ZERO × close button */}
      {inspector?.kind === 'ticket' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={`${t(locale, 'archive.archivedTicket')} ${inspector.ticket.code}`}
          data-testid="archive-ticket-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspector(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title">
                {t(locale, 'archive.archivedTicket')} {inspector.ticket.code}
              </h3>
            </div>
            <div className="card" style={{ marginBottom: 12 }}>
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="tk-label">{t(locale, 'archive.archivedTicket')}</div>
                  <div className="tk-code">
                    <span className="aui-num num">{inspector.ticket.code}</span>
                  </div>
                  <div className="tk-name">
                    {inspector.ticket.guestName || t(locale, 'drawer.guest')}
                  </div>
                </div>
                <span className="chip">{t(locale, 'archive.readOnly')}</span>
              </div>
              <div className="tk-meta" style={{ marginTop: 10 }}>
                <span>
                  {t(locale, 'archive.closedLabel')}{' '}
                  <strong className="num">
                    {formatShortStamp(
                      inspector.ticket.completedAtMs ??
                        inspector.ticket.cancelledAtMs ??
                        inspector.ticket.createdAtMs,
                    )}
                  </strong>
                </span>
                <span>
                  {t(locale, 'archive.tabQueues')} <strong>{inspector.ticket.queueName}</strong>
                </span>
                {inspector.ticket.subQueueName && (
                  <span>
                    {t(locale, 'archive.subQueueLabel')}{' '}
                    <strong>{inspector.ticket.subQueueName}</strong>
                  </span>
                )}
                {inspector.ticket.calledByIdentity && (
                  <span>
                    {t(locale, 'archive.callerLabel')}{' '}
                    <strong>{inspector.ticket.calledByIdentity}</strong>
                  </span>
                )}
              </div>
            </div>

            <div className="sheet-sec">{t(locale, 'archive.itemsLabel')}</div>
            {inspector.ticket.orderItems.length > 0 ? (
              <div className="card-group">
                {inspector.ticket.orderItems.map((it, idx) => (
                  <div
                    key={`${it.itemId}_${it.variantId ?? 'base'}_${idx}`}
                    className="set-row"
                    style={{ padding: '11px 14px' }}
                  >
                    <span
                      className="row-sq bg-butter"
                      style={{ width: 38, height: 38, flexBasis: 38 }}
                    >
                      <QFoodArt name={resolveFoodArt(it.foodArt)} size={26} />
                    </span>
                    <span className="row-txt">
                      <span className="row-title">
                        {it.name}
                        {it.variantLabel ? ` (${it.variantLabel})` : ''}
                      </span>
                      <span className="row-sub num">
                        {it.qty} × {formatMoneyText(it.unitPriceMinor, currency)}
                      </span>
                    </span>
                    <span className="hub-amt num" style={{ color: 'var(--ink)' }}>
                      {formatMoneyText(it.lineTotalMinor, currency)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card well empty-mini">{t(locale, 'archive.noItems')}</div>
            )}

            <div className="row-between" style={{ margin: '14px 4px 0' }}>
              <span className="row-title">{t(locale, 'archive.totalLabel')}</span>
              <span className="tk-total num">
                {formatMoneyText(inspector.ticket.orderTotalMinor, currency)}
              </span>
            </div>

            <div className="btn-row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn forest sheet-full aui-ripple"
                data-testid="archive-print-receipt-btn"
                disabled={busy}
                onClick={() => void handlePrintTicket(inspector.ticket)}
              >
                <QIcon name="printer" size={16} />
                <span>{t(locale, 'archive.printReceipt')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guest Local Archived Pass Bottom Sheet — ZERO × close button */}
      {inspector?.kind === 'guest_pass' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={inspector.pass.ticketCode}
          data-testid="archive-guest-pass-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspector(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title">{inspector.pass.ticketCode}</h3>
            </div>
            <div className="card" style={{ marginBottom: 12 }}>
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div className="tk-label">{inspector.pass.storeName || inspector.pass.queueName}</div>
                  <div className="tk-code">
                    <span className="aui-num num">{inspector.pass.ticketCode}</span>
                  </div>
                  <div className="tk-name">{inspector.pass.queueName}</div>
                </div>
                <span className="chip">{t(locale, 'archive.readOnly')}</span>
              </div>
              <div className="tk-meta" style={{ marginTop: 10 }}>
                <span>
                  {t(locale, 'archive.closedLabel')}{' '}
                  <strong className="num">{formatShortStamp(inspector.pass.endedAtMs)}</strong>
                </span>
                {inspector.pass.subQueueName && (
                  <span>
                    {t(locale, 'archive.subQueueLabel')}{' '}
                    <strong>{inspector.pass.subQueueName}</strong>
                  </span>
                )}
              </div>
            </div>

            {inspector.pass.orderItems.length > 0 && (
              <>
                <div className="sheet-sec">{t(locale, 'archive.itemsLabel')}</div>
                <div className="card-group">
                  {inspector.pass.orderItems.map((it, idx) => (
                    <div
                      key={`${it.itemId}_${idx}`}
                      className="set-row"
                      style={{ padding: '11px 14px' }}
                    >
                      <span
                        className="row-sq bg-butter"
                        style={{ width: 38, height: 38, flexBasis: 38 }}
                      >
                        <QFoodArt name={resolveFoodArt(it.foodArt)} size={26} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{it.name}</span>
                        <span className="row-sub num">
                          {it.qty} ×{' '}
                          {formatMoneyText(it.unitPriceMinor, inspector.pass.currency || currency)}
                        </span>
                      </span>
                      <span className="hub-amt num" style={{ color: 'var(--ink)' }}>
                        {formatMoneyText(it.lineTotalMinor, inspector.pass.currency || currency)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="row-between" style={{ margin: '14px 4px 0' }}>
                  <span className="row-title">{t(locale, 'archive.totalLabel')}</span>
                  <span className="tk-total num">
                    {formatMoneyText(
                      inspector.pass.orderTotalMinor,
                      inspector.pass.currency || currency,
                    )}
                  </span>
                </div>
              </>
            )}

            <div className="btn-row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn soft aui-ripple"
                data-testid="archive-guest-qr-btn"
                onClick={() =>
                  setInspector({
                    kind: 'queue_qr',
                    code: inspector.pass.queueCode,
                    name: inspector.pass.queueName,
                  })
                }
              >
                <QIcon name="qr" size={16} />
                <span>{t(locale, 'archive.queueQr')}</span>
              </button>
              <button
                type="button"
                className="btn forest aui-ripple"
                data-testid="archive-guest-print-btn"
                disabled={busy}
                onClick={() => void handlePrintGuestPass(inspector.pass)}
              >
                <QIcon name="printer" size={16} />
                <span>{t(locale, 'archive.printReceipt')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Select Permanent Delete Confirmation Bottom Sheet — ZERO × close button */}
      {confirmDeleteOpen && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={
            activeDeleteKind === 'queues'
              ? t(locale, 'archive.deleteConfirmQueuesTitle')
              : t(locale, 'archive.deleteConfirmTicketsTitle')
          }
          data-testid="archive-delete-confirm-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setConfirmDeleteOpen(false);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title">
                {activeDeleteKind === 'queues'
                  ? t(locale, 'archive.deleteConfirmQueuesTitle')
                  : t(locale, 'archive.deleteConfirmTicketsTitle')}
              </h3>
            </div>
            <p className="row-sub" style={{ marginBottom: 14 }}>
              {t(locale, 'archive.deleteConfirmBody')} ({selectedIds.length})
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn soft aui-ripple"
                disabled={busy}
                onClick={() => setConfirmDeleteOpen(false)}
              >
                {t(locale, 'common.cancel')}
              </button>
              <button
                type="button"
                className="btn danger aui-ripple"
                data-testid="archive-confirm-delete-btn"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
              >
                <QIcon name="trash" size={15} />
                <span>{t(locale, 'archive.deleteSelected')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
