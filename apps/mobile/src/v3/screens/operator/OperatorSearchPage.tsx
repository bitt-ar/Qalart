'use client';

import {
  t,
  type CatalogItem,
  type LocaleCode,
  type QueueStateResponse,
  type Ticket,
} from '@qalart/shared';
import { useMemo, useRef } from 'react';
import { ImeInput } from '@/lib/input-utils';
import { filterWaitingTicketsLowestFirst } from '@/lib/tv-board';
import { SwipeRow, useFlip } from '@/v3/motion';
import { Digits, Icon, IconButton, PullRefresh } from '@/v3/ui';
import {
  OPERATOR_LABELS,
  computePendingChangeDiffCount,
  formatStageDigits,
  resolveTicketLook,
  summarizeOrderItems,
  waitMinutesLabel,
} from './helpers';
import { OrderSummary } from './OrderSummary';

export interface OperatorSearchPageProps {
  locale: LocaleCode;
  queueState: QueueStateResponse | null;
  catalogItems: readonly CatalogItem[];
  specialty?: string | null;
  standardMode: boolean;
  offline: boolean;
  errorMessage: string | null;
  busy: boolean;
  searchQuery: string;
  hapticsEnabled?: boolean;
  onCloseSearch: () => void;
  onSearchChange: (next: string) => void;
  onRefresh: () => void | Promise<unknown>;
  onCallTicket: (ticket: Ticket) => void | Promise<unknown>;
  onRemoveTicket?: (ticket: Ticket) => void | Promise<unknown>;
  onOpenTicket: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
}

export function OperatorSearchPage({
  locale,
  queueState,
  catalogItems,
  specialty,
  standardMode,
  offline,
  errorMessage,
  busy,
  searchQuery,
  hapticsEnabled = true,
  onCloseSearch,
  onSearchChange,
  onRefresh,
  onCallTicket,
  onRemoveTicket,
  onOpenTicket,
  onOpenTicketOptions,
}: OperatorSearchPageProps) {
  const listRef = useRef<HTMLDivElement | null>(null);

  const subQueues = useMemo(
    () => queueState?.subQueues ?? [],
    [queueState?.subQueues],
  );
  const subQueueById = useMemo(
    () => new Map(subQueues.map((sq) => [sq.id, sq])),
    [subQueues],
  );

  const activeTickets = useMemo(() => {
    const all = queueState?.tickets ?? [];
    return all.filter(
      (tk) => tk.status === 'waiting' || tk.status === 'called' || tk.status === 'en_route',
    );
  }, [queueState?.tickets]);

  const needle = searchQuery.trim().toLowerCase();
  const rows = useMemo(() => {
    // Searching looks through the whole queue, whatever sub-queue is chosen.
    const serving = activeTickets.filter((tk) => tk.status !== 'waiting');
    return [...serving, ...filterWaitingTicketsLowestFirst(activeTickets)].filter((tk) => {
      const sqName = tk.subQueueId ? (subQueueById.get(tk.subQueueId)?.name ?? '') : '';
      return `${tk.code} ${tk.ticketSeq} ${tk.guestName ?? ''} ${sqName}`
        .toLowerCase()
        .includes(needle);
    });
  }, [activeTickets, needle, subQueueById]);

  const flipKey = rows.map((r) => r.id).join('|');
  useFlip(listRef, flipKey);

  return (
    <div className={`vw pst srm${standardMode ? ' ns' : ''}`} id="screen-home" data-tour="operator-stage">
      <header className="hd sr">
        <label className="sf">
          <Icon name="search" />
          <ImeInput
            type="text"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            placeholder={t(locale, 'nav.searchTickets')}
            aria-label={t(locale, 'nav.searchTickets')}
            value={searchQuery}
            onValueChange={onSearchChange}
          />
        </label>
        <IconButton
          icon="x"
          ariaLabel={t(locale, 'nav.closeSearch')}
          onClick={onCloseSearch}
        />
      </header>

      <div className="scroll">
        <PullRefresh
          onRefresh={onRefresh}
          ariaLabel={t(locale, 'queue.refreshBtn')}
          hapticsEnabled={hapticsEnabled}
        >
          <div className="v3-list-inner">
            {offline && (
              <div className="bnr" role="status">
                <Icon name="wifi" />
                <span>{t(locale, 'operator.storeOffline')}</span>
              </div>
            )}
            {errorMessage && (
              <button
                type="button"
                className="bnr er"
                role="alert"
                onClick={() => void onRefresh()}
              >
                <Icon name="warn" />
                <span>{errorMessage}</span>
                <b>{t(locale, 'queue.refreshBtn')}</b>
              </button>
            )}

            <div
              ref={listRef}
              className="sts"
              id="homeWaitingList"
              data-testid="operator-ticket-list"
            >
              {rows.length === 0 ? (
                <p className="nob">{t(locale, 'common.noResults')}</p>
              ) : (
                rows.map((tk) => {
                  const look = resolveTicketLook(tk, catalogItems, specialty, standardMode);
                  const digits = formatStageDigits(tk.code);
                  const subQueue = tk.subQueueId ? subQueueById.get(tk.subQueueId) : null;
                  const lines = tk.orderItems ?? [];
                  const changeCount = !standardMode ? computePendingChangeDiffCount(tk) : 0;
                  const guestLabel = tk.guestName?.trim() || t(locale, 'drawer.guest');
                  const subText = standardMode
                    ? (subQueue?.name || '')
                    : lines.length > 0
                      ? summarizeOrderItems(lines, 2, locale)
                      : OPERATOR_LABELS.noOrderYet[locale];
                  const waitLabel = waitMinutesLabel(tk.createdAtMs, locale);

                  return (
                    <div
                      key={tk.id}
                      data-testid={`ticket-row-${tk.code}`}
                      data-flip={tk.id}
                    >
                      <SwipeRow
                        colorKey={look.colorKey}
                        callLabel={t(locale, 'queue.callBtn')}
                        removeLabel={t(locale, 'queue.removeBtn')}
                        callIcon={<Icon name="bell" />}
                        removeIcon={<Icon name="trash" />}
                        disabled={busy}
                        hapticsEnabled={hapticsEnabled}
                        onCall={() => void onCallTicket(tk)}
                        onRemove={onRemoveTicket ? () => onRemoveTicket(tk) : undefined}
                        onTap={() => (standardMode ? onOpenTicketOptions(tk) : onOpenTicket(tk))}
                        onHold={() => onOpenTicketOptions(tk)}
                      >
                        <div
                          className="str"
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onOpenTicketOptions(tk);
                          }}
                        >
                          <div className="sti">
                            <h3>{guestLabel}</h3>
                            {subText ? (
                              <p>
                                {!standardMode && lines.length > 0 ? (
                                  <OrderSummary items={lines} maxLines={2} locale={locale} />
                                ) : (
                                  subText
                                )}
                              </p>
                            ) : null}
                            {changeCount > 0 ? (
                              <span className="chb">
                                {t(locale, 'order.changeRequestLabel')}{' '}
                                <b className="num">{changeCount}</b>
                              </span>
                            ) : (
                              <span className="stm">
                                {waitLabel ? <b>{waitLabel}</b> : null}
                                {!standardMode && subQueue ? <i>{subQueue.name}</i> : null}
                              </span>
                            )}
                          </div>
                          <Digits
                            value={digits}
                            variant="dg"
                            textureUrl={look.texture}
                            rolling={false}
                            sharedId={`ticket-num-${tk.id}`}
                          />
                        </div>
                      </SwipeRow>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </PullRefresh>
      </div>
    </div>
  );
}
