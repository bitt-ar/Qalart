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
  type ThemePalette,
} from '@qalart/shared';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MutableRefObject,
} from 'react';
import {
  parseLocalizedInt,
  parseLocalizedNumber,
} from '@/lib/input-utils';
import { useDelayedPresence } from '@/lib/motion';
import { V3ItemEditor, type V3ItemDraft } from '@/v3/screens/store/V3ItemEditor';
import { V3StoreScreen } from '@/v3/screens/store/V3StoreScreen';
import {
  loadItemLookOverrides,
  saveItemLookOverride,
  type ItemLookOverride,
} from '@/v3/screens/store/v3Root';
import { CsvImportView } from './CsvImportView';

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
  /** Optional v3 props (AppShell can pass these directly once wired). */
  specialty?: string;
  theme?: ThemePalette;
  isDark?: boolean;
  hapticsEnabled?: boolean;
  guestOrdersOn?: boolean;
  onToggleGuestOrders?: (on: boolean) => void;
  onOpenDrawer?: () => void;
  onSearchChange?: (query: string) => void;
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

const DEFAULT_LOW_THRESHOLD = 3;

function areDraftsEqual(a: V3ItemDraft | null, b: V3ItemDraft | null): boolean {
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
    a.libId !== b.libId ||
    a.colorKey !== b.colorKey ||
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

function emptyDraft(defaultCategoryId: string): V3ItemDraft {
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
    libId: null,
    colorKey: undefined,
  };
}

