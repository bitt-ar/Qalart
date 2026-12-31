'use client';

import {
  ARCHIVE_LIMITS,
  t,
  type ArchivedQueue,
  type ArchivedTicket,
  type CurrencyCode,
  type GuestArchivedPass,
  type LocaleCode,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatMoneyParts } from '@/v3/screens/store/v3Root';
import { getLibraryEntriesByBusiness, lookForItem } from '@/v3/look';
import { resolveItemPicture } from '@/v3/screens/operator/helpers';
import { buildJoinQrPayload } from '@/lib/qr-encode';
import { RealQrCode } from '@/components/RealQrCode';
import { Sheet, triggerHaptic, useFlip, type StackPageEntry } from '@/v3/motion';
import { V3BackSwipeHost } from '@/v3/screens/settings';
import {
  Button,
  Chips,
  Cut,
  Empty,
  Field,
  Icon,
  IconButton,
  Page,
  Row,
  Section,
  Skeleton,
} from '@/v3/ui';
import './archive.css';

const LONG_PRESS_MS = 480;
const QUEUE_COLOR_CYCLE = ['d', 'f', 'e', 'b'] as const;
const TICKET_COLOR_CYCLE = ['a', 'b', 'd', 'e', 'f', 'g'] as const;

export type ArchiveTab = 'queues' | 'tickets';

export type V3ArchiveInspector =
  | { kind: 'queue'; queue: ArchivedQueue }
  | { kind: 'queue_qr'; code: string; name: string }
  | { kind: 'ticket'; ticket: ArchivedTicket }
  | { kind: 'guest_pass'; pass: GuestArchivedPass }
  | null;

