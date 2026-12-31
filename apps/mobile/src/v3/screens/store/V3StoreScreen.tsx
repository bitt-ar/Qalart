'use client';

import {
  CATALOG_LIMITS,
  t,
  type CatalogCategory,
  type CatalogItem,
  type CurrencyCode,
  type LocaleCode,
} from '@qalart/shared';
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { resolveSafeImageUrl } from '@/lib/images';
import { ImeInput } from '@/lib/input-utils';
import { OverlayRootContext, Sheet, triggerHaptic, useFlip } from '@/v3/motion';
import {
  Button,
  Chips,
  Cut,
  Empty,
  Header,
  Icon,
  IconButton,
  Row,
  Skeleton,
  Stepper,
} from '@/v3/ui';
import {
  DECREASE_STOCK_LABEL,
  INCREASE_STOCK_LABEL,
  SELECT_ITEM_LABEL,
  buildV3FixedRootStyle,
  formatMoneyParts,
  formatStoreItemCountLabel,
  formatVariantCountLabel,
  priceScaleClass,
  resolveStoreItemLook,
  useV3RootClass,
  type ItemLookOverride,
} from './v3Root';
import { V3SwitchRow } from '../settings/V3SwitchRow';
import './store.css';

export interface V3StoreScreenProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  specialty: string;
  categories: CatalogCategory[];
  items: CatalogItem[];
  visibleItems: CatalogItem[];
  loading: boolean;
  loadFailed?: boolean;
  onRetryLoad?: () => void;
  error: string | null;
  activeCatId: string;
  lowOnly: boolean;
  lowCount: number;
  searchQuery: string;
  selectMode: boolean;
  selectedIds: Set<string>;
  selectDockMounted: boolean;
  selectDockShown: boolean;
  selectionActionsLabel: string;
  newCatOpen: boolean;
  newCatName: string;
  newCatError: string | null;
  savingCategory: boolean;
  moveSheetOpen: boolean;
  bulkDeleteConfirm: boolean;
  lookOverrides: Record<string, ItemLookOverride>;
  hapticsEnabled?: boolean;
  newCatInputRef: MutableRefObject<HTMLInputElement | null>;
  /** Whether guests can order from the shop; the switch shows only when this was off on arrival. */
  guestOrdersOn?: boolean;
  onToggleGuestOrders?: (on: boolean) => void;
  onOpenDrawer?: () => void;
  onCatChange: (id: string) => void;
  onToggleLowOnly: () => void;
  onShowAll: () => void;
  onSearchChange?: (q: string) => void;
  onOpenNewItem: () => void;
  onOpenEditItem: (item: CatalogItem) => void;
  onQuickToggleAvail: (item: CatalogItem) => void;
  onStockStep: (item: CatalogItem, delta: number) => void;
  onEnterSelect: (itemId: string) => void;
  onToggleSelect: (itemId: string) => void;
  onSelectAll: () => void;
  onClearSelect: () => void;
  onOpenMoveSheet: () => void;
  onCloseMoveSheet: () => void;
  onBulkMove: (catId: string) => void;
  onBulkToggleAvail: () => void;
  onOpenBulkDelete: () => void;
  onCloseBulkDelete: () => void;
  onConfirmBulkDelete: () => void;
  onCloseNewCat: () => void;
  onNewCatNameChange: (val: string) => void;
  onCreateCategory: () => void;
}

function isLowStockItem(item: CatalogItem): boolean {
  if (!item.trackStock) return false;
  return (item.stock ?? 0) <= (item.lowStockThreshold ?? 3);
}

/**
 * Exact prototype `SC.store` layout (`.vw.stv`).
 * Uses `.hd` / `.hd.sr`, `.chs`, `.sg`, `.it.k-<colorKey>`, `.avb`, `.stk`, `.selb`.
 */
