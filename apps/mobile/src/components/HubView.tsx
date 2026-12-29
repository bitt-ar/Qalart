'use client';

import {
  BURDEN_LIMITS,
  EXPORT_SHEET_IDS,
  STANDARD_BURDEN_CATEGORIES,
  getLocaleDirection,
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
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Capacitor } from '@capacitor/core';
import { closeFullSheet } from '@/lib/motion';
import {
  ImeInput,
  formatCatalogMoney,
  normalizeLocalizedNumber,
  parseLocalizedInt,
  parseLocalizedNumber,
  priceFontScaleClass,
} from '@/lib/input-utils';
import { openNativeDownloadedFile } from '@/lib/printer';
import {
  readCachedHubEntry,
  writeCachedHubEntry,
  type HubCacheEntry,
} from '@/lib/screen-cache';
import { downloadHubXlsxAsync, XLSX_MIME } from '@/lib/xlsx-export';
import { QFoodArt, QIcon, QScene, type QalartIconName } from './QalartArt';

export type { HubCacheEntry };

const HUB_REVALIDATE_MIN_MS = 5_000;

export interface HubViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  storeName: string;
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
}

type PeriodKey = 'day' | '7d' | '30d' | 'month' | 'custom';
type RepPageKey = 'history' | 'costs' | 'top' | 'queue' | 'profit';
type CatalogSortKey = 'qty' | 'revenue' | 'margin';
type LedgerFilterKey = 'all' | 'sales' | 'burdens' | 'stock';
type HubSheet =
  | { kind: 'cost' }
  | { kind: 'goal' }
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
  if (!fromMatch || !toMatch) {
    return null;
  }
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
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs > toMs) {
    return null;
  }
  if (toMs - fromMs > BURDEN_LIMITS.maxWindowMs) {
    return null;
  }
  return { fromMs, toMs };
}

function todayIsoDate(): string {
  return formatLocalIsoDate(new Date());
}

function monthStartIsoDate(): string {
  const now = new Date();
  return formatLocalIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
}

function formatMoney(minor: number, currency: CurrencyCode, locale: LocaleCode): string {
  return formatCatalogMoney(minor / 100, currency, locale);
}

function formatDurationMinutes(seconds: number, locale: LocaleCode): string {
  const val = (Math.max(0, seconds) / 60).toFixed(1);
  if (locale === 'ar') return `${val} د`;
  if (locale === 'tr') return `${val} dk`;
  return `${val}m`;
}

function arabicPluralNoun(
  count: number,
  forms: { one: string; two: string; few: string; other: string },
): string {
  const n = Math.abs(Math.trunc(count));
  const mod100 = n % 100;
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  if (mod100 >= 3 && mod100 <= 10) return forms.few;
  return forms.other;
}

function formatSoldCount(locale: LocaleCode, count: number): string {
  if (locale === 'ar') {
    return `${count} ${arabicPluralNoun(count, { one: 'مبيعة', two: 'مبيعة', few: 'مبيعات', other: 'مبيعة' })}`;
  }
  return `${count} ${t(locale, 'hub.soldShort')}`;
}

function formatTicketCount(locale: LocaleCode, count: number): string {
  if (locale === 'en') {
    return `${count} ${count === 1 ? 'Ticket' : 'Tickets'}`;
  }
  if (locale === 'ar') {
    if (count === 2) return 'تذكرتان';
    return `${count} ${arabicPluralNoun(count, { one: 'تذكرة', two: 'تذكرتان', few: 'تذاكر', other: 'تذكرة' })}`;
  }
  if (locale === 'tr') {
    return `${count} Bilet`;
  }
  if (locale === 'fr') {
    return `${count} ${count === 1 ? 'Ticket' : 'Tickets'}`;
  }
  if (locale === 'es') {
    return `${count} ${count === 1 ? 'Turno' : 'Turnos'}`;
  }
  if (locale === 'de') {
    return `${count} ${count === 1 ? 'Ticket' : 'Tickets'}`;
  }
  return `${count} ${t(locale, 'hub.tickets')}`;
}

function formatOfTickets(locale: LocaleCode, count: number): string {
  if (locale === 'en') {
    return `of ${count} ${count === 1 ? 'ticket' : 'tickets'}`;
  }
  if (locale === 'ar') {
    if (count === 2) return 'من تذكرتين';
    return `من ${count} ${arabicPluralNoun(count, { one: 'تذكرة', two: 'تذكرتان', few: 'تذاكر', other: 'تذكرة' })}`;
  }
  if (locale === 'fr') {
    return `sur ${count} ${count === 1 ? 'ticket' : 'tickets'}`;
  }
  if (locale === 'es') {
    return `de ${count} ${count === 1 ? 'turno' : 'turnos'}`;
  }
  if (locale === 'de') {
    return `von ${count} ${count === 1 ? 'Ticket' : 'Tickets'}`;
  }
  return `${count} ${t(locale, 'queueOps.ofTickets')}`;
}

function formatLaneCount(locale: LocaleCode, count: number): string {
  if (locale === 'en') {
    return `${count} ${count === 1 ? 'lane' : 'lanes'}`;
  }
  if (locale === 'ar') {
    return `${count} ${arabicPluralNoun(count, { one: 'مسار', two: 'مساران', few: 'مسارات', other: 'مسار' })}`;
  }
  if (locale === 'fr') {
    return `${count} ${count === 1 ? 'voie' : 'voies'}`;
  }
  if (locale === 'es') {
    return `${count} ${count === 1 ? 'carril' : 'carriles'}`;
  }
  if (locale === 'de') {
    return `${count} ${count === 1 ? 'Spur' : 'Spuren'}`;
  }
  return `${count} ${t(locale, 'queueOps.lanes')}`;
}

