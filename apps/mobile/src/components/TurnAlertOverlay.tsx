'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useEffect } from 'react';
import { lookForItem, lookForTicket, type LookTicketOrderLineInput } from '@/v3/look';
import { capacitorAlertsBridge } from '@/lib/alerts';
import { TurnAlertView } from '@/v3/screens/guest/TurnAlertView';
import { formatStageDigits } from '@/v3/screens/operator/helpers';

export interface TurnAlertOverlayProps {
  locale: LocaleCode;
  ticketCode: string;
  callerIdentity: string | null;
  queueName: string;
  storeName?: string | null;
  busy?: boolean;
  specialty?: string | null;
  standard?: boolean;
  reveal?: boolean;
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
  reveal = false,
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

  // This screen is dark in every theme, so the clock and battery turn light while it is open.
  useEffect(() => {
    void capacitorAlertsBridge.setStatusBarStyle(true);
    return () => {
      const dark = Boolean(document.querySelector('.q-root.q-dark'));
      void capacitorAlertsBridge.setStatusBarStyle(dark);
    };
  }, []);

  // The server sends "#003"; the big number shows the digits only.
  const digits = formatStageDigits(ticketCode);

  const look = lookForTicket(
    {
      id: ticketId ?? ticketCode,
      ticketSeq: ticketSeq ?? Number.parseInt(digits, 10),
      orderItems: orderItems ?? null,
    },
    [],
    specialty,
    { standard },
  );

  const uniqueLines: LookTicketOrderLineInput[] = [];
  if (!standard && orderItems) {
    const seen = new Set<string>();
    for (const line of orderItems) {
      const key = line.itemId ?? line.name ?? '';
      if (!key || seen.has(key)) continue;
      seen.add(key);
      uniqueLines.push(line);
      if (uniqueLines.length === 3) break;
    }
  }
  const cuts: Array<string | null> = standard
    ? [null]
    : uniqueLines.length > 0
      ? uniqueLines.map(
          (line) =>
            lookForItem(
              {
                id: line.itemId,
                name: line.name,
                imagePath: line.imagePath,
                foodArt: line.foodArt,
              },
              specialty,
            ).cutout,
        )
      : [look.cutout];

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
      ticketCode={digits}
      callerLabel={counterLabel}
      subtitle={subtitle}
      showCodeLabel={t(locale, 'turn.showCode')}
      onMyWayLabel={t(locale, 'turn.onMyWay')}
      sendingLabel={t(locale, 'turn.sending')}
      busy={busy}
      standard={standard}
      reveal={reveal}
      colorKey={look.colorKey}
      textureUrl={look.texture}
      cuts={cuts}
      onOnMyWay={onOnMyWay}
    />
  );
}
