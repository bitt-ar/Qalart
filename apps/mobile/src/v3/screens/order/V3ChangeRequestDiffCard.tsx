'use client';

import {
  t,
  type CurrencyCode,
  type LocaleCode,
  type Ticket,
  type TicketOrderItem,
} from '@qalart/shared';
import { formatMoneyParts } from '@/v3/screens/store/v3Root';
import { Icon } from '@/v3/ui';

function itemDisplayName(item: Pick<TicketOrderItem, 'name' | 'variantLabel'>): string {
  return item.variantLabel ? `${item.name} (${item.variantLabel})` : item.name;
}

export interface ChangeRequestDiffCardProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  ticket: Ticket;
  busy?: boolean;
  onApprove: (ticket: Ticket) => void;
  onDecline: (ticket: Ticket) => void;
}

/**
 * Prototype `.dif` change request card (shared between `OperatorQueuesView` and `TicketOrderTray`).
 */
export function ChangeRequestDiffCard({
  locale,
  currency,
  ticket,
  busy = false,
  onApprove,
  onDecline,
}: ChangeRequestDiffCardProps) {
  const pending = ticket.pendingChange;
  if (!pending) return null;

  const curItems = ticket.orderItems ?? [];
  const nextItems = pending.items ?? [];

  const curMap = new Map<string, number>();
  const nextMap = new Map<string, number>();
  for (const it of curItems) {
    const label = itemDisplayName(it);
    curMap.set(label, (curMap.get(label) ?? 0) + it.qty);
  }
  for (const it of nextItems) {
    const label = itemDisplayName(it);
    nextMap.set(label, (nextMap.get(label) ?? 0) + it.qty);
  }

  const diffLines: Array<{ kind: 'add' | 'rem' | 'neutral'; text: string }> = [];
  for (const [label, nxt] of nextMap.entries()) {
    const prev = curMap.get(label) ?? 0;
    if (prev === 0) {
      diffLines.push({ kind: 'add', text: `+ ${nxt}× ${label}` });
    } else if (nxt !== prev) {
      diffLines.push({ kind: 'add', text: `${label}: ${prev} → ${nxt}` });
    }
  }
  for (const [label, prev] of curMap.entries()) {
    if (!nextMap.has(label)) {
      diffLines.push({ kind: 'rem', text: `− ${prev}× ${label}` });
    }
  }

  const deltaMinor = pending.totalMinor - ticket.orderTotalMinor;
  const totalParts = formatMoneyParts(pending.totalMinor, currency, locale);
  const deltaParts = formatMoneyParts(Math.abs(deltaMinor), currency, locale);
  const deltaPrefix = deltaMinor > 0 ? '+' : deltaMinor < 0 ? '−' : '';

  return (
    <div
      className="dif"
      data-testid={`change-diff-${ticket.code}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="dfh">
        <b>{t(locale, 'order.changeRequestLabel')}</b>
        <small>
          <bdi className="mny">
            <span className="num">{totalParts.num}</span> <small>{totalParts.cur}</small>
          </bdi>
          {deltaMinor !== 0 ? (
            <>
              {' '}
              ({deltaPrefix}
              <bdi className="mny">
                <span className="num">{deltaParts.num}</span> <small>{deltaParts.cur}</small>
              </bdi>
              )
            </>
          ) : null}
        </small>
      </div>

      {diffLines.map((line, idx) => (
        <p key={idx} className={line.kind === 'add' ? 'add' : line.kind === 'rem' ? 'rem' : undefined}>
          <span>{line.text}</span>
        </p>
      ))}

      <div className="dfb">
        <button
          type="button"
          aria-label={t(locale, 'order.declineChange')}
          data-testid={`decline-change-${ticket.code}`}
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onDecline(ticket);
          }}
        >
          <Icon name="x" />
          <span>{t(locale, 'teams.reject')}</span>
        </button>
        <button
          type="button"
          className="y"
          aria-label={t(locale, 'order.approveChange')}
          data-testid={`approve-change-${ticket.code}`}
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            onApprove(ticket);
          }}
        >
          <Icon name="check" />
          <span>{t(locale, 'teams.accept')}</span>
        </button>
      </div>
    </div>
  );
}
