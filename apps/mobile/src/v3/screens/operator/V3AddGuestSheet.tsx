'use client';

import {
  INPUT_LIMITS,
  t,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
  type SubQueue,
  type WalkInTicketInput,
} from '@qalart/shared';
import { useRef, useState } from 'react';
import { ItemPhoto } from '@/components/ItemPhoto';
import { D1AdapterError } from '@/lib/d1-adapter';
import { effectivePrice, lineKey, toMinorUnits, useMenuCart } from '@/lib/menu-cart';
import { randomUuid } from '@/lib/storage';
import { isPermissionDenied, isTeamEviction } from '@/lib/team-access';
import { Sheet } from '@/v3/motion';
import { useTapHold } from '@/v3/motion/tapHold';
import { lookForItem } from '@/v3/look';
import { Button, Chips, Cut, Field, Icon } from '@/v3/ui';
import { GuestProductSheet, type GuestMenuVariantOption } from '../guest/GuestMenuScreenView';
import { currencyLabel, formatMoneyParts } from './helpers';

export interface V3AddGuestSheetProps {
  open: boolean;
  onClose: () => void;
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty?: string | null;
  subQueues: readonly SubQueue[];
  catalogItems: readonly CatalogItem[];
  showProducts: boolean;
  printerReady: boolean;
  onSubmit: (input: WalkInTicketInput) => Promise<void>;
}

function addGuestErrorMessage(locale: LocaleCode, err: unknown): string {
  if (isPermissionDenied(err) || isTeamEviction(err)) {
    return t(locale, 'teams.noPermission');
  }
  if (err instanceof D1AdapterError) {
    if (err.status === 403) return t(locale, 'teams.noPermission');
    if (err.status === 429) return t(locale, 'addGuest.tooMany');
    if (err.status === 409) {
      const msg = err.message.toLowerCase();
      if (msg.includes('occupied')) return t(locale, 'subq.errorOccupied');
      if (msg.includes('hidden') || msg.includes('sub-queue is not accepting')) return t(locale, 'subq.errorHidden');
      if (msg.includes('sub-queue') && (msg.includes('capacity') || msg.includes('full'))) {
        return t(locale, 'subq.errorFull');
      }
      if (msg.includes('paused')) return t(locale, 'guest.errorPaused');
      if (msg.includes('closed') || msg.includes('not accepting')) return t(locale, 'guest.errorClosed');
      if (msg.includes('capacity') || msg.includes('full')) return t(locale, 'guest.errorFull');
    }
  }
  return t(locale, 'queue.errorGeneric');
}

/**
 * Add a Walk-In Ticket by hand: optional name, an open Sub-Queue when there is
 * one, and the Catalog tray in Product Menu Mode. One clientRequestId per
 * opened sheet, so a retry after a lost answer cannot add a second Ticket.
 */
