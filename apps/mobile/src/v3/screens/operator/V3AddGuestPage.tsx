'use client';

import {
  INPUT_LIMITS,
  getLocaleDirection,
  t,
  type CurrencyCode,
  type LocaleCode,
  type PublicCatalogCategory,
  type PublicCatalogItem,
  type SubQueue,
  type WalkInTicketInput,
} from '@qalart/shared';
import { useMemo, useRef, useState } from 'react';
import { D1AdapterError } from '@/lib/d1-adapter';
import {
  effectivePrice,
  filterMenuItemsByCategory,
  menuShowsCategoryTabs,
  productDetailSheetData,
  useMenuCart,
} from '@/lib/menu-cart';
import { randomUuid } from '@/lib/storage';
import { isPermissionDenied, isTeamEviction } from '@/lib/team-access';
import { useTapHold } from '@/v3/motion/tapHold';
import { lookForItem, normalizeLookText } from '@/v3/look';
import { Button, Chips, Field, Icon, Page } from '@/v3/ui';
import {
  GuestMenuCard,
  GuestProductSheet,
  type GuestMenuCardItem,
} from '../guest/GuestMenuScreenView';
import { useV3SlidePage } from '../store/useV3SlidePage';
import { buildV3FixedRootStyle, useV3RootClass } from '../store/v3Root';
import { currencyLabel, formatMoneyParts } from './helpers';

