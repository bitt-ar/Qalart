'use client';

import {
  t,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
  type Ticket,
} from '@qalart/shared';
import { useState } from 'react';
import { formatShortDeviceTag } from '@/lib/input-utils';
import { Sheet } from '@/v3/motion';
import { Button, Digits, Field, Icon, Row } from '@/v3/ui';
import {
  formatMoneyParts,
  formatStageDigits,
  resolveTicketLook,
} from './helpers';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.qalart';

export interface V3TicketOptionsSheetProps {
  open: boolean;
  onClose: () => void;
  locale: LocaleCode;
  ticket: Ticket | null;
  catalogItems: readonly CatalogItem[];
  specialty?: string | null;
  currency: CurrencyCode;
  standardMode: boolean;
  busy?: boolean;
  onCall: (ticket: Ticket) => void;
  onComplete: (ticket: Ticket) => void;
  onOpenOrder?: (ticket: Ticket) => void;
  onPrintOrder?: (ticket: Ticket) => void;
  onPrintReceipt?: (ticket: Ticket) => void;
  onMoveBack: (ticket: Ticket) => void;
  onRemove?: (ticket: Ticket) => void;
  onBan?: (ticket: Ticket) => void;
  onOpenBlockedDevices?: (ticket: Ticket) => void;
}

/**
 * Ticket options sheet matching `SH.tk` in `docs/app-redesign/full-source/op.js`.
 */
