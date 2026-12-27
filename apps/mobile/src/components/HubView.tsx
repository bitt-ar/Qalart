'use client';

import {
  BURDEN_LIMITS,
  EXPORT_SHEET_IDS,
  STANDARD_BURDEN_CATEGORIES,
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
  type StandardBurdenCategoryKey,
  type SuggestedCostUpdate,
} from '@qalart/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { downloadHubXlsx } from '@/lib/xlsx-export';
import { QFoodArt, QIcon, QScene, type QalartIconName } from './QalartArt';

export interface HubViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  storeName: string;
  ledgerRepository: LedgerRepository;
  catalogRepository?: CatalogRepository;
  catalogItems?: CatalogItem[];
  addCostRequestSeq?: number;
  exportRequestSeq?: number;
  onConsumeAddCostRequest?: () => void;
  onConsumeExportRequest?: () => void;
  onCatalogMutated?: () => void;
}

type PeriodKey = 'day' | '7d' | '30d' | 'month' | 'custom';
type HubTabKey = 'finance' | 'queue';
type CatalogSortKey = 'qty' | 'revenue' | 'margin';
type LedgerFilterKey = 'all' | 'sales' | 'burdens' | 'stock';
type HubSheet =
  | { kind: 'cost' }
  | { kind: 'goal' }
  | { kind: 'export' }
  | { kind: 'delete'; burden: BurdenEntry }
  | null;

const STANDARD_CAT_ICONS: Record<StandardBurdenCategoryKey, QalartIconName> = {
  rent: 'home',
  utilities: 'sparkles',
  staff: 'users',
  supplies: 'bag',
  equipment: 'tune',
  marketing: 'share',
  transport: 'clock',
  other: 'more',
};

const BREAKDOWN_TONES = ['#236B43', '#E5A23C', '#D9744A', '#3E7FA8', '#8B6BB5', '#B57B4C'];

const EXPORT_META: ReadonlyArray<{
  id: ExportSheetId;
  icon: QalartIconName;
  tone: string;
  titleKey:
    | 'export.sheetExec'
    | 'export.sheetQueue'
    | 'export.sheetSales'
    | 'export.sheetBurdens'
    | 'export.sheetCatalog'
    | 'export.sheetTrend';
}> = [
  { id: 'exec', icon: 'sparkles', tone: 'bg-mint', titleKey: 'export.sheetExec' },
  { id: 'queue', icon: 'clock', tone: 'bg-sky', titleKey: 'export.sheetQueue' },
  { id: 'sales', icon: 'bag', tone: 'bg-butter', titleKey: 'export.sheetSales' },
  { id: 'burdens', icon: 'receipt', tone: 'bg-peach', titleKey: 'export.sheetBurdens' },
  { id: 'catalog', icon: 'store', tone: 'bg-lav', titleKey: 'export.sheetCatalog' },
  { id: 'trend', icon: 'chart', tone: 'bg-mint', titleKey: 'export.sheetTrend' },
];

