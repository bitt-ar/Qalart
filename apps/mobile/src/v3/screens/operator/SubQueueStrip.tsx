'use client';

import type { LocaleCode, SubQueue, Ticket } from '@qalart/shared';
import { useEffect, useRef } from 'react';
import { useTapHold } from '@/v3/motion/tapHold';
import { availabilityLabel } from '../queues/labels';
import { OPERATOR_LABELS } from './helpers';

export interface SubQueueStripProps {
  locale: LocaleCode;
  subQueues: SubQueue[];
  /** Guests still in the queue: waiting, called or on their way. */
  activeTickets: readonly Ticket[];
  activeId: string;
  /** `pills` sits on the stage colour, `tabs` in the dark bar of the list. */
  variant: 'pills' | 'tabs';
  onSelect: (id: string) => void;
  onOpenOptions: (subQueue: SubQueue) => void;
}

/** The sub-queues of the open queue in one row; the chosen one opens its options on a second tap. */
export function SubQueueStrip({
  locale,
  subQueues,
  activeTickets,
  activeId,
  variant,
  onSelect,
  onOpenOptions,
}: SubQueueStripProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const bind = useTapHold();
  const items = [
    { id: 'all', name: OPERATOR_LABELS.all[locale], count: activeTickets.length, sub: null as SubQueue | null },
    ...subQueues.map((sq) => ({
      id: sq.id,
      name: sq.name,
      count: activeTickets.filter((tk) => tk.subQueueId === sq.id).length,
      sub: sq,
    })),
  ];
  const layoutKey = items.map((i) => `${i.id}${i.name}${i.count}${i.sub?.effectiveAvailability ?? ''}`).join('|');

  useEffect(() => {
    const row = rowRef.current;
    const active = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row || !active) return;
    const pill = pillRef.current;
    const place = () => {
      if (!pill) return;
      pill.style.width = `${active.offsetWidth}px`;
      pill.style.height = `${active.offsetHeight}px`;
      pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
      pill.style.opacity = '1';
    };
    place();
    const r = row.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    const left = a.left < r.left ? a.left - r.left - 16 : a.right > r.right ? a.right - r.right + 16 : 0;
    if (left !== 0 && typeof row.scrollBy === 'function') row.scrollBy({ left, behavior: 'smooth' });
    // Fonts, rotation and text size change the chip after the first paint.
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(place);
    ro.observe(active);
    return () => ro.disconnect();
  }, [activeId, layoutKey]);

  return (
    <div
      ref={rowRef}
      className={variant === 'pills' ? 'qcs v3-qcs' : 'tbs'}
      role="tablist"
      data-hscroll=""
      data-testid="sub-queue-strip"
    >
      {variant === 'pills' ? <span ref={pillRef} className="v3-qchip-pill" aria-hidden="true" /> : null}
      {items.map(({ id, name, count, sub }) => {
        const selected = id === activeId;
        const closed = sub !== null && sub.effectiveAvailability !== 'open';
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={sub ? `sub-chip-${sub.code}` : 'sub-chip-all'}
            {...bind(
              () => {
                if (selected && sub) onOpenOptions(sub);
                else onSelect(id);
              },
              sub ? () => onOpenOptions(sub) : undefined,
            )}
          >
            <span className="v3-qch-lbl">
              {name}
              {closed ? <em> · {availabilityLabel(locale, sub.effectiveAvailability)}</em> : null}
            </span>
            <b className="num">{count}</b>
          </button>
        );
      })}
    </div>
  );
}
