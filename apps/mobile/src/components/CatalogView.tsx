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
  type CatalogSnapshot,
  type CurrencyCode,
  type LocaleCode,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type MutableRefObject } from 'react';
import { resolveSafeImageUrl } from '@/lib/images';
import {
  ImeInput,
  formatCatalogMoney,
  normalizeLocalizedNumber,
  parseLocalizedInt,
  parseLocalizedNumber,
  priceFontScaleClass,
} from '@/lib/input-utils';
import { closeFullSheet, useDelayedPresence } from '@/lib/motion';
import { CsvImportView } from './CsvImportView';
import { ItemPhoto } from './ItemPhoto';
import { QFoodArt, QIcon, QScene, type QalartFoodName } from './QalartArt';

export interface CatalogViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  searchQuery: string;
  catalogRepository: CatalogRepository;
  initialCatalog?: CatalogSnapshot | null;
  hasInitialCatalog?: boolean;
  onCatalogChange?: (snap: CatalogSnapshot) => void;
  addItemRequestSeq?: number;
  onConsumeAddItemRequest?: () => void;
  addCategoryRequestSeq?: number;
  onConsumeAddCategoryRequest?: () => void;
  importCsvRequestSeq?: number;
  onConsumeImportCsvRequest?: () => void;
  onCsvImportOpenChange?: (open: boolean) => void;
  onEditorOpenChange?: (open: boolean) => void;
  backHandlerRef?: MutableRefObject<(() => boolean) | null>;
}

const SELECTION_ACTIONS_LABEL: Record<LocaleCode, string> = {
  en: 'Selection actions',
  ar: 'إجراءات التحديد',
  fr: 'Actions de sélection',
  es: 'Acciones de selección',
  de: 'Auswahlaktionen',
  tr: 'Seçim işlemleri',
};

const REMOVE_VARIANT_LABEL: Record<LocaleCode, string> = {
  en: 'Remove variant',
  ar: 'إزالة الخيار',
  fr: 'Supprimer la variante',
  es: 'Eliminar variante',
  de: 'Variante entfernen',
  tr: 'Varyantı kaldır',
};

const PASTEL_BG = ['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'] as const;
const DEFAULT_LOW_THRESHOLD = 3;

function areDraftsEqual(a: ItemDraft | null, b: ItemDraft | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.id !== b.id ||
    a.categoryId !== b.categoryId ||
    a.name !== b.name ||
    a.description !== b.description ||
    a.price !== b.price ||
    a.costPrice !== b.costPrice ||
    a.trackStock !== b.trackStock ||
    a.stock !== b.stock ||
    a.lowStockThreshold !== b.lowStockThreshold ||
    a.isAvailable !== b.isAvailable ||
    a.imagePath !== b.imagePath ||
    a.foodArt !== b.foodArt ||
    a.variants.length !== b.variants.length
  ) {
    return false;
  }
  for (let i = 0; i < a.variants.length; i += 1) {
    const va = a.variants[i]!;
    const vb = b.variants[i]!;
    if (va.id !== vb.id || va.label !== vb.label || va.price !== vb.price) {
      return false;
    }
  }
  return true;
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

function formatItemCount(locale: LocaleCode, count: number): string {
  if (locale === 'ar') {
    if (count === 1) return '1 عنصر';
    if (count === 2) return 'عنصران';
    const mod100 = Math.abs(count) % 100;
    return `${count} ${mod100 >= 3 && mod100 <= 10 ? 'عناصر' : 'عنصر'}`;
  }
  return `${count} ${t(locale, 'catalog.itemsLabel')}`;
}

