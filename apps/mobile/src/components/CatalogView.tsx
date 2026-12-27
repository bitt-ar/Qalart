'use client';

import {
  CATALOG_FOOD_ARTS,
  CATALOG_LIMITS,
  t,
  type CatalogCategory,
  type CatalogFoodArt,
  type CatalogItem,
  type CatalogItemVariant,
  type CatalogRepository,
  type CurrencyCode,
  type LocaleCode,
} from '@qalart/shared';
import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { getApiBaseUrl } from '@/lib/config';
import { CsvImportView } from './CsvImportView';
import { QFoodArt, QHero, QIcon, QScene, type QalartFoodName } from './QalartArt';

export interface CatalogViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  searchQuery: string;
  catalogRepository: CatalogRepository;
  addItemRequestSeq?: number;
  onConsumeAddItemRequest?: () => void;
  onCsvImportOpenChange?: (open: boolean) => void;
}

const PASTEL_BG = ['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'] as const;
const DEFAULT_LOW_THRESHOLD = 3;

function formatMoney(amount: number, currency: CurrencyCode): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function resolveImageUrl(imagePath: string | null): string | null {
  if (!imagePath) return null;
  const base = getApiBaseUrl();
  return base ? `${base}${imagePath}` : imagePath;
}

function isLowStock(item: CatalogItem): boolean {
  if (!item.trackStock) return false;
  const stock = item.stock ?? 0;
  const threshold = item.lowStockThreshold ?? DEFAULT_LOW_THRESHOLD;
  return stock <= threshold;
}

function marginPercent(item: CatalogItem): number | null {
  if (item.costPrice === null || !Number.isFinite(item.costPrice) || item.price <= 0) {
    return null;
  }
  return Math.round(((item.price - item.costPrice) / item.price) * 100);
}

interface ItemDraft {
  id: string | null;
  categoryId: string;
  name: string;
  description: string;
  price: string;
  costPrice: string;
  trackStock: boolean;
  stock: string;
  lowStockThreshold: string;
  isAvailable: boolean;
  variants: Array<{ id: string; label: string; price: string }>;
  imagePath: string | null;
  foodArt: CatalogFoodArt;
}

function emptyDraft(defaultCategoryId: string): ItemDraft {
  return {
    id: null,
    categoryId: defaultCategoryId,
    name: '',
    description: '',
    price: '',
    costPrice: '',
    trackStock: false,
    stock: '10',
    lowStockThreshold: String(DEFAULT_LOW_THRESHOLD),
    isAvailable: true,
    variants: [],
    imagePath: null,
    foodArt: 'coffee_cup',
  };
}

function draftFromItem(item: CatalogItem): ItemDraft {
  const art = CATALOG_FOOD_ARTS.includes(item.foodArt as CatalogFoodArt)
    ? (item.foodArt as CatalogFoodArt)
    : 'coffee_cup';
  return {
    id: item.id,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    price: String(item.price),
    costPrice: item.costPrice === null ? '' : String(item.costPrice),
    trackStock: item.trackStock,
    stock: item.stock === null ? '0' : String(item.stock),
    lowStockThreshold:
      item.lowStockThreshold === null
        ? String(DEFAULT_LOW_THRESHOLD)
        : String(item.lowStockThreshold),
    isAvailable: item.isAvailable,
    variants: item.variants.slice(0, CATALOG_LIMITS.maxVariants).map((v) => ({
      id: v.id,
      label: v.label,
      price: String(v.price),
    })),
    imagePath: item.imagePath,
    foodArt: art,
  };
}