function formatCallerCount(locale: LocaleCode, count: number): string {
  if (locale === 'en') {
    return `${count} ${count === 1 ? 'caller' : 'callers'}`;
  }
  if (locale === 'ar') {
    return `${count} ${arabicPluralNoun(count, { one: 'منادٍ', two: 'مناديان', few: 'منادين', other: 'منادٍ' })}`;
  }
  if (locale === 'fr') {
    return `${count} ${count === 1 ? 'opérateur' : 'opérateurs'}`;
  }
  if (locale === 'es') {
    return `${count} ${count === 1 ? 'llamador' : 'llamadores'}`;
  }
  if (locale === 'de') {
    return `${count} Aufrufer`;
  }
  return `${count} ${t(locale, 'queueOps.callersUnit')}`;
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
  hubCacheRef,
  cacheOwnerKey = null,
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
      computeHubRangeForPeriod('month', monthStartIsoDate(), todayIsoDate()) ?? {
        fromMs: Date.now() - 30 * 86_400_000,
        toMs: Date.now(),
      }
    );
  });

  const [repPage, setRepPage] = useState<RepPageKey | null>(null);
  const repScrimRef = useRef<HTMLDivElement | null>(null);
  const handleCloseRepPage = useCallback(() => {
    closeFullSheet(repScrimRef.current, () => setRepPage(null));
  }, []);
  const [catalogSort, setCatalogSort] = useState<CatalogSortKey>('qty');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilterKey>('all');
  const [selectedHour, setSelectedHour] = useState<number>(12);

  const initialCacheEntry =
    hubCacheRef?.current.get(`${appliedRange.fromMs}:${appliedRange.toMs}`) ??
    hubCacheRef?.current.get('period:month') ??
    readCachedHubEntry(cacheOwnerKey, 'month') ??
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
      // True Stale-While-Revalidate: show cached data immediately (zero flicker / zero blank screen),
      // then always revalidate in the background so newly completed orders appear right away.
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
        // Only skip network re-fetch when cache was fetched moments ago (< 5s) and not forced.
        if (!force && Date.now() - cached.fetchedAt < HUB_REVALIDATE_MIN_MS) {
          setError(null);
          return;
        }
      } else {
        setLoading(true);
      }
      setError(null);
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
        if (reqSeq === loadSeqRef.current) {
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
      handleCloseRepPage();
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

  useEffect(() => {
    if (!hasOverlay) return;
    const win = window as Window & { __QALART_HANDLE_BACK__?: () => boolean };
    const prevBack = win.__QALART_HANDLE_BACK__;
    const nestedBack = () => closeTopOverlayRef.current();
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

  const handleApplyCustomRange = () => {
    const range = computeHubRangeForPeriod('custom', customFrom, customTo);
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
      const { filename, uri, sizeBytes, savedNative } = await downloadHubXlsxAsync(dataset, locale, sheets);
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
      const a = parseLocalizedNumber(costAmount);
      return Number.isFinite(a) && a > 0 ? Math.round(a * 100) : 0;
    }
    const q = parseLocalizedInt(stockQty);
    const u = parseLocalizedNumber(stockUnitCost);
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

  const totalCostsMinor = (fin?.operationalBurdensMinor ?? 0) + (fin?.stockPurchasesMinor ?? 0);
  const salesMinor = fin?.totalSalesMinor ?? 0;
  const productCostMinor =
    fin?.productCostMinor ??
    (fin ? Math.max(0, fin.costedSalesMinor - fin.productGrossMarginMinor) : 0);
  const dailyCostsMinor = fin?.operationalBurdensMinor ?? 0;
  const totalExpenseMinor = productCostMinor + dailyCostsMinor;
  const trueNetProfitMinor = salesMinor - totalExpenseMinor;
  const netMarginPct = salesMinor > 0 ? Math.round((trueNetProfitMinor / salesMinor) * 100) : 0;
  const coveragePct = Math.round((fin?.marginCoverageRatio ?? 0) * 100);
  const recentRows = burdensData.burdens.slice(0, 3);
  const totalReminderMinor = burdensData.pendingReminders.reduce(
    (sum, r) => sum + (Number(r.amountMinor) || 0),
    0,
  );
  const openRepHistory = (filter: LedgerFilterKey) => {
    setLedgerFilter(filter);
    setRepPage('history');
  };
  const rangeLabel = (() => {
    if (period === 'day') return t(locale, 'hub.periodDay');
    if (period === '7d') return t(locale, 'hub.period7d');
    if (period === '30d') return t(locale, 'hub.period30d');
    if (period === 'month') return t(locale, 'hub.periodMonth');
    return `${customFrom} – ${customTo}`;
  })();

  const repPeriodTabs = (
    <div className="aui-tabs hs-tabs" id="walletTabs">
      {(
        [
          ['day', 'hub.periodDay'],
          ['7d', 'hub.period7d'],
          ['30d', 'hub.period30d'],
          ['month', 'hub.periodMonth'],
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
      <button
        type="button"
        className={`aui-tab${period === 'custom' ? ' active' : ''}`}
        aria-label={t(locale, 'hub.periodCustom')}
        aria-pressed={period === 'custom'}
        onClick={() => handleSelectPeriod('custom')}
      >
        <QIcon name="calendar" size={16} />
      </button>
    </div>
  );

  const renderPeriodFilter = () => (
    <>
      {repPeriodTabs}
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
    </>
  );

  const ledgerListHtml = (rows: BurdenEntry[]) =>
    rows.length === 0 ? (
      <div className="empty-state">
        <div className="empty-art">
          <QScene name="tour_wallet" />
        </div>
        <div className="empty-title">{t(locale, 'hub.noLedgerYet')}</div>
        <div className="empty-text">{t(locale, 'hub.noLedgerBody')}</div>
      </div>
    ) : (
      <div className="card-group">
        {rows.map((b) => (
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
                {b.kind === 'stock_purchase' ? (
                  <>
                    {t(locale, 'hub.stockPurchases')} · {b.quantity ?? 1} ×{' '}
                    <bdi dir="ltr">{formatMoney(b.unitPriceMinor ?? b.amountMinor, currency, locale)}</bdi>
                  </>
                ) : (
                  `${resolveCategoryLabel(b.categoryKey)}${b.isFixedMonthly ? ` · ${t(locale, 'burden.fixedMonthlyTitle')}` : ''}`
                )}
              </span>
            </span>
            <span className="hub-amt num" style={{ color: 'var(--danger)' }}>
              <bdi dir="ltr">-{formatMoney(b.amountMinor, currency, locale)}</bdi>
            </span>
          </button>
        ))}
      </div>
    );

  const repTitle =
    repPage === 'history'
      ? t(locale, 'hub.history')
      : repPage === 'costs'
        ? t(locale, 'hub.burdens')
        : repPage === 'profit'
          ? t(locale, 'hub.profitBreakdown')
          : repPage === 'top'
            ? t(locale, 'hub.topCatalogItems')
            : t(locale, 'hub.tabQueueOps');

  const repSubPageBody = (() => {
    if (repPage === 'history') {
      const showSalesCard =
        (ledgerFilter === 'sales' || ledgerFilter === 'all') && completedTotal > 0;
      const showEmpty =
        (ledgerFilter === 'sales' && completedTotal === 0) ||
        (ledgerFilter === 'all' && completedTotal === 0 && filteredBurdens.length === 0) ||
        ((ledgerFilter === 'burdens' || ledgerFilter === 'stock') && filteredBurdens.length === 0);

      return (
        <div className="qs-page qs-rephistory">
          <div className="qs-chips">
            {(
              [
                ['all', 'hub.filterAll'],
                ['sales', 'hub.sales'],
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
          {showSalesCard && (
            <div className="card bm-card" style={{ marginBottom: filteredBurdens.length > 0 ? 12 : 0 }}>
              <div className="bm-card-head">
                <h3 className="bm-card-title">{t(locale, 'hub.sales')}</h3>
                <span className="bm-card-chip num">
                  <bdi dir="ltr">{formatMoney(fin?.totalSalesMinor ?? 0, currency, locale)}</bdi>
                </span>
              </div>
              <div className="bm-legend">
                <span>
                  {formatTicketCount(locale, completedTotal)} · {t(locale, 'hub.trueAov')}{' '}
                  <b className="num">
                    <bdi dir="ltr">{formatMoney(fin?.trueAovMinor ?? 0, currency, locale)}</bdi>
                  </b>
                </span>
              </div>
            </div>
          )}
          {showEmpty
            ? ledgerListHtml([])
            : ledgerFilter !== 'sales' && filteredBurdens.length > 0
              ? ledgerListHtml(filteredBurdens)
              : null}
        </div>
      );
    }

    if (repPage === 'costs') {
      return (
        <div className="qs-page qs-repcosts">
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
                        <bdi dir="ltr">{formatMoney(cat.amountMinor, currency, locale)}</bdi>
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
          <div className="qs-group" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="qs-row aui-ripple"
              onClick={() => openRepHistory('stock')}
            >
              <span className="qs-row-ico">
                <QIcon name="store" size={20} />
              </span>
              <span className="qs-row-lbl">{t(locale, 'hub.stockPurchases')}</span>
              <span className="qs-row-val num">
                <bdi dir="ltr">{formatMoney(fin?.stockPurchasesMinor ?? 0, currency, locale)}</bdi>
              </span>
              <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
            </button>
          </div>
          <div className="card bm-card" id="hubGrossMarginCard">
            <div className="bm-card-head">
              <h3 className="bm-card-title">{t(locale, 'hub.productGrossMargin')}</h3>
              <span className="bm-card-chip num">
                <bdi dir="ltr">{formatMoney(fin?.productGrossMarginMinor ?? 0, currency, locale)}</bdi>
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
          <div className="qs-save">
            <button type="button" className="btn forest aui-ripple block" onClick={openCostSheet}>
              <QIcon name="plus" size={15} /> {t(locale, 'hub.logCost')}
            </button>
          </div>
        </div>
      );
    }

    if (repPage === 'profit') {
      const isProfitEmpty = salesMinor === 0 && totalExpenseMinor === 0;
      const donutR = 90;
      const donutC = 2 * Math.PI * donutR;
      const profitSlice = Math.max(0, trueNetProfitMinor);
      const costSlice = totalExpenseMinor;
      const donutTotal = profitSlice + costSlice;
      const profitPct = donutTotal > 0 ? Math.round((profitSlice / donutTotal) * 100) : 0;
      const costPct = donutTotal > 0 ? 100 - profitPct : 0;
      const netProfitDisplay = `${trueNetProfitMinor > 0 ? '+' : ''}${formatMoney(trueNetProfitMinor, currency, locale)}`;
      const donutValFontSize =
        netProfitDisplay.length >= 14
          ? 12.5
          : netProfitDisplay.length >= 11
            ? 14.5
            : netProfitDisplay.length >= 8
              ? 17.5
              : 22;

      const rawSegments = [
        { key: 'profit', value: profitSlice, color: '#2A7A4E', label: t(locale, 'hub.profitShort'), pct: profitPct },
        { key: 'cost', value: costSlice, color: '#D64545', label: t(locale, 'hub.costShort'), pct: costPct },
      ];
      const activeSegs = rawSegments.filter((s) => s.value > 0);
      const visibleSegs =
        donutTotal > 0
          ? activeSegs.filter((s) => (s.value / donutTotal) * donutC >= 3)
          : [];
      const gapPx = visibleSegs.length > 1 ? 2 : 0;
      const visibleTotal = visibleSegs.reduce((sum, s) => sum + s.value, 0);
      let runningOffset = 0;
      const donutArcs =
        visibleTotal > 0
          ? visibleSegs.map((s) => {
              const rawLen = (s.value / visibleTotal) * donutC;
              const segLen = Math.max(0, rawLen - gapPx);
              const offset = -(runningOffset + gapPx / 2);
              runningOffset += rawLen;
              return { ...s, segLen, offset };
            })
          : [];

      return (
        <div className="qs-page qs-repprofit" data-testid="hub-profit-page">
          {renderPeriodFilter()}
          <div className="card bm-donut-card" data-testid="hub-profit-donut">
            <div className="bm-donut-wrap">
              <svg
                className="bm-donut-svg"
                viewBox="0 0 224 224"
                role="img"
                aria-label={t(locale, 'hub.profitBreakdown')}
              >
                <circle className="bm-donut-track" cx={112} cy={112} r={donutR} fill="none" strokeWidth={18} />
                {donutArcs.map((arc) => (
                  <circle
                    key={arc.key}
                    className="bm-donut-seg"
                    cx={112}
                    cy={112}
                    r={donutR}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth={18}
                    strokeDasharray={`${arc.segLen.toFixed(2)} ${donutC.toFixed(2)}`}
                    strokeDashoffset={arc.offset.toFixed(2)}
                    transform="rotate(-90 112 112)"
                  />
                ))}
              </svg>
              <div className="bm-donut-center">
                <span className="bm-donut-kicker">{t(locale, 'hub.trueNetProfit')}</span>
                <strong
                  className={`bm-donut-val num${trueNetProfitMinor < 0 ? ' is-loss' : ''}`}
                  style={{ fontSize: donutValFontSize }}
                >
                  <bdi dir="ltr">{netProfitDisplay}</bdi>
                </strong>
                <span className="bm-donut-margin num">
                  {salesMinor > 0 ? (
                    <>
                      <bdi dir="ltr">{netMarginPct}%</bdi> {t(locale, 'hub.netMargin')}
                    </>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
            </div>
            {isProfitEmpty ? (
              <p className="bm-note" style={{ textAlign: 'center', marginTop: 12 }}>
                {t(locale, 'hub.noProfitData')}
              </p>
            ) : (
              <div className="bm-donut-legend">
                {rawSegments.map((seg) => (
                  <div key={seg.key} className="bm-dl-item">
                    <span className="bm-dl-top">
                      <i className="bm-dl-dot" style={{ background: seg.color }} />
                      <span>{seg.label}</span>
                    </span>
                    <span className="bm-dl-amt num">
                      <bdi dir="ltr">{formatMoney(seg.value, currency, locale)}</bdi>
                    </span>
                    <span className="bm-dl-pct num">
                      <bdi dir="ltr">{seg.pct}%</bdi>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {!isProfitEmpty && (
            <div className="card bm-pl-card" data-testid="hub-profit-waterfall">
              <div className="bm-pl-row">
                <span className="bm-pl-left">
                  <span className="bm-pl-sign is-profit" aria-hidden="true">+</span>
                  <span className="bm-pl-label">{t(locale, 'hub.sales')}</span>
                </span>
                <span className="bm-pl-amt num">
                  <bdi dir="ltr">{formatMoney(salesMinor, currency, locale)}</bdi>
                </span>
              </div>
              <div className="bm-pl-row">
                <span className="bm-pl-left">
                  <span className="bm-pl-sign is-cost" aria-hidden="true">−</span>
                  <span className="bm-pl-label">
                    {t(locale, 'hub.productCost')}
                    {salesMinor > 0 && coveragePct < 100 && (
                      <span className="chip num">{coveragePct}% {t(locale, 'hub.costCoverage')}</span>
                    )}
                  </span>
                </span>
                <span className="bm-pl-amt is-cost num">
                  <bdi dir="ltr">−{formatMoney(productCostMinor, currency, locale)}</bdi>
                </span>
              </div>
              <button
                type="button"
                className="bm-pl-row aui-ripple"
                onClick={() => setRepPage('costs')}
              >
                <span className="bm-pl-left">
                  <span className="bm-pl-sign is-cost" aria-hidden="true">−</span>
                  <span className="bm-pl-label">{t(locale, 'hub.dailyCosts')}</span>
                </span>
                <span className="bm-pl-amt is-cost num">
                  <bdi dir="ltr">−{formatMoney(dailyCostsMinor, currency, locale)}</bdi>
                  <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
                </span>
              </button>
              <div className={`bm-pl-row is-total${trueNetProfitMinor < 0 ? ' is-loss' : ''}`}>
                <span className="bm-pl-left">
                  <span
                    className={`bm-pl-sign${trueNetProfitMinor < 0 ? ' is-cost' : ' is-profit'}`}
                    aria-hidden="true"
                  >
                    =
                  </span>
                  <span className="bm-pl-label">{t(locale, 'hub.trueNetProfit')}</span>
                </span>
                <span className={`bm-pl-amt num${trueNetProfitMinor < 0 ? ' is-cost' : ' is-profit'}`}>
                  <bdi dir="ltr">
                    {trueNetProfitMinor > 0 ? '+' : ''}
                    {formatMoney(trueNetProfitMinor, currency, locale)}
                  </bdi>
                </span>
              </div>
            </div>
          )}

          <div className="qs-save">
            <button type="button" className="btn forest aui-ripple block" onClick={openCostSheet}>
              <QIcon name="plus" size={15} /> {t(locale, 'hub.logCost')}
            </button>
          </div>
        </div>
      );
    }

    if (repPage === 'top') {
      if (sortedTopItems.length === 0) {
        return (
          <div className="qs-page qs-reptop">
            {renderPeriodFilter()}
            <div className="empty-state">
              <div className="empty-art">
                <QScene name="tour_wallet" />
              </div>
              <div className="empty-title">{t(locale, 'hub.noLedgerYet')}</div>
            </div>
          </div>
        );
      }
      const totalMetric = sortedTopItems.reduce(
        (sum, x) =>
          sum +
          (catalogSort === 'revenue'
            ? Math.max(0, x.revenueMinor)
            : catalogSort === 'margin'
              ? Math.max(0, x.grossMarginMinor ?? 0)
              : Math.max(0, x.unitsSold)),
        0,
      );
      return (
        <div className="qs-page qs-reptop">
          {renderPeriodFilter()}
          <div className="aui-tabs bm-top-sort" id="bmTopSort" style={{ marginBottom: 12 }}>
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
          <div className="card hs-top bm-top">
            {sortedTopItems.slice(0, 12).map((item, i) => {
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
              const hasMargin = item.hasCostPrice && item.grossMarginMinor !== null;
              const itemCostMinor = hasMargin
                ? Math.max(0, item.revenueMinor - (item.grossMarginMinor ?? 0))
                : 0;
              const itemMarginPct =
                hasMargin && item.revenueMinor > 0
                  ? Math.round(((item.grossMarginMinor ?? 0) / item.revenueMinor) * 100)
                  : null;
              const secondaryPctText =
                itemMarginPct !== null
                  ? `${itemMarginPct}%`
                  : totalMetric > 0
                    ? `${Math.round((Math.max(0, curVal) / totalMetric) * 100)}%`
                    : null;
              const isNegativeItemMargin = itemMarginPct !== null && itemMarginPct < 0;
              return (
                <div key={item.itemId} className="hs-top-row">
                  <span className={`q-thumb ${tones[i % tones.length]}`} style={{ width: 42, height: 42 }}>
                    <QFoodArt name={(item.foodArt ?? 'coffee_cup') as 'coffee_cup'} size={30} />
                    {i < 3 && <span className="bm-rank num">{i + 1}</span>}
                  </span>
                  <span className="hs-top-mid">
                    <span className="hs-top-name">{item.name}</span>
                    <span className="hs-top-sub num">
                      {catalogSort === 'qty' && (
                        <>
                          <bdi dir="ltr">{formatMoney(item.revenueMinor, currency, locale)}</bdi>
                          {hasMargin && (
                            <>
                              {' · '}
                              {t(locale, 'hub.profitShort')}{' '}
                              <bdi dir="ltr">{formatMoney(item.grossMarginMinor ?? 0, currency, locale)}</bdi>
                            </>
                          )}
                        </>
                      )}
                      {catalogSort === 'revenue' && (
                        <>
                          {formatSoldCount(locale, item.unitsSold)}
                          {hasMargin && (
                            <>
                              {' · '}
                              {t(locale, 'hub.costShort')}{' '}
                              <bdi dir="ltr">{formatMoney(itemCostMinor, currency, locale)}</bdi>
                            </>
                          )}
                        </>
                      )}
                      {catalogSort === 'margin' &&
                        (!hasMargin ? (
                          t(locale, 'hub.noCostPrice')
                        ) : (
                          <>
                            {formatSoldCount(locale, item.unitsSold)} · {t(locale, 'hub.costShort')}{' '}
                            <bdi dir="ltr">{formatMoney(itemCostMinor, currency, locale)}</bdi>
                          </>
                        ))}
                    </span>
                    <span className="hs-top-track">
                      <i style={{ width: `${pct}%` }} />
                    </span>
                  </span>
                  <span className="hs-top-end">
                    {catalogSort === 'qty' && (
                      <b className="num">{formatSoldCount(locale, item.unitsSold)}</b>
                    )}
                    {catalogSort === 'revenue' && (
                      <b className="num">
                        <bdi dir="ltr">{formatMoney(item.revenueMinor, currency, locale)}</bdi>
                      </b>
                    )}
                    {catalogSort === 'margin' && (
                      <b
                        className={`num${
                          hasMargin
                            ? (item.grossMarginMinor ?? 0) < 0
                              ? ' is-loss'
                              : ' is-profit'
                            : ''
                        }`}
                      >
                        <bdi dir="ltr">
                          {hasMargin
                            ? formatMoney(item.grossMarginMinor ?? 0, currency, locale)
                            : '—'}
                        </bdi>
                      </b>
                    )}
                    <span className={`num${isNegativeItemMargin ? ' is-loss' : ''}`}>
                      {secondaryPctText !== null ? (
                        <bdi dir="ltr">{secondaryPctText}</bdi>
                      ) : (
                        '—'
                      )}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="card bm-card" style={{ marginTop: 12 }}>
            <div className="bm-card-head">
              <h3 className="bm-card-title">{t(locale, 'hub.orderedVsEmpty')}</h3>
              <span className="bm-card-chip num">
                {t(locale, 'hub.trueAov')}{' '}
                <bdi dir="ltr">{formatMoney(fin?.trueAovMinor ?? 0, currency, locale)}</bdi>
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
        </div>
      );
    }

    return (
      <div className="qs-page qs-repqueue">
        <div className="q-tk hs-tk qo-hero" id="queueOpsHero">
          <div className="q-tk-head hs-head">
            <div className="hs-main">
              <div className="hs-label">
                {t(locale, 'queueOps.avgWait')} · {ops?.queueName ?? storeName}
              </div>
              <div className="hs-amount num">
                <bdi dir={getLocaleDirection(locale)}>
                  {formatDurationMinutes(ops?.avgWaitSeconds ?? 0, locale)}
                </bdi>
              </div>
              <div className="hs-metarow">
                <span className="hs-delta num">
                  {t(locale, 'queueOps.avgService')}{' '}
                  <bdi dir={getLocaleDirection(locale)}>
                    {formatDurationMinutes(ops?.avgServiceSeconds ?? 0, locale)}
                  </bdi>
                </span>
                <span className="hs-delta num">
                  {ops?.servedCount ?? 0} {t(locale, 'queueOps.served')}
                </span>
              </div>
            </div>
            <div className="hs-goal">
              <span className="hs-ring">
                <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
                  <circle cx="42" cy="42" r="32" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="8" />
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
                {formatOfTickets(locale, opsTotal)}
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
            <div className="hs-cols dense" dir="ltr">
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
            <span className="hs-ico bg-mint"><QIcon name="check" size={18} /></span>
            <span className="hs-tile-txt">
              <span>{t(locale, 'queueOps.served')}</span>
              <strong className="num">{ops?.servedCount ?? 0}</strong>
            </span>
          </div>
          <div className="hs-tile">
            <span className="hs-ico bg-butter"><QIcon name="clock" size={18} /></span>
            <span className="hs-tile-txt">
              <span>{t(locale, 'queueOps.noShow')}</span>
              <strong className="num">{ops?.noShowCount ?? 0}</strong>
            </span>
          </div>
          <div className="hs-tile">
            <span className="hs-ico bg-peach"><QIcon name="close" size={18} /></span>
            <span className="hs-tile-txt">
              <span>{t(locale, 'queueOps.cancelled')}</span>
              <strong className="num">{ops?.cancelledCount ?? 0}</strong>
            </span>
          </div>
          <div className="hs-tile">
            <span className="hs-ico bg-sky"><QIcon name="ticket" size={18} /></span>
            <span className="hs-tile-txt">
              <span>{t(locale, 'queueOps.enRoute')}</span>
              <strong className="num">{ops?.enRouteCount ?? 0}</strong>
            </span>
          </div>
        </div>

        <div className="bm-sec-head">
          <h3 className="bm-sec-title">{t(locale, 'queueOps.subQueues')}</h3>
          <span className="bm-col-chip num">
            {formatLaneCount(locale, ops?.subQueueDistribution.length ?? 0)}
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
                      {t(locale, 'queueOps.avgWait')}{' '}
                      <bdi dir={getLocaleDirection(locale)}>
                        {formatDurationMinutes(sq.avgWaitSeconds, locale)}
                      </bdi>
                    </span>
                    <span className="qo-row-val num">
                      {formatTicketCount(locale, sq.ticketCount)}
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
            {formatCallerCount(locale, ops?.callerIdentityStats.length ?? 0)}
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
                      {t(locale, 'queueOps.avgService')}{' '}
                      <bdi dir={getLocaleDirection(locale)}>
                        {formatDurationMinutes(caller.avgServiceSeconds, locale)}
                      </bdi>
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
      </div>
    );
  })();

  return (
    <div className="screen bm-hub" id="screen-account">
      {!repPage && (
        <>
          {renderPeriodFilter()}

          {error && (
            <div
              className="form-err"
              role="alert"
              style={{
                marginBottom: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>{error}</span>
              <button
                type="button"
                className="btn soft sm"
                disabled={loading}
                onClick={() => void loadHub(appliedRange, true)}
              >
                {t(locale, 'common.retry')}
              </button>
            </div>
          )}
          {notice && (
            <div className="card bm-card" role="status" style={{ marginBottom: 10 }}>
              <span className="row-sub">{notice}</span>
            </div>
          )}

          {/* 1:1 qalart-app.html repHero */}
          <div className="q-tk hs-tk" id="hubWallet">
            <div className="q-tk-head hs-head">
              <div className="hs-main" style={{ width: '100%' }}>
                <div className="hs-label">
                  {t(locale, 'hub.netCashProfit')} · {rangeLabel}
                </div>
                <div
                  className="hs-amount num aui-num"
                  id="hubProfit"
                  style={(() => {
                    const txt = `${netProfit > 0 ? '+' : ''}${formatMoney(netProfit, currency, locale)}`;
                    if (txt.length >= 15) return { fontSize: 24 };
                    if (txt.length >= 12) return { fontSize: 29 };
                    if (txt.length >= 10) return { fontSize: 33 };
                    return undefined;
                  })()}
                >
                  <bdi dir="ltr">
                    {netProfit > 0 ? '+' : ''}
                    {formatMoney(netProfit, currency, locale)}
                  </bdi>
                </div>
                <div className="hs-metarow">
                  <span className="hs-delta num">
                    {formatTicketCount(locale, completedTotal)}
                  </span>
                </div>
                <button
                  type="button"
                  className="qs-goal"
                  aria-label={t(locale, 'goal.editAria')}
                  onClick={openGoalSheet}
                >
                  {goalMinor ? (
                    <>
                      <span className="qs-goal-bar">
                        <i style={{ width: `${Math.min(100, goalPct)}%` }} />
                      </span>
                      <span className="num">
                        {goalPct}% {t(locale, 'goal.ofLabel')}{' '}
                        <bdi dir="ltr">{formatMoney(goalMinor, currency, locale)}</bdi>
                      </span>
                    </>
                  ) : (
                    <span>{t(locale, 'goal.setPrompt')}</span>
                  )}
                </button>
              </div>
            </div>
            <div className="q-tk-tear" aria-hidden="true" />
            <div className="q-tk-body">
              {trendPoints.length > 0 ? (
                <div className="hs-cols" dir="ltr">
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
                <div className="bm-bd-empty">
                  {loading ? t(locale, 'operator.storeSyncing') : t(locale, 'hub.noLedgerYet')}
                </div>
              )}
            </div>
          </div>

          {/* 1:1 qalart-app.html .qs-stats */}
          <div className="qs-stats">
            <button
              type="button"
              className="qs-stat"
              onClick={() => openRepHistory('sales')}
            >
              <span>{t(locale, 'hub.sales')}</span>
              {(() => {
                const val = formatMoney(fin?.totalSalesMinor ?? 0, currency, locale);
                const cls = priceFontScaleClass(val);
                return (
                  <strong className={`num${cls ? ` ${cls}` : ''}`} title={val}>
                    <bdi dir="ltr">{val}</bdi>
                  </strong>
                );
              })()}
            </button>
            <button
              type="button"
              className="qs-stat"
              onClick={() => setRepPage('costs')}
            >
              <span>{t(locale, 'hub.burdens')}</span>
              {(() => {
                const val = formatMoney(totalCostsMinor, currency, locale);
                const cls = priceFontScaleClass(val);
                return (
                  <strong className={`num${cls ? ` ${cls}` : ''}`} title={val}>
                    <bdi dir="ltr">{val}</bdi>
                  </strong>
                );
              })()}
            </button>
          </div>

          {/* Compact optional cost suggestion */}
          {suggestedCost && (
            <div className="qs-due" id="bmCostSuggestion">
              <span className="qs-due-txt">
                <b>{t(locale, 'hub.suggestedCostTitle')}</b>
                <small className="num">
                  {suggestedCost.itemName} ·{' '}
                  <bdi dir="ltr">{formatMoney(suggestedCost.suggestedCostPriceMinor, currency, locale)}</bdi>
                </small>
              </span>
              <button
                type="button"
                className="qs-link muted"
                onClick={() => setSuggestedCost(null)}
              >
                {t(locale, 'hub.notNow')}
              </button>
              <button
                type="button"
                className="qs-pill"
                disabled={busy}
                onClick={handleApplySuggestedCost}
              >
                {t(locale, 'hub.suggestedCostApply')}
              </button>
            </div>
          )}

          {/* 1:1 qalart-app.html repDue (compact confirmation reminders, never auto-logged) */}
          {burdensData.pendingReminders.length > 0 && (
            <div className="qs-due" id="bmReminder" data-reminder-id={burdensData.pendingReminders[0]!.id}>
              <span className="qs-due-txt">
                <b>{t(locale, 'hub.monthlyDueTitle')}</b>
                <small className="num">
                  <bdi dir="ltr">{formatMoney(totalReminderMinor, currency, locale)}</bdi>
                </small>
              </span>
              <button
                type="button"
                className="qs-link muted"
                disabled={busy}
                onClick={() => handleDismissReminder(burdensData.pendingReminders[0]!.id)}
              >
                {t(locale, 'hub.notNow')}
              </button>
              <button
                type="button"
                className="qs-pill"
                disabled={busy}
                onClick={() => handleConfirmReminder(burdensData.pendingReminders[0]!.id)}
              >
                {t(locale, 'hub.confirmAndLog')}
              </button>
            </div>
          )}

          {/* 1:1 qalart-app.html .qs-group (drill-down pages) */}
          <div className="qs-group aui-stagger">
            <button
              type="button"
              className="qs-row aui-ripple"
              data-testid="hub-open-profit-btn"
              onClick={() => setRepPage('profit')}
            >
              <span className="qs-row-ico">
                <svg
                  width={20}
                  height={20}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
                  <path d="M22 12A10 10 0 0 0 12 2v10z" />
                </svg>
              </span>
              <span className="qs-row-lbl">{t(locale, 'hub.profitBreakdown')}</span>
              <span className={`qs-row-val num${trueNetProfitMinor < 0 ? ' is-loss' : ''}`}>
                <bdi dir="ltr">
                  {trueNetProfitMinor > 0 ? '+' : ''}
                  {formatMoney(trueNetProfitMinor, currency, locale)}
                </bdi>
              </span>
              <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
            </button>
            <button
              type="button"
              className="qs-row aui-ripple"
              onClick={() => setRepPage('top')}
            >
              <span className="qs-row-ico">
                <QIcon name="bag" size={20} />
              </span>
              <span className="qs-row-lbl">{t(locale, 'hub.topCatalogItems')}</span>
              <span className="qs-row-val num">
                {sortedTopItems.length > 0 ? sortedTopItems.length : ''}
              </span>
              <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
            </button>
            <button
              type="button"
              className="qs-row aui-ripple"
              onClick={() => setRepPage('queue')}
            >
              <span className="qs-row-ico">
                <QIcon name="clock" size={20} />
              </span>
              <span className="qs-row-lbl">{t(locale, 'hub.tabQueueOps')}</span>
              <span className="qs-row-val num">
                {ops?.servedCount ?? 0} {t(locale, 'queueOps.served')}
              </span>
              <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
            </button>
          </div>

          {/* 1:1 qalart-app.html Recent (max 3 rows, ONLY when non-empty) */}
          {recentRows.length > 0 && (
            <>
              <div className="qs-sec">
                <h3>{t(locale, 'hub.history')}</h3>
                <button
                  type="button"
                  className="qs-link"
                  onClick={() => openRepHistory('all')}
                >
                  {t(locale, 'hub.seeAll')}
                </button>
              </div>
              {ledgerListHtml(recentRows)}
            </>
          )}
        </>
      )}

      {/* Full-screen Report Sub-Pages (STRICT 1:1 qalart-app.html openSheet(..., page): covers top bar & bottom nav!) */}
      {repPage && (
        <div
          ref={repScrimRef}
          className="q-scrim full open"
          aria-label={repTitle}
          data-testid={`rep-page-${repPage}`}
        >
          <div className="q-sheet full open">
            <div className="sub-top full-top" data-page={`rep${repPage}`}>
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.back')}
                onClick={handleCloseRepPage}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <h3 className="sub-title">{repTitle}</h3>
              <span className="sub-spacer" />
            </div>
            {repSubPageBody}
          </div>
        </div>
      )}

      {/* Bottom Sheets (STRICT 1:1 qalart-app.html: .q-scrim + .q-sheet + .sheet-grip + .sheet-head, ZERO × close buttons!) */}
      {sheet && (
        <div
          className="q-scrim open"
          style={{ zIndex: 910 }}
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet open" onClick={(e) => e.stopPropagation()}>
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
                                {p.kind === 'stock_purchase' ? (
                                  <>
                                    {p.quantity ?? 1} ×{' '}
                                    <bdi dir="ltr">{formatMoney(p.unitPriceMinor ?? p.amountMinor, currency, locale)}</bdi>
                                  </>
                                ) : (
                                  <bdi dir="ltr">{formatMoney(p.amountMinor, currency, locale)}</bdi>
                                )}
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
                          <ImeInput
                            className="input"
                            maxLength={BURDEN_LIMITS.maxCustomCategoryName}
                            placeholder={t(locale, 'burden.customCatPlaceholder')}
                            value={newCustomCatName}
                            onValueChange={(next) => setNewCustomCatName(next)}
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
                        <ImeInput
                          id="expName"
                          className="input"
                          maxLength={BURDEN_LIMITS.maxTitle}
                          placeholder={t(locale, 'burden.namePlaceholder')}
                          value={costTitle}
                          onValueChange={(next) => setCostTitle(next)}
                        />
                      </div>

                      <div className="form-2">
                        <div className="field">
                          <label className="label" htmlFor="expAmount">
                            {t(locale, 'burden.amountLabel')} ({currency})
                          </label>
                          <input
                            id="expAmount"
                            className="input num"
                            type="text"
                            dir="ltr"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={costAmount}
                            onChange={(e) =>
                              setCostAmount(
                                normalizeLocalizedNumber(e.target.value, { allowDecimal: true }),
                              )
                            }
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
                            type="text"
                            dir="ltr"
                            inputMode="numeric"
                            value={dueDay}
                            onChange={(e) =>
                              setDueDay(
                                normalizeLocalizedNumber(e.target.value, { allowDecimal: false }),
                              )
                            }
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
                            type="text"
                            dir="ltr"
                            inputMode="numeric"
                            value={stockQty}
                            onChange={(e) =>
                              setStockQty(
                                normalizeLocalizedNumber(e.target.value, { allowDecimal: false }),
                              )
                            }
                          />
                        </div>
                        <div className="field">
                          <label className="label" htmlFor="expUnitCost">
                            {t(locale, 'burden.unitPriceLabel')} ({currency})
                          </label>
                          <input
                            id="expUnitCost"
                            className="input num"
                            type="text"
                            dir="ltr"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={stockUnitCost}
                            onChange={(e) =>
                              setStockUnitCost(
                                normalizeLocalizedNumber(e.target.value, { allowDecimal: true }),
                              )
                            }
                          />
                        </div>
                      </div>

                      <div className="field">
                        <label className="label" htmlFor="expStockName">
                          {t(locale, 'burden.nameLabel')}
                        </label>
                        <ImeInput
                          id="expStockName"
                          className="input"
                          maxLength={BURDEN_LIMITS.maxTitle}
                          placeholder={t(locale, 'burden.namePlaceholder')}
                          value={costTitle}
                          onValueChange={(next) => setCostTitle(next)}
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
                    <ImeInput
                      id="expNote"
                      className="input"
                      maxLength={BURDEN_LIMITS.maxNote}
                      placeholder={t(locale, 'burden.notePlaceholder')}
                      value={costNote}
                      onValueChange={(next) => setCostNote(next)}
                    />
                  </div>

                  <div className="exp-total">
                    <div className="exp-formula">
                      <span>
                        {costMode === 'operational' ? (
                          `${t(locale, 'burden.modeOperational')} · ${resolveCategoryLabel(catKey)}`
                        ) : (
                          <>
                            {stockQty || 0} ×{' '}
                            <bdi dir="ltr">
                              {formatMoney(Math.round((parseLocalizedNumber(stockUnitCost) || 0) * 100), currency, locale)}
                            </bdi>
                          </>
                        )}
                      </span>
                      <strong className="num">
                        {costMode === 'operational' ? t(locale, 'burden.directAmount') : `${stockQty || 0}`}
                      </strong>
                    </div>
                    <div className="exp-grand">
                      <span>{t(locale, 'burden.totalLabel')}</span>
                      <strong className="num">
                        <bdi dir="ltr">{formatMoney(liveTotalMinor, currency, locale)}</bdi>
                      </strong>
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

                  <div className="qs-save">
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
                      type="text"
                      dir="ltr"
                      inputMode="decimal"
                      placeholder="0"
                      value={goalInput}
                      onChange={(e) =>
                        setGoalInput(
                          normalizeLocalizedNumber(e.target.value, { allowDecimal: true }),
                        )
                      }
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

            {sheet.kind === 'export_progress' && (() => {
              const r = 52;
              const c = 2 * Math.PI * r;
              const offset = c - (Math.max(0, Math.min(100, sheet.progress)) / 100) * c;
              return (
                <>
                  <div className="sheet-head">
                    <h3 className="sheet-title">{t(locale, 'export.sheetTitle')}</h3>
                  </div>
                  <div
                    className="sheet-body"
                    data-testid="export-progress-view"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                      padding: '18px 8px 12px',
                      gap: 14,
                    }}
                  >
                    <div style={{ position: 'relative', width: 132, height: 132 }}>
                      <svg viewBox="0 0 128 128" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                        <circle
                          cx="64"
                          cy="64"
                          r={r}
                          fill="none"
                          stroke="var(--well)"
                          strokeWidth="10"
                        />
                        <circle
                          cx="64"
                          cy="64"
                          r={r}
                          fill="none"
                          stroke={sheet.error ? 'var(--danger)' : 'var(--forest)'}
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray={c}
                          strokeDashoffset={offset}
                          style={{ transition: 'stroke-dashoffset 220ms ease' }}
                        />
                      </svg>
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 2,
                        }}
                      >
                        {sheet.done ? (
                          <>
                            <span style={{ color: 'var(--forest)' }}>
                              <QIcon name="check" size={32} />
                            </span>
                            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 12, color: 'var(--forest-deep)' }}>
                              {t(locale, 'common.done')}
                            </span>
                          </>
                        ) : sheet.error ? (
                          <span style={{ color: 'var(--danger)' }}>
                            <QIcon name="warning" size={30} />
                          </span>
                        ) : (
                          <span
                            className="num"
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontWeight: 800,
                              fontSize: 26,
                              color: 'var(--ink)',
                            }}
                          >
                            {Math.round(sheet.progress)}%
                          </span>
                        )}
                      </div>
                    </div>

                    {sheet.done ? (
                      <>
                        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 17, color: 'var(--ink)' }}>
                          {t(locale, 'export.downloaded')}
                        </div>
                        <div
                          className="card well"
                          style={{
                            width: '100%',
                            padding: '12px 14px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            textAlign: 'start',
                          }}
                        >
                          <span
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 12,
                              background: 'var(--mint)',
                              color: 'var(--forest-deep)',
                              display: 'grid',
                              placeItems: 'center',
                              flex: '0 0 38px',
                            }}
                          >
                            <QIcon name="download" size={18} />
                          </span>
                          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <strong
                              style={{
                                fontSize: 13,
                                color: 'var(--ink)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {sheet.filename}
                            </strong>
                            <span className="q-meta num" style={{ fontSize: 11.5 }}>
                              {t(locale, 'export.savedFolder')}
                              {sheet.sizeBytes && sheet.sizeBytes > 0
                                ? ` · ${Math.max(1, Math.round(sheet.sizeBytes / 1024))} KB`
                                : ''}
                            </span>
                          </span>
                        </div>
                        {sheet.truncated && (
                          <div className="info-banner butter" role="status" style={{ marginBottom: 0 }}>
                            {t(locale, 'export.truncated')}
                          </div>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', marginTop: 4 }}>
                          {sheet.savedNative && Capacitor.isNativePlatform() && (
                            <button
                              type="button"
                              className="btn forest aui-ripple block"
                              style={{ width: '100%' }}
                              onClick={() => {
                                void openNativeDownloadedFile({
                                  uri: sheet.uri,
                                  mimeType: XLSX_MIME,
                                });
                              }}
                            >
                              {t(locale, 'export.openFile')}
                            </button>
                          )}
                          <button
                            type="button"
                            className={
                              sheet.savedNative && Capacitor.isNativePlatform()
                                ? 'btn soft aui-ripple block'
                                : 'btn forest aui-ripple block'
                            }
                            style={{ width: '100%' }}
                            onClick={() => setSheet(null)}
                          >
                            {t(locale, 'common.done')}
                          </button>
                        </div>
                      </>
                    ) : sheet.error ? (
                      <>
                        <div className="form-err" role="alert" style={{ display: 'block' }}>
                          {sheet.error}
                        </div>
                        <button
                          type="button"
                          className="btn soft aui-ripple block"
                          style={{ width: '100%' }}
                          onClick={() => setSheet({ kind: 'export' })}
                        >
                          {t(locale, 'common.back')}
                        </button>
                      </>
                    ) : (
                      <div className="q-meta">{t(locale, 'export.saving')}</div>
                    )}
                  </div>
                </>
              );
            })()}

            {sheet.kind === 'delete' && (
              <>
                <div className="sheet-head">
                  <h3 className="sheet-title">{t(locale, 'hub.deleteEntry')}</h3>
                </div>
                <div className="sheet-body">
                  <div className="card well" style={{ marginBottom: 12 }}>
                    <strong>{sheet.burden.title}</strong>
                    <div className="row-sub num">
                      <bdi dir="ltr">-{formatMoney(sheet.burden.amountMinor, currency, locale)}</bdi>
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
