'use client';

import {
  t,
  type LocaleCode,
  type PublicCatalogItem,
  type Ticket,
} from '@qalart/shared';
import { Sheet } from '@/v3/motion';
import { Button } from '@/v3/ui';
import { formatStageDigits, resolveTicketLook, stageDigitScaleClass } from './helpers';

export interface V3GuestAddedSheetProps {
  open: boolean;
  onClose: () => void;
  locale: LocaleCode;
  ticket: Ticket | null;
  subQueueName: string | null;
  catalogItems: readonly PublicCatalogItem[];
  specialty?: string | null;
  standardMode: boolean;
  onPrintAgain: () => void;
}

/** The number in hand after adding a Walk-In Ticket: big code, name, Sub-Queue. */
export function V3GuestAddedSheet({
  open,
  onClose,
  locale,
  ticket,
  subQueueName,
  catalogItems,
  specialty,
  standardMode,
  onPrintAgain,
}: V3GuestAddedSheetProps) {
  const look = ticket
    ? resolveTicketLook(ticket, catalogItems, specialty, standardMode)
    : null;
  const digits = ticket ? formatStageDigits(ticket.code) : '';
  const guestLabel = ticket?.guestName?.trim() || t(locale, 'drawer.guest');

  return (
    <Sheet
      open={open && Boolean(ticket)}
      onClose={onClose}
      ariaLabel={digits || t(locale, 'arc.addGuest')}
      colored
      colorKey={look?.colorKey ?? 'a'}
      className="agd"
    >
      {ticket && look ? (
        <>
          <div className="hro">
            <b
              className={`num hrd ${stageDigitScaleClass(digits)}`.trimEnd()}
              style={look.texture ? { backgroundImage: `url(${look.texture})` } : undefined}
            >
              {digits}
            </b>
            <span className="hri">
              <span className="hrn">
                <strong>{guestLabel}</strong>
                {subQueueName ? <em>{subQueueName}</em> : null}
              </span>
            </span>
          </div>
          <Button variant="p" onClick={onClose}>
            {t(locale, 'common.done')}
          </Button>
          <Button variant="s" icon="print" onClick={onPrintAgain}>
            {t(locale, 'addGuest.printAgain')}
          </Button>
        </>
      ) : null}
    </Sheet>
  );
}