export function CatalogView({
  locale,
  currency,
  searchQuery,
  catalogRepository,
  addItemRequestSeq = 0,
  onConsumeAddItemRequest,
  onCsvImportOpenChange,
}: CatalogViewProps) {
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [showCsvImport, setShowCsvImport] = useState(false);

  // Selection mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Dialogs & editor sheets
  const [editorDraft, setEditorDraft] = useState<ItemDraft | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(false);

  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatError, setNewCatError] = useState<string | null>(null);

  const [moveSheetOpen, setMoveSheetOpen] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [inlineCatName, setInlineCatName] = useState('');
  const [inlineCatOpen, setInlineCatOpen] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await catalogRepository.getCatalog();
      setCategories(snap.categories);
      setItems(snap.items);
    } catch {
      setError(t(locale, 'catalog.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [catalogRepository, locale]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    onCsvImportOpenChange?.(showCsvImport);
    return () => {
      onCsvImportOpenChange?.(false);
    };
  }, [onCsvImportOpenChange, showCsvImport]);

  useEffect(() => {
    if (addItemRequestSeq <= 0 || showCsvImport) return;
    const defaultCat =
      activeCatId !== 'all' && categories.some((c) => c.id === activeCatId)
        ? activeCatId
        : categories[0]?.id ?? '';
    setEditorError(null);
    setConfirmDeleteItem(false);
    setInlineCatOpen(false);
    setEditorDraft(emptyDraft(defaultCat));
    onConsumeAddItemRequest?.();
    // Trigger strictly when parent increments addItemRequestSeq.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addItemRequestSeq]);

  const hasOpenSheet =
    !showCsvImport &&
    (bulkDeleteConfirm || moveSheetOpen || newCatOpen || editorDraft !== null);

  useEffect(() => {
    if (!hasOpenSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || saving || uploadingPhoto) return;
      if (bulkDeleteConfirm) {
        setBulkDeleteConfirm(false);
      } else if (moveSheetOpen) {
        setMoveSheetOpen(false);
      } else if (newCatOpen) {
        setNewCatOpen(false);
      } else if (editorDraft) {
        if (confirmDeleteItem) {
          setConfirmDeleteItem(false);
        } else if (inlineCatOpen) {
          setInlineCatOpen(false);
        } else {
          setEditorDraft(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bulkDeleteConfirm,
    confirmDeleteItem,
    editorDraft,
    hasOpenSheet,
    inlineCatOpen,
    moveSheetOpen,
    newCatOpen,
    saving,
    uploadingPhoto,
  ]);

  if (showCsvImport) {
    return (
      <CsvImportView
        locale={locale}
        currency={currency}
        existingItemCount={items.length}
        catalogRepository={catalogRepository}
        onBack={() => setShowCsvImport(false)}
        onImported={() => {
          void loadCatalog();
        }}
      />
    );
  }

  const lowCount = items.filter(isLowStock).length;
  const queryLower = searchQuery.trim().toLowerCase();
  const visibleItems = items.filter((item) => {
    if (activeCatId !== 'all' && item.categoryId !== activeCatId) return false;
    if (!queryLower) return true;
    const catName = categories.find((c) => c.id === item.categoryId)?.name ?? '';
    return `${item.name} ${item.description} ${catName}`.toLowerCase().includes(queryLower);
  });

  const openNewItem = () => {
    const defaultCat =
      activeCatId !== 'all' && categories.some((c) => c.id === activeCatId)
        ? activeCatId
        : categories[0]?.id ?? '';
    setEditorError(null);
    setConfirmDeleteItem(false);
    setInlineCatOpen(false);
    setEditorDraft(emptyDraft(defaultCat));
  };

  const openEditItem = (item: CatalogItem) => {
    setEditorError(null);
    setConfirmDeleteItem(false);
    setInlineCatOpen(false);
    setEditorDraft(draftFromItem(item));
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const allSelected = visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleItems.map((i) => i.id)));
    }
  };

  const handleCreateCategory = async (nameInput: string, selectInEditor: boolean) => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNewCatError('Enter a category name.');
      return;
    }
    if (categories.length >= CATALOG_LIMITS.maxCategories) {
      setNewCatError(t(locale, 'catalog.limitCategories'));
      return;
    }
    setNewCatError(null);
    try {
      const created = await catalogRepository.createCategory({ name: trimmed });
      setCategories((prev) => [...prev, created]);
      setNewCatName('');
      setNewCatOpen(false);
      setInlineCatName('');
      setInlineCatOpen(false);
      if (selectInEditor) {
        setEditorDraft((prev) => (prev ? { ...prev, categoryId: created.id } : prev));
      } else {
        setActiveCatId(created.id);
      }
    } catch (err) {
      setNewCatError(err instanceof Error ? err.message : t(locale, 'catalog.errorGeneric'));
    }
  };

  const handleQuickToggleAvail = async (item: CatalogItem) => {
    try {
      const updated = await catalogRepository.updateItem(item.id, {
        isAvailable: !item.isAvailable,
      });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    } catch {
      setError(t(locale, 'catalog.errorGeneric'));
    }
  };

  const handleStockStep = async (item: CatalogItem, delta: number) => {
    if (!item.trackStock) return;
    try {
      const updated = await catalogRepository.updateItem(item.id, { stockDelta: delta });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    } catch {
      setError(t(locale, 'catalog.errorGeneric'));
    }
  };

  const handleBulkMove = async (targetCatId: string) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      await catalogRepository.bulkItems({
        action: 'move_category',
        itemIds: ids,
        categoryId: targetCatId,
      });
      setItems((prev) =>
        prev.map((it) => (selectedIds.has(it.id) ? { ...it, categoryId: targetCatId } : it)),
      );
      setMoveSheetOpen(false);
      setSelectMode(false);
      setSelectedIds(new Set());
    } catch {
      setError(t(locale, 'catalog.errorGeneric'));
    }
  };

  const handleBulkToggleAvail = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const targets = items.filter((it) => selectedIds.has(it.id));
    const nextAvail = !targets.every((it) => it.isAvailable);
    try {
      await catalogRepository.bulkItems({
        action: 'set_available',
        itemIds: ids,
        isAvailable: nextAvail,
      });
      setItems((prev) =>
        prev.map((it) => (selectedIds.has(it.id) ? { ...it, isAvailable: nextAvail } : it)),
      );
      setSelectMode(false);
      setSelectedIds(new Set());
    } catch {
      setError(t(locale, 'catalog.errorGeneric'));
    }
  };

  const handleBulkDelete = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      await catalogRepository.bulkItems({ action: 'delete', itemIds: ids });
      setItems((prev) => prev.filter((it) => !selectedIds.has(it.id)));
      setBulkDeleteConfirm(false);
      setSelectMode(false);
      setSelectedIds(new Set());
    } catch {
      setError(t(locale, 'catalog.errorGeneric'));
    }
  };

  const handlePhotoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !catalogRepository.uploadImage) return;
    setUploadingPhoto(true);
    setEditorError(null);
    try {
      const uploaded = await catalogRepository.uploadImage(file);
      setEditorDraft((prev) => (prev ? { ...prev, imagePath: uploaded.path } : prev));
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : t(locale, 'catalog.errorGeneric'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveItem = async (addAnother: boolean) => {
    if (!editorDraft || saving) return;
    const name = editorDraft.name.trim();
    if (!name) {
      setEditorError('Enter an item name.');
      return;
    }
    const price = Number(editorDraft.price);
    if (editorDraft.price.trim() === '' || !Number.isFinite(price) || price < 0) {
      setEditorError('Price must be zero or more.');
      return;
    }
    const costRaw = editorDraft.costPrice.trim();
    const costPrice = costRaw === '' ? null : Number(costRaw);
    if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) {
      setEditorError('Cost price must be zero or more.');
      return;
    }
    if (!editorDraft.categoryId) {
      setEditorError('Create or select a category first.');
      return;
    }

    const stock = editorDraft.trackStock ? Math.max(0, Number.parseInt(editorDraft.stock, 10) || 0) : null;
    const lowStockThreshold = editorDraft.trackStock
      ? Math.max(0, Number.parseInt(editorDraft.lowStockThreshold, 10) || 0)
      : null;

    const variants: CatalogItemVariant[] = [];
    for (let i = 0; i < editorDraft.variants.length; i += 1) {
      const v = editorDraft.variants[i]!;
      const label = v.label.trim();
      const vpRaw = v.price.trim();
      if (!label && !vpRaw) continue;
      const vp = Number(vpRaw);
      if (!label || !Number.isFinite(vp) || vp < 0) {
        setEditorError('Each variant needs a label and a non-negative price.');
        return;
      }
      variants.push({ id: v.id || `var_${i + 1}`, label, price: vp });
    }

    setSaving(true);
    setEditorError(null);
    try {
      if (editorDraft.id) {
        const updated = await catalogRepository.updateItem(editorDraft.id, {
          categoryId: editorDraft.categoryId,
          name,
          description: editorDraft.description.trim(),
          price,
          costPrice,
          trackStock: editorDraft.trackStock,
          stock,
          lowStockThreshold,
          isAvailable: editorDraft.isAvailable,
          variants,
          imagePath: editorDraft.imagePath,
          foodArt: editorDraft.foodArt,
        });
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      } else {
        if (items.length >= CATALOG_LIMITS.maxItems) {
          setEditorError(t(locale, 'catalog.limitItems'));
          return;
        }
        const created = await catalogRepository.createItem({
          categoryId: editorDraft.categoryId,
          name,
          description: editorDraft.description.trim(),
          price,
          costPrice,
          trackStock: editorDraft.trackStock,
          stock,
          lowStockThreshold,
          isAvailable: editorDraft.isAvailable,
          variants,
          imagePath: editorDraft.imagePath,
          foodArt: editorDraft.foodArt,
        });
        setItems((prev) => [...prev, created]);
      }

      if (addAnother) {
        setEditorDraft(emptyDraft(editorDraft.categoryId));
      } else {
        setEditorDraft(null);
      }
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : t(locale, 'catalog.errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCurrentItem = async () => {
    if (!editorDraft?.id) return;
    setSaving(true);
    try {
      await catalogRepository.deleteItem(editorDraft.id);
      setItems((prev) => prev.filter((it) => it.id !== editorDraft.id));
      setConfirmDeleteItem(false);
      setEditorDraft(null);
    } catch {
      setEditorError(t(locale, 'catalog.errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  const editorMargin = (() => {
    if (!editorDraft) return null;
    const p = Number(editorDraft.price);
    const cRaw = editorDraft.costPrice.trim();
    const c = Number(cRaw);
    if (!editorDraft.price.trim() || !cRaw || !Number.isFinite(p) || !Number.isFinite(c) || p < 0 || c < 0) {
      return null;
    }
    const diff = p - c;
    const pct = p > 0 ? Math.round((diff / p) * 100) : 0;
    return { diff, pct };
  })();

  const selectedAllVisible =
    visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id));

  return (
    <div className="screen" id="screen-store">
      {/* Butter Promo Hero (QHero hero_pantry) */}
      <div className="hero-banner butter">
        <div className="hero-copy">
          <span className="hero-kicker">{t(locale, 'catalog.heroKicker')}</span>
          <h1 className="hero-title">{t(locale, 'catalog.title')}</h1>
          <div className="hero-meta num">
            <span>
              {categories.length} {t(locale, 'catalog.categoriesLabel')}
            </span>
            <span>·</span>
            <span>
              {items.length} {t(locale, 'catalog.itemsLabel')}
            </span>
            {lowCount > 0 && (
              <>
                <span>·</span>
                <span>
                  {lowCount} {t(locale, 'catalog.lowStockLabel')}
                </span>
              </>
            )}
          </div>
          <div className="hero-meta" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="hero-pill"
              onClick={() => {
                setNewCatError(null);
                setNewCatOpen(true);
              }}
            >
              {t(locale, 'catalog.addCategory')}
            </button>
            <button
              type="button"
              className="hero-pill"
              onClick={() => setShowCsvImport(true)}
            >
              <QIcon name="upload" size={13} /> {t(locale, 'catalog.importCsv')}
            </button>
          </div>
        </div>
        <div className="hero-art">
          <QHero name="hero_pantry" />
        </div>
      </div>

      {/* Sliding Category Tabs */}
      <div className="q-bar">
        <div className="aui-tabs" id="storeCatTabs" role="tablist">
          <button
            type="button"
            className={`aui-tab${activeCatId === 'all' ? ' active' : ''}`}
            onClick={() => setActiveCatId('all')}
          >
            {t(locale, 'catalog.all')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`aui-tab${activeCatId === cat.id ? ' active' : ''}`}
              onClick={() => setActiveCatId(cat.id)}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="form-err" style={{ display: 'block', marginBottom: 10 }} role="alert">
          {error}
        </div>
      )}

      {/* Header & Quick Tools */}
      <div className="bm-store-head">
        <p className="q-meta num bm-meta">
          {visibleItems.length} {t(locale, 'catalog.itemsLabel')}
          {lowCount > 0 ? ` · ${lowCount} ${t(locale, 'catalog.lowStockLabel')}` : ''}
        </p>
        <div className="bm-store-tools">
          <button type="button" className="bm-new-btn" onClick={openNewItem}>
            <QIcon name="plus" size={14} /> {t(locale, 'catalog.addItem')}
          </button>
          <button
            type="button"
            className="qs-link"
            onClick={() => {
              setSelectMode((prev) => !prev);
              setSelectedIds(new Set());
            }}
          >
            {selectMode ? t(locale, 'catalog.doneSelecting') : t(locale, 'catalog.select')}
          </button>
        </div>
      </div>

      {/* Multi-Select Bulk Actions Bar */}
      {selectMode && (
        <div className="bm-selbar" data-testid="catalog-bulk-bar">
          <div className="bm-sel-top">
            <span className="bm-sel-count num">
              {selectedIds.size} {t(locale, 'catalog.selectedCount')}
            </span>
            <button type="button" className="bm-sel-all" onClick={toggleSelectAll}>
              {selectedAllVisible ? t(locale, 'catalog.doneSelecting') : t(locale, 'catalog.selectAll')}
            </button>
          </div>
          <div className="bm-sel-acts">
            <button
              type="button"
              className="bm-sel-act"
              disabled={selectedIds.size === 0}
              onClick={() => setMoveSheetOpen(true)}
            >
              {t(locale, 'catalog.moveCategory')}
            </button>
            <button
              type="button"
              className="bm-sel-act"
              disabled={selectedIds.size === 0}
              onClick={() => void handleBulkToggleAvail()}
            >
              {t(locale, 'catalog.toggleAvailability')}
            </button>
            <button
              type="button"
              className="bm-sel-act danger"
              disabled={selectedIds.size === 0}
              onClick={() => setBulkDeleteConfirm(true)}
            >
              {t(locale, 'catalog.deleteSelected')}
            </button>
          </div>
        </div>
      )}

      {/* Catalog Grid (2-col phone / 3-col 768px / 4-col 1100px) */}
      {loading ? (
        <div className="empty-mini">...</div>
      ) : visibleItems.length === 0 ? (
        <div className="empty-state aui-stagger">
          <div className="empty-art">
            <QScene name="empty_pantry" />
          </div>
          <div className="empty-title">
            {items.length === 0 ? t(locale, 'catalog.emptyTitle') : t(locale, 'catalog.emptySearchTitle')}
          </div>
          {items.length === 0 ? (
            <button type="button" className="btn forest aui-ripple" onClick={openNewItem}>
              {t(locale, 'catalog.addItem')}
            </button>
          ) : (
            <button type="button" className="btn soft aui-ripple" onClick={() => setActiveCatId('all')}>
              {t(locale, 'catalog.showAll')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid-2 aui-stagger" id="storeGrid">
          {visibleItems.map((item, idx) => {
            const isSelected = selectedIds.has(item.id);
            const paused = !item.isAvailable;
            const low = isLowStock(item);
            const out = item.trackStock && (item.stock ?? 0) <= 0;
            const mp = marginPercent(item);
            const imgSrc = resolveImageUrl(item.imagePath);

            return (
              <div
                key={item.id}
                className={`p-card bm-pcard${paused ? ' is-paused' : ''}${isSelected && selectMode ? ' is-selected' : ''}`}
                role="button"
                tabIndex={0}
                data-testid={`catalog-card-${item.id}`}
                onClick={() => (selectMode ? toggleSelectId(item.id) : openEditItem(item))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (selectMode) toggleSelectId(item.id);
                    else openEditItem(item);
                  }
                }}
              >
                <div className={`p-illu ${PASTEL_BG[idx % PASTEL_BG.length]}`}>
                  <span
                    className={`stock-pill${!item.trackStock ? ' unlim' : out ? ' out' : low ? ' low' : ''}`}
                  >
                    {!item.trackStock
                      ? `∞ ${t(locale, 'catalog.unlimitedBadge')}`
                      : out
                        ? `${t(locale, 'catalog.outBadge')} · 0`
                        : low
                          ? `${t(locale, 'catalog.lowStockLabel')} · ${item.stock ?? 0}`
                          : `${item.stock ?? 0}`}
                  </span>
                  <button
                    type="button"
                    className={`bm-avail${paused ? ' off' : ''}`}
                    aria-label={`${paused ? t(locale, 'catalog.liveBadge') : t(locale, 'catalog.pausedBadge')}: ${item.name}`}
                    aria-pressed={paused}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (selectMode) toggleSelectId(item.id);
                      else void handleQuickToggleAvail(item);
                    }}
                  >
                    <i />
                    {paused ? t(locale, 'catalog.pausedBadge') : t(locale, 'catalog.liveBadge')}
                  </button>
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={item.name}
                      style={{ width: 68, height: 68, objectFit: 'cover', borderRadius: 12 }}
                    />
                  ) : (
                    <QFoodArt name={(item.foodArt as QalartFoodName) || 'coffee_cup'} size={68} />
                  )}
                </div>

                <div className="p-name">{item.name}</div>

                <div className="p-foot" style={{ marginTop: 'auto', alignItems: 'center' }}>
                  <span className="p-price num">{formatMoney(item.price, currency)}</span>
                  {!selectMode && item.trackStock ? (
                    <span
                      className="inv-step"
                      style={{ height: 28 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="inv-step-btn"
                        aria-label={`Decrease stock ${item.name}`}
                        disabled={(item.stock ?? 0) <= 0}
                        onClick={() => void handleStockStep(item, -1)}
                      >
                        −
                      </button>
                      <span className={`inv-stock num${out ? ' out' : low ? ' low' : ''}`}>
                        {item.stock ?? 0}
                      </span>
                      <button
                        type="button"
                        className="inv-step-btn"
                        aria-label={`Increase stock ${item.name}`}
                        onClick={() => void handleStockStep(item, 1)}
                      >
                        +
                      </button>
                    </span>
                  ) : !selectMode && item.variants.length > 0 ? (
                    <span className="bm-pcard-meta num">{item.variants.length} var</span>
                  ) : !selectMode && mp !== null ? (
                    <span className="bm-pcard-meta num">{mp}%</span>
                  ) : null}
                </div>

                {selectMode && (
                  <button
                    type="button"
                    className={`aui-chk${isSelected ? ' on' : ''}`}
                    aria-label={`Select ${item.name}`}
                    style={{ position: 'absolute', right: 10, bottom: 10, zIndex: 3 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectId(item.id);
                    }}
                  >
                    <svg viewBox="0 0 24 24">
                      <path d="M5 12.5 9.5 17 19 7.5" />
                    </svg>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* New Category Dialog */}
      {newCatOpen && (
        <div className="q-scrim q-center open" onClick={() => setNewCatOpen(false)}>
          <div className="q-dialog open qs-dlg" onClick={(e) => e.stopPropagation()}>
            <h3 className="dlg-title">{t(locale, 'catalog.newCategoryTitle')}</h3>
            <input
              className="input"
              maxLength={CATALOG_LIMITS.maxCategoryName}
              placeholder={t(locale, 'catalog.categoryLabel')}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
            />
            {newCatError && (
              <div className="form-err" style={{ display: 'block' }}>
                {newCatError}
              </div>
            )}
            <div className="qs-dlg-acts">
              <button type="button" className="qs-link muted" onClick={() => setNewCatOpen(false)}>
                {t(locale, 'common.cancel')}
              </button>
              <button
                type="button"
                className="qs-link"
                onClick={() => void handleCreateCategory(newCatName, false)}
              >
                {t(locale, 'catalog.addItem')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move Selected Category Sheet */}
      {moveSheetOpen && (
        <div className="q-scrim q-center open" onClick={() => setMoveSheetOpen(false)}>
          <div className="q-dialog open bm-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="bm-dialog-head">
              <h3 className="dlg-title">{t(locale, 'catalog.moveCategory')}</h3>
            </div>
            <div className="bm-dialog-list">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="sheet-opt"
                  onClick={() => void handleBulkMove(c.id)}
                >
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Dialog */}
      {bulkDeleteConfirm && (
        <div className="q-scrim q-center open" onClick={() => setBulkDeleteConfirm(false)}>
          <div className="q-dialog open dlg-pop" onClick={(e) => e.stopPropagation()}>
            <span className="dlg-ico bg-peach">
              <QIcon name="trash" size={24} />
            </span>
            <h3 className="dlg-title">{t(locale, 'catalog.bulkDeleteTitle')}</h3>
            <p className="dlg-text">{t(locale, 'catalog.bulkDeleteBody')}</p>
            <div className="btn-row">
              <button
                type="button"
                className="btn soft aui-ripple"
                onClick={() => setBulkDeleteConfirm(false)}
              >
                {t(locale, 'common.cancel')}
              </button>
              <button
                type="button"
                className="btn danger aui-ripple"
                onClick={() => void handleBulkDelete()}
              >
                {t(locale, 'catalog.deleteSelected')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item Editor Sheet */}
      {editorDraft && (
        <div className="q-scrim open" onClick={() => setEditorDraft(null)}>
          <div className="q-sheet open" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h3 className="sheet-title">
                  {editorDraft.id ? t(locale, 'catalog.editItem') : t(locale, 'catalog.newItem')}
                </h3>
              </div>
            </div>

            {/* Art & Photo Picker */}
            <div className="qs-pics">
              <label className="qs-pic cam" aria-label={t(locale, 'catalog.uploadPhoto')}>
                <QIcon name="camera" size={20} />
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  disabled={uploadingPhoto || !catalogRepository.uploadImage}
                  onChange={(e) => void handlePhotoUpload(e)}
                />
              </label>
              {CATALOG_FOOD_ARTS.map((art) => (
                <button
                  key={art}
                  type="button"
                  className="qs-pic"
                  aria-pressed={editorDraft.foodArt === art && !editorDraft.imagePath}
                  onClick={() =>
                    setEditorDraft((prev) =>
                      prev ? { ...prev, foodArt: art, imagePath: null } : prev,
                    )
                  }
                >
                  <QFoodArt name={art} size={34} />
                </button>
              ))}
            </div>
            {uploadingPhoto && <p className="q-meta">{t(locale, 'catalog.uploadingPhoto')}</p>}
            {editorDraft.imagePath && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <img
                  src={resolveImageUrl(editorDraft.imagePath) ?? ''}
                  alt={editorDraft.name || 'Preview'}
                  style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover' }}
                />
                <button
                  type="button"
                  className="qs-link danger"
                  onClick={() =>
                    setEditorDraft((prev) => (prev ? { ...prev, imagePath: null } : prev))
                  }
                >
                  {t(locale, 'catalog.removePhoto')}
                </button>
              </div>
            )}

            <div className="field">
              <input
                className="input"
                maxLength={CATALOG_LIMITS.maxItemName}
                placeholder={t(locale, 'catalog.namePlaceholder')}
                aria-label={t(locale, 'catalog.namePlaceholder')}
                value={editorDraft.name}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
              />
            </div>

            <div className="form-2">
              <div className="field">
                <label className="label">{t(locale, 'catalog.priceLabel')} ({currency})</label>
                <input
                  className="input num"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  aria-label={t(locale, 'catalog.priceLabel')}
                  placeholder="0.00"
                  value={editorDraft.price}
                  onChange={(e) =>
                    setEditorDraft((prev) => (prev ? { ...prev, price: e.target.value } : prev))
                  }
                />
              </div>
              <div className="field">
                <label className="label">{t(locale, 'catalog.costPriceLabel')}</label>
                <input
                  className="input num"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  aria-label={t(locale, 'catalog.costPriceLabel')}
                  placeholder={t(locale, 'catalog.costPriceOptional')}
                  value={editorDraft.costPrice}
                  onChange={(e) =>
                    setEditorDraft((prev) => (prev ? { ...prev, costPrice: e.target.value } : prev))
                  }
                />
              </div>
            </div>

            {editorMargin && (
              <p className={`qs-margin num${editorMargin.diff < 0 ? ' is-neg' : ''}`}>
                {t(locale, 'catalog.marginLabel')} {formatMoney(editorMargin.diff, currency)} · {editorMargin.pct}%
              </p>
            )}

            <div className="label">{t(locale, 'catalog.categoryLabel')}</div>
            <div className="qs-chips">
              <button
                type="button"
                className="qs-chip add"
                onClick={() => setInlineCatOpen((prev) => !prev)}
              >
                <QIcon name="plus" size={13} /> {t(locale, 'catalog.newCategoryShort')}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`qs-chip${editorDraft.categoryId === cat.id ? ' on' : ''}`}
                  aria-pressed={editorDraft.categoryId === cat.id}
                  onClick={() =>
                    setEditorDraft((prev) => (prev ? { ...prev, categoryId: cat.id } : prev))
                  }
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {inlineCatOpen && (
              <div className="bm-inline-add" style={{ marginBottom: 10 }}>
                <input
                  className="input"
                  maxLength={CATALOG_LIMITS.maxCategoryName}
                  placeholder={t(locale, 'catalog.newCategoryTitle')}
                  aria-label={t(locale, 'catalog.newCategoryTitle')}
                  value={inlineCatName}
                  onChange={(e) => setInlineCatName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn forest"
                  onClick={() => void handleCreateCategory(inlineCatName, true)}
                >
                  {t(locale, 'catalog.addItem')}
                </button>
              </div>
            )}

            <div className="field">
              <input
                className="input"
                maxLength={CATALOG_LIMITS.maxDescription}
                placeholder={t(locale, 'catalog.descPlaceholder')}
                aria-label={t(locale, 'catalog.descPlaceholder')}
                value={editorDraft.description}
                onChange={(e) =>
                  setEditorDraft((prev) => (prev ? { ...prev, description: e.target.value } : prev))
                }
              />
            </div>

            <div className="qs-group">
              <div className="qs-set">
                <span>{t(locale, 'catalog.availableLabel')}</span>
                <label className="q-sw">
                  <input
                    type="checkbox"
                    checked={editorDraft.isAvailable}
                    onChange={(e) =>
                      setEditorDraft((prev) =>
                        prev ? { ...prev, isAvailable: e.target.checked } : prev,
                      )
                    }
                  />
                  <span />
                </label>
              </div>
              <div className="qs-set">
                <span>{t(locale, 'catalog.trackStockLabel')}</span>
                <label className="q-sw">
                  <input
                    type="checkbox"
                    checked={editorDraft.trackStock}
                    onChange={(e) =>
                      setEditorDraft((prev) =>
                        prev ? { ...prev, trackStock: e.target.checked } : prev,
                      )
                    }
                  />
                  <span />
                </label>
              </div>

              {!editorDraft.trackStock ? (
                <div className="bm-unlim-note" style={{ margin: '8px 0 2px' }}>
                  <b>∞</b>
                  <span>{t(locale, 'catalog.unlimitedBadge')}</span>
                </div>
              ) : (
                <>
                  <div className="qs-set">
                    <span>{t(locale, 'catalog.inStockLabel')}</span>
                    <input
                      className="qs-mini num"
                      type="number"
                      min="0"
                      step="1"
                      aria-label={t(locale, 'catalog.inStockLabel')}
                      value={editorDraft.stock}
                      onChange={(e) =>
                        setEditorDraft((prev) => (prev ? { ...prev, stock: e.target.value } : prev))
                      }
                    />
                  </div>
                  <div className="qs-set">
                    <span>{t(locale, 'catalog.lowThresholdLabel')}</span>
                    <input
                      className="qs-mini num"
                      type="number"
                      min="0"
                      step="1"
                      aria-label={t(locale, 'catalog.lowThresholdLabel')}
                      value={editorDraft.lowStockThreshold}
                      onChange={(e) =>
                        setEditorDraft((prev) =>
                          prev ? { ...prev, lowStockThreshold: e.target.value } : prev,
                        )
                      }
                    />
                  </div>
                </>
              )}
            </div>

            {/* Variants (up to 5) */}
            <div className="qs-group" style={{ marginTop: 10 }}>
              <div className="qs-set">
                <span>{t(locale, 'catalog.variantsLabel')}</span>
                <span className="bm-var-count num">
                  {editorDraft.variants.length} / {CATALOG_LIMITS.maxVariants}
                </span>
              </div>
              {editorDraft.variants.map((v, idx) => (
                <div className="ie-var-row" key={v.id}>
                  <input
                    className="input ie-var-name"
                    maxLength={CATALOG_LIMITS.maxVariantLabel}
                    placeholder={t(locale, 'catalog.variantNamePlaceholder')}
                    value={v.label}
                    onChange={(e) =>
                      setEditorDraft((prev) => {
                        if (!prev) return prev;
                        const next = [...prev.variants];
                        next[idx] = { ...v, label: e.target.value };
                        return { ...prev, variants: next };
                      })
                    }
                  />
                  <input
                    className="input num ie-var-price"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={v.price}
                    onChange={(e) =>
                      setEditorDraft((prev) => {
                        if (!prev) return prev;
                        const next = [...prev.variants];
                        next[idx] = { ...v, price: e.target.value };
                        return { ...prev, variants: next };
                      })
                    }
                  />
                  <button
                    type="button"
                    className="ie-var-del"
                    aria-label="Remove variant"
                    onClick={() =>
                      setEditorDraft((prev) =>
                        prev
                          ? { ...prev, variants: prev.variants.filter((_, i) => i !== idx) }
                          : prev,
                      )
                    }
                  >
                    <QIcon name="close" size={14} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="bm-var-add"
                disabled={editorDraft.variants.length >= CATALOG_LIMITS.maxVariants}
                onClick={() =>
                  setEditorDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          variants: [
                            ...prev.variants,
                            { id: `var_${Date.now()}`, label: '', price: '' },
                          ],
                        }
                      : prev,
                  )
                }
              >
                <QIcon name="plus" size={14} /> {t(locale, 'catalog.addVariant')}
              </button>
            </div>

            {editorError && (
              <div className="form-err" style={{ display: 'block', marginTop: 8 }} role="alert">
                {editorError}
              </div>
            )}

            {editorDraft.id && (
              <>
                <button
                  type="button"
                  className="qs-link danger qs-del"
                  onClick={() => setConfirmDeleteItem(true)}
                >
                  {t(locale, 'catalog.deleteItem')}
                </button>
                {confirmDeleteItem && (
                  <div className="confirm-box" style={{ display: 'flex' }}>
                    <span>{t(locale, 'catalog.deleteConfirmTitle')}</span>
                    <div className="confirm-actions">
                      <button
                        type="button"
                        className="btn soft sm"
                        onClick={() => setConfirmDeleteItem(false)}
                      >
                        {t(locale, 'common.cancel')}
                      </button>
                      <button
                        type="button"
                        className="btn danger sm"
                        onClick={() => void handleDeleteCurrentItem()}
                      >
                        {t(locale, 'catalog.deleteSelected')}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="qs-save">
              <button
                type="button"
                className="btn forest aui-ripple block"
                disabled={saving}
                onClick={() => void handleSaveItem(false)}
              >
                {editorDraft.id ? t(locale, 'common.save') : t(locale, 'catalog.addItem')}
              </button>
              <button
                type="button"
                className="qs-link"
                disabled={saving}
                onClick={() => void handleSaveItem(true)}
              >
                {t(locale, 'catalog.saveAndAddAnother')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
