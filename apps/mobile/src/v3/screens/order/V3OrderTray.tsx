'use client';

import {
  t,
  type CatalogCategory,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
  type Ticket,
  type TicketOrderItem,
} from '@qalart/shared';
import {
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { PageStack, Sheet, SwipeRow, type StackPageEntry } from '@/v3/motion';
import {
  formatStageDigits,
  resolveItemPicture,
  resolveTicketLook,
} from '@/v3/screens/operator/helpers';
import {
  buildV3FixedRootStyle,
  formatMoneyParts,
  priceScaleClass,
  resolveStoreItemLook,
  useV3RootClass,
} from '@/v3/screens/store/v3Root';
import {
  Button,
  Chips,
  Cut,
  Digits,
  Empty,
  Icon,
  IconButton,
  Row,
  Section,
  Stepper,
} from '@/v3/ui';
import { ChangeRequestDiffCard } from './V3ChangeRequestDiffCard';
import './order.css';

const PRODUCT_DETAIL_LABELS: Record<
  LocaleCode,
  {
    title: string;
    inStock: (n: number) => string;
    description: string;
    noDescription: string;
    ticketQtyAria: string;
    addToTicket: string;
    inTicketCount: (n: number) => string;
  }
> = {
  en: {
    title: 'Product Details',
    inStock: (n) => `${n} in stock`,
    description: 'Description',
    noDescription: 'No description available.',
    ticketQtyAria: 'Ticket quantity',
    addToTicket: 'Add to Ticket',
    inTicketCount: (n) => `In ticket · ${n}`,
  },
  ar: {
    title: 'تفاصيل المنتج',
    inStock: (n) => `${n} متوفر`,
    description: 'الوصف',
    noDescription: 'لا يوجد وصف متاح.',
    ticketQtyAria: 'الكمية في التذكرة',
    addToTicket: 'أضف إلى التذكرة',
    inTicketCount: (n) => `في التذكرة · ${n}`,
  },
  fr: {
    title: 'Détails du produit',
    inStock: (n) => `${n} en stock`,
    description: 'Description',
    noDescription: 'Aucune description disponible.',
    ticketQtyAria: 'Quantité du ticket',
    addToTicket: 'Ajouter au ticket',
    inTicketCount: (n) => `Dans le ticket · ${n}`,
  },
  es: {
    title: 'Detalles del producto',
    inStock: (n) => `${n} en stock`,
    description: 'Descripción',
    noDescription: 'No hay descripción disponible.',
    ticketQtyAria: 'Cantidad del turno',
    addToTicket: 'Añadir al turno',
    inTicketCount: (n) => `En el turno · ${n}`,
  },
  de: {
    title: 'Produktdetails',
    inStock: (n) => `${n} auf Lager`,
    description: 'Beschreibung',
    noDescription: 'Keine Beschreibung verfügbar.',
    ticketQtyAria: 'Ticketmenge',
    addToTicket: 'Zum Ticket hinzufügen',
    inTicketCount: (n) => `Im Ticket · ${n}`,
  },
  tr: {
    title: 'Ürün Detayları',
    inStock: (n) => `${n} stokta`,
    description: 'Açıklama',
    noDescription: 'Açıklama bulunmuyor.',
    ticketQtyAria: 'Bilet adedi',
    addToTicket: 'Bilete Ekle',
    inTicketCount: (n) => `Bilette · ${n}`,
  },
};

function lineKey(itemId: string, variantId: string | null): string {
  return `${itemId}::${variantId ?? ''}`;
}

function itemDisplayName(item: Pick<TicketOrderItem, 'name' | 'variantLabel'>): string {
  return item.variantLabel ? `${item.name} (${item.variantLabel})` : item.name;
}

function effectivePrice(item: CatalogItem, variant: CatalogItem['variants'][number] | null | undefined): number {
  if (variant && variant.price > 0) return variant.price;
  return item.price;
}

function toMinorUnits(price: number): number {
  return Math.max(0, Math.round(price * 100));
}

export interface V3OrderTrayProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty: string;
  ticket: Ticket | null;
  categories: CatalogCategory[];
  catalogItems: CatalogItem[];
  draft: TicketOrderItem[];
  activeCatId: string;
  dirty: boolean;
  saveFailed?: boolean;
  confirmLeave?: boolean;
  onCancelLeave?: () => void;
  onConfirmLeave?: () => void;
  busy?: boolean;
  readOnly?: boolean;
  embedded?: boolean;
  hapticsEnabled?: boolean;
  onActiveCatChange: (catId: string) => void;
  onAdjustVariant: (item: CatalogItem, variant: CatalogItem['variants'][number] | null, delta: number) => void;
  onStepLine: (idx: number, delta: number) => void;
  onRemoveLine: (idx: number) => void;
  onClearDraft: () => void;
  onSave: () => void;
  onApproveChange: (ticket: Ticket) => void;
  onDeclineChange: (ticket: Ticket) => void;
  onPrintReceipt?: (ticket: Ticket) => void;
  onBack?: () => void;
}

