'use client';

import type { CurrencyCode, LocaleCode } from '@qalart/shared';
import { useRef } from 'react';
import { ItemPhoto } from '@/components/ItemPhoto';
import { Sheet, useFlip, type SurfaceKey } from '@/v3/motion';
import { useTapHold } from '@/v3/motion/tapHold';
import { Button, Chips, CountUp, Cut, Icon, IconButton, Stepper } from '@/v3/ui';
import { currencyLabel } from '../operator/helpers';
import { useV3RootProps } from '../entry/v3Scope';
import { GuestSheetPortal } from './GuestSheetPortal';
import './guest.css';

export interface GuestMenuCategoryChip {
  id: string;
  label: string;
}

export interface GuestMenuCardItem {
  id: string;
  name: string;
  priceMajor: number;
  qty: number;
  colorKey: SurfaceKey;
  cutoutUrl: string | null;
  uploadedImagePath?: string | null;
  framed?: boolean;
  disabled: boolean;
  badge?: string | null;
  addAriaLabel: string;
  /** A tap: one more, or the choices when the product has several. */
  onAdd: () => void;
  /** A long press. */
  onOpenDetail: () => void;
  /** Optional minus on the card (add-guest page); the Guest menu leaves it unset. */
  onRemove?: () => void;
  removeAriaLabel?: string;
}

export interface GuestMenuVariantOption {
  id: string;
  itemId: string;
  label: string;
  priceMajor: number;
  qty: number;
  maxQty?: number;
  disabled: boolean;
  addAriaLabel: string;
  removeAriaLabel: string;
  onAdd: () => void;
  onRemove: () => void;
}

export interface GuestMenuScreenViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  storeTitle: string;
  subtitle: string;
  backLabel: string;
  subQueueName?: string | null;
  changeSubQueueLabel: string;
  onEditSubQueue?: () => void;
  categories: readonly GuestMenuCategoryChip[];
  activeCategoryId: string;
  onCategoryChange: (id: string) => void;
  items: readonly GuestMenuCardItem[];
  emptyText: string;
  totalLabel: string;
  totalMajor: number;
  totalQty: number;
  clearTrayLabel: string;
  confirmLabel: string;
  joinWithoutOrderingLabel?: string;
  allowEmptyJoin: boolean;
  isChangeMode: boolean;
  busy: boolean;
  error: string | null;
  onClearTray: () => void;
  onConfirm: () => void;
  onJoinWithoutOrdering?: () => void;
  onBack: () => void;
  detailSheet?: {
    name: string;
    priceMajor: number;
    colorKey: SurfaceKey;
    cutoutUrl: string | null;
    uploadedImagePath?: string | null;
    framed?: boolean;
    description: string | null;
    qty: number;
    maxQty?: number;
    trayQtyAria: string;
    variants?: readonly GuestMenuVariantOption[];
    decreaseLabel: string;
    increaseLabel: string;
    addLabel: string;
    doneLabel: string;
    onAddToTray: () => void;
    onChangeQty: (next: number) => void;
    onClose: () => void;
  };
}

export function GuestMenuScreenView({
  locale,
  currency,
  storeTitle,
  subtitle,
  backLabel,
  subQueueName,
  changeSubQueueLabel,
  onEditSubQueue,
  categories,
  activeCategoryId,
  onCategoryChange,
  items,
  emptyText,
  totalLabel,
  totalMajor,
  totalQty,
  clearTrayLabel,
  confirmLabel,
  joinWithoutOrderingLabel,
  allowEmptyJoin,
  isChangeMode,
  busy,
  error,
  onClearTray,
  onConfirm,
  onJoinWithoutOrdering,
  onBack,
  detailSheet,
}: GuestMenuScreenViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed');
  const currencyText = currencyLabel(currency, locale);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const bind = useTapHold();
  useFlip(gridRef, `${activeCategoryId}:${items.map((i) => i.id).join(',')}`);

  return (
    <div className={className} dir={dir} lang={lang} id="screen-guest-menu" data-testid="guest-menu-view">
      <div className="v3-guest-col gmn">
        <header className="hd">
          <IconButton icon="bk" ariaLabel={backLabel} onClick={onBack} />
          <button type="button" className="tt" tabIndex={-1}>
            <b>{storeTitle}</b>
            <small>{subtitle}</small>
          </button>
          <span className="ib no" aria-hidden="true" />
        </header>

        <div className="scroll pb">
          {subQueueName && onEditSubQueue && (
            <button
              type="button"
              className="sbn"
              data-testid="guest-menu-subqueue-badge"
              onClick={onEditSubQueue}
            >
              <Icon name="door" />
              <b>{subQueueName}</b>
              <em>{changeSubQueueLabel}</em>
            </button>
          )}

          {error && (
            <p className="errt" role="alert">
              {error}
            </p>
          )}

          <Chips
            items={categories.map((c) => ({ id: c.id, label: c.label }))}
            activeId={activeCategoryId}
            onChange={onCategoryChange}
          />

          <div ref={gridRef} className="sg">
            {items.length === 0 ? (
              <p className="nob" style={{ gridColumn: '1 / -1' }}>
                {emptyText}
              </p>
            ) : (
              items.map((item) => (
                <GuestMenuCard key={item.id} item={item} bind={bind} currencyText={currencyText} />
              ))
            )}
          </div>
        </div>

        <div className="ordb" data-testid="guest-cart-dock">
          <div className="tft">
            <span>{totalLabel}</span>
            <CountUp value={totalMajor} currency={currencyText} />
            {totalQty > 0 && (
              <button type="button" aria-label={clearTrayLabel} onClick={onClearTray}>
                <Icon name="trash" />
              </button>
            )}
          </div>

          {totalQty > 0 || isChangeMode ? (
            <Button
              variant="p"
              data-testid="guest-menu-confirm-btn"
              disabled={busy}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          ) : allowEmptyJoin && onJoinWithoutOrdering ? (
            <Button
              variant="s"
              data-testid="join-without-ordering-link"
              disabled={busy}
              onClick={onJoinWithoutOrdering}
            >
              {joinWithoutOrderingLabel ?? ''}
            </Button>
          ) : (
            <Button variant="p" data-testid="guest-menu-confirm-btn" disabled>
              {confirmLabel}
            </Button>
          )}
        </div>

      </div>

      {detailSheet ? (
        <GuestProductSheet locale={locale} detail={detailSheet} currencyText={currencyText} />
      ) : null}
    </div>
  );
}

