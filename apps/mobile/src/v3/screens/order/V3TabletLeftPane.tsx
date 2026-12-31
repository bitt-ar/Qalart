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
import { Fragment, useMemo, type ReactNode } from 'react';
import { filterWaitingTicketsLowestFirst, pickNowServingTicket } from '@/lib/tv-board';
import { HoldButton, SwipeRow } from '@/v3/motion';
import {
  OPERATOR_LABELS,
  computePendingChangeDiffCount,
  formatStageDigits,
  resolveTicketCutouts,
  resolveTicketLook,
  waitMinutesLabel,
} from '@/v3/screens/operator/helpers';
import { guestsInQueue } from '@/v3/screens/queues/labels';
import { Button, Cut, Digits, Icon, IconButton } from '@/v3/ui';

const NO_ORDER_YET_LABEL: Record<LocaleCode, string> = {
  en: 'No order yet',
  ar: 'بلا طلب بعد',
  fr: 'Sans commande',
  es: 'Sin pedido',
  de: 'Keine Bestellung',
  tr: 'Sipariş yok',
};

type SummaryItem = { itemId: string; name: string; qty: number };

/** `summ` + `ord` in core.js: quantities per item, joined with a comma, `+N` after `max`. */
function renderOrderSummary(
  items: readonly SummaryItem[] | undefined,
  max: number,
  locale: LocaleCode,
): ReactNode {
  const grouped = new Map<string, { name: string; qty: number }>();
  for (const item of items ?? []) {
    const entry = grouped.get(item.itemId);
    if (entry) entry.qty += item.qty;
    else grouped.set(item.itemId, { name: item.name, qty: item.qty });
  }
  const list = [...grouped.values()];
  if (list.length === 0) return NO_ORDER_YET_LABEL[locale];
  const sep = locale === 'ar' ? '، ' : ', ';
  const shown = list.slice(0, list.length > max ? max : 99);
  const nodes: ReactNode[] = shown.map((entry, idx) => (
    <Fragment key={idx}>
      {idx > 0 ? sep : null}
      <bdi>
        {entry.qty > 1 ? (
          <>
            <bdi className="num">{entry.qty}×</bdi>{'\u00a0'}
          </>
        ) : null}
        {entry.name}
      </bdi>
    </Fragment>
  ));
  if (list.length > max) {
    nodes.push(' ');
    nodes.push(
      <bdi key="more" className="num mor">
        {`+${list.length - max}`}
      </bdi>,
    );
  }
  return nodes;
}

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
 * everyone else below as coloured rows. The menu, queue switch, search and QR code
 * float over the "up next" bar so the hero starts at the same height as the prototype.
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
  const heroCut = resolveTicketCutouts(heroTicket, catalogItems, specialty, false)[0];
  const heroIsServing = heroTicket.status === 'called' || heroTicket.status === 'en_route';
  const heroDigits = formatStageDigits(heroTicket.code || heroTicket.ticketSeq);
  const heroGuest = heroTicket.guestName || t(locale, 'drawer.guest');

  return (
    <div className="tbl" data-testid="tablet-left-pane">
      {notice}
      <div className={`tb1 k-${heroLook.colorKey}`}>
        <small>
          {heroIsServing
            ? t(locale, 'operator.servingLabel')
            : t(locale, 'guest.statusWaiting')}
        </small>
        <Digits value={heroDigits} textureUrl={heroLook.texture} className="dg" />
        <h2>{heroGuest}</h2>
        {heroCut ? (
          <Cut src={heroCut.src} alt="" framed={heroCut.framed} fallbackSrc={heroCut.fallbackSrc} />
        ) : null}
        <button
          type="button"
          className="v3-tab-more"
          aria-label={`${t(locale, 'queue.menuTitle')} ${heroDigits}`}
          onClick={() => onOpenTicketOptions(heroTicket)}
        >
          <Icon name="more" />
        </button>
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
        </div>
      </div>

      <div className="uph">
        <h2>
          {OPERATOR_LABELS.upNext[locale]} <b className="num">{waitingTickets.length}</b>
        </h2>
        <div className="v3-tab-tools">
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
                    {isActive && queueState
                      ? queueState.waitingCount + queueState.servingCount
                      : guestsInQueue(q)}
                  </b>
                </button>
              );
            })}
          </div>
          <IconButton icon="search" ariaLabel={t(locale, 'common.search')} onClick={onOpenSearch} />
          <IconButton icon="qr" ariaLabel={t(locale, 'queue.qrCode')} onClick={onOpenQr} />
        </div>
      </div>

      <div className="v3-tab-strips">
        {strips.map((tk) => {
          const look = resolveTicketLook(tk, catalogItems, specialty, false);
          const digits = formatStageDigits(tk.code || tk.ticketSeq);
          const guestName = tk.guestName || t(locale, 'drawer.guest');
          const sq = tk.subQueueId ? subById.get(tk.subQueueId) : undefined;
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
              onHold={() => onOpenTicketOptions(tk)}
            >
              <button
                type="button"
                className={`str k-${look.colorKey}`}
                data-testid={`tablet-strip-${digits}`}
                onClick={() => onSelectTicket(tk)}
              >
                <span className="sti">
                  <h3>{guestName}</h3>
                  <p>{renderOrderSummary(tk.orderItems, 2, locale)}</p>
                  {pendingCount > 0 ? (
                    <span className="chb">
                      {t(locale, 'order.changeRequestLabel')}{' '}
                      <b className="num">{pendingCount}</b>
                    </span>
                  ) : (
                    <span className="stm">
                      <b>{waitMinutesLabel(tk.createdAtMs, locale)}</b>
                      {sq ? <i>{sq.name}</i> : null}
                    </span>
                  )}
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