export function V3TicketOptionsSheet({
  open,
  onClose,
  locale,
  ticket,
  catalogItems,
  specialty,
  currency,
  standardMode,
  busy = false,
  onCall,
  onComplete,
  onOpenOrder,
  onPrintOrder,
  onPrintReceipt,
  onMoveBack,
  onRemove,
  onBan,
  onOpenBlockedDevices,
}: V3TicketOptionsSheetProps) {
  const look = ticket
    ? resolveTicketLook(ticket, catalogItems, specialty, standardMode)
    : null;
  const digits = ticket ? formatStageDigits(ticket.code) : '';
  const guestLabel = ticket?.guestName?.trim() || t(locale, 'drawer.guest');
  const totalMinor = ticket
    ? ticket.orderTotalMinor > 0
      ? ticket.orderTotalMinor
      : (ticket.orderItems ?? []).reduce((sum, l) => sum + l.lineTotalMinor, 0)
    : 0;
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const confirmingRemove = Boolean(ticket && confirmRemoveId === ticket.id);
  const closeSheet = () => {
    setConfirmRemoveId(null);
    onClose();
  };

  return (
    <Sheet
      open={open && Boolean(ticket)}
      onClose={closeSheet}
      ariaLabel={digits || t(locale, 'queue.menuTitle')}
      header={
        ticket && look ? (
          <div className={`tkh k-${look.colorKey}`}>
            <Digits
              value={digits}
              variant="dg"
              textureUrl={look.texture}
              rolling={false}
            />
            <h2>{guestLabel}</h2>
          </div>
        ) : undefined
      }
      className="mnl"
    >
      {ticket && confirmingRemove ? (
        <div data-testid="ticket-remove-confirm">
          <h3 className="lead" style={{ fontSize: 19, fontWeight: 900 }}>
            {t(locale, 'queue.removeConfirmTitle')}
          </h3>
          <p className="lead">{t(locale, 'queue.removeConfirmBody')}</p>
          <div className="b2" style={{ marginTop: 12 }}>
            <Button
              variant="s"
              disabled={busy}
              data-testid="confirm-remove-cancel"
              onClick={() => setConfirmRemoveId(null)}
            >
              {t(locale, 'common.cancel')}
            </Button>
            <Button
              variant="d"
              icon="trash"
              data-testid="confirm-remove-submit"
              disabled={busy}
              onClick={() => {
                if (busy) return;
                closeSheet();
                onRemove?.(ticket);
              }}
            >
              {t(locale, 'queue.removeBtn')}
            </Button>
          </div>
        </div>
      ) : ticket ? (
        <div className="rws" data-testid="ticket-actions-sheet">
          <Row
            icon="bell"
            title={t(locale, 'queue.callBtn')}
            showChevron={false}
            onClick={() => {
              if (busy) return;
              onClose();
              onCall(ticket);
            }}
          />
          <Row
            icon="check"
            title={t(locale, 'queue.completeBtn')}
            showChevron={false}
            onClick={() => {
              if (busy) return;
              onClose();
              onComplete(ticket);
            }}
          />
          {!standardMode && onOpenOrder ? (
            <Row
              icon="bag"
              title={t(locale, 'order.openOrderBtn')}
              end={
                totalMinor > 0 ? (
                  <bdi className="mny">
                    <span className="num">{formatMoneyParts(totalMinor, currency, locale).num}</span>{' '}
                    <small>{formatMoneyParts(totalMinor, currency, locale).cur}</small>
                  </bdi>
                ) : undefined
              }
              onClick={() => {
                if (busy) return;
                onClose();
                onOpenOrder(ticket);
              }}
            />
          ) : null}
          {!standardMode && onPrintOrder ? (
            <Row
              icon="print"
              title={t(locale, 'v3.kprint')}
              showChevron={false}
              onClick={() => {
                if (busy) return;
                onClose();
                onPrintOrder(ticket);
              }}
            />
          ) : null}
          {onPrintReceipt ? (
            <Row
              icon="box"
              title={t(locale, 'printer.printReceipt')}
              showChevron={false}
              onClick={() => {
                if (busy) return;
                onClose();
                onPrintReceipt(ticket);
              }}
            />
          ) : null}
          <Row
            icon="end"
            title={t(locale, 'queue.moveBackBtn')}
            showChevron={false}
            onClick={() => {
              if (busy) return;
              onClose();
              onMoveBack(ticket);
            }}
          />
          {onRemove ? (
            <Row
              icon="trash"
              danger
              title={t(locale, 'queue.removeBtn')}
              showChevron={false}
              onClick={() => {
                if (busy) return;
                setConfirmRemoveId(ticket.id);
              }}
            />
          ) : null}
          {onBan && !ticket.walkIn ? (
            <Row
              icon="ban"
              danger
              title={t(locale, 'queue.banBtn')}
              onClick={() => {
                if (busy) return;
                onClose();
                onBan(ticket);
              }}
            />
          ) : null}
          {onOpenBlockedDevices ? (
            <Row
              icon="users"
              title={t(locale, 'queue.bannedDevices')}
              onClick={() => {
                if (busy) return;
                onClose();
                onOpenBlockedDevices(ticket);
              }}
            />
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}

export interface V3ConfirmBanSheetProps {
  open: boolean;
  onClose: () => void;
  locale: LocaleCode;
  ticket: Ticket | null;
  busy?: boolean;
  onConfirm: (reason: string) => void;
}

/**
 * Ban device confirmation sheet matching `SH.ban` with optional `v3.banNote` field.
 */
export function V3ConfirmBanSheet({
  open,
  onClose,
  locale,
  ticket,
  busy = false,
  onConfirm,
}: V3ConfirmBanSheetProps) {
  const [reason, setReason] = useState('');
  const digits = ticket ? formatStageDigits(ticket.code) : '';
  const guestLabel = ticket?.guestName?.trim() || t(locale, 'queue.banAnonymousGuest');
  const deviceTag = ticket ? formatShortDeviceTag(ticket.guestDeviceId) : '';

  return (
    <Sheet
      open={open && Boolean(ticket)}
      onClose={onClose}
      ariaLabel={t(locale, 'queue.banConfirmTitle')}
      title={t(locale, 'queue.banConfirmTitle')}
    >
      {ticket ? (
        <div data-testid="confirm-ban-sheet">
          <p className="lead" data-testid="ban-identity-card">
            <b>
              <bdi className="num">{digits}</bdi> {guestLabel}
            </b>{' '}
            {deviceTag ? (
              <>
                {'· '}
                <bdi className="num v3-ban-tag" dir="ltr">
                  {deviceTag}
                </bdi>
              </>
            ) : null}
          </p>
          <p className="lead">{t(locale, 'queue.banConfirmBody')}</p>
          <Field
            data-testid="ban-reason-input"
            maxLength={120}
            placeholder={t(locale, 'v3.banNote')}
            ariaLabel={t(locale, 'v3.banNote')}
            value={reason}
            onValueChange={setReason}
          />
          <div className="b2">
            <Button variant="s" disabled={busy} onClick={onClose}>
              {t(locale, 'common.cancel')}
            </Button>
            <Button
              variant="d"
              icon="ban"
              data-testid="confirm-ban-submit"
              disabled={busy}
              onClick={() => {
                onConfirm(reason.trim());
                setReason('');
              }}
            >
              {t(locale, 'queue.banBtn')}
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

export interface V3RatingSheetProps {
  open: boolean;
  locale: LocaleCode;
  onAccept: () => void;
  onDismiss: () => void;
}

/**
 * Calm app rating sheet matching `SH.rate` in `docs/app-redesign/full-source/op.js`.
 */
export function V3RatingSheet({
  open,
  locale,
  onAccept,
  onDismiss,
}: V3RatingSheetProps) {
  const handleRate = () => {
    try {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // Best-effort external launch.
    }
    onAccept();
  };

  return (
    <Sheet
      open={open}
      onClose={onDismiss}
      ariaLabel={t(locale, 'lifecycle.rateTitle')}
    >
      <div data-testid="lifecycle-rating-card">
        <div className="rts" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((idx) => (
            <span key={idx} style={{ '--j': idx } as React.CSSProperties}>
              <Icon name="star" />
            </span>
          ))}
        </div>
        <div className="rtt">
          <h2>{t(locale, 'lifecycle.rateTitle')}</h2>
          <p>{t(locale, 'lifecycle.rateBody')}</p>
        </div>
        <Button variant="p" data-testid="lifecycle-accept-btn" onClick={handleRate}>
          {t(locale, 'lifecycle.rateAction')}
        </Button>
        <Button variant="q" data-testid="lifecycle-dismiss-btn" onClick={onDismiss}>
          {t(locale, 'lifecycle.maybeLater')}
        </Button>
      </div>
    </Sheet>
  );
}