function computeRangeForPeriod(
  period: PeriodKey,
  customFrom: string,
  customTo: string,
): { fromMs: number; toMs: number } | null {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const endOfToday = Date.UTC(y, m, d, 23, 59, 59, 999);

  if (period === 'day') {
    return { fromMs: Date.UTC(y, m, d, 0, 0, 0, 0), toMs: endOfToday };
  }
  if (period === '7d') {
    return { fromMs: Date.UTC(y, m, d - 6, 0, 0, 0, 0), toMs: endOfToday };
  }
  if (period === '30d') {
    return { fromMs: Date.UTC(y, m, d - 29, 0, 0, 0, 0), toMs: endOfToday };
  }
  if (period === 'month') {
    return {
      fromMs: Date.UTC(y, m, 1, 0, 0, 0, 0),
      toMs: Date.UTC(y, m + 1, 0, 23, 59, 59, 999),
    };
  }
  const fromParsed = Date.parse(`${customFrom}T00:00:00.000Z`);
  const toParsed = Date.parse(`${customTo}T23:59:59.999Z`);
  if (!Number.isFinite(fromParsed) || !Number.isFinite(toParsed) || fromParsed > toParsed) {
    return null;
  }
  if (toParsed - fromParsed > BURDEN_LIMITS.maxWindowMs) {
    return null;
  }
  return { fromMs: fromParsed, toMs: toParsed };
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function monthStartIsoDate(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

function formatMoney(minor: number, currency: CurrencyCode, locale: LocaleCode): string {
  const amount = minor / 100;
  try {
    return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatDurationMinutes(seconds: number): string {
  return `${(Math.max(0, seconds) / 60).toFixed(1)}m`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function hourShort(h: number): string {
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

function hourRange(h: number): string {
  const a = String(h).padStart(2, '0');
  const b = String((h + 1) % 24).padStart(2, '0');
  return `${a}:00 – ${b}:00`;
}

function standardCatLabel(locale: LocaleCode, key: string): string {
  switch (key) {
    case 'rent':
      return t(locale, 'burden.cat.rent');
    case 'utilities':
      return t(locale, 'burden.cat.utilities');
    case 'staff':
      return t(locale, 'burden.cat.staff');
    case 'supplies':
      return t(locale, 'burden.cat.supplies');
    case 'equipment':
      return t(locale, 'burden.cat.equipment');
    case 'marketing':
      return t(locale, 'burden.cat.marketing');
    case 'transport':
      return t(locale, 'burden.cat.transport');
    case 'other':
      return t(locale, 'burden.cat.other');
    default:
      return key;
  }
}

export function HubView({
  locale,
  currency,
  storeName,
  ledgerRepository,
  catalogRepository,
  catalogItems = [],
  addCostRequestSeq = 0,
  exportRequestSeq = 0,
  onConsumeAddCostRequest,
  onConsumeExportRequest,
  onCatalogMutated,
}: HubViewProps) {
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [customFrom, setCustomFrom] = useState(monthStartIsoDate);
  const [customTo, setCustomTo] = useState(todayIsoDate);
  const [appliedRange, setAppliedRange] = useState<{ fromMs: number; toMs: number }>(() => {
    return (
      computeRangeForPeriod('month', monthStartIsoDate(), todayIsoDate()) ?? {
        fromMs: Date.now() - 30 * 86_400_000,
        toMs: Date.now(),
      }
    );
  });

  const [hubTab, setHubTab] = useState<HubTabKey>('finance');
  const [catalogSort, setCatalogSort] = useState<CatalogSortKey>('qty');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilterKey>('all');
  const [selectedHour, setSelectedHour] = useState<number>(12);

  const [summary, setSummary] = useState<HubSummaryResponse | null>(null);
  const [burdensData, setBurdensData] = useState<BurdensListResponse>({
    burdens: [],
    customCategories: [],
    presets: [],
    pendingReminders: [],
    currentMonth: new Date().toISOString().slice(0, 7),
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggestedCost, setSuggestedCost] = useState<SuggestedCostUpdate | null>(null);
  const [sheet, setSheet] = useState<HubSheet>(null);
  const [busy, setBusy] = useState(false);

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

  const loadHub = useCallback(
    async (range: { fromMs: number; toMs: number }) => {
      const reqSeq = ++loadSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const rawOffset = new Date().getTimezoneOffset();
        const tzOffsetMinutes = rawOffset === 0 ? 0 : -rawOffset;
        const [sumRes, brdRes] = await Promise.all([
          ledgerRepository.getHubSummary(range.fromMs, range.toMs, tzOffsetMinutes),
          ledgerRepository.listBurdens(range.fromMs, range.toMs),
        ]);
        if (reqSeq !== loadSeqRef.current) return;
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
        if (reqSeq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [ledgerRepository, locale],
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

  const handleSelectPeriod = (next: PeriodKey) => {
    setPeriod(next);
    setError(null);
    if (next !== 'custom') {
      const range = computeRangeForPeriod(next, customFrom, customTo);
      if (range) setAppliedRange(range);
    }
  };

  const handleApplyCustomRange = () => {
    const range = computeRangeForPeriod('custom', customFrom, customTo);
    if (!range) {
      setError(t(locale, 'hub.maxWindowError'));
      return;
    }
    setError(null);
    setAppliedRange(range);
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
    const parsedDueDay = Math.max(1, Math.min(28, Number.parseInt(dueDay, 10) || 1));

    if (costMode === 'operational') {
      const parsedAmount = Number(costAmount);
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
        await loadHub(appliedRange);
      } catch {
        setCostErr(t(locale, 'hub.loadError'));
      } finally {
        setBusy(false);
      }
      return;
    }

    const qty = Number(stockQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setCostErr(t(locale, 'burden.errQty'));
      return;
    }
    const unitMajor = Number(stockUnitCost);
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
          (selectedCatalogItem ? `Restock · ${selectedCatalogItem.name}` : t(locale, 'hub.stockPurchases')),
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
      await loadHub(appliedRange);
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
      await loadHub(appliedRange);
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
      await loadHub(appliedRange);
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
      await loadHub(appliedRange);
    } finally {
      setBusy(false);
    }
  };

  const openGoalSheet = () => {
    const currentGoal = summary?.finance.monthlyGoalMinor ?? null;
    setGoalInput(currentGoal !== null ? (currentGoal / 100).toFixed(2) : '');
    setGoalErr(null);
    setSheet({ kind: 'goal' });
  };

  const handleSaveGoal = async (clear: boolean) => {
    setGoalErr(null);
    let monthlyGoalMinor: number | null = null;
    if (!clear) {
      const parsed = Number(goalInput);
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
      await loadHub(appliedRange);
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
    try {
      const rawOffset = new Date().getTimezoneOffset();
      const tzOffsetMinutes = rawOffset === 0 ? 0 : -rawOffset;
      const dataset = await ledgerRepository.getHubExport(
        appliedRange.fromMs,
        appliedRange.toMs,
        tzOffsetMinutes,
      );
      const filename = downloadHubXlsx(dataset, locale, sheets);
      setSheet(null);
      const baseMsg = `${t(locale, 'export.downloaded')}: ${filename}`;
      setNotice(
        dataset.truncated ? `${baseMsg} · ${t(locale, 'export.truncated')}` : baseMsg,
      );
    } catch {
      setError(t(locale, 'export.error'));
    } finally {
      setBusy(false);
    }
  };

  const fin = summary?.finance;
  const ops = summary?.queueOps;

  const sortedTopItems = useMemo(() => {
    const list = [...(fin?.topCatalogItems ?? [])];
    list.sort((a, b) => {
      if (catalogSort === 'revenue') return b.revenueMinor - a.revenueMinor || b.unitsSold - a.unitsSold;
      if (catalogSort === 'margin') {
        const am = a.hasCostPrice && a.grossMarginMinor !== null ? a.grossMarginMinor : -1e12;
        const bm = b.hasCostPrice && b.grossMarginMinor !== null ? b.grossMarginMinor : -1e12;
        return bm - am || b.revenueMinor - a.revenueMinor;
      }
      return b.unitsSold - a.unitsSold || b.revenueMinor - a.revenueMinor;
    });
    return list;
  }, [catalogSort, fin?.topCatalogItems]);

  const filteredBurdens = useMemo(() => {
    if (ledgerFilter === 'burdens') {
      return burdensData.burdens.filter((b) => b.kind === 'operational');
    }
    if (ledgerFilter === 'stock') {
      return burdensData.burdens.filter((b) => b.kind === 'stock_purchase');
    }
    if (ledgerFilter === 'sales') return [];
    return burdensData.burdens;
  }, [burdensData.burdens, ledgerFilter]);

  const liveTotalMinor = useMemo(() => {
    if (costMode === 'operational') {
      const a = Number(costAmount);
      return Number.isFinite(a) && a > 0 ? Math.round(a * 100) : 0;
    }
    const q = Number(stockQty);
    const u = Number(stockUnitCost);
    if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(u) || u <= 0) return 0;
    return Math.round(q * Math.round(u * 100));
  }, [costAmount, costMode, stockQty, stockUnitCost]);

  const netProfit = fin?.netCashProfitMinor ?? 0;
  const goalMinor = fin?.monthlyGoalMinor ?? null;
  const goalPct = goalMinor && goalMinor > 0 ? Math.max(0, Math.round((netProfit / goalMinor) * 100)) : 0;
  const ringCircumference = 2 * Math.PI * 32;
  const ringDash = ((Math.min(100, goalPct) / 100) * ringCircumference).toFixed(1);

  const completedTotal = fin?.completedTicketCount ?? 0;
  const orderedPct =
    completedTotal > 0 ? Math.round(((fin?.orderedTicketCount ?? 0) / completedTotal) * 100) : 0;
  const emptyPct = completedTotal > 0 ? 100 - orderedPct : 0;

  const opsTotal = (ops?.servedCount ?? 0) + (ops?.noShowCount ?? 0) + (ops?.cancelledCount ?? 0);
  const servedRate = opsTotal > 0 ? Math.round(((ops?.servedCount ?? 0) / opsTotal) * 100) : 0;
  const servedDash = ((Math.min(100, servedRate) / 100) * ringCircumference).toFixed(1);

  const peakHours = ops?.peakHours?.length === 24 ? ops.peakHours : new Array<number>(24).fill(0);
  const peakMax = Math.max(1, ...peakHours);

  const trendPoints = fin?.dailyTrend ?? [];
  const trendMax = Math.max(
    1,
    ...trendPoints.map((d) => Math.max(d.salesMinor, d.burdensMinor + d.stockPurchasesMinor)),
  );

  return (
    <div className="screen bm-hub" id="screen-account">
      {/* Period selector */}
      <div className="aui-tabs hs-tabs" id="walletTabs">
        {(
          [
            ['day', 'hub.periodDay'],
            ['7d', 'hub.period7d'],
            ['30d', 'hub.period30d'],
            ['month', 'hub.periodMonth'],
            ['custom', 'hub.periodCustom'],
          ] as const
        ).map(([key, labelKey]) => (
          <button
            key={key}
            type="button"
            className={`aui-tab${period === key ? ' active' : ''}`}
            aria-pressed={period === key}
            onClick={() => handleSelectPeriod(key)}
          >
            {t(locale, labelKey)}
          </button>
        ))}
      </div>

      {period === 'custom' && (
        <div className="card bm-card" style={{ marginBottom: 12 }}>
          <div className="form-2">
            <div className="field">
              <label className="label" htmlFor="hubCustomFrom">
                {t(locale, 'hub.fromDate')}
              </label>
              <input
                id="hubCustomFrom"
                className="input num"
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="hubCustomTo">
                {t(locale, 'hub.toDate')}
              </label>
              <input
                id="hubCustomTo"
                className="input num"
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </div>
          </div>
          <button type="button" className="btn forest sm" onClick={handleApplyCustomRange}>
            {t(locale, 'hub.applyRange')}
          </button>
        </div>
      )}

      {error && <div className="form-err" role="alert" style={{ marginBottom: 10 }}>{error}</div>}
      {notice && (
        <div className="card bm-card" role="status" style={{ marginBottom: 10 }}>
          <span className="row-sub">{notice}</span>
        </div>
      )}

      {/* Optional Cost Price Update Suggestion (never blindly mutates catalog costPrice) */}
      {suggestedCost && (
        <div className="card bm-remind" id="bmCostSuggestion">
          <div className="bm-remind-top">
            <span className="row-sq bg-sky">
              <QIcon name="tune" size={18} />
            </span>
            <span className="bm-remind-txt">
              <span className="bm-remind-title">{t(locale, 'hub.suggestedCostTitle')}</span>
              <span className="bm-remind-sub num">
                {suggestedCost.itemName} · {formatMoney(suggestedCost.suggestedCostPriceMinor, currency, locale)}
              </span>
            </span>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn forest aui-ripple"
              disabled={busy}
              onClick={handleApplySuggestedCost}
            >
              <QIcon name="check" size={15} /> {t(locale, 'hub.suggestedCostApply')}
            </button>
            <button
              type="button"
              className="btn soft aui-ripple"
              onClick={() => setSuggestedCost(null)}
            >
              {t(locale, 'hub.notNow')}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation-based Monthly Fixed Burden Reminder Cards (NEVER auto-logged!) */}
      {burdensData.pendingReminders.map((rem) => (
        <div key={rem.id} className="card bm-remind" data-reminder-id={rem.id}>
          <div className="bm-remind-top">
            <span className="row-sq bg-butter">
              <QIcon name="calendar" size={20} />
            </span>
            <span className="bm-remind-txt">
              <span className="bm-remind-title">{t(locale, 'hub.monthlyDueTitle')}</span>
              <span className="bm-remind-sub num">
                {rem.title} · {formatMoney(rem.amountMinor, currency, locale)} · {t(locale, 'hub.monthlyDueNeverAuto')}
              </span>
            </span>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn forest aui-ripple"
              disabled={busy}
              onClick={() => handleConfirmReminder(rem.id)}
            >
              <QIcon name="check" size={15} /> {t(locale, 'hub.confirmAndLog')}
            </button>
            <button
              type="button"
              className="btn soft aui-ripple"
              disabled={busy}
              onClick={() => handleDismissReminder(rem.id)}
            >
              {t(locale, 'hub.notNow')}
            </button>
          </div>
        </div>
      ))}

      {/* Segmented Finance | Queue Ops tabs */}
      <div className="aui-tabs bm-hub-tabs" id="hubDrillTabs">
        <button
          type="button"
          className={`aui-tab${hubTab === 'finance' ? ' active' : ''}`}
          aria-pressed={hubTab === 'finance'}
          onClick={() => setHubTab('finance')}
        >
          <QIcon name="chart" size={15} /> {t(locale, 'hub.tabFinance')}
        </button>
        <button
          type="button"
          className={`aui-tab${hubTab === 'queue' ? ' active' : ''}`}
          aria-pressed={hubTab === 'queue'}
          onClick={() => setHubTab('queue')}
        >
          <QIcon name="clock" size={15} /> {t(locale, 'hub.tabQueueOps')}
        </button>
      </div>

      {/* Primary Hub actions */}
      <div className="bm-hub-actions">
        <button type="button" className="btn forest aui-ripple" onClick={openCostSheet}>
          <QIcon name="plus" size={15} /> {t(locale, 'hub.logCost')}
        </button>
        <button type="button" className="btn soft aui-ripple" onClick={openExportSheet}>
          <QIcon name="download" size={15} /> {t(locale, 'hub.exportXlsx')}
        </button>
      </div>

      {loading && !summary && (
        <div className="card bm-card">
          <span className="row-sub">{t(locale, 'operator.storeSyncing')}</span>
        </div>
      )}

      {hubTab === 'finance' ? (
        <>
          {/* Hero Net Cash Profit Card + Editable Goal Ring */}
          <div className="q-tk hs-tk" id="hubWallet">
            <div className="q-tk-head hs-head">
              <div className="hs-main">
                <div className="hs-label">
                  {t(locale, 'hub.netCashProfit')} · {t(locale, 'hub.cashBasis')}
                </div>
                <div className="hs-amount num" id="hubProfit">
                  {netProfit >= 0 ? '+' : ''}
                  {formatMoney(netProfit, currency, locale)}
                </div>
                <div className="hs-metarow">
                  <span className="hs-delta num">
                    {completedTotal} {t(locale, 'hub.tickets')}
                  </span>
                  <span className="hs-fixed">
                    <i />
                    {t(locale, 'hub.dailyFixedOverhead')}{' '}
                    <b className="num">
                      {formatMoney(fin?.dailyFixedOverheadMinor ?? 0, currency, locale)}
                    </b>
                    {t(locale, 'hub.perDay')}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="hs-goal hs-goal-edit"
                aria-label={t(locale, 'goal.editAria')}
                onClick={openGoalSheet}
              >
                <span className="hs-ring">
                  <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
                    <circle
                      cx="42"
                      cy="42"
                      r="32"
                      fill="none"
                      stroke="rgba(255,255,255,0.18)"
                      strokeWidth="8"
                    />
                    {goalPct > 0 && (
                      <circle
                        cx="42"
                        cy="42"
                        r="32"
                        fill="none"
                        stroke="#FDECA8"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={`${ringDash} ${ringCircumference.toFixed(1)}`}
                        transform="rotate(-90 42 42)"
                      />
                    )}
                  </svg>
                  <b className="num">{goalMinor ? `${goalPct}%` : '—'}</b>
                </span>
                <span className="hs-goal-txt num">
                  {goalMinor
                    ? `${t(locale, 'goal.ofLabel')} ${formatMoney(goalMinor, currency, locale)}`
                    : t(locale, 'goal.setPrompt')}
                </span>
              </button>
            </div>
            <div className="q-tk-tear" aria-hidden="true" />
            <div className="q-tk-body">
              {trendPoints.length > 0 ? (
                <div className="hs-cols">
                  {trendPoints.slice(-12).map((pt) => {
                    const salesH = Math.max(pt.salesMinor > 0 ? 4 : 0, Math.round((pt.salesMinor / trendMax) * 64));
                    const costTotal = pt.burdensMinor + pt.stockPurchasesMinor;
                    const costH = Math.max(costTotal > 0 ? 4 : 0, Math.round((costTotal / trendMax) * 64));
                    return (
                      <div key={pt.date} className="hs-col">
                        <span className="hs-up" style={{ height: 64 }}>
                          {salesH > 0 && <i style={{ height: salesH }} />}
                        </span>
                        <span className="hs-dn" style={{ height: 32 }}>
                          {costH > 0 && <i style={{ height: Math.min(32, costH) }} />}
                        </span>
                        <span className="hs-x">
                          <small>{pt.date.slice(5)}</small>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bm-bd-empty">{t(locale, 'hub.noLedgerYet')}</div>
              )}
            </div>
          </div>

          {/* 4 Finance Tiles */}
          <div className="hs-tiles bm-tiles">
            <button
              type="button"
              className={`hs-tile${ledgerFilter === 'sales' ? ' on' : ''}`}
              aria-pressed={ledgerFilter === 'sales'}
              onClick={() => setLedgerFilter((f) => (f === 'sales' ? 'all' : 'sales'))}
            >
              <span className="hs-ico bg-mint">
                <QIcon name="bag" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'hub.sales')}</span>
                <strong className="num">{formatMoney(fin?.totalSalesMinor ?? 0, currency, locale)}</strong>
                <em className="bm-tile-sub num">
                  {completedTotal} {t(locale, 'hub.tickets')}
                </em>
              </span>
            </button>
            <button
              type="button"
              className={`hs-tile${ledgerFilter === 'burdens' ? ' on' : ''}`}
              aria-pressed={ledgerFilter === 'burdens'}
              onClick={() => setLedgerFilter((f) => (f === 'burdens' ? 'all' : 'burdens'))}
            >
              <span className="hs-ico bg-peach">
                <QIcon name="receipt" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'hub.burdens')}</span>
                <strong className="num">
                  {formatMoney(fin?.operationalBurdensMinor ?? 0, currency, locale)}
                </strong>
                <em className="bm-tile-sub">{t(locale, 'burden.modeOperational')}</em>
              </span>
            </button>
            <button
              type="button"
              className={`hs-tile${ledgerFilter === 'stock' ? ' on' : ''}`}
              aria-pressed={ledgerFilter === 'stock'}
              onClick={() => setLedgerFilter((f) => (f === 'stock' ? 'all' : 'stock'))}
            >
              <span className="hs-ico bg-butter">
                <QIcon name="store" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'hub.stockPurchases')}</span>
                <strong className="num">
                  {formatMoney(fin?.stockPurchasesMinor ?? 0, currency, locale)}
                </strong>
                <em className="bm-tile-sub">{t(locale, 'burden.modeStock')}</em>
              </span>
            </button>
            <div className="hs-tile">
              <span className="hs-ico bg-sky">
                <QIcon name="chart" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'hub.trueAov')}</span>
                <strong className="num">{formatMoney(fin?.trueAovMinor ?? 0, currency, locale)}</strong>
                <em className="bm-tile-sub">{t(locale, 'hub.orderedOnly')}</em>
              </span>
            </div>
          </div>

          {/* Separate Analytical Product Gross Margin Card (NEVER double-deducted) */}
          <div className="card bm-card" style={{ marginTop: 12 }} id="hubGrossMarginCard">
            <div className="bm-card-head">
              <h3 className="bm-card-title">{t(locale, 'hub.productGrossMargin')}</h3>
              <span className="bm-card-chip num">
                {formatMoney(fin?.productGrossMarginMinor ?? 0, currency, locale)}
              </span>
            </div>
            <div className="bm-legend">
              <span>
                {t(locale, 'hub.marginCoverage')}{' '}
                <b className="num">{Math.round((fin?.marginCoverageRatio ?? 0) * 100)}%</b>
              </span>
            </div>
            <p className="bm-note">{t(locale, 'hub.marginAnalyticalNote')}</p>
          </div>

          {/* Ordered vs Empty split card */}
          <div className="card bm-card" style={{ marginTop: 12 }}>
            <div className="bm-card-head">
              <h3 className="bm-card-title">{t(locale, 'hub.orderedVsEmpty')}</h3>
              <span className="bm-card-chip num">
                {t(locale, 'hub.trueAov')} {formatMoney(fin?.trueAovMinor ?? 0, currency, locale)}
              </span>
            </div>
            <div className="bm-classbar">
              {orderedPct > 0 && <span className="bm-classseg s1" style={{ width: `${orderedPct}%` }} />}
              {emptyPct > 0 && <span className="bm-classseg s2" style={{ width: `${emptyPct}%` }} />}
            </div>
            <div className="bm-legend">
              <span>
                <i className="s1" />
                {t(locale, 'hub.ordered')} <b className="num">{fin?.orderedTicketCount ?? 0}</b> · {orderedPct}%
              </span>
              <span>
                <i className="s2" />
                {t(locale, 'hub.empty')} <b className="num">{fin?.emptyTicketCount ?? 0}</b> · {emptyPct}%
              </span>
            </div>
          </div>

          {/* Categorized Operational Burden Breakdown */}
          <div className="bm-sec-head">
            <h3 className="bm-sec-title">{t(locale, 'hub.burdenBreakdown')}</h3>
            <button type="button" className="bm-sec-more" onClick={openCostSheet}>
              <QIcon name="plus" size={13} /> {t(locale, 'hub.logCost')}
            </button>
          </div>
          <div className="card bm-card">
            {(fin?.burdensByCategory ?? []).length === 0 ? (
              <div className="bm-bd-empty">{t(locale, 'hub.noBurdensInPeriod')}</div>
            ) : (
              (fin?.burdensByCategory ?? []).map((cat, idx) => {
                const maxAmt = fin?.burdensByCategory[0]?.amountMinor || 1;
                const widthPct = Math.max(5, Math.round((cat.amountMinor / maxAmt) * 100));
                const tone = BREAKDOWN_TONES[idx % BREAKDOWN_TONES.length];
                return (
                  <div key={cat.categoryKey} className="bm-bd-row">
                    <div className="bm-bd-top">
                      <span className="bm-bd-name">
                        <i className="bm-bd-dot" style={{ background: tone }} />
                        {resolveCategoryLabel(cat.categoryKey)}
                      </span>
                      <span className="bm-bd-amt num">
                        {formatMoney(cat.amountMinor, currency, locale)}
                        <small>{cat.sharePercent}%</small>
                      </span>
                    </div>
                    <div className="bm-bd-track">
                      <i className="bm-bd-fill" style={{ width: `${widthPct}%`, background: tone }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Sortable Top Catalog Items */}
          {sortedTopItems.length > 0 && (
            <>
              <div className="bm-top-head">
                <h3 className="bm-sec-title">{t(locale, 'hub.topCatalogItems')}</h3>
                <div className="aui-tabs bm-top-sort" id="bmTopSort">
                  {(
                    [
                      ['qty', 'hub.sortQty'],
                      ['revenue', 'hub.sortRevenue'],
                      ['margin', 'hub.sortMargin'],
                    ] as const
                  ).map(([key, labelKey]) => (
                    <button
                      key={key}
                      type="button"
                      className={`aui-tab${catalogSort === key ? ' active' : ''}`}
                      aria-pressed={catalogSort === key}
                      onClick={() => setCatalogSort(key)}
                    >
                      {t(locale, labelKey)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="card hs-top bm-top">
                {sortedTopItems.slice(0, 6).map((item, i) => {
                  const tones = ['bg-butter', 'bg-peach', 'bg-mint', 'bg-sky'];
                  const maxVal = Math.max(
                    1,
                    catalogSort === 'revenue'
                      ? (sortedTopItems[0]?.revenueMinor ?? 1)
                      : catalogSort === 'margin'
                        ? Math.max(...sortedTopItems.map((x) => x.grossMarginMinor ?? 0), 1)
                        : (sortedTopItems[0]?.unitsSold ?? 1),
                  );
                  const curVal =
                    catalogSort === 'revenue'
                      ? item.revenueMinor
                      : catalogSort === 'margin'
                        ? Math.max(0, item.grossMarginMinor ?? 0)
                        : item.unitsSold;
                  const pct = Math.max(6, Math.round((curVal / maxVal) * 100));
                  const valLabel =
                    catalogSort === 'revenue'
                      ? formatMoney(item.revenueMinor, currency, locale)
                      : catalogSort === 'margin'
                        ? item.hasCostPrice && item.grossMarginMinor !== null
                          ? formatMoney(item.grossMarginMinor, currency, locale)
                          : '—'
                        : String(item.unitsSold);
                  const subLabel =
                    catalogSort === 'margin' && !item.hasCostPrice
                      ? t(locale, 'hub.noCostPrice')
                      : `${item.unitsSold} · ${formatMoney(item.revenueMinor, currency, locale)}`;
                  return (
                    <div key={item.itemId} className="hs-top-row">
                      <span className={`q-thumb ${tones[i % tones.length]}`}>
                        <QFoodArt name={(item.foodArt ?? 'coffee_cup') as 'coffee_cup'} size={28} />
                      </span>
                      <span className="hs-top-mid">
                        <span className="hs-top-name">{item.name}</span>
                        <span className="hs-top-track">
                          <i style={{ width: `${pct}%` }} />
                        </span>
                      </span>
                      <span className="hs-top-end">
                        <b className="num">{valLabel}</b>
                        <span className="num">{subLabel}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="bm-footnote">{t(locale, 'hub.marginAnalyticalNote')}</p>
            </>
          )}

          {/* Ledger Entries History */}
          <div className="section-head">
            <span className="row" style={{ gap: 6 }}>
              <h2 className="section-title">{t(locale, 'hub.history')}</h2>
              <span className="count-pill num">{filteredBurdens.length}</span>
            </span>
          </div>
          <div className="qs-chips" style={{ marginBottom: 8 }}>
            {(
              [
                ['all', 'hub.filterAll'],
                ['burdens', 'hub.burdens'],
                ['stock', 'hub.stockPurchases'],
              ] as const
            ).map(([key, labelKey]) => (
              <button
                key={key}
                type="button"
                className={`qs-chip${ledgerFilter === key ? ' on' : ''}`}
                onClick={() => setLedgerFilter(key)}
              >
                {t(locale, labelKey)}
              </button>
            ))}
          </div>
          {filteredBurdens.length === 0 ? (
            <div className="empty-state">
              <div className="empty-art">
                <QScene name="tour_wallet" />
              </div>
              <div className="empty-title">{t(locale, 'hub.noLedgerYet')}</div>
              <div className="empty-text">{t(locale, 'hub.noLedgerBody')}</div>
              <button type="button" className="btn forest aui-ripple" onClick={openCostSheet}>
                <QIcon name="plus" size={16} /> {t(locale, 'hub.logCost')}
              </button>
            </div>
          ) : (
            <div className="card-group">
              {filteredBurdens.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="row-card hub-ledger-row"
                  onClick={() => setSheet({ kind: 'delete', burden: b })}
                >
                  <span className={`row-sq ${b.kind === 'stock_purchase' ? 'bg-butter' : 'bg-peach'}`}>
                    <QIcon name={b.kind === 'stock_purchase' ? 'store' : 'receipt'} size={20} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{b.title}</span>
                    <span className="row-sub num">
                      {b.kind === 'stock_purchase'
                        ? `${t(locale, 'hub.stockPurchases')} · ${b.quantity ?? 1} × ${formatMoney(b.unitPriceMinor ?? b.amountMinor, currency, locale)}`
                        : `${resolveCategoryLabel(b.categoryKey)}${b.isFixedMonthly ? ` · ${t(locale, 'burden.fixedMonthlyTitle')}` : ''}`}
                    </span>
                  </span>
                  <span className="hub-amt num" style={{ color: 'var(--danger)' }}>
                    -{formatMoney(b.amountMinor, currency, locale)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Queue Ops Tab */
        <>
          <div className="q-tk hs-tk qo-hero" id="queueOpsHero">
            <div className="q-tk-head hs-head">
              <div className="hs-main">
                <div className="hs-label">
                  {t(locale, 'queueOps.avgWait')} · {ops?.queueName ?? storeName}
                </div>
                <div className="hs-amount num">
                  {formatDurationMinutes(ops?.avgWaitSeconds ?? 0)}
                </div>
                <div className="hs-metarow">
                  <span className="hs-delta num">
                    {t(locale, 'queueOps.avgService')} {formatDurationMinutes(ops?.avgServiceSeconds ?? 0)}
                  </span>
                  <span className="hs-delta num">
                    {ops?.servedCount ?? 0} {t(locale, 'queueOps.served')}
                  </span>
                </div>
              </div>
              <div className="hs-goal">
                <span className="hs-ring">
                  <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
                    <circle
                      cx="42"
                      cy="42"
                      r="32"
                      fill="none"
                      stroke="rgba(255,255,255,0.18)"
                      strokeWidth="8"
                    />
                    {servedRate > 0 && (
                      <circle
                        cx="42"
                        cy="42"
                        r="32"
                        fill="none"
                        stroke="#FDECA8"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={`${servedDash} ${ringCircumference.toFixed(1)}`}
                        transform="rotate(-90 42 42)"
                      />
                    )}
                  </svg>
                  <b className="num">{servedRate}%</b>
                </span>
                <span className="hs-goal-txt num">
                  {opsTotal} {t(locale, 'queueOps.ofTickets')}
                </span>
              </div>
            </div>
            <div className="q-tk-tear" aria-hidden="true" />
            <div className="q-tk-body">
              <div className="hs-read">
                <span className="hs-read-when" id="qoWhen">
                  {peakHours[selectedHour] === peakMax && peakMax > 0
                    ? `${t(locale, 'queueOps.peakLabel')} · `
                    : ''}
                  {hourRange(selectedHour)}
                </span>
                <span className="hs-key">
                  <i className="s" />
                  {t(locale, 'hub.tickets')} <b className="num">{peakHours[selectedHour] ?? 0}</b>
                </span>
              </div>
              <div className="hs-cols dense">
                {peakHours.map((count, h) => {
                  const barH = count > 0 ? Math.max(4, Math.round((count / peakMax) * 96)) : 0;
                  return (
                    <button
                      key={h}
                      type="button"
                      className={`hs-col${h === selectedHour ? ' on sel' : ''}`}
                      aria-label={`${hourRange(h)}: ${count}`}
                      onClick={() => setSelectedHour(h)}
                    >
                      <span className="hs-up" style={{ height: 96 }}>
                        {barH > 0 && <i style={{ height: barH }} />}
                      </span>
                      <span className="hs-x">
                        <small>{h % 3 === 0 ? hourShort(h) : '\u00A0'}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="hs-tiles bm-tiles">
            <div className="hs-tile">
              <span className="hs-ico bg-mint">
                <QIcon name="check" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'queueOps.served')}</span>
                <strong className="num">{ops?.servedCount ?? 0}</strong>
              </span>
            </div>
            <div className="hs-tile">
              <span className="hs-ico bg-butter">
                <QIcon name="clock" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'queueOps.noShow')}</span>
                <strong className="num">{ops?.noShowCount ?? 0}</strong>
              </span>
            </div>
            <div className="hs-tile">
              <span className="hs-ico bg-peach">
                <QIcon name="close" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'queueOps.cancelled')}</span>
                <strong className="num">{ops?.cancelledCount ?? 0}</strong>
              </span>
            </div>
            <div className="hs-tile">
              <span className="hs-ico bg-sky">
                <QIcon name="ticket" size={18} />
              </span>
              <span className="hs-tile-txt">
                <span>{t(locale, 'queueOps.enRoute')}</span>
                <strong className="num">{ops?.enRouteCount ?? 0}</strong>
              </span>
            </div>
          </div>

          <div className="bm-sec-head">
            <h3 className="bm-sec-title">{t(locale, 'queueOps.subQueues')}</h3>
            <span className="bm-col-chip num">
              {ops?.subQueueDistribution.length ?? 0} {t(locale, 'queueOps.lanes')}
            </span>
          </div>
          <div className="card-group">
            {(ops?.subQueueDistribution ?? []).length === 0 ? (
              <div className="bm-bd-empty" style={{ padding: 13 }}>
                {t(locale, 'queueOps.noSubQueues')}
              </div>
            ) : (
              (ops?.subQueueDistribution ?? []).map((sq, i) => {
                const maxServed = Math.max(1, ...(ops?.subQueueDistribution ?? []).map((x) => x.servedCount));
                const tones = ['bg-mint', 'bg-sky', 'bg-butter', 'bg-peach'];
                return (
                  <div key={sq.subQueueId ?? sq.name} className="qo-row">
                    <div className="qo-row-top">
                      <span className="qo-row-name">
                        <span className={`row-sq ${tones[i % tones.length]}`}>
                          <QIcon name="qr" size={16} />
                        </span>
                        {sq.name}
                      </span>
                      <span className="qo-row-val num">
                        <b>{sq.servedCount}</b> {t(locale, 'queueOps.served')}
                      </span>
                    </div>
                    <div className="qo-track">
                      <i
                        className={`qo-fill${i === 1 ? ' t1' : i === 2 ? ' t2' : ''}`}
                        style={{ width: `${Math.max(5, Math.round((sq.servedCount / maxServed) * 100))}%` }}
                      />
                    </div>
                    <div className="qo-row-top">
                      <span className="qo-row-val num">
                        {t(locale, 'queueOps.avgWait')} {formatDurationMinutes(sq.avgWaitSeconds)}
                      </span>
                      <span className="qo-row-val num">
                        {sq.ticketCount} {t(locale, 'hub.tickets')}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="bm-sec-head">
            <h3 className="bm-sec-title">{t(locale, 'queueOps.callers')}</h3>
            <span className="bm-col-chip num">
              {ops?.callerIdentityStats.length ?? 0} {t(locale, 'queueOps.callersUnit')}
            </span>
          </div>
          <div className="card-group">
            {(ops?.callerIdentityStats ?? []).length === 0 ? (
              <div className="bm-bd-empty" style={{ padding: 13 }}>
                {t(locale, 'queueOps.noCallers')}
              </div>
            ) : (
              (ops?.callerIdentityStats ?? []).map((caller, i) => {
                const avStyles = [
                  { background: 'var(--mint)', color: 'var(--forest-deep)' },
                  { background: 'var(--sky)', color: 'var(--ink)' },
                  { background: 'var(--butter)', color: 'var(--ink)' },
                  { background: 'var(--peach)', color: 'var(--ink)' },
                  { background: 'var(--lav)', color: 'var(--ink)' },
                ];
                return (
                  <div key={caller.callerIdentity} className="qo-caller">
                    <span className="qo-av" style={avStyles[i % avStyles.length]}>
                      {initialsOf(caller.callerIdentity)}
                    </span>
                    <span className="qo-caller-txt">
                      <span className="qo-caller-name">{caller.callerIdentity}</span>
                      <span className="qo-caller-sub num">
                        {t(locale, 'queueOps.avgService')} {formatDurationMinutes(caller.avgServiceSeconds)}
                      </span>
                    </span>
                    <span className="qo-caller-end">
                      <b className="num">{caller.servedCount}</b>
                      <span>{t(locale, 'queueOps.served')}</span>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Bottom Sheets (STRICT 1:1 qalart-app.html: .sheet-grip + .sheet-head, ZERO × close buttons!) */}
      {sheet && (
        <div
          className="sheet-backdrop open"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="sheet">
            <div className="sheet-grip" />
            {sheet.kind === 'cost' && (
              <>
                <div className="sheet-head">
                  <h3 className="sheet-title">{t(locale, 'burden.sheetTitle')}</h3>
                </div>
                <div className="sheet-body" id="sheetBody">
                  <div className="aui-tabs bm-exp-tabs" id="expModeTabs">
                    <button
                      type="button"
                      className={`aui-tab${costMode === 'operational' ? ' active' : ''}`}
                      aria-pressed={costMode === 'operational'}
                      onClick={() => {
                        setCostMode('operational');
                        setCostErr(null);
                      }}
                    >
                      <QIcon name="receipt" size={15} /> {t(locale, 'burden.modeOperational')}
                    </button>
                    <button
                      type="button"
                      className={`aui-tab${costMode === 'stock_purchase' ? ' active' : ''}`}
                      aria-pressed={costMode === 'stock_purchase'}
                      onClick={() => {
                        setCostMode('stock_purchase');
                        setCostErr(null);
                      }}
                    >
                      <QIcon name="store" size={15} /> {t(locale, 'burden.modeStock')}
                    </button>
                  </div>

                  {/* One-tap Burden Presets Bar */}
                  {burdensData.presets.length > 0 && (
                    <div className="bm-presets">
                      <div className="bm-presets-head">
                        <span className="bm-mini-label">{t(locale, 'burden.presetsLabel')}</span>
                        <span className="bm-mini-hint">{t(locale, 'burden.presetHint')}</span>
                      </div>
                      <div className="bm-preset-rail">
                        {burdensData.presets.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="bm-preset"
                            onClick={() => applyPreset(p)}
                          >
                            <span className={`bm-preset-ico${p.kind === 'stock_purchase' ? ' stock' : ''}`}>
                              <QIcon name={p.kind === 'stock_purchase' ? 'store' : 'receipt'} size={15} />
                            </span>
                            <span className="bm-preset-txt">
                              <span className="bm-preset-name">{p.title}</span>
                              <span className="bm-preset-sub num">
                                {p.kind === 'stock_purchase'
                                  ? `${p.quantity ?? 1} × ${formatMoney(p.unitPriceMinor ?? p.amountMinor, currency, locale)}`
                                  : formatMoney(p.amountMinor, currency, locale)}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {costMode === 'operational' ? (
                    <>
                      {/* 8 standard + up to 10 custom categories */}
                      <div className="bm-cat-rail" role="group" aria-label={t(locale, 'hub.burdenBreakdown')}>
                        {STANDARD_BURDEN_CATEGORIES.map((key, idx) => (
                          <button
                            key={key}
                            type="button"
                            className={`bm-cat${catKey === key ? ' on' : ''}`}
                            data-tone={idx % 5}
                            aria-pressed={catKey === key}
                            onClick={() => setCatKey(key)}
                          >
                            <span className="bm-cat-ico">
                              <QIcon name={STANDARD_CAT_ICONS[key]} size={14} />
                            </span>
                            <span>{standardCatLabel(locale, key)}</span>
                          </button>
                        ))}
                        {burdensData.customCategories.map((cc, idx) => {
                          const cKey = `custom:${cc.id}`;
                          return (
                            <button
                              key={cc.id}
                              type="button"
                              className={`bm-cat${catKey === cKey ? ' on' : ''}`}
                              data-tone={(idx + 2) % 5}
                              aria-pressed={catKey === cKey}
                              onClick={() => setCatKey(cKey)}
                            >
                              <span className="bm-cat-ico">
                                <QIcon name="star" size={14} />
                              </span>
                              <span>{cc.name}</span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          className="bm-cat ghost"
                          onClick={() => setNewCustomCatOpen((v) => !v)}
                        >
                          <span className="bm-cat-ico">
                            <QIcon name="plus" size={14} />
                          </span>
                          <span>{t(locale, 'burden.addCustomCat')}</span>
                        </button>
                      </div>

                      {newCustomCatOpen && (
                        <div className="bm-inline-add" style={{ marginBottom: 10 }}>
                          <input
                            className="input"
                            maxLength={BURDEN_LIMITS.maxCustomCategoryName}
                            placeholder={t(locale, 'burden.customCatPlaceholder')}
                            value={newCustomCatName}
                            onChange={(e) => setNewCustomCatName(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn forest aui-ripple"
                            disabled={busy}
                            onClick={handleAddCustomCategory}
                          >
                            {t(locale, 'burden.addCustomCat')}
                          </button>
                        </div>
                      )}

                      {catKey.startsWith('custom:') && (
                        <div style={{ marginBottom: 8 }}>
                          <button
                            type="button"
                            className="q-quiet-danger"
                            disabled={busy}
                            onClick={() => handleRemoveCustomCategory(catKey.slice('custom:'.length))}
                          >
                            {t(locale, 'burden.removeCat')}
                          </button>
                        </div>
                      )}

                      <div className="field">
                        <label className="label" htmlFor="expName">
                          {t(locale, 'burden.nameLabel')}
                        </label>
                        <input
                          id="expName"
                          className="input"
                          maxLength={BURDEN_LIMITS.maxTitle}
                          placeholder={t(locale, 'burden.namePlaceholder')}
                          value={costTitle}
                          onChange={(e) => setCostTitle(e.target.value)}
                        />
                      </div>

                      <div className="form-2">
                        <div className="field">
                          <label className="label" htmlFor="expAmountInput">
                            {t(locale, 'burden.amountLabel')} ({currency})
                          </label>
                          <input
                            id="expAmountInput"
                            className="input num"
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={costAmount}
                            onChange={(e) => setCostAmount(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="expDate">
                            {t(locale, 'burden.dateLabel')}
                          </label>
                          <input
                            id="expDate"
                            className="input num"
                            type="date"
                            value={costDate}
                            onChange={(e) => setCostDate(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="card-group bm-switch-rows">
                        <div className="set-row">
                          <span className="row-sq bg-butter">
                            <QIcon name="calendar" size={18} />
                          </span>
                          <span className="row-txt">
                            <span className="row-title">{t(locale, 'burden.fixedMonthlyTitle')}</span>
                            <span className="row-sub">{t(locale, 'burden.fixedMonthlySub')}</span>
                          </span>
                          <label className="q-sw">
                            <input
                              type="checkbox"
                              checked={fixedMonthly}
                              onChange={(e) => setFixedMonthly(e.target.checked)}
                            />
                            <span />
                          </label>
                        </div>
                      </div>

                      {fixedMonthly && (
                        <div className="field">
                          <label className="label" htmlFor="expDueDay">
                            {t(locale, 'burden.dueDayLabel')}
                          </label>
                          <input
                            id="expDueDay"
                            className="input num"
                            type="number"
                            min="1"
                            max="28"
                            value={dueDay}
                            onChange={(e) => setDueDay(e.target.value)}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="field">
                        <label className="label" htmlFor="expProduct">
                          {t(locale, 'burden.linkItemLabel')}
                        </label>
                        <select
                          id="expProduct"
                          className="input"
                          value={stockItemId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setStockItemId(nextId);
                            const matched = catalogItems.find((it) => it.id === nextId);
                            if (matched) {
                              setReplenishStock(matched.trackStock);
                              if (!stockUnitCost && matched.costPrice !== null) {
                                setStockUnitCost(matched.costPrice.toFixed(2));
                              }
                              if (!costTitle) {
                                setCostTitle(`Restock · ${matched.name}`);
                              }
                            } else {
                              setReplenishStock(false);
                              setUpdateCostPrice(false);
                            }
                          }}
                        >
                          <option value="">{t(locale, 'burden.noLinkedItem')}</option>
                          {catalogItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name} {it.trackStock ? `(${it.stock ?? 0})` : '(∞)'}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-2">
                        <div className="field">
                          <label className="label" htmlFor="expQty">
                            {t(locale, 'burden.quantityLabel')}
                          </label>
                          <input
                            id="expQty"
                            className="input num"
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            value={stockQty}
                            onChange={(e) => setStockQty(e.target.value)}
                          />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="expUnitCost">
                            {t(locale, 'burden.unitPriceLabel')} ({currency})
                          </label>
                          <input
                            id="expUnitCost"
                            className="input num"
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={stockUnitCost}
                            onChange={(e) => setStockUnitCost(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="field">
                        <label className="label" htmlFor="expStockName">
                          {t(locale, 'burden.nameLabel')}
                        </label>
                        <input
                          id="expStockName"
                          className="input"
                          maxLength={BURDEN_LIMITS.maxTitle}
                          placeholder={t(locale, 'burden.namePlaceholder')}
                          value={costTitle}
                          onChange={(e) => setCostTitle(e.target.value)}
                        />
                      </div>

                      <div className="card-group bm-switch-rows">
                        <div className="set-row">
                          <span className="row-sq bg-mint">
                            <QIcon name="archive" size={18} />
                          </span>
                          <span className="row-txt">
                            <span className="row-title">{t(locale, 'burden.replenishTitle')}</span>
                            <span className="row-sub">{t(locale, 'burden.replenishSub')}</span>
                          </span>
                          <label className="q-sw">
                            <input
                              type="checkbox"
                              disabled={!selectedCatalogItem || !selectedCatalogItem.trackStock}
                              checked={Boolean(selectedCatalogItem?.trackStock && replenishStock)}
                              onChange={(e) => setReplenishStock(e.target.checked)}
                            />
                            <span />
                          </label>
                        </div>
                        <div className="set-row">
                          <span className="row-sq bg-sky">
                            <QIcon name="tune" size={18} />
                          </span>
                          <span className="row-txt">
                            <span className="row-title">{t(locale, 'burden.updateCostTitle')}</span>
                            <span className="row-sub">{t(locale, 'burden.updateCostSub')}</span>
                          </span>
                          <label className="q-sw">
                            <input
                              type="checkbox"
                              disabled={!selectedCatalogItem}
                              checked={Boolean(selectedCatalogItem && updateCostPrice)}
                              onChange={(e) => setUpdateCostPrice(e.target.checked)}
                            />
                            <span />
                          </label>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="field">
                    <label className="label" htmlFor="expNote">
                      {t(locale, 'burden.noteLabel')}
                    </label>
                    <input
                      id="expNote"
                      className="input"
                      maxLength={BURDEN_LIMITS.maxNote}
                      placeholder={t(locale, 'burden.notePlaceholder')}
                      value={costNote}
                      onChange={(e) => setCostNote(e.target.value)}
                    />
                  </div>

                  <div className="exp-total">
                    <div className="exp-formula">
                      <span>
                        {costMode === 'operational'
                          ? `${t(locale, 'burden.modeOperational')} · ${resolveCategoryLabel(catKey)}`
                          : `${stockQty || 0} × ${formatMoney(Math.round((Number(stockUnitCost) || 0) * 100), currency, locale)}`}
                      </span>
                      <strong className="num">
                        {costMode === 'operational' ? t(locale, 'burden.directAmount') : `${stockQty || 0}`}
                      </strong>
                    </div>
                    <div className="exp-grand">
                      <span>{t(locale, 'burden.totalLabel')}</span>
                      <strong className="num">{formatMoney(liveTotalMinor, currency, locale)}</strong>
                    </div>
                  </div>

                  <div className="card-group bm-switch-rows">
                    <div className="set-row">
                      <span className="row-sq bg-mint">
                        <QIcon name="sparkles" size={18} />
                      </span>
                      <span className="row-txt">
                        <span className="row-title">{t(locale, 'burden.saveAsPresetTitle')}</span>
                        <span className="row-sub">{t(locale, 'burden.saveAsPresetSub')}</span>
                      </span>
                      <label className="q-sw">
                        <input
                          type="checkbox"
                          checked={saveAsPreset}
                          onChange={(e) => setSaveAsPreset(e.target.checked)}
                        />
                        <span />
                      </label>
                    </div>
                  </div>

                  {costErr && (
                    <div className="form-err" role="alert" style={{ marginBottom: 8 }}>
                      {costErr}
                    </div>
                  )}

                  <div className="btn-row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn forest aui-ripple block"
                      disabled={busy}
                      onClick={handleSaveCost}
                    >
                      <QIcon name="check" size={16} /> {t(locale, 'burden.saveBtn')}
                    </button>
                  </div>
                </div>
              </>
            )}

            {sheet.kind === 'goal' && (
              <>
                <div className="sheet-head">
                  <h3 className="sheet-title">{t(locale, 'goal.sheetTitle')}</h3>
                </div>
                <div className="sheet-body">
                  <div className="field">
                    <label className="label" htmlFor="bmGoalValue">
                      {t(locale, 'goal.label')} ({currency})
                    </label>
                    <input
                      id="bmGoalValue"
                      className="input num"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      placeholder="0"
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                    />
                  </div>
                  {goalErr && (
                    <div className="form-err" role="alert" style={{ marginBottom: 8 }}>
                      {goalErr}
                    </div>
                  )}
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn soft aui-ripple"
                      disabled={busy}
                      onClick={() => handleSaveGoal(true)}
                    >
                      {t(locale, 'goal.clearBtn')}
                    </button>
                    <button
                      type="button"
                      className="btn forest aui-ripple"
                      disabled={busy}
                      onClick={() => handleSaveGoal(false)}
                    >
                      <QIcon name="check" size={15} /> {t(locale, 'goal.saveBtn')}
                    </button>
                  </div>
                </div>
              </>
            )}

            {sheet.kind === 'export' && (
              <>
                <div className="sheet-head">
                  <h3 className="sheet-title">{t(locale, 'export.sheetTitle')}</h3>
                </div>
                <div className="sheet-body">
                  <div className="card-group bm-xgroup">
                    {EXPORT_META.map((sh) => {
                      const on = pickedSheets[sh.id];
                      return (
                        <button
                          key={sh.id}
                          type="button"
                          className="set-row bm-xrow"
                          data-sheet={sh.id}
                          aria-pressed={on}
                          onClick={() =>
                            setPickedSheets((prev) => ({ ...prev, [sh.id]: !prev[sh.id] }))
                          }
                        >
                          <span className={`row-sq ${sh.tone}`}>
                            <QIcon name={sh.icon} size={18} />
                          </span>
                          <span className="row-txt">
                            <span className="row-title">{t(locale, sh.titleKey)}</span>
                          </span>
                          <span className={`aui-chk${on ? ' on' : ''}`} aria-hidden="true">
                            <svg viewBox="0 0 24 24">
                              <path d="M5 12.5 9.5 17 19 7.5" />
                            </svg>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="qs-save">
                    <button
                      type="button"
                      className="btn forest aui-ripple block"
                      disabled={busy}
                      onClick={handleDownloadXlsx}
                    >
                      <QIcon name="download" size={16} /> {t(locale, 'export.downloadBtn')}
                    </button>
                  </div>
                </div>
              </>
            )}

            {sheet.kind === 'delete' && (
              <>
                <div className="sheet-head">
                  <h3 className="sheet-title">{t(locale, 'hub.deleteEntry')}</h3>
                </div>
                <div className="sheet-body">
                  <div className="card well" style={{ marginBottom: 12 }}>
                    <strong>{sheet.burden.title}</strong>
                    <div className="row-sub num">
                      -{formatMoney(sheet.burden.amountMinor, currency, locale)}
                    </div>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn soft aui-ripple"
                      onClick={() => setSheet(null)}
                    >
                      {t(locale, 'common.cancel')}
                    </button>
                    <button
                      type="button"
                      className="btn danger aui-ripple"
                      disabled={busy}
                      onClick={() => handleDeleteBurden(sheet.burden.id)}
                    >
                      <QIcon name="trash" size={15} /> {t(locale, 'hub.deleteEntry')}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