/**
 * One product card of the menu grid. The add-guest page reuses it and passes
 * `onRemove` for its visible minus; the Guest menu never does.
 */
export function GuestMenuCard({
  item,
  bind,
  currencyText,
}: {
  item: GuestMenuCardItem;
  bind: ReturnType<typeof useTapHold>;
  currencyText: string;
}) {
  return (
    <button
      type="button"
      className={`it k-${item.colorKey}${item.disabled ? ' off' : ''}${item.qty > 0 ? ' has' : ''}`}
      data-flip={item.id}
      data-testid={`menu-item-${item.id}`}
      aria-label={item.addAriaLabel}
      disabled={item.disabled}
      {...bind(item.onAdd, item.onOpenDetail)}
    >
      <ItemPhoto imagePath={item.uploadedImagePath} framed={item.framed === true}>
        {item.cutoutUrl ? <Cut src={item.cutoutUrl} alt="" /> : null}
      </ItemPhoto>
      <strong>{item.name}</strong>
      <span className="itp">
        <CountUp value={item.priceMajor} currency={currencyText} />
        {item.onRemove && item.qty > 0 ? (
          <span
            role="button"
            tabIndex={0}
            className="itm"
            aria-label={item.removeAriaLabel}
            data-testid={`menu-item-remove-${item.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              item.onRemove?.();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                item.onRemove?.();
              }
            }}
          >
            <Icon name="minus" />
          </span>
        ) : null}
      </span>
      {item.badge ? <span className="avb p">{item.badge}</span> : null}
      {item.qty > 0 ? (
        <b key={item.qty} className="num itc">
          {item.qty}
        </b>
      ) : null}
    </button>
  );
}

/** One product over the menu: picture, price, its choices and how many. */
export function GuestProductSheet({
  locale,
  detail,
  currencyText,
}: {
  locale: LocaleCode;
  detail: NonNullable<GuestMenuScreenViewProps['detailSheet']>;
  currencyText: string;
}) {
  const variants = detail.variants ?? [];
  const showDone = detail.qty > 0 || variants.length > 0;
  return (
    <GuestSheetPortal locale={locale}>
      <Sheet
        open
        onClose={detail.onClose}
        ariaLabel={detail.name}
        className="v3-gps"
        footer={
          <Button variant="p" onClick={showDone ? detail.onClose : detail.onAddToTray}>
            {showDone ? detail.doneLabel : detail.addLabel}
          </Button>
        }
      >
        <div className={`pdi k-${detail.colorKey}`} data-testid="guest-variant-sheet">
          <ItemPhoto imagePath={detail.uploadedImagePath} framed={detail.framed === true}>
            {detail.cutoutUrl ? <Cut src={detail.cutoutUrl} alt="" /> : null}
          </ItemPhoto>
        </div>
        <div className="pdh">
          <h2>{detail.name}</h2>
          <CountUp value={detail.priceMajor} currency={currencyText} />
        </div>
        {detail.description ? <p className="lead">{detail.description}</p> : null}
        {variants.length > 0 ? (
          <div className="rws">
            {variants.map((v) => (
              <div key={v.id} className="rw" data-testid={`variant-pill-${v.itemId}-${v.id}`}>
                <span className="rt">
                  <b>{v.label}</b>
                  <small>
                    <CountUp value={v.priceMajor} currency={currencyText} />
                  </small>
                </span>
                <span className="re">
                  <span className="stp">
                    <button
                      type="button"
                      aria-label={v.removeAriaLabel}
                      disabled={v.disabled || v.qty <= 0}
                      onClick={v.onRemove}
                    >
                      <Icon name="minus" />
                    </button>
                    <b className="num">{v.qty}</b>
                    <button
                      type="button"
                      aria-label={v.addAriaLabel}
                      data-testid={`variant-add-${v.itemId}-${v.id}`}
                      disabled={v.disabled || (v.maxQty !== undefined && v.qty >= v.maxQty)}
                      onClick={v.onAdd}
                    >
                      <Icon name="plus" />
                    </button>
                  </span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="pdq" aria-label={detail.trayQtyAria}>
            <Stepper
              value={detail.qty}
              min={0}
              max={detail.maxQty}
              onChange={detail.onChangeQty}
              decreaseLabel={detail.decreaseLabel}
              increaseLabel={detail.increaseLabel}
            />
          </div>
        )}
      </Sheet>
    </GuestSheetPortal>
  );
}
