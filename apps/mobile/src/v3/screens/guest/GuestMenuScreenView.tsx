'use client';

import type { CurrencyCode, LocaleCode } from '@qalart/shared';
import { useRef } from 'react';
import { ItemPhoto } from '@/components/ItemPhoto';
import { Sheet, useFlip, type SurfaceKey } from '@/v3/motion';
import { Button, Chips, CountUp, Cut, Header, Icon, IconButton, Stepper } from '@/v3/ui';
import { useV3RootProps } from '../entry/v3Scope';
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
  disabled: boolean;
  badge?: string | null;
  addAriaLabel: string;
  removeAriaLabel: string;
  onAdd: () => void;
  onRemove: () => void;
  onOpenDetail: () => void;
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
  hint: string;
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
    open: boolean;
    title: string;
    name: string;
    priceMajor: number;
    colorKey: SurfaceKey;
    cutoutUrl: string | null;
    uploadedImagePath?: string | null;
    description: string;
    qty: number;
    maxQty?: number;
    variantsLabel?: string;
    variants?: readonly GuestMenuVariantOption[];
    decreaseLabel: string;
    increaseLabel: string;
    doneLabel: string;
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
  hint,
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
  const gridRef = useRef<HTMLDivElement | null>(null);
  useFlip(gridRef, `${activeCategoryId}:${items.map((i) => i.id).join(',')}`);

  return (
    <div className={className} dir={dir} lang={lang} id="screen-guest-menu" data-testid="guest-menu-view">
      <div className="v3-guest-col gmn">
        <Header
          left={<IconButton icon="bk" ariaLabel={backLabel} onClick={onBack} />}
          title={storeTitle}
          subtitle={subtitle}
          right={<span className="ib no" aria-hidden="true" />}
        />

        <div className="gmn-scroll">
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

          <p className="lead">{hint}</p>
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
                <div
                  key={item.id}
                  className={`it k-${item.colorKey}${item.disabled ? ' off' : ''}${item.qty > 0 ? ' it-has' : ''}`}
                  data-flip={item.id}
                  data-testid={`menu-item-${item.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={item.onOpenDetail}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      item.onOpenDetail();
                    }
                  }}
                >
                  {item.uploadedImagePath ? (
                    <ItemPhoto imagePath={item.uploadedImagePath}>
                      {item.cutoutUrl ? <Cut src={item.cutoutUrl} alt="" /> : null}
                    </ItemPhoto>
                  ) : (
                    item.cutoutUrl && <Cut src={item.cutoutUrl} alt="" />
                  )}
                  <strong>{item.name}</strong>
                  <div className="itp">
                    <CountUp value={item.priceMajor} currency={currency} />
                  </div>
                  {item.badge && <span className="avb">{item.badge}</span>}
                  {!item.disabled && (
                    <span
                      className={`qs${item.qty > 0 ? ' has' : ''}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.qty > 0 && (
                        <>
                          <button
                            type="button"
                            aria-label={item.removeAriaLabel}
                            onClick={item.onRemove}
                          >
                            <Icon name="minus" />
                          </button>
                          <b className="num">{item.qty}</b>
                        </>
                      )}
                      <button
                        type="button"
                        aria-label={item.addAriaLabel}
                        onClick={item.onAdd}
                      >
                        <Icon name="plus" />
                      </button>
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="ordb" data-testid="guest-cart-dock">
          <div className="tft">
            <span>{totalLabel}</span>
            <CountUp value={totalMajor} currency={currency} />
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
            <button
              type="button"
              className="gmn-empty-join"
              data-testid="join-without-ordering-link"
              disabled={busy}
              onClick={onJoinWithoutOrdering}
            >
              {joinWithoutOrderingLabel}
            </button>
          ) : (
            <Button variant="p" data-testid="guest-menu-confirm-btn" disabled>
              {confirmLabel}
            </Button>
          )}
        </div>

        {detailSheet && (
          <Sheet
            open={detailSheet.open}
            onClose={detailSheet.onClose}
            ariaLabel={detailSheet.title}
            title={detailSheet.title}
          >
            <div data-testid="guest-variant-sheet">
              <div className={`pdi k-${detailSheet.colorKey}`}>
                {detailSheet.uploadedImagePath ? (
                  <ItemPhoto imagePath={detailSheet.uploadedImagePath}>
                    {detailSheet.cutoutUrl ? <Cut src={detailSheet.cutoutUrl} alt="" /> : null}
                  </ItemPhoto>
                ) : (
                  detailSheet.cutoutUrl && <Cut src={detailSheet.cutoutUrl} alt="" />
                )}
              </div>
              <div className="pdh">
                <h2>{detailSheet.name}</h2>
                <CountUp value={detailSheet.priceMajor} currency={currency} />
              </div>
              <p className="lead" style={{ marginTop: 8 }}>
                {detailSheet.description}
              </p>
              {detailSheet.variants && detailSheet.variants.length > 0 ? (
                <div className="v3-variant-list">
                  {detailSheet.variantsLabel && (
                    <div className="lbl">{detailSheet.variantsLabel}</div>
                  )}
                  {detailSheet.variants.map((v) => (
                    <div
                      key={v.id}
                      className="v3-variant-row"
                      data-testid={`variant-pill-${v.itemId}-${v.id}`}
                    >
                      <span>
                        <b>{v.label}</b>
                        <small>
                          <CountUp value={v.priceMajor} currency={currency} />
                        </small>
                      </span>
                      <span className="stp" role="group" aria-label={v.label}>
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
                          disabled={
                            v.disabled ||
                            (v.maxQty !== undefined && v.qty >= v.maxQty)
                          }
                          onClick={v.onAdd}
                        >
                          <Icon name="plus" />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="pdq">
                  <Stepper
                    value={detailSheet.qty}
                    min={0}
                    max={detailSheet.maxQty}
                    onChange={detailSheet.onChangeQty}
                    decreaseLabel={detailSheet.decreaseLabel}
                    increaseLabel={detailSheet.increaseLabel}
                  />
                </div>
              )}
              <Button variant="p" onClick={detailSheet.onClose}>
                {detailSheet.doneLabel}
              </Button>
            </div>
          </Sheet>
        )}
      </div>
    </div>
  );
}
