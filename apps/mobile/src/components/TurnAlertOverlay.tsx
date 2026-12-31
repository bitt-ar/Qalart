'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { useEffect } from 'react';
import type { LookTicketOrderLineInput } from '@/v3/look';
import { isDarkSurface, resolveTurnLook } from '@/v3/turn-look';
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

  // The server sends "#003"; the big number shows the digits only.
  const digits = formatStageDigits(ticketCode);

  const { look, pictures } = resolveTurnLook({
    ticketId: ticketId ?? ticketCode,
    ticketSeq: ticketSeq ?? Number.parseInt(digits, 10),
    orderItems: orderItems ?? null,
    specialty,
    standard,
  });
  // The surface takes the product's colour, so the clock and battery follow it, not the theme.
  const darkSurface = isDarkSurface(look);
  useEffect(() => {
    void capacitorAlertsBridge.setStatusBarStyle(darkSurface);
    return () => {
      const dark = Boolean(document.querySelector('.q-root.q-dark'));
      void capacitorAlertsBridge.setStatusBarStyle(dark);
    };
  }, [darkSurface]);

  const cuts: Array<string | null> = standard ? [null] : pictures.map((picture) => picture.src);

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