function formatVariantCount(locale: LocaleCode, count: number): string {
  if (locale === 'ar') {
    if (count === 1) return '1 خيار';
    if (count === 2) return 'خياران';
    return `${count} خيارات`;
  }
  return `${count} ${t(locale, 'catalog.variantShort')}`;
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
      price: v.price > 0 ? String(v.price) : '',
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
  initialCatalog = null,
  hasInitialCatalog = false,
  onCatalogChange,
  addItemRequestSeq = 0,
  onConsumeAddItemRequest,
  addCategoryRequestSeq = 0,
  onConsumeAddCategoryRequest,
  importCsvRequestSeq = 0,
  onConsumeImportCsvRequest,
  onCsvImportOpenChange,
  onEditorOpenChange,
  backHandlerRef,
}: CatalogViewProps) {
  const hasSeedData =
    hasInitialCatalog ||
    Boolean(
      initialCatalog &&
        (initialCatalog.items.length > 0 || initialCatalog.categories.length > 0),
    );
  const [categories, setCategories] = useState<CatalogCategory[]>(
    initialCatalog?.categories ?? [],
  );
  const [items, setItems] = useState<CatalogItem[]>(initialCatalog?.items ?? []);
  const [loading, setLoading] = useState(!hasSeedData);
  const hasDataRef = useRef(hasSeedData);
  const skipInitialFetchRef = useRef(hasInitialCatalog);
  const [error, setError] = useState<string | null>(null);
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [showCsvImport, setShowCsvImport] = useState(false);

  // Selection mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const selectDockPresence = useDelayedPresence(selectMode, 260);
  const cardPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const cardLongPressedRef = useRef(false);

  // Dialogs & editor sheets
  const [editorDraft, setEditorDraft] = useState<ItemDraft | null>(null);
  const [editorBase, setEditorBase] = useState<ItemDraft | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [variantsOpen, setVariantsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const editorScrimRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const descInputRef = useRef<HTMLInputElement | null>(null);
  const newCatInputRef = useRef<HTMLInputElement | null>(null);
  const inlineCatInputRef = useRef<HTMLInputElement | null>(null);
  const variantInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const unsavedUploadsRef = useRef<Set<string>>(new Set());

  const cleanupUnsavedUploads = useCallback(
    (keepPath?: string | null) => {
      if (typeof catalogRepository.deleteImage !== 'function') {
        unsavedUploadsRef.current.clear();
        return;
      }
      for (const p of Array.from(unsavedUploadsRef.current)) {
        if (keepPath && p === keepPath) continue;
        unsavedUploadsRef.current.delete(p);
        void catalogRepository.deleteImage(p).catch(() => undefined);
      }
      if (keepPath) {
        unsavedUploadsRef.current.delete(keepPath);
      }
    },
    [catalogRepository],
  );

  const isNewItem = Boolean(editorDraft && !editorDraft.id);
  const isEditorDirty = !areDraftsEqual(editorDraft, editorBase);
  const hasNewDraftContent = Boolean(
    isNewItem &&
      editorDraft &&
      (editorDraft.name.trim() !== '' ||
        editorDraft.price.trim() !== '' ||
        editorDraft.description.trim() !== '' ||
        editorDraft.imagePath !== null ||
        editorDraft.variants.length > 0),
  );
  const showEditorBar = Boolean(editorDraft && (isNewItem || isEditorDirty));
  const showDirtyDot = Boolean(editorDraft && (isNewItem ? hasNewDraftContent : isEditorDirty));

  const performCloseEditor = useCallback(() => {
    cleanupUnsavedUploads(null);
    closeFullSheet(editorScrimRef.current, () => {
      setConfirmDeleteItem(false);
      setConfirmDiscardOpen(false);
      setInlineCatOpen(false);
      setEditorError(null);
      setEditorDraft(null);
      setEditorBase(null);
    });
  }, [cleanupUnsavedUploads]);

  const requestCloseEditor = useCallback(() => {
    if (saving || uploadingPhoto) return;
    if ((isNewItem && hasNewDraftContent) || (!isNewItem && isEditorDirty)) {
      setConfirmDiscardOpen(true);
      return;
    }
    performCloseEditor();
  }, [hasNewDraftContent, isEditorDirty, isNewItem, performCloseEditor, saving, uploadingPhoto]);

  const handleDiscardChanges = useCallback(() => {
    if (!editorBase) return;
    cleanupUnsavedUploads(editorBase.imagePath);
    setEditorDraft(editorBase);
    setEditorError(null);
    setConfirmDiscardOpen(false);
  }, [cleanupUnsavedUploads, editorBase]);

  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatError, setNewCatError] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);

  const [moveSheetOpen, setMoveSheetOpen] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [inlineCatName, setInlineCatName] = useState('');
  const [inlineCatOpen, setInlineCatOpen] = useState(false);

  const loadCatalog = useCallback(
    async (opts?: { silent?: boolean }) => {
      const isSilent = Boolean(opts?.silent || hasDataRef.current);
      if (!isSilent) {
        setLoading(true);
        setError(null);
      }
      try {
        const snap = await catalogRepository.getCatalog();
        hasDataRef.current = true;
        setCategories(snap.categories);
        setItems(snap.items);
        setError(null);
        onCatalogChange?.(snap);
      } catch {
        if (!isSilent) {
          setError(t(locale, 'catalog.errorGeneric'));
        }
      } finally {
        if (!isSilent) {
          setLoading(false);
        }
      }
    },
    [catalogRepository, locale, onCatalogChange],
  );

  // Adopt late-hydrated cached catalog from parent if we still have no local data.
  useEffect(() => {
    if (!initialCatalog) return;
    if (hasDataRef.current) return;
    if (initialCatalog.items.length > 0 || initialCatalog.categories.length > 0) {
      hasDataRef.current = true;
      setCategories(initialCatalog.categories);
      setItems(initialCatalog.items);
      setLoading(false);
    }
  }, [initialCatalog]);

  useEffect(() => {
    if (skipInitialFetchRef.current) {
      skipInitialFetchRef.current = false;
      void loadCatalog({ silent: true });
      return;
    }
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (!onCatalogChange) return;
    if (loading) return;
    onCatalogChange({ categories, items });
  }, [categories, items, loading, onCatalogChange]);

  useEffect(() => {
    onCsvImportOpenChange?.(showCsvImport);
    return () => {
      onCsvImportOpenChange?.(false);
    };
  }, [onCsvImportOpenChange, showCsvImport]);

  const isEditorOpen = editorDraft !== null;

  useEffect(() => {
    onEditorOpenChange?.(isEditorOpen);
    return () => {
      if (isEditorOpen) onEditorOpenChange?.(false);
    };
  }, [isEditorOpen, onEditorOpenChange]);

  useEffect(() => {
    return () => {
      if (cardPressTimerRef.current !== null) {
        clearTimeout(cardPressTimerRef.current);
        cardPressTimerRef.current = null;
      }
    };
  }, []);

  const clearCardPressTimer = () => {
    if (cardPressTimerRef.current !== null) {
      clearTimeout(cardPressTimerRef.current);
      cardPressTimerRef.current = null;
    }
    cardPressStartRef.current = null;
  };

  useEffect(() => {
    if (addItemRequestSeq <= 0 || showCsvImport) return;
    const defaultCat =
      activeCatId !== 'all' && categories.some((c) => c.id === activeCatId)
        ? activeCatId
        : categories[0]?.id ?? '';
    setEditorError(null);
    setConfirmDeleteItem(false);
    setInlineCatOpen(false);
    setVariantsOpen(false);
    const nextDraft = emptyDraft(defaultCat);
    setEditorError(null);
    setConfirmDeleteItem(false);
    setConfirmDiscardOpen(false);
    setInlineCatOpen(false);
    setVariantsOpen(false);
    setEditorDraft(nextDraft);
    setEditorBase(nextDraft);
    onConsumeAddItemRequest?.();
    // Trigger strictly when parent increments addItemRequestSeq.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addItemRequestSeq]);

  useEffect(() => {
    if (addCategoryRequestSeq <= 0 || showCsvImport) return;
    setNewCatError(null);
    setNewCatOpen(true);
    onConsumeAddCategoryRequest?.();
    // Trigger strictly when parent increments addCategoryRequestSeq.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addCategoryRequestSeq]);

  useEffect(() => {
    if (importCsvRequestSeq <= 0) return;
    setAddSheetOpen(false);
    setShowCsvImport(true);
    onConsumeImportCsvRequest?.();
    // Trigger strictly when parent increments importCsvRequestSeq.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importCsvRequestSeq]);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (bulkDeleteConfirm) {
        setBulkDeleteConfirm(false);
        return true;
      }
      if (moveSheetOpen) {
        setMoveSheetOpen(false);
        return true;
      }
      if (newCatOpen) {
        setNewCatOpen(false);
        return true;
      }
      if (addSheetOpen) {
        setAddSheetOpen(false);
        return true;
      }
      if (editorDraft) {
        if (confirmDiscardOpen) {
          setConfirmDiscardOpen(false);
        } else if (confirmDeleteItem) {
          setConfirmDeleteItem(false);
        } else if (inlineCatOpen) {
          setInlineCatOpen(false);
        } else {
          requestCloseEditor();
        }
        return true;
      }
      if (selectMode) {
        setSelectMode(false);
        setSelectedIds(new Set());
        return true;
      }
      if (showCsvImport) {
        setShowCsvImport(false);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [
    addSheetOpen,
    backHandlerRef,
    bulkDeleteConfirm,
    confirmDeleteItem,
    editorDraft,
    inlineCatOpen,
    moveSheetOpen,
    newCatOpen,
    selectMode,
    showCsvImport,
  ]);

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
        if (confirmDiscardOpen) {
          setConfirmDiscardOpen(false);
        } else if (confirmDeleteItem) {
          setConfirmDeleteItem(false);
        } else if (inlineCatOpen) {
          setInlineCatOpen(false);
        } else {
          requestCloseEditor();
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

  const lowCount = useMemo(() => items.filter(isLowStock).length, [items]);
  const queryLower = searchQuery.trim().toLowerCase();
  const visibleItems = useMemo(() => {
    const catNameMap = new Map<string, string>();
    for (const c of categories) catNameMap.set(c.id, c.name);
    return items.filter((item) => {
      if (activeCatId !== 'all' && item.categoryId !== activeCatId) return false;
      if (!queryLower) return true;
      const catName = catNameMap.get(item.categoryId) ?? '';
      return `${item.name} ${item.description} ${catName}`.toLowerCase().includes(queryLower);
    });
  }, [activeCatId, categories, items, queryLower]);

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

  const openNewItem = () => {
    const defaultCat =
      activeCatId !== 'all' && categories.some((c) => c.id === activeCatId)
        ? activeCatId
        : categories[0]?.id ?? '';
    const next = emptyDraft(defaultCat);
    setEditorError(null);
    setConfirmDeleteItem(false);
    setConfirmDiscardOpen(false);
    setInlineCatOpen(false);
    setVariantsOpen(false);
    unsavedUploadsRef.current.clear();
    setEditorDraft(next);
    setEditorBase(next);
  };

  const openEditItem = (item: CatalogItem) => {
    const next = draftFromItem(item);
    setEditorError(null);
    setConfirmDeleteItem(false);
    setConfirmDiscardOpen(false);
    setInlineCatOpen(false);
    setVariantsOpen(item.variants.length > 0);
    unsavedUploadsRef.current.clear();
    setEditorDraft(next);
    setEditorBase(next);
  };

  const toggleSelectId = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
    if (next.size === 0) {
      setSelectMode(false);
    }
  };

  const toggleSelectAll = () => {
    const allSelected = visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id));
    if (allSelected) {
      setSelectedIds(new Set());
      setSelectMode(false);
    } else {
      setSelectedIds(new Set(visibleItems.map((i) => i.id)));
    }
  };

  const handleCreateCategory = async (nameInput: string, selectInEditor: boolean) => {
    if (savingCategory) return;
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setNewCatError('Enter a category name.');
      return;
    }
    if (categories.length >= CATALOG_LIMITS.maxCategories) {
      setNewCatError(t(locale, 'catalog.limitCategories'));
      return;
    }
    setSavingCategory(true);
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
    } finally {
      setSavingCategory(false);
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
    event.target.value = '';
    if (!file || !catalogRepository.uploadImage) return;
    setUploadingPhoto(true);
    setEditorError(null);
    try {
      const uploaded = await catalogRepository.uploadImage(file);
      // If user already uploaded an unsaved photo earlier in this session, delete it automatically.
      const prevUnsaved = editorDraft?.imagePath;
      if (prevUnsaved && unsavedUploadsRef.current.has(prevUnsaved) && prevUnsaved !== uploaded.path) {
        unsavedUploadsRef.current.delete(prevUnsaved);
        if (typeof catalogRepository.deleteImage === 'function') {
          void catalogRepository.deleteImage(prevUnsaved).catch(() => undefined);
        }
      }
      unsavedUploadsRef.current.add(uploaded.path);
      setEditorDraft((prev) => (prev ? { ...prev, imagePath: uploaded.path } : prev));
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : t(locale, 'catalog.errorGeneric'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveItem = async (addAnother: boolean) => {
    if (!editorDraft || saving) return;
    const name = (nameInputRef.current?.value ?? editorDraft.name).trim();
    const description = (descInputRef.current?.value ?? editorDraft.description).trim();
    if (!name) {
      setEditorError('Enter an item name.');
      return;
    }
    const price = parseLocalizedNumber(editorDraft.price);
    if (editorDraft.price.trim() === '' || !Number.isFinite(price) || price < 0) {
      setEditorError('Price must be zero or more.');
      return;
    }
    if (price > CATALOG_LIMITS.maxPrice) {
      setEditorError(t(locale, 'catalog.priceTooHigh'));
      return;
    }
    const costRaw = editorDraft.costPrice.trim();
    const costPrice = costRaw === '' ? null : parseLocalizedNumber(costRaw);
    if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) {
      setEditorError('Cost price must be zero or more.');
      return;
    }
    if (costPrice !== null && costPrice > CATALOG_LIMITS.maxPrice) {
      setEditorError(t(locale, 'catalog.priceTooHigh'));
      return;
    }
    if (!editorDraft.categoryId) {
      setEditorError('Create or select a category first.');
      return;
    }

    const parsedStock = parseLocalizedInt(editorDraft.stock);
    const stock = editorDraft.trackStock
      ? Math.max(0, Math.min(CATALOG_LIMITS.maxStock, Number.isFinite(parsedStock) ? parsedStock : 0))
      : null;
    const parsedThreshold = parseLocalizedInt(editorDraft.lowStockThreshold);
    const lowStockThreshold = editorDraft.trackStock
      ? Math.max(
          0,
          Math.min(CATALOG_LIMITS.maxStock, Number.isFinite(parsedThreshold) ? parsedThreshold : 0),
        )
      : null;

    const variants: CatalogItemVariant[] = [];
    for (let i = 0; i < editorDraft.variants.length; i += 1) {
      const v = editorDraft.variants[i]!;
      const label = (variantInputRefs.current.get(v.id)?.value ?? v.label).trim();
      const vpRaw = v.price.trim();
      if (!label && !vpRaw) continue;
      const vp = vpRaw === '' ? 0 : parseLocalizedNumber(vpRaw);
      if (!label || !Number.isFinite(vp) || vp < 0) {
        setEditorError('Each variant needs a label and a non-negative price.');
        return;
      }
      if (vp > CATALOG_LIMITS.maxPrice) {
        setEditorError(t(locale, 'catalog.priceTooHigh'));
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
          description,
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
          description,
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

      // Any unsaved photo that wasn't kept in the saved item is automatically deleted.
      cleanupUnsavedUploads(editorDraft.imagePath);

      if (addAnother) {
        const next = emptyDraft(editorDraft.categoryId);
        setEditorDraft(next);
        setEditorBase(next);
        setVariantsOpen(false);
      } else {
        closeFullSheet(editorScrimRef.current, () => {
          setEditorDraft(null);
          setEditorBase(null);
        });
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
      cleanupUnsavedUploads(null);
      setItems((prev) => prev.filter((it) => it.id !== editorDraft.id));
      setConfirmDeleteItem(false);
      closeFullSheet(editorScrimRef.current, () => {
        setEditorDraft(null);
        setEditorBase(null);
      });
    } catch {
      setEditorError(t(locale, 'catalog.errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  const editorMargin = (() => {
    if (!editorDraft) return null;
    const p = parseLocalizedNumber(editorDraft.price);
    const cRaw = editorDraft.costPrice.trim();
    const c = parseLocalizedNumber(cRaw);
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
      {/* Sliding Category Tabs (hidden when there are no categories yet) */}
      {categories.length > 0 && (
        <div className="q-bar">
          <div className="aui-tabs" id="storeCatTabs" role="tablist">
            <button
              type="button"
              className={`aui-tab${activeCatId === 'all' ? ' active' : ''}`}
              onClick={() => setActiveCatId('all')}
              onContextMenu={(e) => {
                e.preventDefault();
                setActiveCatId('all');
                setAddSheetOpen(true);
              }}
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
      )}

      {error && (
        <div className="form-err" style={{ display: 'block', marginBottom: 10 }} role="alert">
          {error}
        </div>
      )}

      {/* Header & Quick Tools (Add item & Select moved to + FAB & long-press) */}
      {items.length > 0 && (
        <div className="bm-store-head">
          <p className="q-meta num bm-meta">
            {formatItemCount(locale, visibleItems.length)}
            {lowCount > 0 ? ` · ${lowCount} ${t(locale, 'catalog.lowStockLabel')}` : ''}
          </p>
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
          {items.length > 0 && (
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
            const imgSrc = resolveSafeImageUrl(item.imagePath);

            return (
              <div
                key={item.id}
                className={`p-card bm-pcard${paused ? ' is-paused' : ''}${isSelected && selectMode ? ' is-selected' : ''}`}
                role="button"
                tabIndex={0}
                draggable={false}
                data-testid={`catalog-card-${item.id}`}
                style={{
                  WebkitUserSelect: 'none',
                  userSelect: 'none',
                  WebkitTouchCallout: 'none',
                }}
                onDragStart={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  cardLongPressedRef.current = false;
                  clearCardPressTimer();
                  if (selectMode) return;
                  cardPressStartRef.current = { x: e.clientX, y: e.clientY };
                  cardPressTimerRef.current = setTimeout(() => {
                    cardLongPressedRef.current = true;
                    setSelectMode(true);
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      next.add(item.id);
                      return next;
                    });
                  }, 480);
                }}
                onPointerMove={(e) => {
                  const start = cardPressStartRef.current;
                  if (!start) return;
                  if (
                    Math.abs(e.clientX - start.x) > 10 ||
                    Math.abs(e.clientY - start.y) > 10
                  ) {
                    clearCardPressTimer();
                  }
                }}
                onPointerUp={clearCardPressTimer}
                onPointerCancel={clearCardPressTimer}
                onPointerLeave={clearCardPressTimer}
                onContextMenu={(e) => {
                  e.preventDefault();
                  clearCardPressTimer();
                  setSelectMode(true);
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    next.add(item.id);
                    return next;
                  });
                }}
                onClick={() => {
                  if (cardLongPressedRef.current) {
                    cardLongPressedRef.current = false;
                    return;
                  }
                  if (selectMode) toggleSelectId(item.id);
                  else openEditItem(item);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (selectMode) toggleSelectId(item.id);
                    else openEditItem(item);
                  }
                }}
              >
                <div className={`p-illu ${PASTEL_BG[idx % PASTEL_BG.length]}${imgSrc ? ' has-photo' : ''}`}>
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
                    aria-label={`${paused ? t(locale, 'catalog.pausedBadge') : t(locale, 'catalog.liveBadge')}: ${item.name}`}
                    aria-pressed={!paused}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (selectMode) toggleSelectId(item.id);
                      else void handleQuickToggleAvail(item);
                    }}
                  >
                    <i />
                    {paused ? t(locale, 'catalog.pausedBadge') : t(locale, 'catalog.liveBadge')}
                  </button>
                  <ItemPhoto imagePath={item.imagePath}>
                    <QFoodArt name={(item.foodArt as QalartFoodName) || 'coffee_cup'} size={68} />
                  </ItemPhoto>
                </div>

                <div className="p-name">{item.name}</div>

                {(() => {
                  const formattedPrice = formatCatalogMoney(item.price, currency, locale);
                  const priceSizeCls = priceFontScaleClass(formattedPrice);
                  const showChip = !selectMode && !item.trackStock && formattedPrice.length <= 9;
                  return (
                    <div className="p-foot bm-pfoot" style={{ marginTop: 'auto' }}>
                      <div className="p-price-row">
                        <span
                          className={`p-price num${priceSizeCls ? ` ${priceSizeCls}` : ''}`}
                          dir="ltr"
                          title={formattedPrice}
                        >
                          {formattedPrice}
                        </span>
                        {showChip && item.variants.length > 0 ? (
                          <span className="bm-pcard-meta num">
                            {formatVariantCount(locale, item.variants.length)}
                          </span>
                        ) : showChip && mp !== null ? (
                          <span className="bm-pcard-meta num">{mp}%</span>
                        ) : null}
                      </div>
                      {!selectMode && item.trackStock && (
                        <span
                          className="inv-step bm-card-step"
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
                      )}
                    </div>
                  );
                })()}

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

      {/* Floating Contextual Selection Dock (bare large icons + 1 word, zero × button) */}
      {selectDockPresence.mounted && (
        <div
          className={`bm-seldock${selectDockPresence.shown ? ' open' : ''}`}
          data-testid="catalog-bulk-bar"
          role="region"
          aria-label={SELECTION_ACTIONS_LABEL[locale]}
        >
          <div className="bm-seldock-head">
            <span className="bm-seldock-count num">
              {selectedIds.size} {t(locale, 'catalog.selectedCount')}
            </span>
            <button type="button" className="bm-seldock-all" onClick={toggleSelectAll}>
              {selectedAllVisible ? t(locale, 'catalog.doneSelecting') : t(locale, 'catalog.selectAll')}
            </button>
          </div>
          <div className="bm-seldock-acts">
            <button
              type="button"
              className="bm-seldock-act"
              aria-label={t(locale, 'catalog.moveCategory')}
              disabled={selectedIds.size === 0}
              onClick={() => setMoveSheetOpen(true)}
            >
              <QIcon name="bag" size={22} />
              <span>{t(locale, 'catalog.moveCategory')}</span>
            </button>
            <button
              type="button"
              className="bm-seldock-act live"
              aria-label={t(locale, 'catalog.toggleAvailability')}
              disabled={selectedIds.size === 0}
              onClick={() => void handleBulkToggleAvail()}
            >
              <QIcon name="eye" size={22} />
              <span>{t(locale, 'catalog.liveBadge')}</span>
            </button>
            <button
              type="button"
              className="bm-seldock-act danger"
              aria-label={t(locale, 'catalog.deleteSelected')}
              disabled={selectedIds.size === 0}
              onClick={() => setBulkDeleteConfirm(true)}
            >
              <QIcon name="trash" size={22} />
              <span>{t(locale, 'catalog.deleteSelected')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Add Sheet (1:1 qsOpenAddSheet — New item, New category, Import file, zero × button) */}
      {addSheetOpen && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'catalog.addItem')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddSheetOpen(false);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h3 className="sheet-title">{t(locale, 'catalog.addItem')}</h3>
            </div>
            <div className="qs-list">
              <button
                type="button"
                className="qs-row aui-ripple"
                onClick={() => {
                  setAddSheetOpen(false);
                  openNewItem();
                }}
              >
                <span className="qs-row-ico">
                  <QIcon name="bag" size={20} />
                </span>
                <span className="qs-row-lbl">{t(locale, 'catalog.addItem')}</span>
              </button>
              <button
                type="button"
                className="qs-row aui-ripple"
                onClick={() => {
                  setAddSheetOpen(false);
                  setNewCatError(null);
                  setNewCatOpen(true);
                }}
              >
                <span className="qs-row-ico">
                  <QIcon name="store" size={20} />
                </span>
                <span className="qs-row-lbl">{t(locale, 'catalog.addCategory')}</span>
              </button>
              <button
                type="button"
                className="qs-row aui-ripple"
                onClick={() => {
                  setAddSheetOpen(false);
                  setShowCsvImport(true);
                }}
              >
                <span className="qs-row-ico">
                  <QIcon name="upload" size={20} />
                </span>
                <span className="qs-row-lbl">{t(locale, 'catalog.importCsv')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Category Dialog */}
      {newCatOpen && (
        <div className="q-scrim q-center open" onClick={() => setNewCatOpen(false)}>
          <div className="q-dialog open qs-dlg" onClick={(e) => e.stopPropagation()}>
            <h3 className="dlg-title">{t(locale, 'catalog.newCategoryTitle')}</h3>
            <ImeInput
              ref={newCatInputRef}
              className="input"
              maxLength={CATALOG_LIMITS.maxCategoryName}
              placeholder={t(locale, 'catalog.categoryLabel')}
              value={newCatName}
              onValueChange={(next) => setNewCatName(next)}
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
                disabled={savingCategory}
                onClick={() => void handleCreateCategory(newCatInputRef.current?.value ?? newCatName, false)}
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

      {/* Item Editor Full-Page Sheet (redesigned clean top bar, inline photo tile, dirty-state action bar) */}
      {editorDraft && (
        <div
          ref={editorScrimRef}
          className="q-scrim full open"
          role="dialog"
          aria-modal="true"
          aria-label={editorDraft.id ? t(locale, 'catalog.editItem') : t(locale, 'catalog.newItem')}
          data-testid="catalog-item-editor"
          onClick={requestCloseEditor}
        >
          <div
            className={`q-sheet full open qs-editor${showEditorBar ? ' has-actions' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sub-top full-top qs-editor-top">
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.back')}
                onClick={requestCloseEditor}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <h3 className={`sub-title qs-editor-title${showDirtyDot ? ' is-dirty' : ''}`}>
                {editorDraft.id ? t(locale, 'catalog.editItem') : t(locale, 'catalog.newItem')}
              </h3>
              <div className="sub-act">
                {editorDraft.id ? (
                  <button
                    type="button"
                    className="icon-btn flat qs-editor-del"
                    aria-label={t(locale, 'catalog.deleteItem')}
                    data-testid="editor-delete-icon-btn"
                    disabled={saving}
                    onClick={() => setConfirmDeleteItem(true)}
                  >
                    <QIcon name="trash" size={18} />
                  </button>
                ) : (
                  <span className="sub-spacer" />
                )}
              </div>
            </div>

            <div className="q-scroll qs-editor-scroll">
              {/* Art & Inline Photo Picker Strip */}
              {(() => {
                const photoSrc = editorDraft.imagePath ? resolveSafeImageUrl(editorDraft.imagePath) : null;
                const showPhotoTile = Boolean(editorDraft.imagePath || uploadingPhoto);
                const photoSelected = Boolean(editorDraft.imagePath);
                return (
                  <>
                    <div className="qs-pics" data-testid="editor-pics-strip">
                      <label
                        className={`qs-pic cam${uploadingPhoto ? ' is-busy' : ''}`}
                        aria-label={t(locale, 'catalog.uploadPhoto')}
                        aria-disabled={uploadingPhoto || !catalogRepository.uploadImage}
                      >
                        <QIcon name="camera" size={20} />
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          disabled={uploadingPhoto || !catalogRepository.uploadImage}
                          onChange={(e) => void handlePhotoUpload(e)}
                        />
                      </label>

                      {showPhotoTile && (
                        <div
                          className={`qs-pic qs-photo-tile${photoSelected ? ' on has-photo' : ''}${uploadingPhoto ? ' is-uploading' : ''}`}
                          data-testid="editor-inline-photo-tile"
                          aria-busy={uploadingPhoto || undefined}
                        >
                          <span className="qs-photo-media">
                            {photoSrc ? (
                              <img
                                key={photoSrc}
                                src={photoSrc}
                                alt={editorDraft.name || 'Preview'}
                                draggable={false}
                              />
                            ) : editorDraft.imagePath ? (
                              <QFoodArt name={editorDraft.foodArt} size={34} />
                            ) : (
                              <span className="qs-photo-shimmer" aria-hidden="true" />
                            )}
                            {uploadingPhoto && <span className="qs-photo-spin" aria-hidden="true" />}
                          </span>

                          {photoSelected && !uploadingPhoto && (
                            <button
                              type="button"
                              className="qs-photo-remove"
                              aria-label={t(locale, 'catalog.removePhoto')}
                              onClick={(e) => {
                                e.stopPropagation();
                                const cur = editorDraft.imagePath;
                                if (cur && unsavedUploadsRef.current.has(cur)) {
                                  unsavedUploadsRef.current.delete(cur);
                                  if (typeof catalogRepository.deleteImage === 'function') {
                                    void catalogRepository.deleteImage(cur).catch(() => undefined);
                                  }
                                }
                                setEditorDraft((prev) => (prev ? { ...prev, imagePath: null } : prev));
                              }}
                            >
                              <QIcon name="close" size={12} />
                            </button>
                          )}
                        </div>
                      )}

                      {CATALOG_FOOD_ARTS.map((art) => (
                        <button
                          key={art}
                          type="button"
                          className="qs-pic"
                          disabled={uploadingPhoto}
                          aria-pressed={editorDraft.foodArt === art && !editorDraft.imagePath && !uploadingPhoto}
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
                    <span className="qs-sr" role="status" aria-live="polite">
                      {uploadingPhoto ? t(locale, 'catalog.uploadingPhoto') : ''}
                    </span>
                  </>
                );
              })()}

              <div className="field">
                <ImeInput
                  ref={nameInputRef}
                  className="input"
                  maxLength={CATALOG_LIMITS.maxItemName}
                  placeholder={t(locale, 'catalog.namePlaceholder')}
                  aria-label={t(locale, 'catalog.namePlaceholder')}
                  value={editorDraft.name}
                  onValueChange={(next) =>
                    setEditorDraft((prev) => (prev ? { ...prev, name: next } : prev))
                  }
                />
              </div>

              <div className="form-2">
                <div className="field">
                  <label className="label">{t(locale, 'catalog.priceLabel')} ({currency})</label>
                  <input
                    className="input num"
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    aria-label={t(locale, 'catalog.priceLabel')}
                    placeholder="0.00"
                    value={editorDraft.price}
                    onChange={(e) => {
                      const next = normalizeLocalizedNumber(e.target.value, { allowDecimal: true });
                      setEditorDraft((prev) => (prev ? { ...prev, price: next } : prev));
                    }}
                  />
                </div>
                <div className="field">
                  <label className="label">{t(locale, 'catalog.costPriceLabel')}</label>
                  <input
                    className="input num"
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    aria-label={t(locale, 'catalog.costPriceLabel')}
                    placeholder={t(locale, 'catalog.costPriceOptional')}
                    value={editorDraft.costPrice}
                    onChange={(e) => {
                      const next = normalizeLocalizedNumber(e.target.value, { allowDecimal: true });
                      setEditorDraft((prev) => (prev ? { ...prev, costPrice: next } : prev));
                    }}
                  />
                </div>
              </div>

              {editorMargin && (
                <p className={`qs-margin num${editorMargin.diff < 0 ? ' is-neg' : ''}`}>
                  {t(locale, 'catalog.marginLabel')}{' '}
                  <bdi dir="ltr">{formatCatalogMoney(editorMargin.diff, currency, locale)} · {editorMargin.pct}%</bdi>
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
                  <ImeInput
                    ref={inlineCatInputRef}
                    className="input"
                    maxLength={CATALOG_LIMITS.maxCategoryName}
                    placeholder={t(locale, 'catalog.newCategoryTitle')}
                    aria-label={t(locale, 'catalog.newCategoryTitle')}
                    value={inlineCatName}
                    onValueChange={(next) => setInlineCatName(next)}
                  />
                  <button
                    type="button"
                    className="btn forest"
                    disabled={savingCategory}
                    onClick={() => void handleCreateCategory(inlineCatInputRef.current?.value ?? inlineCatName, true)}
                  >
                    {t(locale, 'catalog.addItem')}
                  </button>
                </div>
              )}

              <div className="field">
                <ImeInput
                  ref={descInputRef}
                  className="input"
                  maxLength={CATALOG_LIMITS.maxDescription}
                  placeholder={t(locale, 'catalog.descPlaceholder')}
                  aria-label={t(locale, 'catalog.descPlaceholder')}
                  value={editorDraft.description}
                  onValueChange={(next) =>
                    setEditorDraft((prev) => (prev ? { ...prev, description: next } : prev))
                  }
                />
              </div>

              <div className="qs-group" style={{ marginBottom: 11 }}>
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
                  <div className="qs-set tm-unlim-row" data-testid="catalog-unlimited-row">
                    <span>{t(locale, 'catalog.unlimitedBadge')}</span>
                    <span className="tm-unlim-val" aria-hidden="true">∞</span>
                  </div>
                ) : (
                  <>
                    <div className="qs-set">
                      <span>{t(locale, 'catalog.inStockLabel')}</span>
                      <span className="inv-step">
                        <button
                          type="button"
                          className="inv-step-btn"
                          aria-label={`Decrease ${t(locale, 'catalog.inStockLabel')}`}
                          onClick={() =>
                            setEditorDraft((prev) => {
                              if (!prev) return prev;
                              const parsed = parseLocalizedInt(prev.stock);
                              const cur = Math.max(0, Number.isFinite(parsed) ? parsed : 0);
                              return { ...prev, stock: String(Math.max(0, cur - 1)) };
                            })
                          }
                        >
                          −
                        </button>
                        <input
                          className="inv-stock num"
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          aria-label={t(locale, 'catalog.inStockLabel')}
                          style={{
                            width: 44,
                            textAlign: 'center',
                            border: 'none',
                            background: 'transparent',
                            outline: 'none',
                          }}
                          value={editorDraft.stock}
                          onChange={(e) => {
                            const next = normalizeLocalizedNumber(e.target.value, { allowDecimal: false });
                            setEditorDraft((prev) => (prev ? { ...prev, stock: next } : prev));
                          }}
                        />
                        <button
                          type="button"
                          className="inv-step-btn"
                          aria-label={`Increase ${t(locale, 'catalog.inStockLabel')}`}
                          onClick={() =>
                            setEditorDraft((prev) => {
                              if (!prev) return prev;
                              const parsed = parseLocalizedInt(prev.stock);
                              const cur = Math.max(0, Number.isFinite(parsed) ? parsed : 0);
                              return { ...prev, stock: String(cur + 1) };
                            })
                          }
                        >
                          +
                        </button>
                      </span>
                    </div>
                    <div className="qs-set">
                      <span>{t(locale, 'catalog.lowThresholdLabel')}</span>
                      <input
                        className="qs-mini num"
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        aria-label={t(locale, 'catalog.lowThresholdLabel')}
                        value={editorDraft.lowStockThreshold}
                        onChange={(e) => {
                          const next = normalizeLocalizedNumber(e.target.value, { allowDecimal: false });
                          setEditorDraft((prev) =>
                            prev ? { ...prev, lowStockThreshold: next } : prev,
                          );
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Collapsible Variants Accordion (up to 5, smooth CSS grid expansion) */}
              <div
                className={`card bm-var-acc aui-acc${variantsOpen ? ' open' : ''}`}
                data-open={variantsOpen ? 'true' : 'false'}
                style={{ padding: 0 }}
              >
                <button
                  type="button"
                  className="aui-acc-btn"
                  aria-expanded={variantsOpen}
                  onClick={() => setVariantsOpen((prev) => !prev)}
                >
                  <span className="bm-var-head">
                    <span className="bm-var-ico">
                      <QIcon name="tune" size={16} />
                    </span>
                    <span>{t(locale, 'catalog.variantsLabel')}</span>
                    <span className="bm-var-count num">
                      <bdi dir="ltr">{editorDraft.variants.length} / {CATALOG_LIMITS.maxVariants}</bdi>
                    </span>
                  </span>
                  <span className="chev">
                    <QIcon name="chevron_down" size={16} />
                  </span>
                </button>
                <div className="aui-acc-body" aria-hidden={!variantsOpen}>
                  <div className="aui-acc-clip">
                    <div className="aui-acc-in">
                      {editorDraft.variants.map((v, idx) => (
                        <div className="ie-var-row" key={v.id}>
                          <ImeInput
                            ref={(el) => {
                              if (el) variantInputRefs.current.set(v.id, el);
                              else variantInputRefs.current.delete(v.id);
                            }}
                            className="input ie-var-name"
                            maxLength={CATALOG_LIMITS.maxVariantLabel}
                            placeholder={t(locale, 'catalog.variantNamePlaceholder')}
                            value={v.label}
                            onValueChange={(nextVal) =>
                              setEditorDraft((prev) => {
                                if (!prev) return prev;
                                const next = [...prev.variants];
                                next[idx] = { ...v, label: nextVal };
                                return { ...prev, variants: next };
                              })
                            }
                          />
                          <input
                            className="input num ie-var-price"
                            type="text"
                            inputMode="decimal"
                            dir="ltr"
                            placeholder={t(locale, 'catalog.variantPriceDefault')}
                            value={v.price}
                            onChange={(e) => {
                              const nextVal = normalizeLocalizedNumber(e.target.value, { allowDecimal: true });
                              setEditorDraft((prev) => {
                                if (!prev) return prev;
                                const next = [...prev.variants];
                                next[idx] = { ...v, price: nextVal };
                                return { ...prev, variants: next };
                              });
                            }}
                          />
                          <button
                            type="button"
                            className="ie-var-del"
                            aria-label={REMOVE_VARIANT_LABEL[locale]}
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
                                    {
                                      id: `var_${Date.now()}`,
                                      label: '',
                                      price: '',
                                    },
                                  ],
                                }
                              : prev,
                          )
                        }
                      >
                        <QIcon name="plus" size={14} /> {t(locale, 'catalog.addVariant')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {editorError && (
                <div className="form-err" style={{ display: 'block', marginTop: 8 }} role="alert">
                  {editorError}
                </div>
              )}
            </div>

            <div
              className={`qs-editor-bar${showEditorBar ? ' is-visible' : ''}${isNewItem ? ' is-new' : ''}`}
              aria-hidden={!showEditorBar}
              data-testid="editor-action-bar"
            >
              <div className="qs-editor-actions">
                {isNewItem ? (
                  <>
                    <button
                      type="button"
                      className="qs-action-secondary"
                      disabled={saving}
                      onClick={() => void handleSaveItem(true)}
                    >
                      <QIcon name="plus" size={14} />
                      {t(locale, 'catalog.saveAndAddAnother')}
                    </button>
                    <button
                      type="button"
                      className="btn forest aui-ripple qs-action-primary"
                      disabled={saving}
                      onClick={() => void handleSaveItem(false)}
                    >
                      {t(locale, 'catalog.addItem')}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="qs-action-secondary"
                      disabled={saving}
                      onClick={handleDiscardChanges}
                    >
                      {t(locale, 'common.discard')}
                    </button>
                    <button
                      type="button"
                      className="btn forest aui-ripple qs-action-primary"
                      disabled={saving}
                      onClick={() => void handleSaveItem(false)}
                    >
                      {t(locale, 'common.save')}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {confirmDeleteItem && editorDraft.id && (
            <div
              className="q-scrim q-center qs-confirm-layer open"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDeleteItem(false);
              }}
            >
              <div className="q-dialog open dlg-pop" onClick={(e) => e.stopPropagation()}>
                <span className="dlg-ico bg-peach">
                  <QIcon name="trash" size={24} />
                </span>
                <h3 className="dlg-title">{t(locale, 'catalog.deleteConfirmTitle')}</h3>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn soft aui-ripple"
                    onClick={() => setConfirmDeleteItem(false)}
                  >
                    {t(locale, 'common.cancel')}
                  </button>
                  <button
                    type="button"
                    className="btn danger aui-ripple"
                    disabled={saving}
                    onClick={() => void handleDeleteCurrentItem()}
                  >
                    {t(locale, 'catalog.deleteSelected')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {confirmDiscardOpen && (
            <div
              className="q-scrim q-center qs-confirm-layer open"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDiscardOpen(false);
              }}
            >
              <div className="q-dialog open dlg-pop" onClick={(e) => e.stopPropagation()}>
                <span className="dlg-ico bg-butter">
                  <QIcon name="edit" size={24} />
                </span>
                <h3 className="dlg-title">{t(locale, 'catalog.unsavedTitle')}</h3>
                <p className="dlg-text">{t(locale, 'catalog.unsavedBody')}</p>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn soft aui-ripple"
                    onClick={() => setConfirmDiscardOpen(false)}
                  >
                    {t(locale, 'common.cancel')}
                  </button>
                  <button
                    type="button"
                    className="btn danger aui-ripple"
                    onClick={performCloseEditor}
                  >
                    {t(locale, 'common.discard')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