function draftFromItem(item: CatalogItem, override?: ItemLookOverride): V3ItemDraft {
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
    libId: override?.libId ?? null,
    colorKey: override?.colorKey,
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
  specialty = 'cafe_bakery',
  hapticsEnabled = true,
  guestOrdersOn = true,
  onToggleGuestOrders,
  onOpenDrawer,
  onSearchChange,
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
  const [loadFailed, setLoadFailed] = useState(false);
  const [activeCatId, setActiveCatId] = useState<string>('all');
  const [lowOnly, setLowOnly] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [lookOverrides, setLookOverrides] = useState<Record<string, ItemLookOverride>>(() =>
    loadItemLookOverrides(),
  );

  // Selection mode
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const selectDockPresence = useDelayedPresence(selectMode, 260);

  // Editor state
  const [editorDraft, setEditorDraft] = useState<V3ItemDraft | null>(null);
  const [editorBase, setEditorBase] = useState<V3ItemDraft | null>(null);
  const editorPresence = useDelayedPresence(editorDraft !== null, 300);
  const editorSnapshotRef = useRef<{
    draft: V3ItemDraft;
    isNewItem: boolean;
    showDirtyDot: boolean;
    editorError: string | null;
    marginPercent: number | null;
    priceTooHigh: boolean;
  } | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  // Modals / inline creation
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatError, setNewCatError] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [moveSheetOpen, setMoveSheetOpen] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [inlineCatName, setInlineCatName] = useState('');
  const [inlineCatOpen, setInlineCatOpen] = useState(false);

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
      if (keepPath) unsavedUploadsRef.current.delete(keepPath);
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
  const showDirtyDot = Boolean(editorDraft && (isNewItem ? hasNewDraftContent : isEditorDirty));

  const performCloseEditor = useCallback(() => {
    cleanupUnsavedUploads(null);
    setConfirmDeleteItem(false);
    setConfirmDiscardOpen(false);
    setInlineCatOpen(false);
    setEditorError(null);
    setEditorDraft(null);
    setEditorBase(null);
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

  const loadCatalog = useCallback(
    async (opts?: { silent?: boolean }) => {
      const isSilent = Boolean(opts?.silent || hasDataRef.current);
      if (!isSilent) {
        setLoading(true);
        setError(null);
        setLoadFailed(false);
      }
      try {
        const snap = await catalogRepository.getCatalog();
        hasDataRef.current = true;
        setCategories(snap.categories);
        setItems(snap.items);
        setError(null);
        setLoadFailed(false);
        onCatalogChange?.(snap);
      } catch {
        if (!isSilent) setLoadFailed(true);
      } finally {
        if (!isSilent) setLoading(false);
      }
    },
    [catalogRepository, onCatalogChange],
  );

  useEffect(() => {
    if (!initialCatalog || hasDataRef.current) return;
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
    if (!onCatalogChange || loading) return;
    onCatalogChange({ categories, items });
  }, [categories, items, loading, onCatalogChange]);

  useEffect(() => {
    onCsvImportOpenChange?.(showCsvImport);
    return () => onCsvImportOpenChange?.(false);
  }, [onCsvImportOpenChange, showCsvImport]);

  const isEditorOpen = editorDraft !== null;
  useEffect(() => {
    onEditorOpenChange?.(isEditorOpen);
    return () => {
      if (isEditorOpen) onEditorOpenChange?.(false);
    };
  }, [isEditorOpen, onEditorOpenChange]);

  useEffect(() => {
    if (addItemRequestSeq <= 0 || showCsvImport) return;
    const defaultCat =
      activeCatId !== 'all' && categories.some((c) => c.id === activeCatId)
        ? activeCatId
        : categories[0]?.id ?? '';
    const nextDraft = emptyDraft(defaultCat);
    setEditorError(null);
    setConfirmDeleteItem(false);
    setConfirmDiscardOpen(false);
    setInlineCatOpen(false);
    unsavedUploadsRef.current.clear();
    setEditorDraft(nextDraft);
    setEditorBase(nextDraft);
    onConsumeAddItemRequest?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addItemRequestSeq]);

  useEffect(() => {
    if (addCategoryRequestSeq <= 0 || showCsvImport) return;
    setNewCatError(null);
    setNewCatOpen(true);
    onConsumeAddCategoryRequest?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addCategoryRequestSeq]);

  useEffect(() => {
    if (importCsvRequestSeq <= 0) return;
    setShowCsvImport(true);
    onConsumeImportCsvRequest?.();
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
      if (editorDraft) {
        if (confirmDiscardOpen) setConfirmDiscardOpen(false);
        else if (confirmDeleteItem) setConfirmDeleteItem(false);
        else if (inlineCatOpen) setInlineCatOpen(false);
        else requestCloseEditor();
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
    backHandlerRef,
    bulkDeleteConfirm,
    confirmDeleteItem,
    confirmDiscardOpen,
    editorDraft,
    inlineCatOpen,
    moveSheetOpen,
    newCatOpen,
    requestCloseEditor,
    selectMode,
    showCsvImport,
  ]);

  const lowCount = useMemo(() => items.filter(isLowStock).length, [items]);
  const queryLower = searchQuery.trim().toLowerCase();
  const visibleItems = useMemo(() => {
    const catNameMap = new Map<string, string>();
    for (const c of categories) catNameMap.set(c.id, c.name);
    return items.filter((item) => {
      if (lowOnly && !isLowStock(item)) return false;
      if (!lowOnly && activeCatId !== 'all' && item.categoryId !== activeCatId) return false;
      if (!queryLower) return true;
      const catName = catNameMap.get(item.categoryId) ?? '';
      return `${item.name} ${item.description} ${catName}`.toLowerCase().includes(queryLower);
    });
  }, [activeCatId, categories, items, lowOnly, queryLower]);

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
    unsavedUploadsRef.current.clear();
    setEditorDraft(next);
    setEditorBase(next);
  };

  const openEditItem = (item: CatalogItem) => {
    const next = draftFromItem(item, lookOverrides[item.id]);
    setEditorError(null);
    setConfirmDeleteItem(false);
    setConfirmDiscardOpen(false);
    setInlineCatOpen(false);
    unsavedUploadsRef.current.clear();
    setEditorDraft(next);
    setEditorBase(next);
  };

  const handleEnterSelect = (itemId: string) => {
    setSelectMode(true);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(itemId);
      return next;
    });
  };

  const toggleSelectId = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
    if (next.size === 0) setSelectMode(false);
  };

  const toggleSelectAll = () => {
    const allSelected =
      visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id));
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
      setNewCatError(t(locale, 'catalog.errCategoryName'));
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
        setLowOnly(false);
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
    if (!item.trackStock || delta === 0) return;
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

  const handleRemovePhoto = () => {
    if (!editorDraft) return;
    const cur = editorDraft.imagePath;
    if (cur && unsavedUploadsRef.current.has(cur)) {
      unsavedUploadsRef.current.delete(cur);
      if (typeof catalogRepository.deleteImage === 'function') {
        void catalogRepository.deleteImage(cur).catch(() => undefined);
      }
    }
    setEditorDraft((prev) => (prev ? { ...prev, imagePath: null } : prev));
  };

  const handleSaveItem = async (addAnother: boolean) => {
    if (!editorDraft || saving) return;
    const name = (nameInputRef.current?.value ?? editorDraft.name).trim();
    const description = (descInputRef.current?.value ?? editorDraft.description).trim();
    if (!name) {
      setEditorError(t(locale, 'catalog.errName'));
      return;
    }
    const price = parseLocalizedNumber(editorDraft.price);
    if (editorDraft.price.trim() === '' || !Number.isFinite(price) || price < 0) {
      setEditorError(t(locale, 'catalog.errPrice'));
      return;
    }
    if (price > CATALOG_LIMITS.maxPrice) {
      setEditorError(t(locale, 'catalog.priceTooHigh'));
      return;
    }
    const costRaw = editorDraft.costPrice.trim();
    const costPrice = costRaw === '' ? null : parseLocalizedNumber(costRaw);
    if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) {
      setEditorError(t(locale, 'catalog.errCost'));
      return;
    }
    if (costPrice !== null && costPrice > CATALOG_LIMITS.maxPrice) {
      setEditorError(t(locale, 'catalog.priceTooHigh'));
      return;
    }
    if (!editorDraft.categoryId) {
      setEditorError(t(locale, 'catalog.errPickCategory'));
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
        setEditorError(t(locale, 'catalog.errVariant'));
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
      let savedItemId: string;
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
        savedItemId = updated.id;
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
        savedItemId = created.id;
        setItems((prev) => [...prev, created]);
      }

      const lookOverride: ItemLookOverride | null =
        editorDraft.libId || editorDraft.colorKey
          ? {
              ...(editorDraft.libId ? { libId: editorDraft.libId } : {}),
              ...(editorDraft.colorKey ? { colorKey: editorDraft.colorKey } : {}),
            }
          : null;
      saveItemLookOverride(savedItemId, lookOverride);
      setLookOverrides((prev) => {
        const next = { ...prev };
        if (lookOverride) next[savedItemId] = lookOverride;
        else delete next[savedItemId];
        return next;
      });

      cleanupUnsavedUploads(editorDraft.imagePath);

      if (addAnother) {
        const next = emptyDraft(editorDraft.categoryId);
        setEditorDraft(next);
        setEditorBase(next);
      } else {
        setEditorDraft(null);
        setEditorBase(null);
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
      saveItemLookOverride(editorDraft.id, null);
      setItems((prev) => prev.filter((it) => it.id !== editorDraft.id));
      setConfirmDeleteItem(false);
      setEditorDraft(null);
      setEditorBase(null);
    } catch {
      setEditorError(t(locale, 'catalog.errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  const editorMarginPct = (() => {
    if (!editorDraft) return null;
    const p = parseLocalizedNumber(editorDraft.price);
    const cRaw = editorDraft.costPrice.trim();
    const c = parseLocalizedNumber(cRaw);
    if (!editorDraft.price.trim() || !cRaw || !Number.isFinite(p) || !Number.isFinite(c) || p <= 0 || c < 0) {
      return null;
    }
    return Math.round(((p - c) / p) * 100);
  })();

  const editorPriceTooHigh = Boolean(
    editorDraft &&
      Number.isFinite(parseLocalizedNumber(editorDraft.price)) &&
      parseLocalizedNumber(editorDraft.price) > CATALOG_LIMITS.maxPrice,
  );

  if (editorDraft) {
    editorSnapshotRef.current = {
      draft: editorDraft,
      isNewItem,
      showDirtyDot,
      editorError,
      marginPercent: editorMarginPct,
      priceTooHigh: editorPriceTooHigh,
    };
  }
  const editorSnap = editorSnapshotRef.current;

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

  return (
    <>
      <V3StoreScreen
        locale={locale}
        currency={currency}
        specialty={specialty}
        categories={categories}
        items={items}
        visibleItems={visibleItems}
        loading={loading}
        loadFailed={loadFailed}
        onRetryLoad={() => void loadCatalog()}
        error={error}
        activeCatId={activeCatId}
        lowOnly={lowOnly}
        lowCount={lowCount}
        searchQuery={searchQuery}
        selectMode={selectMode}
        selectedIds={selectedIds}
        selectDockMounted={selectDockPresence.mounted}
        selectDockShown={selectDockPresence.shown}
        selectionActionsLabel={SELECTION_ACTIONS_LABEL[locale]}
        newCatOpen={newCatOpen}
        newCatName={newCatName}
        newCatError={newCatError}
        savingCategory={savingCategory}
        moveSheetOpen={moveSheetOpen}
        bulkDeleteConfirm={bulkDeleteConfirm}
        lookOverrides={lookOverrides}
        hapticsEnabled={hapticsEnabled}
        newCatInputRef={newCatInputRef}
        guestOrdersOn={guestOrdersOn}
        onToggleGuestOrders={onToggleGuestOrders}
        onOpenDrawer={onOpenDrawer}
        onCatChange={(id) => {
          setLowOnly(false);
          setActiveCatId(id);
        }}
        onToggleLowOnly={() => {
          setLowOnly((prev) => !prev);
          setActiveCatId('all');
        }}
        onShowAll={() => {
          setLowOnly(false);
          setActiveCatId('all');
        }}
        onSearchChange={onSearchChange}
        onOpenNewItem={openNewItem}
        onOpenEditItem={openEditItem}
        onQuickToggleAvail={(item) => void handleQuickToggleAvail(item)}
        onStockStep={(item, delta) => void handleStockStep(item, delta)}
        onEnterSelect={handleEnterSelect}
        onToggleSelect={toggleSelectId}
        onSelectAll={toggleSelectAll}
        onClearSelect={() => {
          setSelectMode(false);
          setSelectedIds(new Set());
        }}
        onOpenMoveSheet={() => setMoveSheetOpen(true)}
        onCloseMoveSheet={() => setMoveSheetOpen(false)}
        onBulkMove={(catId) => void handleBulkMove(catId)}
        onBulkToggleAvail={() => void handleBulkToggleAvail()}
        onOpenBulkDelete={() => setBulkDeleteConfirm(true)}
        onCloseBulkDelete={() => setBulkDeleteConfirm(false)}
        onConfirmBulkDelete={() => void handleBulkDelete()}
        onCloseNewCat={() => setNewCatOpen(false)}
        onNewCatNameChange={setNewCatName}
        onCreateCategory={() =>
          void handleCreateCategory(newCatInputRef.current?.value ?? newCatName, false)
        }
      />

      {editorPresence.mounted && editorSnap && (
        <V3ItemEditor
          locale={locale}
          currency={currency}
          specialty={specialty}
          draft={editorSnap.draft}
          categories={categories}
          isNewItem={editorSnap.isNewItem}
          showDirtyDot={editorSnap.showDirtyDot}
          closing={editorDraft === null}
          saving={saving}
          uploadingPhoto={uploadingPhoto}
          canUploadPhoto={Boolean(catalogRepository.uploadImage)}
          editorError={editorSnap.editorError}
          marginPercent={editorSnap.marginPercent}
          priceTooHigh={editorSnap.priceTooHigh}
          removeVariantLabel={REMOVE_VARIANT_LABEL[locale]}
          confirmDeleteItem={confirmDeleteItem}
          confirmDiscardOpen={confirmDiscardOpen}
          inlineCatOpen={inlineCatOpen}
          inlineCatName={inlineCatName}
          savingCategory={savingCategory}
          newCatError={newCatError}
          hapticsEnabled={hapticsEnabled}
          nameInputRef={nameInputRef}
          descInputRef={descInputRef}
          inlineCatInputRef={inlineCatInputRef}
          variantInputRefs={variantInputRefs}
          onUpdateDraft={(updater) => setEditorDraft((prev) => (prev ? updater(prev) : prev))}
          onRequestClose={requestCloseEditor}
          onSave={(addAnother) => void handleSaveItem(addAnother)}
          onDiscard={handleDiscardChanges}
          onConfirmCloseDiscard={performCloseEditor}
          onCancelDiscard={() => setConfirmDiscardOpen(false)}
          onOpenDeleteConfirm={() => setConfirmDeleteItem(true)}
          onCancelDelete={() => setConfirmDeleteItem(false)}
          onConfirmDelete={() => void handleDeleteCurrentItem()}
          onToggleInlineCat={() => setInlineCatOpen((prev) => !prev)}
          onInlineCatNameChange={setInlineCatName}
          onCreateInlineCategory={() =>
            void handleCreateCategory(inlineCatInputRef.current?.value ?? inlineCatName, true)
          }
          onPhotoUpload={(e) => void handlePhotoUpload(e)}
          onRemovePhoto={handleRemovePhoto}
        />
      )}
    </>
  );
}