function formatDateTimeStamp(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatTicketStamp(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

function statusKey(status: string): 'archive.statusCompleted' | 'archive.statusCancelled' | 'archive.statusClosed' {
  if (status === 'cancelled') return 'archive.statusCancelled';
  if (status === 'closed') return 'archive.statusClosed';
  return 'archive.statusCompleted';
}

function padTicketDigits(code: string, seq?: number): string {
  const digits = code.replace(/\D/g, '');
  if (digits.length > 0) return digits.padStart(3, '0');
  if (seq !== undefined) return String(seq).padStart(3, '0');
  return code;
}

export interface V3ArchiveScreenProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  currency: CurrencyCode;
  tab: ArchiveTab;
  drillQueue: ArchivedQueue | null;
  search: string;
  debouncedSearch: string;
  loading: boolean;
  busy: boolean;
  error: string | null;
  toastMsg: { kind: 'ok' | 'err'; text: string } | null;
  visibleQueues: ArchivedQueue[];
  visibleTickets: ArchivedTicket[];
  visibleGuestPasses: GuestArchivedPass[];
  allQueuesCount?: number;
  allTicketsCount?: number;
  currentListCount: number;
  visibleListIds: string[];
  allVisibleSelected: boolean;
  selecting: boolean;
  selectedIds: string[];
  confirmDeleteOpen: boolean;
  inspector: V3ArchiveInspector;
  activeDeleteKind: ArchiveTab;
  theme?: ThemePalette;
  isDark?: boolean;
  specialty?: string;
  onBack: () => void;
  onSwitchTab: (tab: ArchiveTab) => void;
  onSearchChange: (val: string) => void;
  onClearSearch: () => void;
  onEnterSelect: () => void;
  onDoneSelect: () => void;
  onEnterSelectWith: (id: string) => void;
  onToggleSelectId: (id: string) => void;
  onSetSelectedIds: (ids: string[]) => void;
  onToggleSelectAll: () => void;
  onOpenConfirmDelete: () => void;
  onCloseConfirmDelete: () => void;
  onConfirmDelete: () => void;
  onInspect: (next: V3ArchiveInspector) => void;
  onDrillIntoQueue: (queue: ArchivedQueue) => void;
  onPrintTicket: (tk: ArchivedTicket) => void;
  onPrintGuestPass: (pass: GuestArchivedPass) => void;
}

/**
 * Exact prototype `SC.arch`, `SC.aqd`, `SC.atk`, and `SH.adel` with:
 * - Long-press to enter selection mode + drag-across rows to multi-select
 * - Slide-up selection dock (`.selb`)
 * - FLIP gap closing on delete
 * - 1:1 edge drag-back across list -> queue/ticket detail
 * - Zero animations on identical polling data
 */
export function V3ArchiveScreen({
  role,
  locale,
  currency,
  tab,
  drillQueue,
  search,
  debouncedSearch,
  loading,
  busy,
  error,
  toastMsg,
  visibleQueues,
  visibleTickets,
  visibleGuestPasses,
  allQueuesCount,
  allTicketsCount,
  currentListCount,
  visibleListIds,
  allVisibleSelected,
  selecting,
  selectedIds,
  confirmDeleteOpen,
  inspector,
  activeDeleteKind,
  theme,
  isDark,
  specialty = 'cafe_bakery',
  onBack,
  onSwitchTab,
  onSearchChange,
  onClearSearch,
  onEnterSelect,
  onDoneSelect,
  onEnterSelectWith,
  onToggleSelectId,
  onSetSelectedIds,
  onToggleSelectAll,
  onOpenConfirmDelete,
  onCloseConfirmDelete,
  onConfirmDelete,
  onInspect,
  onDrillIntoQueue,
  onPrintTicket,
  onPrintGuestPass,
}: V3ArchiveScreenProps) {
  const isGuest = role === 'guest';
  const emptyCutout = getLibraryEntriesByBusiness(specialty)[0]?.cutout ?? undefined;
  const listRef = useRef<HTMLDivElement | null>(null);
  const flipKey = visibleListIds.join('|');
  useFlip(listRef, flipKey, 280);

  // Drag-across selection refs (zero React re-renders until crossing a new row)
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragSelectingRef = useRef(false);
  const dragVisitedRef = useRef<Set<string>>(new Set());
  const dragTargetStateRef = useRef(true);
  const suppressClickRef = useRef(false);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearHold(), [clearHold]);

  const applyDragOverPoint = useCallback(
    (clientX: number, clientY: number) => {
      if (!dragSelectingRef.current || typeof document === 'undefined') return;
      const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const row = hit?.closest<HTMLElement>('[data-arch-row-id]');
      const id = row?.dataset.archRowId;
      if (!id || dragVisitedRef.current.has(id)) return;
      dragVisitedRef.current.add(id);
      triggerHaptic('tick', true);
      const cur = selectedIdsRef.current;
      if (dragTargetStateRef.current) {
        if (!cur.includes(id)) {
          const next = [...cur, id];
          selectedIdsRef.current = next;
          onSetSelectedIds(next);
        }
      } else {
        if (cur.includes(id)) {
          const next = cur.filter((x) => x !== id);
          selectedIdsRef.current = next;
          onSetSelectedIds(next);
        }
      }
    },
    [onSetSelectedIds],
  );

  // Keep touch drag-selection alive even if the finger crosses rows or starts before re-render
  useEffect(() => {
    const onWinTouchMove = (e: TouchEvent) => {
      if (!dragSelectingRef.current || e.touches.length === 0) return;
      const pt = e.touches[0]!;
      e.preventDefault();
      applyDragOverPoint(pt.clientX, pt.clientY);
    };
    const onWinTouchEnd = () => {
      clearHold();
      dragSelectingRef.current = false;
    };
    window.addEventListener('touchmove', onWinTouchMove, { passive: false });
    window.addEventListener('touchend', onWinTouchEnd);
    window.addEventListener('touchcancel', onWinTouchEnd);
    return () => {
      window.removeEventListener('touchmove', onWinTouchMove);
      window.removeEventListener('touchend', onWinTouchEnd);
      window.removeEventListener('touchcancel', onWinTouchEnd);
    };
  }, [applyDragOverPoint, clearHold]);

  const bindRowPointers = (id: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      suppressClickRef.current = false;
      dragVisitedRef.current = new Set();
      clearHold();

      if (selecting) {
        dragTargetStateRef.current = !selectedIdsRef.current.includes(id);
        holdTimerRef.current = setTimeout(() => {
          dragSelectingRef.current = true;
          dragVisitedRef.current.add(id);
        }, 120);
        return;
      }

      holdTimerRef.current = setTimeout(() => {
        suppressClickRef.current = true;
        dragSelectingRef.current = true;
        dragTargetStateRef.current = true;
        dragVisitedRef.current.add(id);
        triggerHaptic('commit', true);
        onEnterSelectWith(id);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (dragSelectingRef.current) {
        e.preventDefault();
        applyDragOverPoint(e.clientX, e.clientY);
      } else if (!selecting) {
        // Movement cancels hold timer on plain scroll
        if (Math.abs(e.movementX) > 4 || Math.abs(e.movementY) > 4) {
          clearHold();
        }
      }
    },
    onPointerUp: () => {
      clearHold();
      dragSelectingRef.current = false;
    },
    onPointerCancel: () => {
      clearHold();
      dragSelectingRef.current = false;
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      clearHold();
      suppressClickRef.current = true;
      onEnterSelectWith(id);
    },
  });

  // The QR sheet opens over a queue or a pass; that page stays under it and is there again after.
  const [underQr, setUnderQr] = useState<V3ArchiveInspector | null>(null);
  const openQr = (code: string, name: string) => {
    setUnderQr(inspector?.kind === 'queue_qr' ? underQr : inspector);
    onInspect({ kind: 'queue_qr', code, name });
  };
  const closeQr = () => {
    onInspect(underQr);
    setUnderQr(null);
  };
  const page = inspector?.kind === 'queue_qr' ? underQr : inspector;

  const handlePop = () => {
    if (inspector?.kind === 'queue_qr') closeQr();
    else if (inspector) onInspect(null);
    else onBack();
  };

  const rowColor = (first: ArchivedTicket['orderItems'][number] | undefined, id: string, name: string, i: number) =>
    lookForItem(
      first
        ? { id: first.itemId, name: first.name, imagePath: first.imagePath, foodArt: first.foodArt }
        : { id, name },
      specialty,
    ).colorKey ?? TICKET_COLOR_CYCLE[i % TICKET_COLOR_CYCLE.length]!;
  const passColor = (pass: GuestArchivedPass, i: number) =>
    rowColor(pass.orderItems[0], pass.id, pass.queueName, i);
  const ticketColor = (tk: ArchivedTicket, i: number) =>
    rowColor(tk.orderItems[0], tk.id, tk.queueName, i);

  /** `drill` is the queue whose tickets are listed; a list lying under another one is only looked at. */
  const renderMainList = (drill: ArchivedQueue | null, live: boolean) => {
    const picking = live && selecting;
    const ticketList = Boolean(drill) || tab === 'tickets';
    const listCount = live ? currentListCount : visibleQueues.length;
    const listIds = live ? visibleListIds : visibleQueues.map((q) => q.id);
    const isTicketList = Boolean(isGuest || ticketList);
    // The header, its search field and the first row are one piece of colour.
    const firstPass = isGuest ? visibleGuestPasses[0] : undefined;
    const firstTicket = !isGuest && ticketList ? visibleTickets[0] : undefined;
    const leadKey = firstPass
      ? passColor(firstPass, 0)
      : firstTicket
        ? ticketColor(firstTicket, 0)
        : !isGuest && !ticketList && listIds.length > 0
          ? QUEUE_COLOR_CYCLE[0]
          : 'a';
    const itemWord =
      locale === 'en' && listIds.length === 1
        ? isTicketList
          ? 'ticket'
          : 'queue'
        : isTicketList
          ? t(locale, 'archive.tabTickets').toLowerCase()
          : t(locale, 'archive.tabQueues').toLowerCase();
    return (
    <div className={`vw pg arv ar1 k-${leadKey}`} style={{ position: 'absolute', inset: 0 }}>
      <header className="ph2">
        <div className="ph2r">
          <IconButton icon="bk" ariaLabel={t(locale, 'common.back')} onClick={onBack} />
          <span />
          {picking ? (
            <button
              type="button"
              className="lk"
              data-testid="archive-done-select"
              onClick={onDoneSelect}
            >
              {t(locale, 'archive.done')}
            </button>
          ) : listCount > 0 ? (
            <button
              type="button"
              className="lk"
              data-testid="archive-enter-select"
              onClick={onEnterSelect}
            >
              {t(locale, 'archive.select')}
            </button>
          ) : (
            <span />
          )}
        </div>
        <h1>{drill ? drill.name : t(locale, 'drawer.archive')}</h1>
        {!isGuest && !drill && (
          <div data-no-back="">
            <Chips
              ariaLabel={t(locale, 'drawer.archive')}
              activeId={tab}
              onChange={onSwitchTab}
              items={[
                {
                  id: 'queues',
                  label: (
                    <span data-testid="archive-tab-queues">
                      {t(locale, 'archive.tabQueues')}
                    </span>
                  ),
                  ...(allQueuesCount !== undefined ? { count: allQueuesCount } : {}),
                },
                {
                  id: 'tickets',
                  label: (
                    <span data-testid="archive-tab-tickets">
                      {t(locale, 'archive.tabTickets')}
                    </span>
                  ),
                  ...(allTicketsCount !== undefined ? { count: allTicketsCount } : {}),
                },
              ]}
            />
          </div>
        )}

        {drill && (
          <div className="rws" >
            <div className="qst">
              <div>
                <b className="num">{drill.servedCount}</b>
                <span>{t(locale, 'archive.servedLabel')}</span>
              </div>
              <div>
                <b className="num">{drill.issuedCount}</b>
                <span>{t(locale, 'archive.issuedLabel')}</span>
              </div>
              <div>
                <b className="num">{drill.capacity ?? '∞'}</b>
                <span>{t(locale, 'archive.capacityLabel')}</span>
              </div>
            </div>
            <Row
              icon="qr"
              title={t(locale, 'archive.queueQr')}
              end={<bdi className="num">{drill.code}</bdi>}
              onClick={() =>
                openQr(drill.code, drill.name)
              }
            />
          </div>
        )}

        <Field
          id="archiveSearch"
          data-testid="archive-search-input"
          maxLength={ARCHIVE_LIMITS.maxSearchLength}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          ariaLabel={t(locale, 'archive.searchPlaceholder')}
          placeholder={t(locale, 'archive.searchPlaceholder')}
          value={search}
          onValueChange={onSearchChange}
          end={
            search ? (
              <button
                type="button"
                data-testid="archive-search-clear"
                aria-label={t(locale, 'archive.clearSearch')}
                onClick={onClearSearch}
              >
                <Icon name="x" />
              </button>
            ) : null
          }
        />
      </header>

      <div className={`scroll pb${picking ? ' v3-arch-scroll-pad' : ''}`}>
        {error && (
          <p className="errt" role="alert">
            <Icon name="warn" />
            {error}
          </p>
        )}

        {toastMsg && (
          <p
            className={toastMsg.kind === 'ok' ? 'okt' : 'errt'}
            role="status"
            data-testid="archive-status-banner"
          >
            <Icon name={toastMsg.kind === 'ok' ? 'check' : 'warn'} />
            {toastMsg.text}
          </p>
        )}

        {!loading && listCount > 0 && (
          <span className="vh" id="archiveCount">
            {listIds.length} {itemWord}
          </span>
        )}

        {loading && live ? (
          <Skeleton variant="list" lines={4} />
        ) : listCount === 0 && !debouncedSearch ? (
          <Empty
            imageSrc={emptyCutout}
            title={
              isGuest
                ? t(locale, 'archive.emptyPassesTitle')
                : ticketList
                  ? t(locale, 'archive.emptyTicketsTitle')
                  : t(locale, 'archive.emptyTitle')
            }
            body={t(locale, 'archive.emptyBody')}
          />
        ) : listIds.length === 0 ? (
          <p className="nob" data-testid="archive-no-match">
            {t(locale, 'archive.noMatch')}
          </p>
        ) : (
          <div className={`als${picking ? ' is-selecting' : ''}`} ref={live ? listRef : undefined} data-no-back={picking ? '' : undefined}>
            {isGuest
              ? visibleGuestPasses.map((pass, i) => {
                  const on = selectedIds.includes(pass.id);
                  const colorKey = passColor(pass, i);
                  return (
                    <button
                      key={pass.id}
                      type="button"
                      data-flip={pass.id}
                      data-arch-row-id={pass.id}
                      data-testid={`archive-pass-row-${pass.id}`}
                      className={`lr k-${colorKey}${on ? ' sld' : ''}${pass.status === 'cancelled' ? ' cn' : ''}`}
                      {...bindRowPointers(pass.id)}
                      onClick={() => {
                        if (suppressClickRef.current) {
                          suppressClickRef.current = false;
                          return;
                        }
                        if (picking) onToggleSelectId(pass.id);
                        else onInspect({ kind: 'guest_pass', pass });
                      }}
                    >
                      <b className="num dg">
                        {padTicketDigits(pass.ticketCode)}
                      </b>
                      <span className="sti">
                        <h3>{pass.guestName || pass.storeName || pass.queueName}</h3>
                        <p>
                          {t(locale, statusKey(pass.status))}
                          {pass.orderItems.length > 0 ? (
                            <>
                              {' · '}
                              {pass.orderItems.map((it, idx) => (
                                <span key={idx}>
                                  {idx > 0 ? (locale === 'ar' ? '، ' : ', ') : null}
                                  <bdi>
                                    {it.qty > 1 ? (
                                      <>
                                        <bdi className="num">{it.qty}×</bdi>{'\u00a0'}
                                      </>
                                    ) : null}
                                    {it.name}
                                  </bdi>
                                </span>
                              ))}
                            </>
                          ) : (
                            <>
                              {' · '}
                              <bdi className="num">{pass.queueCode}</bdi>
                            </>
                          )}
                        </p>
                      </span>
                      <span className="lre">
                        {pass.orderTotalMinor > 0 ? (() => {
                          const mp = formatMoneyParts(pass.orderTotalMinor, pass.currency || currency, locale);
                          return (
                            <bdi className="mny">
                              <span className="num">{mp.num}</span> <small>{mp.cur}</small>
                            </bdi>
                          );
                        })() : null}
                        <small className="num" dir="ltr">{formatTicketStamp(pass.endedAtMs)}</small>
                      </span>
                      {picking ? (
                        <i className="ckb" aria-hidden="true">
                          {on ? <Icon name="check" /> : null}
                        </i>
                      ) : null}
                    </button>
                  );
                })
              : ticketList
                ? visibleTickets.map((tk, i) => {
                    const on = selectedIds.includes(tk.id);
                    const colorKey = ticketColor(tk, i);
                    return (
                      <button
                        key={tk.id}
                        type="button"
                        data-flip={tk.id}
                        data-arch-row-id={tk.id}
                        data-testid={`archive-ticket-row-${tk.id}`}
                        className={`lr k-${colorKey}${on ? ' sld' : ''}${tk.status === 'cancelled' ? ' cn' : ''}`}
                        {...bindRowPointers(tk.id)}
                        onClick={() => {
                          if (suppressClickRef.current) {
                            suppressClickRef.current = false;
                            return;
                          }
                          if (picking) onToggleSelectId(tk.id);
                          else onInspect({ kind: 'ticket', ticket: tk });
                        }}
                      >
                        <b className="num dg">
                          {padTicketDigits(tk.code, tk.ticketSeq)}
                        </b>
                        <span className="sti">
                          <h3>{tk.guestName || t(locale, 'drawer.guest')}</h3>
                          <p>
                            {t(locale, statusKey(tk.status))}
                            {tk.orderItems.length > 0 ? (
                              <>
                                {' · '}
                                {tk.orderItems.map((it, idx) => (
                                  <span key={idx}>
                                    {idx > 0 ? (locale === 'ar' ? '، ' : ', ') : null}
                                    <bdi>
                                      {it.qty > 1 ? (
                                        <>
                                          <bdi className="num">{it.qty}×</bdi>{'\u00a0'}
                                        </>
                                      ) : null}
                                      {it.name}
                                    </bdi>
                                  </span>
                                ))}
                              </>
                            ) : null}
                          </p>
                        </span>
                        <span className="lre">
                          {(() => {
                            const mp = formatMoneyParts(tk.orderTotalMinor, currency, locale);
                            return (
                              <bdi className="mny">
                                <span className="num">{mp.num}</span> <small>{mp.cur}</small>
                              </bdi>
                            );
                          })()}
                          <small className="num" dir="ltr">
                            {formatTicketStamp(tk.completedAtMs ?? tk.cancelledAtMs ?? tk.createdAtMs)}
                          </small>
                        </span>
                        {picking ? (
                          <i className="ckb" aria-hidden="true">
                            {on ? <Icon name="check" /> : null}
                          </i>
                        ) : null}
                      </button>
                    );
                  })
                : visibleQueues.map((q, i) => {
                    const on = selectedIds.includes(q.id);
                    const colorKey = QUEUE_COLOR_CYCLE[i % QUEUE_COLOR_CYCLE.length];
                    return (
                      <button
                        key={q.id}
                        type="button"
                        data-flip={q.id}
                        data-arch-row-id={q.id}
                        data-testid={`archive-queue-row-${q.id}`}
                        className={`lr v3-arch-queue k-${colorKey}${on ? ' sld' : ''}`}
                        {...bindRowPointers(q.id)}
                        onClick={() => {
                          if (suppressClickRef.current) {
                            suppressClickRef.current = false;
                            return;
                          }
                          if (picking) onToggleSelectId(q.id);
                          else onInspect({ kind: 'queue', queue: q });
                        }}
                      >
                        <b className="num dg">{q.servedCount}</b>
                        <span className="sti">
                          <h3>{q.name}</h3>
                          <p>
                            {t(locale, 'archive.servedLabel')} · <bdi className="num">{q.code}</bdi>
                          </p>
                        </span>
                        <span className="lre">
                          <small className="num" dir="ltr">
                            {formatDateTimeStamp(q.closedAtMs ?? q.createdAtMs)}
                          </small>
                        </span>
                        {picking ? (
                          <i className="ckb" aria-hidden="true">
                            {on ? <Icon name="check" /> : null}
                          </i>
                        ) : null}
                      </button>
                    );
                  })}
          </div>
        )}
      </div>

      <div
        className={`v3-selb-dock${picking ? ' is-open' : ''}`}
        aria-hidden={!picking}
      >
        <div className="selb" data-testid="archive-bulk-bar">
          <div>
            <b>
              <span className="num">{selectedIds.length}</span>{' '}
              {t(locale, 'archive.selectedLabel')}
            </b>
            <button
              type="button"
              data-testid="archive-select-all-btn"
              onClick={onToggleSelectAll}
            >
              {allVisibleSelected
                ? t(locale, 'archive.clearAll')
                : t(locale, 'archive.selectAll')}
            </button>
          </div>
          <div>
            <button
              type="button"
              className="dg"
              data-testid="archive-delete-selected-btn"
              disabled={selectedIds.length === 0 || busy}
              onClick={onOpenConfirmDelete}
            >
              <Icon name="trash" />
              {t(locale, 'archive.deleteSelected')} ({selectedIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
    );
  };

  const pages: StackPageEntry[] = [
    { key: 'archive-main', render: () => renderMainList(null, !drillQueue) },
  ];
  if (drillQueue) {
    pages.push({
      key: `archive-drill-${drillQueue.id}`,
      render: () => renderMainList(drillQueue, true),
    });
  }

  if (page?.kind === 'queue') {
    const q = page.queue;
    pages.push({
      key: `archive-q-${q.id}`,
      render: () => (
        <div
          className="vw pg k-t"
          data-testid="archive-queue-sheet"
          style={{ position: 'absolute', inset: 0 }}
        >
          <Page
            title={q.name}
            subtitle={`${t(locale, 'archive.statusClosed')} · ${t(locale, 'archive.readOnly')}`}
            colorKey="t"
            backLabel={t(locale, 'common.back')}
            onBack={() => onInspect(null)}
          >
            <div className="qst">
              <div>
                <b className="num">{q.servedCount}</b>
                <span>{t(locale, 'archive.servedLabel')}</span>
              </div>
              <div>
                <b className="num">{q.issuedCount}</b>
                <span>{t(locale, 'archive.issuedLabel')}</span>
              </div>
              <div>
                <b className="num">{q.capacity ?? t(locale, 'queue.capacityPlaceholder')}</b>
                <span>{t(locale, 'archive.capacityLabel')}</span>
              </div>
            </div>
            <div className="rws">
              <Row
                icon="clock"
                title={t(locale, 'archive.openedLabel')}
                end={<bdi className="num">{formatDateTimeStamp(q.createdAtMs)}</bdi>}
              />
              <Row
                icon="clock"
                title={t(locale, 'archive.closedLabel')}
                end={<bdi className="num">{formatDateTimeStamp(q.closedAtMs)}</bdi>}
              />
              <button
                type="button"
                className="rw"
                data-testid="archive-view-tickets-btn"
                onClick={() => onDrillIntoQueue(q)}
              >
                <span className="ri">
                  <Icon name="ticket" />
                </span>
                <span className="rt">
                  <b>{t(locale, 'archive.viewTickets')}</b>
                </span>
                <Icon name="fw" />
              </button>
            </div>
            <Section
              title={t(locale, 'archive.queueQr')}
              end={<bdi className="num">{q.code}</bdi>}
            />
            <button
              type="button"
              className="qrs sm"
              data-testid="archive-open-qr-btn"
              aria-label={t(locale, 'archive.queueQr')}
              onClick={() => openQr(q.code, q.name)}
            >
              <RealQrCode
                payload={buildJoinQrPayload(q.code)}
                size={140}
                label={t(locale, 'archive.queueQr')}
              />
            </button>
          </Page>
        </div>
      ),
    });
  } else if (page?.kind === 'ticket') {
    const tk = page.ticket;
    const firstItem = tk.orderItems[0];
    const {
      look,
      framed: tkFramed,
      fallbackSrc: tkFallback,
    } = resolveItemPicture(
      firstItem
        ? {
            id: firstItem.itemId,
            name: firstItem.name,
            imagePath: firstItem.imagePath,
            foodArt: firstItem.foodArt,
          }
        : { id: tk.id, name: tk.queueName },
      specialty,
    );
    pages.push({
      key: `archive-tk-${tk.id}`,
      render: () => (
        <div
          className={`vw pg try k-${look.colorKey}`}
          data-testid="archive-ticket-sheet"
          style={{ position: 'absolute', inset: 0 }}
        >
          <header className="ph2 im">
            <div className="ph2r">
              <IconButton icon="bk" ariaLabel={t(locale, 'common.back')} onClick={() => onInspect(null)} />
              <span />
              <small>{t(locale, 'archive.archivedTicket')}</small>
            </div>
            <b
              className="num dg"
              style={look.texture ? { backgroundImage: `url(${look.texture})` } : undefined}
            >
              {padTicketDigits(tk.code, tk.ticketSeq)}
            </b>
            <p>
              {tk.guestName || t(locale, 'drawer.guest')} · {t(locale, statusKey(tk.status))}
            </p>
            {look.cutout ? (
              <Cut src={look.cutout} alt="" framed={tkFramed} fallbackSrc={tkFallback} />
            ) : null}
          </header>
          <div className="scroll pb">
            <div className="rws">
              <Row
                title={t(locale, 'archive.callerLabel')}
                end={tk.calledByIdentity || '—'}
              />
              <Row
                title={t(locale, 'archive.subQueueLabel')}
                end={tk.subQueueName || '—'}
              />
            </div>
            <Section title={t(locale, 'archive.itemsLabel')} />
            {tk.orderItems.length > 0 ? (
              tk.orderItems.map((it, idx) => {
                const {
                  look: itLook,
                  framed: itFramed,
                  fallbackSrc: itFallback,
                } = resolveItemPicture(
                  {
                    id: it.itemId,
                    name: it.name,
                    imagePath: it.imagePath,
                    foodArt: it.foodArt,
                  },
                  specialty,
                );
                const mp = formatMoneyParts(it.lineTotalMinor, currency, locale);
                return (
                  <div className="tln" key={`${it.itemId}_${it.variantId ?? 'base'}_${idx}`}>
                    {itLook.cutout ? (
                      <Cut src={itLook.cutout} alt="" framed={itFramed} fallbackSrc={itFallback} />
                    ) : null}
                    <span>
                      <b>
                        {it.name}
                        {it.variantLabel ? ` (${it.variantLabel})` : ''}
                      </b>
                      <small className="num">{it.qty}×</small>
                    </span>
                    <bdi className="mny">
                      <span className="num">{mp.num}</span> <small>{mp.cur}</small>
                    </bdi>
                  </div>
                );
              })
            ) : (
              <p className="nob">{t(locale, 'archive.noItems')}</p>
            )}
            <div className="tft">
              <span>{t(locale, 'archive.totalLabel')}</span>
              {(() => {
                const mp = formatMoneyParts(tk.orderTotalMinor, currency, locale);
                return (
                  <bdi className="mny">
                    <span className="num">{mp.num}</span> <small>{mp.cur}</small>
                  </bdi>
                );
              })()}
            </div>
          </div>
          {!isGuest && (
            <div className="foot">
              <Button
                variant="p"
                icon="print"
                data-testid="archive-print-receipt-btn"
                disabled={busy}
                onClick={() => onPrintTicket(tk)}
              >
                {t(locale, 'archive.printReceipt')}
              </Button>
            </div>
          )}
        </div>
      ),
    });
  } else if (page?.kind === 'guest_pass') {
    const pass = page.pass;
    const firstItem = pass.orderItems[0];
    const {
      look,
      framed: passFramed,
      fallbackSrc: passFallback,
    } = resolveItemPicture(
      firstItem
        ? {
            id: firstItem.itemId,
            name: firstItem.name,
            imagePath: firstItem.imagePath,
            foodArt: firstItem.foodArt,
          }
        : { id: pass.id, name: pass.queueName },
      specialty,
    );
    pages.push({
      key: `archive-gp-${pass.id}`,
      render: () => (
        <div
          className={`vw pg try k-${look.colorKey}`}
          data-testid="archive-guest-pass-sheet"
          style={{ position: 'absolute', inset: 0 }}
        >
          <header className="ph2 im">
            <div className="ph2r">
              <IconButton icon="bk" ariaLabel={t(locale, 'common.back')} onClick={() => onInspect(null)} />
              <span />
              <small>{t(locale, 'archive.archivedTicket')}</small>
            </div>
            <b
              className="num dg"
              style={look.texture ? { backgroundImage: `url(${look.texture})` } : undefined}
            >
              {padTicketDigits(pass.ticketCode)}
            </b>
            <p>
              {pass.storeName || pass.queueName} · {t(locale, statusKey(pass.status))}
            </p>
            {look.cutout ? (
              <Cut src={look.cutout} alt="" framed={passFramed} fallbackSrc={passFallback} />
            ) : null}
          </header>
          <div className="scroll pb">
            <div className="rws">
              <Row
                title={t(locale, 'archive.callerLabel')}
                end={pass.calledByIdentity || '—'}
              />
              <Row
                title={t(locale, 'archive.subQueueLabel')}
                end={pass.subQueueName || '—'}
              />
              <Row
                title={t(locale, 'archive.closedLabel')}
                end={<bdi className="num">{formatDateTimeStamp(pass.endedAtMs)}</bdi>}
              />
            </div>
            {pass.orderItems.length > 0 ? (
              <>
                <Section title={t(locale, 'archive.itemsLabel')} />
                {pass.orderItems.map((it, idx) => {
                  const {
                    look: itLook,
                    framed: itFramed,
                    fallbackSrc: itFallback,
                  } = resolveItemPicture(
                    {
                      id: it.itemId,
                      name: it.name,
                      imagePath: it.imagePath,
                      foodArt: it.foodArt,
                    },
                    specialty,
                  );
                  const mp = formatMoneyParts(it.lineTotalMinor, pass.currency || currency, locale);
                  return (
                    <div className="tln" key={`${it.itemId}_${idx}`}>
                      {itLook.cutout ? (
                        <Cut src={itLook.cutout} alt="" framed={itFramed} fallbackSrc={itFallback} />
                      ) : null}
                      <span>
                        <b>
                          {it.name}
                          {it.variantLabel ? ` (${it.variantLabel})` : ''}
                        </b>
                        <small className="num">{it.qty}×</small>
                      </span>
                      <bdi className="mny">
                        <span className="num">{mp.num}</span> <small>{mp.cur}</small>
                      </bdi>
                    </div>
                  );
                })}
                <div className="tft">
                  <span>{t(locale, 'archive.totalLabel')}</span>
                  {(() => {
                    const mp = formatMoneyParts(pass.orderTotalMinor, pass.currency || currency, locale);
                    return (
                      <bdi className="mny">
                        <span className="num">{mp.num}</span> <small>{mp.cur}</small>
                      </bdi>
                    );
                  })()}
                </div>
              </>
            ) : (
              <p className="nob">{t(locale, 'archive.noItems')}</p>
            )}
          </div>
          <div className="foot">
            <Button
              variant="s"
              icon="qr"
              data-testid="archive-guest-qr-btn"
              onClick={() =>
                openQr(pass.queueCode, pass.queueName)
              }
            >
              {t(locale, 'archive.queueQr')}
            </Button>
            <Button
              variant="p"
              icon="print"
              data-testid="archive-guest-print-btn"
              disabled={busy}
              onClick={() => onPrintGuestPass(pass)}
            >
              {t(locale, 'archive.printReceipt')}
            </Button>
          </div>
        </div>
      ),
    });
  }

  return (
    <V3BackSwipeHost
      locale={locale}
      theme={theme}
      isDark={isDark}
      id="screen-archive"
      testId="archive-screen"
      extraClass="v3-archive-host"
      ariaLabel={t(locale, 'drawer.archive')}
      pages={pages}
      onPop={handlePop}
      overlay={
        <>
          <Sheet
            open={inspector?.kind === 'queue_qr'}
            onClose={closeQr}
            ariaLabel={t(locale, 'archive.queueQr')}
            title={t(locale, 'archive.queueQr')}
          >
            {inspector?.kind === 'queue_qr' && (
              <div className="v3-arch-qr-wrap" data-testid="archive-qr-sheet">
                <div className="qrs">
                  <RealQrCode
                    payload={buildJoinQrPayload(inspector.code)}
                    size={180}
                    label={t(locale, 'archive.queueQr')}
                  />
                </div>
                <div className="v3-arch-qr-code num">{inspector.code}</div>
                <p className="hint l">{inspector.name}</p>
              </div>
            )}
          </Sheet>

          <Sheet
            open={confirmDeleteOpen}
            onClose={() => {
              if (!busy) onCloseConfirmDelete();
            }}
            ariaLabel={
              activeDeleteKind === 'queues'
                ? t(locale, 'archive.deleteConfirmQueuesTitle')
                : t(locale, 'archive.deleteConfirmTicketsTitle')
            }
            title={
              activeDeleteKind === 'queues'
                ? t(locale, 'archive.deleteConfirmQueuesTitle')
                : t(locale, 'archive.deleteConfirmTicketsTitle')
            }
          >
            <div data-testid="archive-delete-confirm-sheet">
              <p className="lead">{t(locale, 'archive.deleteConfirmBody')}</p>
              <div className="b2">
                <Button variant="s" disabled={busy} onClick={onCloseConfirmDelete}>
                  {t(locale, 'common.cancel')}
                </Button>
                <Button
                  variant="d"
                  data-testid="archive-confirm-delete-btn"
                  disabled={busy}
                  onClick={onConfirmDelete}
                >
                  {t(locale, 'archive.deleteSelected')}
                </Button>
              </div>
            </div>
          </Sheet>
        </>
      }
    />
  );
}
