'use client';

import type { CurrencyCode, LocaleCode } from '@qalart/shared';
import { useRef } from 'react';
import { ItemPhoto } from '@/components/ItemPhoto';
import { useFlip, type SurfaceKey } from '@/v3/motion';
import { Button, Chips, CountUp, Cut, Icon, IconButton, Page, Section, Stepper } from '@/v3/ui';
import { currencyLabel } from '../operator/helpers';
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
    descriptionLabel: string;
    description: string;
    stockLabel: string;
    lowLabel?: string | null;
    inTrayLabel?: string | null;
    priceLabel: string;
    qty: number;
    maxQty?: number;
    trayQtyAria: string;
    variantsLabel?: string;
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
  const currencyText = currencyLabel(currency, locale);
  const gridRef = useRef<HTMLDivElement | null>(null);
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
                  className={`it k-${item.colorKey}${item.disabled ? ' off' : ''}`}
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
                    <CountUp value={item.priceMajor} currency={currencyText} />
                  </div>
                  {item.badge && <span className="avb p">{item.badge}</span>}
                  {!item.disabled && (
                    <span
                      className={`qs nh${item.qty > 0 ? ' has' : ''}`}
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

      {detailSheet && (() => {
        const hasVariants = Boolean(detailSheet.variants && detailSheet.variants.length > 0);
        const showDone = detailSheet.qty > 0 || hasVariants;
        return (
          <Page
            title={detailSheet.title}
            colorKey="t"
            className="lp pdp"
            backLabel={backLabel}
            onBack={detailSheet.onClose}
            footer={
              <Button
                variant="p"
                onClick={showDone ? detailSheet.onClose : detailSheet.onAddToTray}
              >
                {showDone ? detailSheet.doneLabel : detailSheet.addLabel}
              </Button>
            }
          >
            <div
              className={`pdi k-${detailSheet.colorKey}`}
              data-testid="guest-variant-sheet"
            >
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
              <CountUp value={detailSheet.priceMajor} currency={currencyText} />
            </div>
            <div className="mt l">
              <span className="pi">{detailSheet.stockLabel}</span>
              {detailSheet.lowLabel && <span className="pi wr">{detailSheet.lowLabel}</span>}
              {detailSheet.inTrayLabel && (
                <span className="pi act">{detailSheet.inTrayLabel}</span>
              )}
            </div>
            <Section title={detailSheet.descriptionLabel} />
            <p className="lead">{detailSheet.description}</p>
            {hasVariants && detailSheet.variants ? (
              <>
                {detailSheet.variantsLabel && <Section title={detailSheet.variantsLabel} />}
                <div className="rws">
                  {detailSheet.variants.map((v) => (
                    <div
                      key={v.id}
                      className="rw"
                      data-testid={`variant-pill-${v.itemId}-${v.id}`}
                    >
                      <span className="rt">
                        <b>{v.label}</b>
                        <small>
                          {detailSheet.priceLabel}{' '}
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
                            disabled={
                              v.disabled ||
                              (v.maxQty !== undefined && v.qty >= v.maxQty)
                            }
                            onClick={v.onAdd}
                          >
                            <Icon name="plus" />
                          </button>
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="pdq" aria-label={detailSheet.trayQtyAria}>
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
          </Page>
        );
      })()}
    </div>
  );
}