export function V3AddGuestSheet({
  open,
  onClose,
  locale,
  currency,
  specialty,
  subQueues,
  catalogItems,
  showProducts,
  printerReady,
  onSubmit,
}: V3AddGuestSheetProps) {
  const [clientRequestId] = useState(() => randomUuid());
  const [name, setName] = useState('');
  const openSubs = subQueues.filter(
    (sq) => sq.deletedAtMs === null && sq.effectiveAvailability === 'open',
  );
  const [subQueueId, setSubQueueId] = useState(() => openSubs[0]?.id ?? '');
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const bind = useTapHold();

  const {
    cart,
    itemById,
    adjust,
    setExactQty,
    totalQtyForItem,
    summary,
  } = useMenuCart(catalogItems);

  const currencyText = currencyLabel(currency, locale);
  const totalParts = formatMoneyParts(summary.totalMinor, currency, locale);

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    const input: WalkInTicketInput = { clientRequestId, locale };
    const trimmed = name.trim();
    if (trimmed) input.guestName = trimmed.slice(0, INPUT_LIMITS.guestName);
    if (subQueueId) input.subQueueId = subQueueId;
    if (showProducts) {
      const lines = Object.values(cart).filter((line) => line.qty > 0);
      if (lines.length > 0) input.orderItems = lines;
    }
    try {
      await onSubmit(input);
    } catch (err) {
      setError(addGuestErrorMessage(locale, err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const detailItem = detailItemId ? itemById.get(detailItemId) ?? null : null;
  const detailLook = detailItem ? lookForItem({ ...detailItem, imagePath: null }, specialty) : null;
  const detailStock =
    detailItem && detailItem.trackStock
      ? Math.max(0, Math.floor(detailItem.stock ?? 0))
      : undefined;
  const detailQty = detailItem ? totalQtyForItem(detailItem.id) : 0;
  const detailVariants: GuestMenuVariantOption[] | undefined =
    detailItem && detailItem.variants.length > 0
      ? detailItem.variants.map((variant) => {
          const vQty = cart[lineKey(detailItem.id, variant.id)]?.qty ?? 0;
          const vMax =
            detailStock !== undefined
              ? Math.max(0, detailStock - (detailQty - vQty))
              : undefined;
          return {
            id: variant.id,
            itemId: detailItem.id,
            label: variant.label,
            priceMajor: effectivePrice(detailItem, variant),
            qty: vQty,
            maxQty: vMax,
            disabled: submitting || (detailStock !== undefined && detailStock <= 0),
            addAriaLabel: `${t(locale, 'order.addOneAria')} ${variant.label}`,
            removeAriaLabel: `${t(locale, 'order.removeOneAria')} ${variant.label}`,
            onAdd: () => adjust(detailItem, variant.id, 1),
            onRemove: () => adjust(detailItem, variant.id, -1),
          };
        })
      : undefined;

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (!submittingRef.current) onClose();
      }}
      ariaLabel={t(locale, 'arc.addGuest')}
      title={t(locale, 'arc.addGuest')}
      className="ags"
      footer={
        <div className="agf">
          {error ? (
            <p className="errt" role="alert">
              <Icon name="warn" />
              {error}
            </p>
          ) : null}
          {showProducts ? (
            <div className="tft">
              <span>{t(locale, 'order.totalLabel')}</span>
              <bdi className="mny">
                <span className="num">{totalParts.num}</span> <small>{totalParts.cur}</small>
              </bdi>
            </div>
          ) : null}
          <Button
            variant="p"
            icon={printerReady ? 'print' : undefined}
            disabled={submitting}
            data-testid="add-guest-submit"
            onClick={() => void handleSubmit()}
          >
            {printerReady ? t(locale, 'addGuest.addAndPrint') : t(locale, 'addGuest.add')}
          </Button>
        </div>
      }
    >
      <div className="q-sheet-form">
        <Field
          id="addGuestName"
          label={t(locale, 'addGuest.nameLabel')}
          placeholder={t(locale, 'guest.namePlaceholder')}
          maxLength={INPUT_LIMITS.guestName}
          value={name}
          onValueChange={setName}
        />
        {openSubs.length > 0 ? (
          <Chips
            items={openSubs.map((sq) => ({ id: sq.id, label: sq.name }))}
            activeId={subQueueId}
            onChange={(id) => setSubQueueId((prev) => (prev === id ? '' : id))}
            wrap
          />
        ) : null}
        {showProducts ? (
          <div className="sg">
            {catalogItems.map((item) => {
              const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
              const isOut = item.trackStock && stock !== null && stock <= 0;
              const hasVariants = item.variants.length > 0;
              const qty = totalQtyForItem(item.id);
              const minDisplayPrice = hasVariants
                ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
                : item.price;
              const priceParts = formatMoneyParts(toMinorUnits(minDisplayPrice), currency, locale);
              const look = lookForItem({ ...item, imagePath: null }, specialty);
              const framed = lookForItem(item, specialty).framed === true;
              const disabled = isOut || !item.isAvailable || submitting;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`it k-${look.colorKey}${disabled ? ' off' : ''}${qty > 0 ? ' has' : ''}`}
                  data-testid={`menu-item-${item.id}`}
                  aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                  disabled={disabled}
                  {...bind(
                    () => {
                      if (hasVariants) setDetailItemId(item.id);
                      else adjust(item, null, 1);
                    },
                    () => setDetailItemId(item.id),
                  )}
                >
                  <ItemPhoto imagePath={item.imagePath} framed={framed}>
                    {look.cutout ? <Cut src={look.cutout} alt="" /> : null}
                  </ItemPhoto>
                  <strong>{item.name}</strong>
                  <span className="itp">
                    <bdi className="mny">
                      <span className="num">{priceParts.num}</span> <small>{priceParts.cur}</small>
                    </bdi>
                  </span>
                  {isOut ? <span className="avb p">{t(locale, 'order.outOfStock')}</span> : null}
                  {qty > 0 ? (
                    <b key={qty} className="num itc">
                      {qty}
                    </b>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      {detailItem && detailLook ? (
        <GuestProductSheet
          locale={locale}
          currencyText={currencyText}
          detail={{
            name: detailItem.name,
            priceMajor:
              detailItem.variants.length > 0
                ? Math.min(...detailItem.variants.map((v) => effectivePrice(detailItem, v)))
                : detailItem.price,
            colorKey: detailLook.colorKey,
            cutoutUrl: detailLook.cutout,
            uploadedImagePath: detailItem.imagePath ?? null,
            framed: lookForItem(detailItem, specialty).framed === true,
            description: detailItem.description?.trim() || null,
            qty: detailQty,
            maxQty: detailStock,
            trayQtyAria: t(locale, 'order.productTrayQtyAria'),
            variants: detailVariants,
            decreaseLabel: t(locale, 'order.removeOneAria'),
            increaseLabel: t(locale, 'order.addOneAria'),
            addLabel: t(locale, 'order.productAddToTray'),
            doneLabel: t(locale, 'common.done'),
            onAddToTray: () => adjust(detailItem, null, 1),
            onChangeQty: (next) => setExactQty(detailItem, next),
            onClose: () => setDetailItemId(null),
          }}
        />
      ) : null}
    </Sheet>
  );
}