/**
 * Exact prototype `SC.tray` & `SH.pd` view (`.vw.pg.try.k-<colorKey>`).
 */
export function V3OrderTray({
  locale,
  currency,
  specialty,
  ticket,
  categories,
  catalogItems,
  draft,
  activeCatId,
  dirty,
  saveFailed = false,
  confirmLeave = false,
  onCancelLeave,
  onConfirmLeave,
  busy = false,
  readOnly = false,
  embedded = false,
  hapticsEnabled = true,
  onActiveCatChange,
  onAdjustVariant,
  onStepLine,
  onRemoveLine,
  onClearDraft,
  onSave,
  onApproveChange,
  onDeclineChange,
  onPrintReceipt,
  onBack,
}: V3OrderTrayProps) {
  const [variantItem, setVariantItem] = useState<CatalogItem | null>(null);
  const pressTimerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const trayListRef = useRef<HTMLDivElement | null>(null);

  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const look = useMemo(
    () => resolveTicketLook(ticket, catalogItems, specialty, false, ticket?.ticketSeq ?? 0),
    [catalogItems, specialty, ticket],
  );
  const rootClass = useV3RootClass({ surfaceKey: ticket ? look.colorKey : 't' });

  const clearPress = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const hopToTray = (sourceEl: HTMLElement, src: string | null) => {
    if (!src || !trayListRef.current || typeof document === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const from = sourceEl.getBoundingClientRect();
    const to = trayListRef.current.getBoundingClientRect();
    const ghost = document.createElement('img');
    ghost.src = src;
    ghost.alt = '';
    ghost.className = 'v3-hop-ghost';
    ghost.style.left = `${from.left + from.width / 2 - 24}px`;
    ghost.style.top = `${from.top + 8}px`;
    ghost.style.width = '48px';
    ghost.style.height = '48px';
    ghost.style.opacity = '1';
    document.body.appendChild(ghost);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + 24 - (from.top + 8);
    requestAnimationFrame(() => {
      ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(0.55)`;
      ghost.style.opacity = '0.2';
    });
    window.setTimeout(() => ghost.remove(), 400);
  };

  const showCategoryTabs = categories.length > 1 || catalogItems.length > 6;
  const tabItems = [
    { id: 'all', label: t(locale, 'order.allCategories') },
    ...categories.map((c) => ({ id: c.id, label: c.name })),
  ];

  const visibleCatalog = useMemo(
    () =>
      activeCatId === 'all' || !showCategoryTabs
        ? catalogItems
        : catalogItems.filter((item) => item.categoryId === activeCatId),
    [activeCatId, catalogItems, showCategoryTabs],
  );

  const totalMinor = useMemo(
    () => draft.reduce((sum, line) => sum + line.unitPriceMinor * line.qty, 0),
    [draft],
  );
  const totalParts = formatMoneyParts(totalMinor, currency, locale);
  const pdLabels = PRODUCT_DETAIL_LABELS[locale];

  const trayPage = !ticket ? (
    <div className={embedded ? 'v3-tray-embedded is-empty' : `vw pg k-t`}>
      {!embedded && (
        <header className="ph2">
          <div className="ph2r">
            {onBack ? (
              <IconButton icon="bk" ariaLabel={t(locale, 'common.back')} onClick={onBack} />
            ) : (
              <span />
            )}
            <span />
          </div>
          <h1>{t(locale, 'order.orderTrayTitle')}</h1>
        </header>
      )}
      <div className="scroll pb">
        <Empty
          imageSrc={resolveStoreItemLook(null, specialty).cutout ?? undefined}
          title={t(locale, 'order.noTicketSelected')}
          body={t(locale, 'order.noTicketSelectedHint')}
        />
      </div>
    </div>
  ) : (
    <div
      className={embedded ? 'v3-tray-embedded try tbr' : `vw pg try k-${look.colorKey}`}
      data-no-back={!embedded && dirty ? '' : undefined}
    >
      {embedded && (
        <header>
          <h2>
            {t(locale, 'order.splitPaneTitle')}{' '}
            <bdi className="num">{formatStageDigits(ticket.code)}</bdi>
          </h2>
        </header>
      )}
      {!embedded && (
        <header className="ph2 im">
          <div className="ph2r">
            {onBack ? (
              <IconButton icon="bk" ariaLabel={t(locale, 'common.back')} onClick={onBack} />
            ) : (
              <span />
            )}
            <span />
            <small>{t(locale, 'order.orderTrayTitle')}</small>
          </div>
          <Digits
            variant="dg"
            value={formatStageDigits(ticket.code)}
            textureUrl={look.texture}
            rolling={false}
          />
          <p>{ticket.guestName || t(locale, 'drawer.guest')}</p>
          {look.cutout ? <Cut src={look.cutout} alt="" framed={look.framed === true} /> : null}
        </header>
      )}

      <div className="scroll pb">
        {ticket.pendingChange && !readOnly && (
          <ChangeRequestDiffCard
            locale={locale}
            currency={currency}
            ticket={ticket}
            busy={busy}
            onApprove={onApproveChange}
            onDecline={onDeclineChange}
          />
        )}

        <div ref={trayListRef} className="trl">
          {draft.length === 0 ? (
            <p className="nob">{t(locale, 'order.emptyTrayHint')}</p>
          ) : (
            draft.map((line, idx) => {
              const meta = catalogItems.find((c) => c.id === line.itemId);
              const {
                look: lineLook,
                framed: lineFramed,
                fallbackSrc: lineFallback,
              } = resolveItemPicture(
                {
                  id: line.itemId,
                  name: line.name,
                  imagePath: line.imagePath ?? meta?.imagePath ?? null,
                  foodArt: line.foodArt ?? meta?.foodArt ?? null,
                },
                specialty,
              );
              const unitParts = formatMoneyParts(line.unitPriceMinor, currency, locale);
              const maxStock = meta?.trackStock ? Math.max(0, Math.floor(meta.stock ?? 0)) : 99;
              const otherQty = draft
                .filter((l, i) => i !== idx && l.itemId === line.itemId)
                .reduce((sum, l) => sum + l.qty, 0);
              const maxForLine = meta?.trackStock ? Math.max(0, maxStock - otherQty) : 99;

              if (readOnly) {
                return (
                  <div key={lineKey(line.itemId, line.variantId)} className="v3-tray-swr">
                    <div className="tln">
                      {lineLook.cutout ? (
                        <Cut
                          src={lineLook.cutout}
                          alt=""
                          framed={lineFramed}
                          fallbackSrc={lineFallback}
                        />
                      ) : null}
                      <span>
                        <b>{itemDisplayName(line)}</b>
                        <small>
                          <bdi className="mny">
                            <span className={`num${priceScaleClass(unitParts.num)}`}>{unitParts.num}</span>{' '}
                            <small>{unitParts.cur}</small>
                          </bdi>{' '}
                          {t(locale, 'order.each')}
                        </small>
                      </span>
                      <b className="num">{line.qty}×</b>
                    </div>
                  </div>
                );
              }

              return (
                <div key={lineKey(line.itemId, line.variantId)} className="v3-tray-swr">
                  <SwipeRow
                    colorKey={lineLook.colorKey}
                    removeLabel={t(locale, 'order.removeOneAria')}
                    onRemove={() => onRemoveLine(idx)}
                  >
                    <div className="tln">
                      {lineLook.cutout ? (
                        <Cut
                          src={lineLook.cutout}
                          alt=""
                          framed={lineFramed}
                          fallbackSrc={lineFallback}
                        />
                      ) : null}
                      <span>
                        <b>{itemDisplayName(line)}</b>
                        <small>
                          <bdi className="mny">
                            <span className={`num${priceScaleClass(unitParts.num)}`}>{unitParts.num}</span>{' '}
                            <small>{unitParts.cur}</small>
                          </bdi>{' '}
                          {t(locale, 'order.each')}
                        </small>
                      </span>
                      <Stepper
                        value={line.qty}
                        min={0}
                        max={maxForLine}
                        disabled={busy}
                        decreaseLabel={t(locale, 'order.decreaseQtyAria')}
                        increaseLabel={t(locale, 'order.increaseQtyAria')}
                        hapticsEnabled={hapticsEnabled}
                        onChange={(next) => onStepLine(idx, next - line.qty)}
                      />
                    </div>
                  </SwipeRow>
                </div>
              );
            })
          )}
        </div>

        {!readOnly && <Section title={t(locale, 'order.menuSectionTitle')} />}
        {!readOnly && showCategoryTabs && (
          <div id="ticketMenuTabs">
            <Chips
              items={tabItems}
              activeId={activeCatId}
              ariaLabel={t(locale, 'order.menuSectionTitle')}
              onChange={onActiveCatChange}
            />
          </div>
        )}

        {!readOnly && (
        <div className="mgr" id="quickMenuList">
          {visibleCatalog.length === 0 ? (
            <p className="nob">{t(locale, 'order.noMenuItems')}</p>
          ) : (
            visibleCatalog.map((item) => {
              const isOut = !item.isAvailable || (item.trackStock && (item.stock ?? 0) <= 0);
              const inTicketQty = draft
                .filter((l) => l.itemId === item.id)
                .reduce((sum, l) => sum + l.qty, 0);
              const minPrice =
                item.variants.length > 0
                  ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
                  : item.price;
              const priceParts = formatMoneyParts(toMinorUnits(minPrice), currency, locale);
              const {
                look: itemLook,
                framed: itemFramed,
                fallbackSrc: itemFallback,
              } = resolveItemPicture(item, specialty);

              return (
                <button
                  key={item.id}
                  type="button"
                  className={`mi k-${itemLook.colorKey}${isOut ? ' off' : ''}`}
                  aria-label={`${t(locale, 'order.addOneAria')} ${item.name}`}
                  disabled={isOut || busy}
                  onPointerDown={() => {
                    longPressedRef.current = false;
                    clearPress();
                    pressTimerRef.current = window.setTimeout(() => {
                      longPressedRef.current = true;
                      setVariantItem(item);
                    }, 480);
                  }}
                  onPointerUp={clearPress}
                  onPointerCancel={clearPress}
                  onPointerLeave={clearPress}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    clearPress();
                    setVariantItem(item);
                  }}
                  onClick={(e: MouseEvent<HTMLButtonElement>) => {
                    if (longPressedRef.current) {
                      longPressedRef.current = false;
                      return;
                    }
                    if (item.variants.length > 0) {
                      setVariantItem(item);
                    } else {
                      hopToTray(e.currentTarget, itemLook.cutout);
                      onAdjustVariant(item, null, 1);
                    }
                  }}
                >
                  {itemLook.cutout ? (
                    <Cut
                      src={itemLook.cutout}
                      alt=""
                      framed={itemFramed}
                      fallbackSrc={itemFallback}
                    />
                  ) : null}
                  <b>{item.name}</b>
                  <span>
                    {!item.isAvailable ? (
                      t(locale, 'catalog.pausedBadge')
                    ) : isOut ? (
                      t(locale, 'order.outOfStock')
                    ) : (
                      <bdi className="mny">
                        <span className={`num${priceScaleClass(priceParts.num)}`}>{priceParts.num}</span>{' '}
                        <small>{priceParts.cur}</small>
                      </bdi>
                    )}
                  </span>
                  {inTicketQty > 0 ? <i className="num">{inTicketQty}</i> : null}
                </button>
              );
            })
          )}
        </div>
        )}
      </div>

      <div className="foot">
        {saveFailed && !readOnly ? (
          <p className="errt" role="alert" data-testid="order-save-error">
            {t(locale, 'queue.errorGeneric')}
          </p>
        ) : null}
        <div className="tft">
          <span>{t(locale, 'order.totalLabel')}</span>
          <bdi className="mny" id="trayTotal">
            <span className={`num${priceScaleClass(totalParts.num)}`}>{totalParts.num}</span>{' '}
            <small>{totalParts.cur}</small>
          </bdi>
        </div>
        {(!readOnly || onPrintReceipt) && (
          <div className="cta">
            {!readOnly && (
              <>
              <Button
                variant="p"
                data-testid="pos-save-order-btn"
                disabled={busy || !dirty}
                onClick={onSave}
              >
                {t(locale, 'order.saveOrder')}
              </Button>
              <button
                type="button"
                className="rg"
                aria-label={t(locale, 'order.clearTray')}
                disabled={busy || draft.length === 0}
                onClick={onClearDraft}
              >
                <Icon name="trash" />
              </button>
              </>
            )}
            {onPrintReceipt && (
              <button
                type="button"
                className="rg"
                data-testid="tray-print-receipt-btn"
                aria-label={t(locale, 'printer.printReceipt')}
                disabled={busy}
                onClick={() => onPrintReceipt(ticket)}
              >
                <Icon name="print" />
              </button>
            )}
          </div>
        )}
      </div>

      <Sheet
        open={confirmLeave}
        onClose={() => onCancelLeave?.()}
        ariaLabel={t(locale, 'catalog.unsavedTitle')}
        title={t(locale, 'catalog.unsavedTitle')}
      >
        <p className="lead">{t(locale, 'catalog.unsavedBody')}</p>
        <div className="b2">
          <Button variant="s" onClick={() => onCancelLeave?.()}>
            {t(locale, 'common.cancel')}
          </Button>
          <Button variant="d" onClick={() => onConfirmLeave?.()}>
            {t(locale, 'common.discard')}
          </Button>
        </div>
      </Sheet>
    </div>
  );

  const detailPage = variantItem ? (() => {
    const item = variantItem;
    const {
      look: itemLook,
      framed: detailFramed,
      fallbackSrc: detailFallback,
    } = resolveItemPicture(item, specialty);
    const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
    const isOut = !item.isAvailable || (stock !== null && stock <= 0);
    const isLow = stock !== null && stock > 0 && stock <= 3;
    const totalInDraft = draft
      .filter((l) => l.itemId === item.id)
      .reduce((sum, l) => sum + l.qty, 0);
    const priceParts = formatMoneyParts(toMinorUnits(item.price), currency, locale);

    return (
      <div
        className="vw pg pdp"
        data-testid="tray-variant-sheet"
        role="region"
        aria-label={pdLabels.title}
      >
        <header className="ph2">
          <div className="ph2r">
            <IconButton
              icon="bk"
              ariaLabel={t(locale, 'common.back')}
              onClick={() => setVariantItem(null)}
            />
            <span />
          </div>
          <h1>{pdLabels.title}</h1>
        </header>
        <div className="scroll pb">
          <div className={`pdi k-${itemLook.colorKey}`}>
            {itemLook.cutout ? (
              <Cut
                src={itemLook.cutout}
                alt=""
                framed={detailFramed}
                fallbackSrc={detailFallback}
              />
            ) : null}
          </div>
          <div className="pdh">
            <h2>{item.name}</h2>
            <bdi className="mny">
              <span className="num">{priceParts.num}</span> <small>{priceParts.cur}</small>
            </bdi>
          </div>
          <div className="mt l">
            <span className="pi">
              {stock === null ? t(locale, 'catalog.unlimitedBadge') : pdLabels.inStock(stock)}
            </span>
            {isLow && <span className="pi wr">{t(locale, 'order.lowStock')}</span>}
            {totalInDraft > 0 && (
              <span className="pi act">{pdLabels.inTicketCount(totalInDraft)}</span>
            )}
          </div>
          <Section title={pdLabels.description} />
          <p className="lead">{item.description?.trim() || pdLabels.noDescription}</p>
          {item.variants.length > 0 ? (
            <>
              <Section title={t(locale, 'catalog.variantsLabel')} />
              <div className="rws">
                {item.variants.map((variant) => {
                  const vQty =
                    draft.find((l) => lineKey(l.itemId, l.variantId) === lineKey(item.id, variant.id))
                      ?.qty ?? 0;
                  const vPrice = effectivePrice(item, variant);
                  const vParts = formatMoneyParts(toMinorUnits(vPrice), currency, locale);
                  const maxCap = stock !== null ? stock - (totalInDraft - vQty) : 99;
                  return (
                    <Row
                      key={variant.id}
                      title={variant.label}
                      subtitle={
                        <>
                          {t(locale, 'catalog.priceLabel')}{' '}
                          <bdi className="mny">
                            <span className="num">{vParts.num}</span> <small>{vParts.cur}</small>
                          </bdi>
                        </>
                      }
                      end={
                        <Stepper
                          value={vQty}
                          min={0}
                          max={Math.max(0, maxCap)}
                          disabled={busy || isOut}
                          decreaseLabel={`${t(locale, 'order.removeOneAria')} ${variant.label}`}
                          increaseLabel={`${t(locale, 'order.addOneAria')} ${variant.label}`}
                          hapticsEnabled={hapticsEnabled}
                          onChange={(next) => onAdjustVariant(item, variant, next - vQty)}
                        />
                      }
                      showChevron={false}
                    />
                  );
                })}
              </div>
            </>
          ) : (
            <div className="pdq" aria-label={pdLabels.ticketQtyAria}>
              <Stepper
                value={totalInDraft}
                min={0}
                max={stock !== null ? stock : 99}
                disabled={busy || isOut}
                decreaseLabel={t(locale, 'order.removeOneAria')}
                increaseLabel={t(locale, 'order.addOneAria')}
                hapticsEnabled={hapticsEnabled}
                onChange={(next) => onAdjustVariant(item, null, next - totalInDraft)}
              />
            </div>
          )}
        </div>
        <div className="foot">
          {totalInDraft > 0 || item.variants.length > 0 ? (
            <Button variant="p" onClick={() => setVariantItem(null)}>
              {t(locale, 'common.done')}
            </Button>
          ) : (
            <Button
              variant="p"
              disabled={busy || isOut}
              onClick={() => onAdjustVariant(item, null, 1)}
            >
              {pdLabels.addToTicket}
            </Button>
          )}
        </div>
      </div>
    );
  })() : null;

  const stackPages: StackPageEntry[] = detailPage
    ? [
        { key: 'tray', render: () => trayPage },
        { key: `pd-${variantItem?.id ?? ''}`, render: () => detailPage },
      ]
    : [{ key: 'tray', render: () => trayPage }];

  const inner = (
    <PageStack
      pages={stackPages}
      onPop={() => setVariantItem(null)}
    />
  );

  if (embedded) {
    return (
      <div className={rootClass} dir={dir} lang={locale} style={{ height: '100%' }}>
        {inner}
      </div>
    );
  }

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(46)}
      id="screen-ticket-order-tray"
      data-testid="ticket-order-tray"
    >
      {inner}
    </div>
  );
}
