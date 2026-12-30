'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useEffect } from 'react';
import { lookForTicket, type LookTicketOrderLineInput } from '@/v3/look';
import { TurnAlertView } from '@/v3/screens/guest/TurnAlertView';

export interface TurnAlertOverlayProps {
  locale: LocaleCode;
  ticketCode: string;
  callerIdentity: string | null;
  queueName: string;
  storeName?: string | null;
  busy?: boolean;
  specialty?: string | null;
  standard?: boolean;
  ticketId?: string | null;
  ticketSeq?: number | null;
  orderItems?: readonly LookTicketOrderLineInput[] | null;
  onOnMyWay: () => void;
  onDismiss: () => void;
}

export function TurnAlertOverlay({
  locale,
  ticketCode,
  callerIdentity,
  queueName,
  storeName,
  busy = false,
  specialty,
  standard = false,
  ticketId,
  ticketSeq,
  orderItems,
  onOnMyWay,
  onDismiss,
}: TurnAlertOverlayProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onDismiss();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [busy, onDismiss]);

  const look = lookForTicket(
    {
      id: ticketId ?? ticketCode,
      ticketSeq: ticketSeq ?? Number.parseInt(ticketCode, 10),
      orderItems: orderItems ?? null,
    },
    [],
    specialty,
    { standard },
  );

  const counterLabel =
    callerIdentity && callerIdentity.trim().length > 0
      ? callerIdentity.trim()
      : '';
  const subtitle = storeName ? `${queueName} · ${storeName}` : queueName;

  return (
    <TurnAlertView
      locale={locale}
      ariaLabel={t(locale, 'turn.ariaLabel')}
      title={t(locale, 'turn.title')}
      ticketCode={ticketCode}
      callerLabel={counterLabel}
      subtitle={subtitle}
      showCodeLabel={t(locale, 'turn.showCode')}
      onMyWayLabel={t(locale, 'turn.onMyWay')}
      sendingLabel={t(locale, 'turn.sending')}
      busy={busy}
      colorKey={look.colorKey}
      textureUrl={look.texture}
      cutoutUrl={look.cutout}
      onOnMyWay={onOnMyWay}
    />
  );
}
