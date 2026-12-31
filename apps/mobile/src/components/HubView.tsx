'use client';

import {
  BURDEN_LIMITS,
  EXPORT_SHEET_IDS,
  t,
  type BurdenEntry,
  type BurdenKind,
  type BurdenPresetRecord,
  type BurdensListResponse,
  type CatalogItem,
  type CatalogRepository,
  type CurrencyCode,
  type ExportSheetId,
  type HubSummaryResponse,
  type LedgerRepository,
  type LocaleCode,
  type SuggestedCostUpdate,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { dispatchBackHandler } from '@/lib/motion';
import { parseLocalizedInt, parseLocalizedNumber } from '@/lib/input-utils';
import { openNativeDownloadedFile } from '@/lib/printer';
import {
  readCachedHubEntry,
  writeCachedHubEntry,
  type HubCacheEntry,
} from '@/lib/screen-cache';
import { downloadHubXlsxAsync, XLSX_MIME } from '@/lib/xlsx-export';
import {
  V3CostSheet,
  V3CustomRangeSheet,
  V3DeleteBurdenSheet,
  V3ExportSheet,
  V3GoalSheet,
  V3ReportsSubPage,
  V3ReportsView,
  standardCatLabel,
  type CatalogSortKey,
  type LedgerFilterKey,
  type PeriodKey,
  type RepPageKey,
} from '@/v3/screens/reports';

export type { HubCacheEntry };

const HUB_REVALIDATE_MIN_MS = 5_000;

export interface HubViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  storeName: string;
  specialty?: string;
  standardMode?: boolean;
  hapticsEnabled?: boolean;
  initialPeriod?: PeriodKey;
  initialSuggestedCost?: SuggestedCostUpdate | null;
  allowDemoOpenFile?: boolean;
  ledgerRepository: LedgerRepository;
  catalogRepository?: CatalogRepository;
  catalogItems?: CatalogItem[];
  hubCacheRef?: MutableRefObject<Map<string, HubCacheEntry>>;
  cacheOwnerKey?: string | null;
  addCostRequestSeq?: number;
  exportRequestSeq?: number;
  onConsumeAddCostRequest?: () => void;
  onConsumeExportRequest?: () => void;
  onCatalogMutated?: () => void;
  onOpenDrawer?: () => void;
  onOverlayOpenChange?: (open: boolean) => void;
}

type HubSheet =
  | { kind: 'cost' }
  | { kind: 'goal' }
  | { kind: 'range' }
  | { kind: 'export' }
  | {
      kind: 'export_progress';
      progress: number;
      done: boolean;
      filename: string;
      uri?: string;
      sizeBytes?: number;
      savedNative?: boolean;
      truncated: boolean;
      error: string | null;
    }
  | { kind: 'delete'; burden: BurdenEntry }
  | null;

function formatLocalIsoDate(date: Date): string {
  const ly = date.getFullYear();
  const lm = String(date.getMonth() + 1).padStart(2, '0');
  const ld = String(date.getDate()).padStart(2, '0');
  return `${ly}-${lm}-${ld}`;
}

export function computeHubRangeForPeriod(
  period: 'day' | '7d' | '30d' | 'month' | 'custom',
  customFrom: string,
  customTo: string,
): { fromMs: number; toMs: number } | null {
  const now = new Date();
  const ly = now.getFullYear();
  const lm = now.getMonth();
  const ld = now.getDate();
  const endOfToday = new Date(ly, lm, ld, 23, 59, 59, 999).getTime();

  if (period === 'day') {
    return {
      fromMs: new Date(ly, lm, ld, 0, 0, 0, 0).getTime(),
      toMs: endOfToday,
    };
  }
  if (period === '7d') {
    return { fromMs: new Date(ly, lm, ld - 6, 0, 0, 0, 0).getTime(), toMs: endOfToday };
  }
  if (period === '30d') {
    return { fromMs: new Date(ly, lm, ld - 29, 0, 0, 0, 0).getTime(), toMs: endOfToday };
  }
  if (period === 'month') {
    return {
      fromMs: new Date(ly, lm, 1, 0, 0, 0, 0).getTime(),
      toMs: new Date(ly, lm + 1, 0, 23, 59, 59, 999).getTime(),
    };
  }
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(customFrom);
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(customTo);
  if (!fromMatch || !toMatch) return null;
  const fy = Number(fromMatch[1]);
  const fm = Number(fromMatch[2]) - 1;
  const fd = Number(fromMatch[3]);
  const ty = Number(toMatch[1]);
  const tm = Number(toMatch[2]) - 1;
  const td = Number(toMatch[3]);
  const fromDate = new Date(fy, fm, fd, 0, 0, 0, 0);
  const toDate = new Date(ty, tm, td, 23, 59, 59, 999);
  if (
    fromDate.getFullYear() !== fy ||
    fromDate.getMonth() !== fm ||
    fromDate.getDate() !== fd ||
    toDate.getFullYear() !== ty ||
    toDate.getMonth() !== tm ||
    toDate.getDate() !== td
  ) {
    return null;
  }
  const fromMs = fromDate.getTime();
  const toMs = toDate.getTime();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) return null;
  if (toMs - fromMs > BURDEN_LIMITS.maxWindowMs) return null;
  return { fromMs, toMs };
}

