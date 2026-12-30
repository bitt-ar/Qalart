'use client';

import {
  t,
  type CatalogItem,
  type LocaleCode,
  type MainQueue,
  type QueueStateResponse,
  type SubQueue,
  type Ticket,
} from '@qalart/shared';
import { useMemo, type ReactNode } from 'react';
import { filterWaitingTicketsLowestFirst, pickNowServingTicket } from '@/lib/tv-board';
import { HoldButton, SwipeRow } from '@/v3/motion';
import {
  OPERATOR_LABELS,
  computePendingChangeDiffCount,
  formatStageDigits,
  resolveTicketLook,
  summarizeOrderItems,
  waitMinutesLabel,
} from '@/v3/screens/operator/helpers';
import { Button, Cut, Digits, Icon, IconButton } from '@/v3/ui';

export interface V3TabletLeftPaneProps {
  locale: LocaleCode;
  queues: MainQueue[];
  activeQueue: MainQueue | null;
  queueState: QueueStateResponse | null;
  catalogItems?: readonly CatalogItem[];
  specialty: string;
  selectedTicketId: string | null;
  busy?: boolean;
  hapticsEnabled?: boolean;
  /** Offline or refresh-error notice, drawn above the guest being served. */
  notice?: ReactNode;
  onOpenDrawer: () => void;
  onOpenSearch: () => void;
  onOpenQr: () => void;
  onSelectQueue: (queue: MainQueue) => void;
  onOpenQueueMenu: (queue: MainQueue) => void;
  onSelectTicket: (ticket: Ticket) => void;
  onCallTicket: (ticket: Ticket) => void;
  onCompleteTicket: (ticket: Ticket) => void;
  onRemoveTicket?: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
}

/**
 * `WD.tab` left pane for the 1100px+ split layout: the guest at the counter on top,
 * everyone else below as coloured rows. The slim bar on top is not in the drawing; it keeps
 * the menu, the queue switch, search and the QR code within reach on a tablet.
 */
