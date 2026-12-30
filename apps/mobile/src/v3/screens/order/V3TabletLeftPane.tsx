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
import { useMemo } from 'react';
import { filterWaitingTicketsLowestFirst, pickNowServingTicket } from '@/lib/tv-board';
import { HoldButton, SwipeRow } from '@/v3/motion';
import {
  formatStageDigits,
  resolveTicketLook,
} from '@/v3/screens/operator/helpers';
import { Cut, Digits, Empty } from '@/v3/ui';

const UP_NEXT_LABEL: Record<LocaleCode, string> = {
  en: 'Up next',
  ar: 'التالي في الدور',
  fr: 'Suivants',
  es: 'Siguientes',
  de: 'Als Nächstes',
  tr: 'Sıradakiler',
};

const DELIVER_LABEL: Record<LocaleCode, string> = {
  en: 'Hand over',
  ar: 'سلّم الطلب',
  fr: 'Remettre',
  es: 'Entregar',
  de: 'Übergeben',
  tr: 'Teslim et',
};

const HOLD_HINT_LABEL: Record<LocaleCode, string> = {
  en: 'Press and hold',
  ar: 'اضغط باستمرار',
  fr: 'Maintenir',
  es: 'Mantener',
  de: 'Gedrückt halten',
  tr: 'Basılı tut',
};

export interface V3TabletLeftPaneProps {
  locale: LocaleCode;
  activeQueue: MainQueue | null;
  queueState: QueueStateResponse | null;
  catalogItems?: readonly CatalogItem[];
  specialty: string;
  selectedTicketId: string | null;
  busy?: boolean;
  hapticsEnabled?: boolean;
  onSelectTicket: (ticket: Ticket) => void;
  onCallTicket: (ticket: Ticket) => void;
  onCompleteTicket: (ticket: Ticket) => void;
  onRemoveTicket?: (ticket: Ticket) => void;
  onOpenTicketOptions: (ticket: Ticket) => void;
}

/**
 * Exact `WD.tab` left pane for 1100px+ split-pane tablet layout.
 */
export function V3TabletLeftPane({
  locale,
  activeQueue,
  queueState,
  catalogItems = [],
  specialty,
  selectedTicketId,
  busy = false,
  hapticsEnabled = true,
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
    () => waitingTickets.filter((tk) => tk.id !== heroTicket?.id).slice(0, 4),
    [waitingTickets, heroTicket?.id],
  );

  if (!activeQueue || !heroTicket) {
    return (
      <div className="tbl" data-testid="tablet-left-pane">
        <Empty
          imageSrc={resolveTicketLook(null, catalogItems, specialty, false).cutout ?? undefined}
          title={t(locale, 'queue.noTicketsTitle')}
          body={t(locale, 'queue.noTicketsBody')}
        />
      </div>
    );
  }

  const heroLook = resolveTicketLook(heroTicket, catalogItems, specialty, false);
  const heroDigits = formatStageDigits(heroTicket.code || heroTicket.ticketSeq);
  const heroGuest = heroTicket.guestName || t(locale, 'drawer.guest');

  return (
    <div className="tbl" data-testid="tablet-left-pane">
      <div className={`tb1 k-${heroLook.colorKey}`}>
        <small>
          {heroTicket.status === 'called' || heroTicket.status === 'en_route'
            ? t(locale, 'operator.servingLabel')
            : t(locale, 'guest.statusWaiting')}
        </small>
        <Digits value={heroDigits} textureUrl={heroLook.texture} className="dg" />
        <h2>{heroGuest}</h2>
        {heroLook.cutout ? <Cut src={heroLook.cutout} alt="" /> : null}
        <div className="cta">
          <HoldButton
            label={DELIVER_LABEL[locale]}
            hint={HOLD_HINT_LABEL[locale]}
            disabled={busy}
            hapticsEnabled={hapticsEnabled}
            onConfirm={() => onCompleteTicket(heroTicket)}
          />
        </div>
      </div>

      <div className="uph">
        <h2>
          {UP_NEXT_LABEL[locale]} <b className="num">{waitingTickets.length}</b>
        </h2>
      </div>

      <div className="v3-tab-strips">
        {strips.map((tk) => {
          const look = resolveTicketLook(tk, catalogItems, specialty, false);
          const digits = formatStageDigits(tk.code || tk.ticketSeq);
          const guestName = tk.guestName || t(locale, 'drawer.guest');
          const sq = tk.subQueueId ? subById.get(tk.subQueueId) : undefined;
          const items = tk.orderItems ?? [];
          const summary =
            items.length > 0
              ? `${items.slice(0, 2).map((l) => l.name).join('، ')}${items.length > 2 ? ` +${items.length - 2}` : ''}`
              : '';
          const mins = Math.max(1, Math.floor((Date.now() - tk.createdAtMs) / 60000));
          const pendingCount = tk.pendingChange?.items.length ?? 0;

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
                <span className="stx">
                  <b>{guestName}</b>
                  {summary ? <small>{summary}</small> : null}
                  <span className="smt">
                    {pendingCount > 0 ? (
                      <em className="chb">
                        {t(locale, 'order.changeRequestLabel')}{' '}
                        <b className="num">{pendingCount}</b>
                      </em>
                    ) : (
                      <span>{mins}m</span>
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