function todayIsoDate(): string {
  return formatLocalIsoDate(new Date());
}

function monthStartIsoDate(): string {
  const now = new Date();
  return formatLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
}

const SLOW_SYNC_MS = 900;
const SHOW_GOAL_PROGRESS_KEY = 'qalart.v3.showGoalProgress';

function readShowGoalProgress(): boolean {
  try {
    return window.localStorage.getItem(SHOW_GOAL_PROGRESS_KEY) !== '0';
  } catch {
    return true;
  }
}

function writeShowGoalProgress(next: boolean): void {
  try {
    window.localStorage.setItem(SHOW_GOAL_PROGRESS_KEY, next ? '1' : '0');
  } catch {
    // Restricted storage: the choice simply lasts until the app closes.
  }
}

export function HubView({
  locale,
  currency,
  storeName,
  specialty = 'cafe_bakery',
  standardMode = false,
  hapticsEnabled = true,
  initialPeriod = 'month',
  initialSuggestedCost = null,
  allowDemoOpenFile = false,
  ledgerRepository,
  catalogRepository,
  catalogItems = [],
  hubCacheRef,
  cacheOwnerKey = null,
  addCostRequestSeq = 0,
  exportRequestSeq = 0,
  onConsumeAddCostRequest,
  onConsumeExportRequest,
  onCatalogMutated,
  onOpenDrawer,
  onOverlayOpenChange,
}: HubViewProps) {
  const [period, setPeriod] = useState<PeriodKey>(initialPeriod);
  const [customFrom, setCustomFrom] = useState(monthStartIsoDate);
  const [customTo, setCustomTo] = useState(todayIsoDate);
  const [rangeErr, setRangeErr] = useState<string | null>(null);
  const [appliedRange, setAppliedRange] = useState<{ fromMs: number; toMs: number }>(() => {
    return (
      computeHubRangeForPeriod(initialPeriod, monthStartIsoDate(), todayIsoDate()) ?? {
        fromMs: Date.now() - 30 * 86_400_000,
        toMs: Date.now(),
      }
    );
  });

  const [repPage, setRepPage] = useState<RepPageKey | null>(null);
  const [catalogSort, setCatalogSort] = useState<CatalogSortKey>('qty');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilterKey>('all');
  const [selectedHour, setSelectedHour] = useState<number>(17);

  const initialCacheEntry =
    hubCacheRef?.current.get(`${appliedRange.fromMs}:${appliedRange.toMs}`) ??
    hubCacheRef?.current.get(`period:${initialPeriod}`) ??
    readCachedHubEntry(cacheOwnerKey, initialPeriod) ??
    readCachedHubEntry(cacheOwnerKey, `${appliedRange.fromMs}:${appliedRange.toMs}`);
  const [summary, setSummary] = useState<HubSummaryResponse | null>(
    () => initialCacheEntry?.summary ?? null,
  );
  const [burdensData, setBurdensData] = useState<BurdensListResponse>(
    () =>
      initialCacheEntry?.burdensData ?? {
        burdens: [],
        customCategories: [],
        presets: [],
        pendingReminders: [],
        currentMonth: new Date().toISOString().slice(0, 7),
      },
  );
  const [loading, setLoading] = useState(!initialCacheEntry);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggestedCost, setSuggestedCost] = useState<SuggestedCostUpdate | null>(initialSuggestedCost);
  const [sheet, setSheet] = useState<HubSheet>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showGoalProgress, setShowGoalProgress] = useState(readShowGoalProgress);

  // Dual-mode Cost Sheet draft state
  const [costMode, setCostMode] = useState<BurdenKind>('operational');
  const [catKey, setCatKey] = useState<string>('rent');
  const [costTitle, setCostTitle] = useState('');
  const [costAmount, setCostAmount] = useState('');
  const [costDate, setCostDate] = useState(todayIsoDate);
  const [costNote, setCostNote] = useState('');
  const [fixedMonthly, setFixedMonthly] = useState(false);
  const [dueDay, setDueDay] = useState('1');
  const [saveAsPreset, setSaveAsPreset] = useState(false);
  const [stockItemId, setStockItemId] = useState('');
  const [stockQty, setStockQty] = useState('1');
  const [stockUnitCost, setStockUnitCost] = useState('');
  const [stockDirect, setStockDirect] = useState(false);
  const [replenishStock, setReplenishStock] = useState(true);
  const [updateCostPrice, setUpdateCostPrice] = useState(false);
  const [newCustomCatOpen, setNewCustomCatOpen] = useState(false);
  const [newCustomCatName, setNewCustomCatName] = useState('');
  const [costErr, setCostErr] = useState<string | null>(null);

  // Goal Target Sheet draft state
  const [goalInput, setGoalInput] = useState('');
  const [goalErr, setGoalErr] = useState<string | null>(null);

  // Export Sheet state
  const [pickedSheets, setPickedSheets] = useState<Record<ExportSheetId, boolean>>({
    exec: true,
    queue: true,
    sales: true,
    burdens: true,
    catalog: true,
    trend: true,
  });

  const loadSeqRef = useRef(0);
  const periodRef = useRef<PeriodKey>(period);
  periodRef.current = period;

  const loadHub = useCallback(
    async (range: { fromMs: number; toMs: number }, force = false) => {
      const cacheKey = `${range.fromMs}:${range.toMs}`;
      const persistKey = periodRef.current === 'custom' ? cacheKey : periodRef.current;
      const cached =
        hubCacheRef?.current.get(cacheKey) ??
        (periodRef.current !== 'custom'
          ? hubCacheRef?.current.get(`period:${periodRef.current}`)
          : undefined) ??
        readCachedHubEntry(cacheOwnerKey, persistKey) ??
        readCachedHubEntry(cacheOwnerKey, cacheKey) ??
        undefined;

      const reqSeq = ++loadSeqRef.current;
      if (cached) {
        setSummary(cached.summary);
        setBurdensData(cached.burdensData);
        const peaks = cached.summary.queueOps.peakHours;
        if (peaks.length === 24) {
          let best = 0;
          for (let i = 1; i < 24; i += 1) {
            if ((peaks[i] ?? 0) > (peaks[best] ?? 0)) best = i;
          }
          setSelectedHour(best);
        }
        setLoading(false);
        if (!force && Date.now() - cached.fetchedAt < HUB_REVALIDATE_MIN_MS) {
          setError(null);
          return;
        }
      } else {
        setLoading(true);
      }
      setError(null);
      // Numbers already on screen: only say "syncing" when the refresh is really slow.
      const slowTimer = window.setTimeout(() => {
        if (reqSeq === loadSeqRef.current) setSyncing(true);
      }, SLOW_SYNC_MS);
      try {
        const rawOffset = new Date().getTimezoneOffset();
        const tzOffsetMinutes = rawOffset === 0 ? 0 : -rawOffset;
        const [sumRes, brdRes] = await Promise.all([
          ledgerRepository.getHubSummary(range.fromMs, range.toMs, tzOffsetMinutes),
          ledgerRepository.listBurdens(range.fromMs, range.toMs).catch(() => ({
            burdens: [],
            customCategories: [],
            presets: [],
            pendingReminders: [],
            currentMonth: new Date().toISOString().slice(0, 7),
          })),
        ]);
        if (reqSeq !== loadSeqRef.current) return;
        const entry: HubCacheEntry = {
          summary: sumRes,
          burdensData: brdRes,
          fetchedAt: Date.now(),
        };
        hubCacheRef?.current.set(cacheKey, entry);
        if (periodRef.current !== 'custom') {
          hubCacheRef?.current.set(`period:${periodRef.current}`, entry);
        }
        writeCachedHubEntry(cacheOwnerKey, persistKey, entry);
        setSummary(sumRes);
        setBurdensData(brdRes);
        const peaks = sumRes.queueOps.peakHours;
        if (peaks.length === 24) {
          let best = 0;
          for (let i = 1; i < 24; i += 1) {
            if ((peaks[i] ?? 0) > (peaks[best] ?? 0)) best = i;
          }
          setSelectedHour(best);
        }
      } catch {
        if (reqSeq !== loadSeqRef.current) return;
        setError(t(locale, 'hub.loadError'));
      } finally {
        window.clearTimeout(slowTimer);
        if (reqSeq === loadSeqRef.current) {
          setSyncing(false);
          setLoading(false);
        }
      }
    },
    [cacheOwnerKey, hubCacheRef, ledgerRepository, locale],
  );

  useEffect(() => {
    void loadHub(appliedRange);
  }, [appliedRange, loadHub]);

  const openCostSheet = useCallback(() => {
    setCostMode('operational');
    setCatKey('rent');
    setCostTitle('');
    setCostAmount('');
    setCostDate(todayIsoDate());
    setCostNote('');
    setFixedMonthly(false);
    setDueDay('1');
    setSaveAsPreset(false);
    setStockItemId('');
    setStockQty('1');
    setStockUnitCost('');
    setStockDirect(false);
    setReplenishStock(true);
    setUpdateCostPrice(false);
    setNewCustomCatOpen(false);
    setNewCustomCatName('');
    setCostErr(null);
    setSheet({ kind: 'cost' });
  }, []);

  const openExportSheet = useCallback(() => {
    setSheet({ kind: 'export' });
  }, []);

  useEffect(() => {
    if (addCostRequestSeq > 0) {
      openCostSheet();
      onConsumeAddCostRequest?.();
    }
  }, [addCostRequestSeq, onConsumeAddCostRequest, openCostSheet]);

  useEffect(() => {
    if (exportRequestSeq > 0) {
      openExportSheet();
      onConsumeExportRequest?.();
    }
  }, [exportRequestSeq, onConsumeExportRequest, openExportSheet]);

  const overlayStackRef = useRef<string[]>([]);
  const suppressPopCountRef = useRef(0);
  const closeTopOverlayRef = useRef<() => boolean>(() => false);
  const overlayDepth = (repPage ? 1 : 0) + (sheet ? 1 : 0);

  closeTopOverlayRef.current = () => {
    if (sheet) {
      setSheet(null);
      return true;
    }
    if (repPage) {
      setRepPage(null);
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!sheet && !repPage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeTopOverlayRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheet, repPage]);

  useEffect(() => {
    const stack = overlayStackRef.current;
    while (stack.length < overlayDepth) {
      const marker = `qalart-hub-overlay-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        const baseState =
          window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : {};
        window.history.pushState({ ...baseState, __qalartOverlay: marker }, '');
      } catch {
        // History API may be restricted in some WebViews.
      }
      stack.push(marker);
    }
    while (stack.length > overlayDepth) {
      const marker = stack.pop();
      if (!marker) break;
      try {
        if (window.history.state?.__qalartOverlay === marker) {
          suppressPopCountRef.current += 1;
          window.history.back();
        }
      } catch {
        // Ignore restricted history back calls.
      }
    }
  }, [overlayDepth]);

  const hasOverlay = overlayDepth > 0;
  const isFullPageOpen =
    Boolean(repPage) ||
    sheet?.kind === 'cost' ||
    sheet?.kind === 'export' ||
    sheet?.kind === 'export_progress';

  useEffect(() => {
    onOverlayOpenChange?.(isFullPageOpen);
  }, [isFullPageOpen, onOverlayOpenChange]);

  useEffect(() => {
    return () => {
      onOverlayOpenChange?.(false);
    };
  }, [onOverlayOpenChange]);

  useEffect(() => {
    if (!hasOverlay) return;
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const prevBack = win.__QALART_HANDLE_BACK__;
    const nestedBack = () => dispatchBackHandler() || closeTopOverlayRef.current();
    const onPopState = () => {
      if (suppressPopCountRef.current > 0) {
        suppressPopCountRef.current -= 1;
        return;
      }
      if (overlayStackRef.current.length > 0) {
        overlayStackRef.current.pop();
        closeTopOverlayRef.current();
      }
    };
    win.__QALART_HANDLE_BACK__ = nestedBack;
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (win.__QALART_HANDLE_BACK__ === nestedBack) {
        if (prevBack) win.__QALART_HANDLE_BACK__ = prevBack;
        else delete win.__QALART_HANDLE_BACK__;
      }
    };
  }, [hasOverlay]);

  useEffect(() => {
    return () => {
      const stack = overlayStackRef.current;
      while (stack.length > 0) {
        const marker = stack.pop();
        if (!marker) break;
        try {
          if (window.history.state?.__qalartOverlay === marker) {
            window.history.back();
          }
        } catch {
          // Ignore restricted history back calls.
        }
      }
    };
  }, []);

  const handleSelectPeriod = (next: PeriodKey) => {
    setPeriod(next);
    setError(null);
    if (next !== 'custom') {
      const range = computeHubRangeForPeriod(next, customFrom, customTo);
      if (range) setAppliedRange(range);
    }
  };

  const handleOpenCustomRange = () => {
    setRangeErr(null);
    setSheet({ kind: 'range' });
  };

  const handleApplyCustomRange = () => {
    const range = computeHubRangeForPeriod('custom', customFrom, customTo);
    if (!range) {
      setRangeErr(
        t(locale, customFrom && customTo && customFrom > customTo ? 'hub.rangeOrderError' : 'hub.maxWindowError'),
      );
      return;
    }
    setRangeErr(null);
    setError(null);
    setPeriod('custom');
    setAppliedRange(range);
    setSheet(null);
  };

  const customCatLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cc of burdensData.customCategories) {
      map.set(`custom:${cc.id}`, cc.name);
    }
    return map;
  }, [burdensData.customCategories]);

  const resolveCategoryLabel = useCallback(
    (key: string) => customCatLabelMap.get(key) ?? standardCatLabel(locale, key),
    [customCatLabelMap, locale],
  );

  const selectedCatalogItem = useMemo(
    () => catalogItems.find((it) => it.id === stockItemId) ?? null,
    [catalogItems, stockItemId],
  );

  const applyPreset = (preset: BurdenPresetRecord) => {
    setCostMode(preset.kind);
    setCatKey(preset.categoryKey);
    setCostTitle(preset.title);
    setCostNote(preset.note);
    setCostErr(null);
    if (preset.kind === 'stock_purchase') {
      setStockDirect(false);
      setStockItemId(preset.catalogItemId ?? '');
      setStockQty(String(preset.quantity ?? 1));
      setStockUnitCost(
        preset.unitPriceMinor !== null ? (preset.unitPriceMinor / 100).toFixed(2) : '',
      );
      setReplenishStock(Boolean(preset.catalogItemId));
      setUpdateCostPrice(false);
    } else {
      setCostAmount((preset.amountMinor / 100).toFixed(2));
      setFixedMonthly(preset.isFixedMonthly);
      setDueDay(String(preset.dueDay ?? 1));
    }
  };

  const handleAddCustomCategory = async () => {
    const trimmed = newCustomCatName.trim();
    if (!trimmed) {
      setCostErr(t(locale, 'burden.errCatName'));
      return;
    }
    if (burdensData.customCategories.length >= BURDEN_LIMITS.maxCustomCategories) {
      setCostErr(t(locale, 'burden.customCatLimit'));
      return;
    }
    setBusy(true);
    setCostErr(null);
    try {
      const created = await ledgerRepository.createCustomBurdenCategory(trimmed);
      setBurdensData((prev) => ({
        ...prev,
        customCategories: [...prev.customCategories, created],
      }));
      setCatKey(`custom:${created.id}`);
      setNewCustomCatName('');
      setNewCustomCatOpen(false);
    } catch {
      setCostErr(t(locale, 'burden.customCatLimit'));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCustomCategory = async (categoryId: string) => {
    setBusy(true);
    try {
      await ledgerRepository.deleteCustomBurdenCategory(categoryId);
      setBurdensData((prev) => ({
        ...prev,
        customCategories: prev.customCategories.filter((c) => c.id !== categoryId),
      }));
      if (catKey === `custom:${categoryId}`) setCatKey('other');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCost = async () => {
    setCostErr(null);
    const incurredAtMs = Date.parse(`${costDate}T12:00:00.000Z`);
    const safeIncurredAtMs = Number.isFinite(incurredAtMs) ? incurredAtMs : Date.now();
    const parsedDueDay = Math.max(1, Math.min(28, parseLocalizedInt(dueDay) || 1));

    if (costMode === 'operational') {
      const parsedAmount = parseLocalizedNumber(costAmount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setCostErr(t(locale, 'burden.errAmount'));
        return;
      }
      const amountMinor = Math.round(parsedAmount * 100);
      if (amountMinor <= 0) {
        setCostErr(t(locale, 'burden.errAmount'));
        return;
      }
      setBusy(true);
      try {
        await ledgerRepository.createBurden({
          kind: 'operational',
          categoryKey: catKey,
          title: costTitle.trim() || resolveCategoryLabel(catKey),
          amountMinor,
          isFixedMonthly: fixedMonthly,
          dueDay: fixedMonthly ? parsedDueDay : null,
          incurredAtMs: safeIncurredAtMs,
          note: costNote.trim(),
          saveAsPreset,
        });
        setSheet(null);
        setNotice(t(locale, 'hub.saved'));
        await loadHub(appliedRange, true);
      } catch {
        setCostErr(t(locale, 'hub.loadError'));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (stockDirect) {
      const total = parseLocalizedNumber(costAmount);
      const totalMinor = Number.isFinite(total) ? Math.round(total * 100) : 0;
      if (totalMinor <= 0) {
        setCostErr(t(locale, 'burden.errAmount'));
        return;
      }
      setBusy(true);
      try {
        // The server always stores quantity × unit cost. A typed total is one lot at that price,
        // kept off the linked item so its stock and unit cost are never changed by a lot price.
        await ledgerRepository.createBurden({
          kind: 'stock_purchase',
          title:
            costTitle.trim() ||
            (selectedCatalogItem
              ? `${t(locale, 'hub.stockPurchases')} · ${selectedCatalogItem.name}`
              : t(locale, 'hub.stockPurchases')),
          quantity: 1,
          unitPriceMinor: totalMinor,
          catalogItemId: null,
          incurredAtMs: safeIncurredAtMs,
          note: costNote.trim(),
          saveAsPreset,
        });
        setSheet(null);
        setNotice(t(locale, 'hub.saved'));
        await loadHub(appliedRange, true);
      } catch {
        setCostErr(t(locale, 'hub.loadError'));
      } finally {
        setBusy(false);
      }
      return;
    }

    const qty = parseLocalizedInt(stockQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setCostErr(t(locale, 'burden.errQty'));
      return;
    }
    const unitMajor = parseLocalizedNumber(stockUnitCost);
    if (!Number.isFinite(unitMajor) || unitMajor <= 0) {
      setCostErr(t(locale, 'burden.errUnitCost'));
      return;
    }
    const unitPriceMinor = Math.round(unitMajor * 100);
    if (unitPriceMinor <= 0) {
      setCostErr(t(locale, 'burden.errUnitCost'));
      return;
    }

    setBusy(true);
    try {
      const result = await ledgerRepository.createBurden({
        kind: 'stock_purchase',
        title:
          costTitle.trim() ||
          (selectedCatalogItem
            ? `${t(locale, 'hub.stockPurchases')} · ${selectedCatalogItem.name}`
            : t(locale, 'hub.stockPurchases')),
        quantity: qty,
        unitPriceMinor,
        catalogItemId: stockItemId || null,
        replenishStock: Boolean(selectedCatalogItem?.trackStock && replenishStock),
        updateCostPrice: Boolean(selectedCatalogItem && updateCostPrice),
        incurredAtMs: safeIncurredAtMs,
        note: costNote.trim(),
        saveAsPreset,
      });
      setSheet(null);
      if (result.replenishedStock) {
        setNotice(`${t(locale, 'hub.stockReplenished')} (${result.replenishedStock.newStock})`);
        onCatalogMutated?.();
      } else if (result.updatedCostPrice) {
        setNotice(t(locale, 'hub.costUpdated'));
        onCatalogMutated?.();
      } else {
        setNotice(t(locale, 'hub.saved'));
      }
      if (result.suggestedCostUpdate) {
        setSuggestedCost(result.suggestedCostUpdate);
      }
      await loadHub(appliedRange, true);
    } catch {
      setCostErr(t(locale, 'hub.loadError'));
    } finally {
      setBusy(false);
    }
  };

  const handleApplySuggestedCost = async () => {
    if (!suggestedCost || !catalogRepository) {
      setSuggestedCost(null);
      return;
    }
    setBusy(true);
    try {
      await catalogRepository.updateItem(suggestedCost.catalogItemId, {
        costPrice: suggestedCost.suggestedCostPriceMinor / 100,
      });
      setNotice(t(locale, 'hub.costUpdated'));
      setSuggestedCost(null);
      onCatalogMutated?.();
      await loadHub(appliedRange, true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReminder = async (presetId: string) => {
    setBusy(true);
    setError(null);
    try {
      await ledgerRepository.confirmBurdenPreset(presetId);
      setNotice(t(locale, 'hub.monthlyLogged'));
      await loadHub(appliedRange, true);
    } catch {
      setError(t(locale, 'hub.loadError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDismissReminder = async (presetId: string) => {
    setBusy(true);
    try {
      await ledgerRepository.dismissBurdenPreset(presetId);
      setBurdensData((prev) => ({
        ...prev,
        pendingReminders: prev.pendingReminders.filter((p) => p.id !== presetId),
      }));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBurden = async (burdenId: string) => {
    setBusy(true);
    try {
      await ledgerRepository.deleteBurden(burdenId);
      setSheet(null);
      setNotice(t(locale, 'hub.deleted'));
      await loadHub(appliedRange, true);
    } finally {
      setBusy(false);
    }
  };

  const handleShowGoalProgress = (next: boolean) => {
    setShowGoalProgress(next);
    writeShowGoalProgress(next);
  };

  const openGoalSheet = () => {
    const currentGoal = summary?.finance.monthlyGoalMinor ?? null;
    setGoalInput(currentGoal !== null ? String(currentGoal / 100) : '');
    setGoalErr(null);
    setSheet({ kind: 'goal' });
  };

  const handleSaveGoal = async (clear: boolean) => {
    setGoalErr(null);
    let monthlyGoalMinor: number | null = null;
    if (!clear) {
      const parsed = parseLocalizedNumber(goalInput);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setGoalErr(t(locale, 'goal.errPositive'));
        return;
      }
      monthlyGoalMinor = Math.round(parsed * 100);
    }
    setBusy(true);
    try {
      await ledgerRepository.updateMonthlyGoal(monthlyGoalMinor);
      setSheet(null);
      setNotice(t(locale, 'goal.updated'));
      await loadHub(appliedRange, true);
    } catch {
      setGoalErr(t(locale, 'hub.loadError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadXlsx = async () => {
    const sheets = EXPORT_SHEET_IDS.filter((id) => pickedSheets[id]);
    if (sheets.length === 0) {
      setError(t(locale, 'export.pickOne'));
      return;
    }
    setBusy(true);
    setError(null);
    setSheet({
      kind: 'export_progress',
      progress: 12,
      done: false,
      filename: '',
      truncated: false,
      error: null,
    });
    let prog = 12;
    let cancelled = false;
    let timerId: number | null = null;
    const bumpProgress = () => {
      if (cancelled) return;
      prog = Math.min(88, prog + 12);
      setSheet((prev) =>
        prev?.kind === 'export_progress' && !prev.done ? { ...prev, progress: prog } : prev,
      );
      if (prog < 88) {
        timerId = window.setTimeout(bumpProgress, 110);
      }
    };
    timerId = window.setTimeout(bumpProgress, 110);
    try {
      const rawOffset = new Date().getTimezoneOffset();
      const tzOffsetMinutes = rawOffset === 0 ? 0 : -rawOffset;
      const dataset = await ledgerRepository.getHubExport(
        appliedRange.fromMs,
        appliedRange.toMs,
        tzOffsetMinutes,
      );
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      setSheet({
        kind: 'export_progress',
        progress: 92,
        done: false,
        filename: '',
        truncated: dataset.truncated,
        error: null,
      });
      const { filename, uri, sizeBytes, savedNative } = await downloadHubXlsxAsync(
        dataset,
        locale,
        sheets,
      );
      setSheet({
        kind: 'export_progress',
        progress: 100,
        done: true,
        filename,
        uri,
        sizeBytes,
        savedNative,
        truncated: dataset.truncated,
        error: null,
      });
      setNotice(null);
    } catch {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      setSheet({
        kind: 'export_progress',
        progress: 0,
        done: false,
        filename: '',
        truncated: false,
        error: t(locale, 'export.error'),
      });
      setError(t(locale, 'export.error'));
    } finally {
      setBusy(false);
    }
  };

  const liveTotalMinor = useMemo(() => {
    if (costMode === 'operational' || stockDirect) {
      const a = parseLocalizedNumber(costAmount);
      return Number.isFinite(a) && a > 0 ? Math.round(a * 100) : 0;
    }
    const q = parseLocalizedInt(stockQty);
    const u = parseLocalizedNumber(stockUnitCost);
    if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(u) || u <= 0) return 0;
    return Math.round(q * Math.round(u * 100));
  }, [costAmount, costMode, stockDirect, stockQty, stockUnitCost]);

  const handleOpenPage = (page: RepPageKey, filter?: LedgerFilterKey) => {
    if (filter) setLedgerFilter(filter);
    setRepPage(page);
  };

  return (
    <>
      <V3ReportsView
        locale={locale}
        currency={currency}
        storeName={storeName}
        specialty={specialty}
        standardMode={standardMode}
        period={period}
        loading={loading}
        syncing={syncing}
        error={error}
        notice={notice}
        busy={busy}
        summary={summary}
        recentBurdens={burdensData.burdens}
        pendingReminders={burdensData.pendingReminders}
        suggestedCost={suggestedCost}
        catalogItems={catalogItems}
        resolveCategoryLabel={resolveCategoryLabel}
        onOpenDrawer={onOpenDrawer}
        onSelectPeriod={handleSelectPeriod}
        onOpenCustomRange={handleOpenCustomRange}
        onRetry={() => void loadHub(appliedRange, true)}
        onOpenExport={openExportSheet}
        showGoalProgress={showGoalProgress}
        onOpenGoal={openGoalSheet}
        onOpenPage={handleOpenPage}
        onConfirmReminder={(id) => void handleConfirmReminder(id)}
        onDismissReminder={(id) => void handleDismissReminder(id)}
        onApplySuggestedCost={() => void handleApplySuggestedCost()}
        onDismissSuggestedCost={() => setSuggestedCost(null)}
        onDeleteBurden={(burden) => setSheet({ kind: 'delete', burden })}
      />

      {repPage && (
        <V3ReportsSubPage
          page={repPage}
          locale={locale}
          currency={currency}
          specialty={specialty}
          period={period}
          summary={summary}
          burdens={burdensData.burdens}
          catalogItems={catalogItems}
          ledgerFilter={ledgerFilter}
          catalogSort={catalogSort}
          selectedHour={selectedHour}
          hapticsEnabled={hapticsEnabled}
          resolveCategoryLabel={resolveCategoryLabel}
          onBack={() => setRepPage(null)}
          onSelectPeriod={handleSelectPeriod}
          onOpenCustomRange={handleOpenCustomRange}
          onChangeLedgerFilter={setLedgerFilter}
          onChangeCatalogSort={setCatalogSort}
          onSelectHour={setSelectedHour}
          onOpenPage={handleOpenPage}
          onOpenLogCost={openCostSheet}
          onDeleteBurden={(burden) => setSheet({ kind: 'delete', burden })}
        />
      )}

      {sheet?.kind === 'range' && (
        <V3CustomRangeSheet
          locale={locale}
          customFrom={customFrom}
          customTo={customTo}
          error={rangeErr}
          onChangeFrom={(v) => {
            setCustomFrom(v);
            if (rangeErr) setRangeErr(null);
          }}
          onChangeTo={(v) => {
            setCustomTo(v);
            if (rangeErr) setRangeErr(null);
          }}
          onApply={handleApplyCustomRange}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.kind === 'cost' && (
        <V3CostSheet
          locale={locale}
          currency={currency}
          specialty={specialty}
          busy={busy}
          costMode={costMode}
          catKey={catKey}
          costTitle={costTitle}
          costAmount={costAmount}
          costDate={costDate}
          costNote={costNote}
          fixedMonthly={fixedMonthly}
          dueDay={dueDay}
          saveAsPreset={saveAsPreset}
          stockItemId={stockItemId}
          stockQty={stockQty}
          stockUnitCost={stockUnitCost}
          stockDirect={stockDirect}
          replenishStock={replenishStock}
          updateCostPrice={updateCostPrice}
          newCustomCatOpen={newCustomCatOpen}
          newCustomCatName={newCustomCatName}
          costErr={costErr}
          liveTotalMinor={liveTotalMinor}
          presets={burdensData.presets}
          customCategories={burdensData.customCategories}
          catalogItems={catalogItems}
          onClose={() => setSheet(null)}
          onChangeMode={(m) => {
            setCostMode(m);
            setCostErr(null);
          }}
          onSelectCat={setCatKey}
          onChangeTitle={setCostTitle}
          onChangeAmount={setCostAmount}
          onChangeDate={setCostDate}
          onChangeNote={setCostNote}
          onChangeFixedMonthly={setFixedMonthly}
          onChangeDueDay={setDueDay}
          onChangeSaveAsPreset={setSaveAsPreset}
          onSelectStockItem={(nextId) => {
            setStockItemId(nextId);
            const matched = catalogItems.find((it) => it.id === nextId);
            if (matched) {
              setReplenishStock(matched.trackStock);
              // Values filled in from the item chosen before follow the new choice; typed ones stay.
              const before = selectedCatalogItem;
              const autoCost = before?.costPrice != null ? before.costPrice.toFixed(2) : '';
              const autoTitle = before ? `${t(locale, 'hub.stockPurchases')} · ${before.name}` : '';
              if (!stockUnitCost || stockUnitCost === autoCost) {
                setStockUnitCost(matched.costPrice !== null ? matched.costPrice.toFixed(2) : '');
              }
              if (!costTitle || costTitle === autoTitle) {
                setCostTitle(`${t(locale, 'hub.stockPurchases')} · ${matched.name}`);
              }
            } else {
              setReplenishStock(false);
              setUpdateCostPrice(false);
            }
          }}
          onChangeStockQty={setStockQty}
          onChangeStockUnitCost={setStockUnitCost}
          onChangeStockDirect={(next) => {
            setStockDirect(next);
            setCostErr(null);
          }}
          onChangeReplenishStock={setReplenishStock}
          onChangeUpdateCostPrice={setUpdateCostPrice}
          onToggleNewCustomCat={() => setNewCustomCatOpen((v) => !v)}
          onChangeNewCustomCatName={setNewCustomCatName}
          onAddCustomCat={() => void handleAddCustomCategory()}
          onRemoveCustomCat={(id) => void handleRemoveCustomCategory(id)}
          onApplyPreset={applyPreset}
          onSave={() => void handleSaveCost()}
        />
      )}

      {sheet?.kind === 'goal' && (
        <V3GoalSheet
          locale={locale}
          currency={currency}
          goalInput={goalInput}
          goalErr={goalErr}
          busy={busy}
          showProgress={showGoalProgress}
          onChangeGoal={setGoalInput}
          onChangeShowProgress={handleShowGoalProgress}
          onSave={() => void handleSaveGoal(false)}
          onClear={() => void handleSaveGoal(true)}
          onClose={() => setSheet(null)}
        />
      )}

      {(sheet?.kind === 'export' || sheet?.kind === 'export_progress') && (
        <V3ExportSheet
          locale={locale}
          period={period}
          pickedSheets={pickedSheets}
          busy={busy}
          progressState={sheet.kind === 'export_progress' ? sheet : null}
          onSelectPeriod={handleSelectPeriod}
          onOpenCustomRange={handleOpenCustomRange}
          onToggleSheet={(id, next) =>
            setPickedSheets((prev) => ({ ...prev, [id]: next }))
          }
          onDownload={() => void handleDownloadXlsx()}
          onOpenFile={() => {
            if (sheet.kind === 'export_progress') {
              void openNativeDownloadedFile({ uri: sheet.uri, mimeType: XLSX_MIME });
            }
          }}
          onBackToPicker={() => setSheet({ kind: 'export' })}
          onClose={() => setSheet(null)}
          allowDemoOpenFile={allowDemoOpenFile}
        />
      )}

      {sheet?.kind === 'delete' && (
        <V3DeleteBurdenSheet
          locale={locale}
          currency={currency}
          burden={sheet.burden}
          busy={busy}
          resolveCategoryLabel={resolveCategoryLabel}
          onConfirm={() => void handleDeleteBurden(sheet.burden.id)}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