export function V3TabletLeftPane({
  locale,
  queues,
  activeQueue,
  queueState,
  catalogItems = [],
  specialty,
  selectedTicketId,
  busy = false,
  hapticsEnabled = true,
  notice = null,
  onOpenDrawer,
  onOpenSearch,
  onOpenQr,
  onSelectQueue,
  onOpenQueueMenu,
  onSelectTicket,
  onCallTicket,
  onCompleteTicket,
  onRemoveTicket,
  onOpenTicketOptions,
}: V3TabletLeftPaneProps) {
  const tickets = queueState?.tickets ?? [];
  const subQueues = queueState?.subQueues ?? [];
  const subById = useMemo(() => {
    const map = new Map<string, SubQueue>();
    for (const sq of subQueues) map.set(sq.id, sq);
    return map;
  }, [subQueues]);

  const waitingTickets = useMemo(() => filterWaitingTicketsLowestFirst(tickets), [tickets]);
  const servingTicket = useMemo(() => pickNowServingTicket(tickets), [tickets]);
  const heroTicket =
    tickets.find((tk) => tk.id === selectedTicketId) ??
    servingTicket ??
    waitingTickets[0] ??
    null;
  const strips = useMemo(
    () => waitingTickets.filter((tk) => tk.id !== heroTicket?.id),
    [waitingTickets, heroTicket?.id],
  );

  // An empty, paused or closed queue is drawn by OperatorStageHome; see AppShell.
  if (!activeQueue || !heroTicket) return null;

  const heroLook = resolveTicketLook(heroTicket, catalogItems, specialty, false);
  const heroIsServing = heroTicket.status === 'called' || heroTicket.status === 'en_route';
  const heroDigits = formatStageDigits(heroTicket.code || heroTicket.ticketSeq);
  const heroGuest = heroTicket.guestName || t(locale, 'drawer.guest');

  return (
    <div className="tbl" data-testid="tablet-left-pane">
      <div className={`v3-tab-bar k-${heroLook.colorKey}`}>
        <IconButton icon="menu" ariaLabel={t(locale, 'nav.menu')} onClick={onOpenDrawer} />
        <div className="v3-tab-queues" role="tablist" data-hscroll="">
          {queues.map((q) => {
            const isActive = q.id === activeQueue.id;
            return (
              <button
                key={q.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={isActive ? 'on' : undefined}
                onClick={() => (isActive ? onOpenQueueMenu(q) : onSelectQueue(q))}
              >
                {q.name}{' '}
                <b className="num">
                  {isActive ? (queueState?.waitingCount ?? waitingTickets.length) : (q.waitingCount ?? 0)}
                </b>
              </button>
            );
          })}
        </div>
        <IconButton icon="search" ariaLabel={t(locale, 'common.search')} onClick={onOpenSearch} />
        <IconButton icon="qr" ariaLabel={t(locale, 'queue.qrCode')} onClick={onOpenQr} />
      </div>
      {notice}
      <div className={`tb1 k-${heroLook.colorKey}`}>
        <small>
          {heroIsServing
            ? t(locale, 'operator.servingLabel')
            : t(locale, 'guest.statusWaiting')}
        </small>
        <Digits value={heroDigits} textureUrl={heroLook.texture} className="dg" />
        <h2>{heroGuest}</h2>
        {heroLook.cutout ? <Cut src={heroLook.cutout} alt="" /> : null}
        <div className="cta">
          {heroIsServing ? (
            <HoldButton
              label={t(locale, 'v3.deliver')}
              hint={t(locale, 'v3.hold')}
              disabled={busy}
              hapticsEnabled={hapticsEnabled}
              onConfirm={() => onCompleteTicket(heroTicket)}
            />
          ) : (
            <Button variant="p" icon="bell" disabled={busy} onClick={() => onCallTicket(heroTicket)}>
              {t(locale, 'queue.callBtn')} <b className="num">{heroDigits}</b>
            </Button>
          )}
          <button
            type="button"
            className="rg"
            aria-label={`${t(locale, 'queue.menuTitle')} ${heroDigits}`}
            onClick={() => onOpenTicketOptions(heroTicket)}
          >
            <Icon name="more" />
          </button>
        </div>
      </div>

      <div className="uph">
        <h2>
          {OPERATOR_LABELS.upNext[locale]} <b className="num">{waitingTickets.length}</b>
        </h2>
      </div>

      <div className="v3-tab-strips">
        {strips.map((tk) => {
          const look = resolveTicketLook(tk, catalogItems, specialty, false);
          const digits = formatStageDigits(tk.code || tk.ticketSeq);
          const guestName = tk.guestName || t(locale, 'drawer.guest');
          const sq = tk.subQueueId ? subById.get(tk.subQueueId) : undefined;
          const summary = summarizeOrderItems(tk.orderItems, 2, locale);
          const pendingCount = computePendingChangeDiffCount(tk);

          return (
            <SwipeRow
              key={tk.id}
              colorKey={look.colorKey}
              callLabel={t(locale, 'queue.callBtn')}
              removeLabel={t(locale, 'queue.removeBtn')}
              disabled={busy}
              hapticsEnabled={hapticsEnabled}
              onCall={() => onCallTicket(tk)}
              onRemove={onRemoveTicket ? () => onRemoveTicket(tk) : undefined}
              onTap={() => onSelectTicket(tk)}
              onHold={() => onOpenTicketOptions(tk)}
            >
              <button
                type="button"
                className={`str k-${look.colorKey}`}
                data-testid={`tablet-strip-${digits}`}
              >
                <span className="sti">
                  <h3>{guestName}</h3>
                  {summary ? <p>{summary}</p> : null}
                  <span className="stm">
                    {pendingCount > 0 ? (
                      <span className="chb">
                        {t(locale, 'order.changeRequestLabel')}{' '}
                        <b className="num">{pendingCount}</b>
                      </span>
                    ) : (
                      <b>{waitMinutesLabel(tk.createdAtMs, locale)}</b>
                    )}
                    {sq ? <span>{sq.name}</span> : null}
                  </span>
                </span>
                <Digits value={digits} textureUrl={look.texture} className="dg" />
              </button>
            </SwipeRow>
          );
        })}
      </div>
    </div>
  );
}
