'use client';

import { Fragment } from 'react';
import type { LocaleCode, TicketOrderItem } from '@qalart/shared';

export function OrderSummary({
  items,
  maxLines,
  locale,
}: {
  items: readonly TicketOrderItem[];
  maxLines: number;
  locale: LocaleCode;
}) {
  const grouped = new Map<string, { name: string; qty: number }>();
  for (const line of items) {
    const existing = grouped.get(line.itemId);
    if (existing) existing.qty += line.qty;
    else grouped.set(line.itemId, { name: line.name, qty: line.qty });
  }
  const entries = [...grouped.values()];
  const shown = entries.slice(0, maxLines);
  const sep = locale === 'ar' ? '، ' : ', ';
  return (
    <>
      {shown.map((entry, index) => (
        <Fragment key={index}>
          {index > 0 ? sep : null}
          {/* One piece per product: a name in the other direction must not take its neighbour's number. */}
          <bdi>
            {entry.qty > 1 ? (
              <>
                <bdi className="num">{entry.qty}×</bdi>{'\u00a0'}
              </>
            ) : null}
            {entry.name}
          </bdi>
        </Fragment>
      ))}
      {entries.length > maxLines ? (
        <>
          {' '}
          <bdi className="num mor">+{entries.length - maxLines}</bdi>
        </>
      ) : null}
    </>
  );
}