/** "6 items" with the number in the digit face; languages that drop the number keep their own words. */
function StoreItemCount({ count, locale }: { count: number; locale: LocaleCode }) {
  const label = formatStoreItemCountLabel(count, locale, t(locale, 'catalog.itemsLabel'));
  const split = label.match(/^(\d+) (.+)$/);
  if (!split) return <>{label}</>;
  return (
    <>
      <span className="num">{split[1]}</span> {split[2]}
    </>
  );
}

export function V3StoreScreen({
  locale,
  currency,
  specialty,
  categories,
  items,
  visibleItems,
  loading,
  loadFailed = false,
  onRetryLoad,
  error,
  activeCatId,
  lowOnly,
  lowCount,
  searchQuery,
  selectMode,
  selectedIds,
  selectDockMounted,
  selectDockShown,
  selectionActionsLabel,
  newCatOpen,
  newCatName,
  newCatError,
  savingCategory,
  moveSheetOpen,
  bulkDeleteConfirm,
  lookOverrides,
  hapticsEnabled = true,
  newCatInputRef,
  guestOrdersOn = true,
  onToggleGuestOrders,
  onOpenDrawer,
  onCatChange,
  onToggleLowOnly,
  onShowAll,
  onSearchChange,
  onOpenNewItem,
  onOpenEditItem,
  onQuickToggleAvail,
  onStockStep,
  onEnterSelect,
  onToggleSelect,
  onSelectAll,
  onClearSelect,
  onOpenMoveSheet,
  onCloseMoveSheet,
  onBulkMove,
  onBulkToggleAvail,
  onOpenBulkDelete,
  onCloseBulkDelete,
  onConfirmBulkDelete,
  onCloseNewCat,
  onNewCatNameChange,
  onCreateCategory,
}: V3StoreScreenProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const pressTimerRef = useRef<number | null>(null);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressedRef = useRef(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({});
  const overlayRoot = useContext(OverlayRootContext);
  const effectiveQuery = onSearchChange ? searchQuery : localQuery;

  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current !== null) {
        window.clearTimeout(pressTimerRef.current);
      }
    };
  }, []);

  const clearPressTimer = () => {
    if (pressTimerRef.current !== null) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
    pressStartRef.current = null;
  };

  const displayItems = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (onSearchChange || !q) return visibleItems;
    const catNameMap = new Map<string, string>();
    for (const c of categories) catNameMap.set(c.id, c.name);
    return visibleItems.filter((item) => {
      const catName = catNameMap.get(item.categoryId) ?? '';
      return `${item.name} ${item.description} ${catName}`.toLowerCase().includes(q);
    });
  }, [categories, localQuery, onSearchChange, visibleItems]);

  const flipKey = `${activeCatId}|${lowOnly ? 1 : 0}|${displayItems.map((i) => i.id).join(',')}`;
  useFlip(gridRef, flipKey);

  // Stays after it is switched on, so a wrong tap can be undone in the same place.
  const [showOrdersSwitch, setShowOrdersSwitch] = useState(!guestOrdersOn);
  if (!guestOrdersOn && !showOrdersSwitch) setShowOrdersSwitch(true);

  const LOW_CHIP_ID = '__low__';
  const chipItems = [
    { id: 'all', label: t(locale, 'catalog.all'), ...(items.length > 0 ? { count: items.length } : {}) },
    ...categories.map((cat) => ({ id: cat.id, label: cat.name })),
    { id: LOW_CHIP_ID, label: t(locale, 'catalog.lowStockLabel'), count: lowCount },
  ];

  const activeChipId = lowOnly ? LOW_CHIP_ID : activeCatId;
  const fallbackEmptyLook = resolveStoreItemLook(items[0] ?? null, specialty);
  const selectedAllVisible =
    displayItems.length > 0 && displayItems.every((item) => selectedIds.has(item.id));

  const handleSearchInput = (next: string) => {
    setLocalQuery(next);
    onSearchChange?.(next);
  };

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      id="screen-store"
    >
      <div className="vw stv">
        {searchOpen ? (
          <header className="hd sr" data-v3-local-header="">
            <label className="sf">
              <Icon name="search" />
              <ImeInput
                ref={searchInputRef}
                placeholder={t(locale, 'nav.searchPantry')}
                aria-label={t(locale, 'nav.searchPantry')}
                value={effectiveQuery}
                onValueChange={handleSearchInput}
              />
            </label>
            <IconButton
              icon="x"
              ariaLabel={t(locale, 'nav.closeSearch')}
              onClick={() => {
                setSearchOpen(false);
                handleSearchInput('');
              }}
            />
          </header>
        ) : (
          <div data-v3-local-header="">
            <Header
              left={
                <IconButton
                  icon="menu"
                  ariaLabel={t(locale, 'nav.menu')}
                  onClick={onOpenDrawer}
                />
              }
              title={t(locale, 'nav.store')}
              subtitle={
                <StoreItemCount count={items.length} locale={locale} />
              }
              right={
                items.length > 0 ? (
                  <IconButton
                    icon="search"
                    ariaLabel={t(locale, 'common.search')}
                    onClick={() => setSearchOpen(true)}
                  />
                ) : undefined
              }
            />
          </div>
        )}

        <div className="scroll pb">
          {showOrdersSwitch && onToggleGuestOrders ? (
            <div className="rws v3-store-orders" data-no-back="">
              <V3SwitchRow
                testId="store-guest-orders-switch"
                icon="bag"
                ariaLabel={t(locale, 'catalog.guestOrders')}
                label={t(locale, 'catalog.guestOrders')}
                subtitle={t(locale, guestOrdersOn ? 'catalog.guestOrdersOn' : 'catalog.guestOrdersOff')}
                checked={guestOrdersOn}
                hapticsEnabled={hapticsEnabled}
                onChange={onToggleGuestOrders}
              />
            </div>
          ) : null}

          {categories.length > 0 && (
            <Chips
              items={chipItems}
              activeId={activeChipId}
              ariaLabel={t(locale, 'catalog.categoryLabel')}
              onChange={(id) => {
                if (id === LOW_CHIP_ID) {
                  onToggleLowOnly();
                } else {
                  onCatChange(id);
                }
              }}
            />
          )}

          {error && (
            <p className="errt" role="alert">
              {error}
            </p>
          )}

          {loading ? (
            <Skeleton variant="card" />
          ) : displayItems.length === 0 ? (
            loadFailed ? (
              <Empty
                title={t(locale, 'catalog.loadFailed')}
                imageSrc={fallbackEmptyLook.cutout ?? undefined}
                action={
                  <Button variant="p" onClick={onRetryLoad}>
                    {t(locale, 'common.retry')}
                  </Button>
                }
              />
            ) : items.length === 0 ? (
              <Empty
                title={t(locale, 'catalog.emptyTitle')}
                body={t(locale, 'catalog.emptyBody')}
                imageSrc={fallbackEmptyLook.cutout ?? undefined}
              />
            ) : (
              <Empty
                title={t(locale, 'catalog.emptySearchTitle')}
                imageSrc={fallbackEmptyLook.cutout ?? undefined}
              />
            )
          ) : (
            <div ref={gridRef} className="sg" id="storeGrid">
              {displayItems.map((item) => {
                const isSelected = selectedIds.has(item.id);
                const isOut = item.trackStock && (item.stock ?? 0) <= 0;
                const isPaused = !item.isAvailable || isOut;
                const low = isLowStockItem(item);
                const look = resolveStoreItemLook(
                  item,
                  specialty,
                  lookOverrides[item.id] ?? undefined,
                );
                const isUploaded = Boolean(resolveSafeImageUrl(item.imagePath));
                const priceParts = formatMoneyParts(Math.round(item.price * 100), currency, locale);

                return (
                  <div
                    key={item.id}
                    data-flip={`i-${item.id}`}
                    className={`it k-${look.colorKey}${isPaused ? ' off' : ''}${selectMode ? ' is-selecting' : ''}${isSelected && selectMode ? ' sld' : ''}`}
                    role="button"
                    tabIndex={0}
                    draggable={false}
                    data-testid={`catalog-card-${item.id}`}
                    aria-label={selectMode ? `${SELECT_ITEM_LABEL[locale]} ${item.name}` : item.name}
                    onDragStart={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      longPressedRef.current = false;
                      clearPressTimer();
                      if (selectMode) return;
                      pressStartRef.current = { x: e.clientX, y: e.clientY };
                      pressTimerRef.current = window.setTimeout(() => {
                        longPressedRef.current = true;
                        triggerHaptic('tick', hapticsEnabled);
                        onEnterSelect(item.id);
                      }, 480);
                    }}
                    onPointerMove={(e) => {
                      const start = pressStartRef.current;
                      if (!start) return;
                      if (
                        Math.abs(e.clientX - start.x) > 10 ||
                        Math.abs(e.clientY - start.y) > 10
                      ) {
                        clearPressTimer();
                      }
                    }}
                    onPointerUp={clearPressTimer}
                    onPointerCancel={clearPressTimer}
                    onPointerLeave={clearPressTimer}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      clearPressTimer();
                      triggerHaptic('tick', hapticsEnabled);
                      onEnterSelect(item.id);
                    }}
                    onClick={() => {
                      if (longPressedRef.current) {
                        longPressedRef.current = false;
                        return;
                      }
                      if (selectMode) onToggleSelect(item.id);
                      else onOpenEditItem(item);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (selectMode) onToggleSelect(item.id);
                        else onOpenEditItem(item);
                      }
                    }}
                  >
                    {look.cutout ? (
                      <Cut
                        src={look.cutout}
                        alt=""
                        className={isUploaded ? 'v3-own-crop' : undefined}
                      />
                    ) : null}

                    <strong>{item.name}</strong>

                    <div className="itp">
                      <bdi className="mny">
                        <span className={`num${priceScaleClass(priceParts.num)}`}>{priceParts.num}</span>{' '}
                        <small>{priceParts.cur}</small>
                      </bdi>
                      {item.variants.length > 0 && (
                        <small>
                          {formatVariantCountLabel(
                            item.variants.length,
                            locale,
                            t(locale, 'catalog.variantShort'),
                          )}
                        </small>
                      )}
                    </div>

                    {selectMode ? (
                      <i className="ckb" aria-hidden="true">
                        {isSelected ? <Icon name="check" /> : null}
                      </i>
                    ) : isOut && item.isAvailable ? (
                      <span className="avb p">{t(locale, 'catalog.outBadge')}</span>
                    ) : (
                      <button
                        type="button"
                        className={`avb${!item.isAvailable ? ' p' : ''}`}
                        aria-label={`${!item.isAvailable ? t(locale, 'catalog.pausedBadge') : t(locale, 'catalog.liveBadge')}: ${item.name}`}
                        aria-pressed={item.isAvailable}
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickToggleAvail(item);
                        }}
                      >
                        {item.isAvailable
                          ? t(locale, 'catalog.liveBadge')
                          : t(locale, 'catalog.pausedBadge')}
                      </button>
                    )}

                    <div
                      className={`stk${low ? ' lo' : ''}`}
                      onClick={(e) => {
                        if (item.trackStock) e.stopPropagation();
                      }}
                    >
                      {!item.trackStock ? (
                        <small>{t(locale, 'catalog.unlimitedBadge')}</small>
                      ) : (
                        <Stepper
                          value={item.stock ?? 0}
                          min={0}
                          max={CATALOG_LIMITS.maxStock}
                          decreaseLabel={`${DECREASE_STOCK_LABEL[locale]} ${item.name}`}
                          increaseLabel={`${INCREASE_STOCK_LABEL[locale]} ${item.name}`}
                          hapticsEnabled={hapticsEnabled}
                          onChange={(next) => onStockStep(item, next - (item.stock ?? 0))}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {selectDockMounted && !moveSheetOpen && !bulkDeleteConfirm && (() => {
        const dockNode = (
          <div
            className={`v3-selb-wrap${selectDockShown ? '' : ' is-closing'}`}
            data-testid="catalog-bulk-bar"
          >
            <div className="selb" role="toolbar" aria-label={selectionActionsLabel}>
              <div>
                <b>
                  <span className="num">{selectedIds.size}</span> {t(locale, 'catalog.selectedCount')}
                </b>
                {!selectedAllVisible ? (
                  <button type="button" onClick={onSelectAll}>
                    {t(locale, 'catalog.selectAll')}
                  </button>
                ) : null}
                <button type="button" onClick={onClearSelect}>
                  {t(locale, 'catalog.doneSelecting')}
                </button>
              </div>
              <div>
                <button
                  type="button"
                  aria-label={t(locale, 'catalog.moveCategory')}
                  disabled={selectedIds.size === 0}
                  onClick={onOpenMoveSheet}
                >
                  <Icon name="tag" />
                  {t(locale, 'catalog.moveCategory')}
                </button>
                <button
                  type="button"
                  aria-label={t(locale, 'catalog.toggleAvailability')}
                  disabled={selectedIds.size === 0}
                  onClick={onBulkToggleAvail}
                >
                  <Icon name="pause" />
                  {t(locale, 'catalog.availableLabel')}
                </button>
                <button
                  type="button"
                  className="dg"
                  aria-label={t(locale, 'catalog.deleteSelected')}
                  disabled={selectedIds.size === 0}
                  onClick={onOpenBulkDelete}
                >
                  <Icon name="trash" />
                  {t(locale, 'catalog.deleteSelected')}
                </button>
              </div>
            </div>
          </div>
        );
        return overlayRoot ? createPortal(dockNode, overlayRoot) : dockNode;
      })()}

      <Sheet
        open={newCatOpen}
        onClose={onCloseNewCat}
        ariaLabel={t(locale, 'catalog.newCategoryTitle')}
        title={t(locale, 'catalog.newCategoryTitle')}
      >
        <label className="fd">
          <span>{t(locale, 'catalog.categoryLabel')}</span>
          <ImeInput
            ref={newCatInputRef}
            aria-label={t(locale, 'catalog.categoryLabel')}
            maxLength={CATALOG_LIMITS.maxCategoryName}
            placeholder={t(locale, 'catalog.categoryLabel')}
            value={newCatName}
            onValueChange={onNewCatNameChange}
          />
        </label>
        {newCatError && <p className="errt">{newCatError}</p>}
        <div className="b2">
          <Button variant="s" onClick={onCloseNewCat}>
            {t(locale, 'common.cancel')}
          </Button>
          <Button variant="p" disabled={savingCategory} onClick={onCreateCategory}>
            {t(locale, 'catalog.addCategory')}
          </Button>
        </div>
      </Sheet>

      <Sheet
        open={moveSheetOpen}
        onClose={onCloseMoveSheet}
        ariaLabel={t(locale, 'catalog.moveCategory')}
        title={t(locale, 'catalog.moveCategory')}
      >
        <div className="rws">
          {categories.map((cat) => (
            <Row
              key={cat.id}
              title={cat.name}
              end={
                <span className="num">
                  {items.filter((item) => item.categoryId === cat.id).length}
                </span>
              }
              showChevron={false}
              onClick={() => onBulkMove(cat.id)}
            />
          ))}
        </div>
      </Sheet>

      <Sheet
        open={bulkDeleteConfirm}
        onClose={onCloseBulkDelete}
        ariaLabel={t(locale, 'catalog.bulkDeleteTitle')}
        title={t(locale, 'catalog.bulkDeleteTitle')}
      >
        <p className="lead">{t(locale, 'catalog.bulkDeleteBody')}</p>
        <div className="b2">
          <Button variant="s" onClick={onCloseBulkDelete}>
            {t(locale, 'common.cancel')}
          </Button>
          <Button variant="d" onClick={onConfirmBulkDelete}>
            {t(locale, 'catalog.deleteSelected')}
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