export interface V3AddGuestPageProps {
  onClose: () => void;
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty?: string | null;
  subQueues: readonly SubQueue[];
  catalogItems: readonly PublicCatalogItem[];
  categories?: readonly PublicCatalogCategory[];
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
    const msg = err.message.toLowerCase();
    // The product's name is inside these messages, so they are matched before the words below.
    if (/^(item|catalog item|variant) "/.test(msg)) return t(locale, 'order.itemGone');
    if (err.status === 409) {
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
 * Add a Walk-In Ticket by hand on a full page: optional name, an open
 * Sub-Queue when there is one, and the Catalog tray in Product Menu Mode.
 * One clientRequestId per opened page, so a retry after a lost answer
 * cannot add a second Ticket. Name, choice and tray live in state that a
 * live queue or catalog update never resets.
 */
export function V3AddGuestPage({
  onClose,
  locale,
  currency,
  specialty,
  subQueues,
  catalogItems,
  categories = [],
  showProducts,
  printerReady,
  onSubmit,
}: V3AddGuestPageProps) {
  const [clientRequestId] = useState(() => randomUuid());
  const [name, setName] = useState('');
  const openSubs = subQueues.filter(
    (sq) => sq.deletedAtMs === null && sq.effectiveAvailability === 'open',
  );
  const [subQueueId, setSubQueueId] = useState(() => openSubs[0]?.id ?? '');
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [activeCatId, setActiveCatId] = useState('all');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const bind = useTapHold();

  const close = () => {
    if (!submittingRef.current) onClose();
  };
  const slide = useV3SlidePage({ onClose: close, systemBack: true, disabled: submitting });
  const rootClass = useV3RootClass({ surfaceKey: 't' });

  const {
    cart,
    itemById,
    adjust,
    setExactQty,
    totalQtyForItem,
    summary,
    clearCart,
  } = useMenuCart(catalogItems);

  const currencyText = currencyLabel(currency, locale);
  const totalParts = formatMoneyParts(summary.totalMinor, currency, locale);

  const showCategoryTabs = menuShowsCategoryTabs(categories.length, catalogItems.length);
  const showSearch = catalogItems.length > 12;
  const searching = normalizeLookText(query) !== '';
  const stickyRef = useRef<HTMLDivElement | null>(null);

  // A search looks in every category, so picking one ends the search; the new
  // shelf starts at its first product when the grid was scrolled down.
  const changeCategory = (id: string) => {
    setQuery('');
    setActiveCatId(id);
    const bar = stickyRef.current;
    const scroller = bar?.parentElement;
    const above = bar?.previousElementSibling;
    if (!scroller || !above) return;
    const barRest =
      above.getBoundingClientRect().bottom -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop;
    if (scroller.scrollTop > barRest) scroller.scrollTop = barRest;
  };
  const categoryChips = useMemo(() => {
    const withItems = new Set(catalogItems.map((item) => item.categoryId));
    return [
      { id: 'all', label: t(locale, 'order.allCategories') },
      ...categories
        .filter((c) => withItems.has(c.id))
        .map((c) => ({ id: c.id, label: c.name })),
    ];
  }, [catalogItems, categories, locale]);

  const cardItems: GuestMenuCardItem[] = useMemo(() => {
    if (!showProducts) return [];
    const needle = normalizeLookText(query);
    const visible = needle
      ? catalogItems.filter((item) => normalizeLookText(item.name).includes(needle))
      : filterMenuItemsByCategory(catalogItems, activeCatId, showCategoryTabs);
    return visible.map((item) => {
      const stock = item.trackStock ? Math.max(0, Math.floor(item.stock ?? 0)) : null;
      const isOut = item.trackStock && stock !== null && stock <= 0;
      const hasVariants = item.variants.length > 0;
      const minDisplayPrice = hasVariants
        ? Math.min(...item.variants.map((v) => effectivePrice(item, v)))
        : item.price;
      const look = lookForItem({ ...item, imagePath: null }, specialty);
      return {
        id: item.id,
        name: item.name,
        priceMajor: minDisplayPrice,
        qty: totalQtyForItem(item.id),
        colorKey: look.colorKey,
        cutoutUrl: look.cutout,
        uploadedImagePath: item.imagePath ?? null,
        framed: lookForItem(item, specialty).framed === true,
        disabled: isOut || !item.isAvailable || submitting,
        badge: isOut ? t(locale, 'order.outOfStock') : null,
        addAriaLabel: `${t(locale, 'order.addOneAria')} ${item.name}`,
        onAdd: () => {
          if (hasVariants) setDetailItemId(item.id);
          else adjust(item, null, 1);
        },
        onOpenDetail: () => setDetailItemId(item.id),
        onRemove: hasVariants
          ? undefined
          : () => {
              if (!submittingRef.current) adjust(item, null, -1);
            },
        removeAriaLabel: `${t(locale, 'order.removeOneAria')} ${item.name}`,
      };
    });
  }, [activeCatId, adjust, catalogItems, locale, query, showCategoryTabs, showProducts, specialty, submitting, cart]);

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
  const detailSheet = productDetailSheetData(detailItem, {
    specialty,
    locale,
    cart,
    totalQtyForItem,
    adjust,
    setExactQty,
    busy: submitting,
    onClose: () => setDetailItemId(null),
  });

  const title = t(locale, 'arc.addGuest');

  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page v3-add-guest-page`}
      dir={getLocaleDirection(locale)}
      lang={locale}
      style={{ ...buildV3FixedRootStyle(46), pointerEvents: 'auto' }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="add-guest-page"
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
      <Page
        title={title}
        backLabel={t(locale, 'common.back')}
        onBack={slide.dismiss}
        footer={
          <>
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
                {summary.count > 0 ? (
                  <button
                    type="button"
                    aria-label={t(locale, 'order.clearTray')}
                    data-testid="add-guest-clear"
                    disabled={submitting}
                    onClick={() => {
                      if (!submittingRef.current) clearCart();
                    }}
                  >
                    <Icon name="trash" />
                  </button>
                ) : null}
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
          </>
        }
      >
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
          <>
            {showSearch || showCategoryTabs ? (
              <div ref={stickyRef} className="v3-ag-sticky">
                {showSearch ? (
                  <Field
                    type="search"
                    dir={getLocaleDirection(locale)}
                    data-testid="add-guest-search"
                    placeholder={t(locale, 'common.search')}
                    ariaLabel={t(locale, 'common.search')}
                    value={query}
                    onValueChange={setQuery}
                  />
                ) : null}
                {showCategoryTabs ? (
                  <Chips
                    items={categoryChips}
                    activeId={searching ? 'all' : activeCatId}
                    onChange={changeCategory}
                  />
                ) : null}
              </div>
            ) : null}
            <div className="sg">
              {cardItems.length === 0 ? (
                <p className="nob" style={{ gridColumn: '1 / -1' }}>
                  {t(locale, 'order.noItemsHere')}
                </p>
              ) : (
                cardItems.map((item) => (
                  <GuestMenuCard key={item.id} item={item} bind={bind} currencyText={currencyText} />
                ))
              )}
            </div>
          </>
        ) : null}
      </Page>
      {detailSheet ? (
        <GuestProductSheet locale={locale} currencyText={currencyText} detail={detailSheet} />
      ) : null}
    </div>
  );
}
