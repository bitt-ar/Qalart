import {
  BURDEN_LIMITS,
  EXPORT_SHEET_IDS,
  type ExportSheetId,
  type HubExportResponse,
  type LocaleCode,
} from './domain.js';

/**
 * Pure TypeScript, zero-dependency, CSP-safe OOXML (.xlsx) workbook builder.
 *
 * SECURITY INVARIANTS:
 * - Numeric/monetary values are ALWAYS emitted strictly as `<c t="n"><v>...</v></c>`.
 * - Every user-controlled text value is ALWAYS emitted strictly as explicit inline string
 *   `<c t="inlineStr"><is><t xml:space="preserve">...</t></is></c>` with XML escaping and
 *   illegal XML 1.0 control-char removal — NEVER `<f>` formula tags and NEVER apostrophe
 *   prefixing, so strings like `=CMD|' /C calc'!A0`, `+1+1`, `-2+3`, `@SUM(A1)` remain exact
 *   literal text without Excel formula execution or apostrophe corruption.
 * - When `locale === 'ar'`, every worksheet includes `<sheetView rightToLeft="1" workbookViewId="0"/>`.
 */

export type XlsxCell =
  | { type: 's'; value: string; style?: number }
  | { type: 'n'; value: number; style?: number };

export interface XlsxSheetSpec {
  id: string;
  name: string;
  rows: XlsxCell[][];
  colWidths?: number[];
}

export interface BuildHubXlsxOptions {
  data: HubExportResponse;
  locale: LocaleCode;
  sheets?: readonly ExportSheetId[];
  labels?: Partial<HubXlsxLabels>;
}

export interface HubXlsxLabels {
  sheetExec: string;
  sheetQueue: string;
  sheetSales: string;
  sheetBurdens: string;
  sheetCatalog: string;
  sheetTrend: string;
  metric: string;
  value: string;
  currency: string;
  store: string;
  periodStart: string;
  periodEnd: string;
  totalSales: string;
  operationalBurdens: string;
  stockPurchases: string;
  totalCosts: string;
  netCashProfit: string;
  productGrossMargin: string;
  marginCoverage: string;
  dailyFixedOverhead: string;
  monthlyGoal: string;
  completedTickets: string;
  orderedTickets: string;
  emptyTickets: string;
  trueAov: string;
  served: string;
  noShow: string;
  cancelled: string;
  enRoute: string;
  avgWaitSec: string;
  avgServiceSec: string;
  hour: string;
  tickets: string;
  subQueue: string;
  callerIdentity: string;
  called: string;
  ticketCode: string;
  queue: string;
  guest: string;
  completedAt: string;
  amount: string;
  items: string;
  kind: string;
  category: string;
  title: string;
  quantity: string;
  unitPrice: string;
  fixedMonthly: string;
  date: string;
  note: string;
  itemName: string;
  unitsSold: string;
  revenue: string;
  grossMargin: string;
  yes: string;
  no: string;
  operational: string;
  stockPurchase: string;
}

const DEFAULT_LABELS: HubXlsxLabels = {
  sheetExec: 'Executive Summary',
  sheetQueue: 'Queue Operations',
  sheetSales: 'Sales Ledger',
  sheetBurdens: 'Burdens & Purchases',
  sheetCatalog: 'Catalog Performance',
  sheetTrend: 'Daily Trend',
  metric: 'Metric',
  value: 'Value',
  currency: 'Currency',
  store: 'Store',
  periodStart: 'Period Start (UTC)',
  periodEnd: 'Period End (UTC)',
  totalSales: 'Total Sales',
  operationalBurdens: 'Operational Burdens',
  stockPurchases: 'Stock Purchases',
  totalCosts: 'Total Costs',
  netCashProfit: 'Net Cash Profit',
  productGrossMargin: 'Product Gross Margin (Analytical Only)',
  marginCoverage: 'Margin Coverage (%)',
  dailyFixedOverhead: 'Daily Fixed Overhead Share',
  monthlyGoal: 'Monthly Goal Target',
  completedTickets: 'Completed Tickets',
  orderedTickets: 'Ordered Tickets',
  emptyTickets: 'Empty Tickets',
  trueAov: 'True AOV (Ordered Only)',
  served: 'Served',
  noShow: 'No-Show',
  cancelled: 'Cancelled',
  enRoute: 'En Route',
  avgWaitSec: 'Avg Wait (sec)',
  avgServiceSec: 'Avg Service (sec)',
  hour: 'Hour',
  tickets: 'Tickets',
  subQueue: 'Sub-Queue',
  callerIdentity: 'Caller Identity',
  called: 'Called',
  ticketCode: 'Ticket Code',
  queue: 'Queue',
  guest: 'Guest',
  completedAt: 'Completed At (UTC)',
  amount: 'Amount',
  items: 'Items',
  kind: 'Kind',
  category: 'Category',
  title: 'Title',
  quantity: 'Quantity',
  unitPrice: 'Unit Price',
  fixedMonthly: 'Fixed Monthly',
  date: 'Date (UTC)',
  note: 'Note',
  itemName: 'Item',
  unitsSold: 'Units Sold',
  revenue: 'Revenue',
  grossMargin: 'Gross Margin',
  yes: 'Yes',
  no: 'No',
  operational: 'Operational Burden',
  stockPurchase: 'Stock Purchase',
};

const ARABIC_DEFAULT_LABELS: HubXlsxLabels = {
  ...DEFAULT_LABELS,
  sheetExec: 'الملخص التنفيذي',
  sheetQueue: 'عمليات الطابور',
  sheetSales: 'سجل المبيعات',
  sheetBurdens: 'الأعباء والمشتريات',
  sheetCatalog: 'أداء الكتالوج',
  sheetTrend: 'الاتجاه اليومي',
  metric: 'المؤشر',
  value: 'القيمة',
  currency: 'العملة',
  store: 'المتجر',
  periodStart: 'بداية الفترة (UTC)',
  periodEnd: 'نهاية الفترة (UTC)',
  totalSales: 'إجمالي المبيعات',
  operationalBurdens: 'الأعباء التشغيلية',
  stockPurchases: 'مشتريات المخزون',
  totalCosts: 'إجمالي التكاليف',
  netCashProfit: 'صافي الربح النقدي',
  productGrossMargin: 'هامش ربح المنتج (تحليلي فقط)',
  marginCoverage: 'نسبة تغطية الهامش (%)',
  dailyFixedOverhead: 'حصة المصاريف الثابتة اليومية',
  monthlyGoal: 'الهدف الشهري',
  completedTickets: 'التذاكر المكتملة',
  orderedTickets: 'التذاكر بطلب',
  emptyTickets: 'التذاكر بدون طلب',
  trueAov: 'متوسط الطلب الحقيقي',
  served: 'مخدوم',
  noShow: 'عدم حضور',
  cancelled: 'ملغى',
  enRoute: 'في الطريق',
  avgWaitSec: 'متوسط الانتظار (ثانية)',
  avgServiceSec: 'متوسط الخدمة (ثانية)',
  hour: 'الساعة',
  tickets: 'التذاكر',
  subQueue: 'طابور فرعي',
  callerIdentity: 'هوية المنادي',
  called: 'تم استدعاؤها',
  ticketCode: 'رمز التذكرة',
  queue: 'الطابور',
  guest: 'الضيف',
  completedAt: 'وقت الإتمام (UTC)',
  amount: 'المبلغ',
  items: 'الأصناف',
  kind: 'النوع',
  category: 'الفئة',
  title: 'العنوان',
  quantity: 'الكمية',
  unitPrice: 'سعر الوحدة',
  fixedMonthly: 'شهري ثابت',
  date: 'التاريخ (UTC)',
  note: 'ملاحظة',
  itemName: 'الصنف',
  unitsSold: 'الكمية المباعة',
  revenue: 'الإيرادات',
  grossMargin: 'الهامش الإجمالي',
  yes: 'نعم',
  no: 'لا',
  operational: 'عبء تشغيلي',
  stockPurchase: 'شراء مخزون',
};

const XML_ILLEGAL_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const INVALID_SHEET_CHARS_RE = /[:\\/?*\[\]]/g;

function escapeXml(raw: string): string {
  return raw
    .replace(XML_ILLEGAL_CTRL_RE, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(raw: string, fallback: string, used: Set<string>): string {
  let clean = raw
    .replace(XML_ILLEGAL_CTRL_RE, '')
    .replace(INVALID_SHEET_CHARS_RE, ' ')
    .trim();
  if (!clean) clean = fallback;
  if (clean.length > 31) clean = clean.slice(0, 31).trim();
  if (!clean) clean = fallback;
  let candidate = clean;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    const tag = ` (${suffix})`;
    candidate = `${clean.slice(0, Math.max(1, 31 - tag.length))}${tag}`;
    suffix += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function colIndexToLetter(index0: number): string {
  let n = index0 + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function minorToMajor(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return Math.round(minor) / 100;
}

function formatUtcIsoDate(ms: number): string {
  if (!Number.isFinite(ms)) return '';
  try {
    return new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
  } catch {
    return '';
  }
}

function textCell(value: string, style = 0): XlsxCell {
  return { type: 's', value: String(value ?? ''), style };
}

function numCell(value: number, style = 2): XlsxCell {
  return { type: 'n', value: Number.isFinite(value) ? value : 0, style };
}

function formatHourHeader(baseLabel: string, tzOffsetMinutes: number): string {
  if (/UTC/i.test(baseLabel)) return baseLabel;
  if (!Number.isFinite(tzOffsetMinutes) || tzOffsetMinutes === 0) {
    return `${baseLabel} (UTC)`;
  }
  const clamped = Math.max(-840, Math.min(840, Math.trunc(tzOffsetMinutes)));
  const sign = clamped >= 0 ? '+' : '-';
  const abs = Math.abs(clamped);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${baseLabel} (UTC${sign}${hh}:${mm})`;
}

function headerRow(values: string[]): XlsxCell[] {
  return values.map((v) => textCell(v, 1));
}

function renderWorksheetXml(sheet: XlsxSheetSpec, rtl: boolean): string {
  const colsXml =
    sheet.colWidths && sheet.colWidths.length > 0
      ? `<cols>${sheet.colWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${Math.max(8, Math.min(60, w))}" customWidth="1"/>`,
          )
          .join('')}</cols>`
      : '';

  const rowsXml = sheet.rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellXml = cells
        .map((cell, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
          const styleAttr = cell.style ? ` s="${cell.style}"` : '';
          if (cell.type === 'n') {
            const safeVal = Number.isFinite(cell.value) ? cell.value : 0;
            return `<c r="${ref}"${styleAttr} t="n"><v>${safeVal}</v></c>`;
          }
          // Strictly explicit inlineStr — never <f> formula elements and zero apostrophe corruption.
          return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellXml}</row>`;
    })
    .join('');

  const sheetViewsXml = rtl
    ? '<sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    sheetViewsXml +
    colsXml +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>'
  );
}

// =========================================================================
// Minimal Pure-TS ZIP Builder (PKZIP STORE method 0, UTF-8 flag bit 11)
// =========================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const textEncoder = new TextEncoder();

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function buildZipStored(files: Array<{ path: string; content: string }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = textEncoder.encode(file.path);
    const dataBytes = textEncoder.encode(file.content);
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (STORE)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory header signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // Method: STORE
    cv.setUint16(12, 0, true); // Mod time
    cv.setUint16(14, 0x5421, true); // Mod date
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk start
    cv.setUint16(36, 0, true); // Internal attrs
    cv.setUint32(38, 0, true); // External attrs
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDir = concatBytes(centralParts);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true); // Disk number
  ev.setUint16(6, 0, true); // Disk with central dir
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralDir.length, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true); // Comment length

  return concatBytes([...localParts, centralDir, eocd]);
}

/**
 * Parse a stored-method ZIP archive (used for round-trip verification in tests).
 */
export function parseZipStoredEntries(bytes: Uint8Array): Map<string, string> {
  const decoder = new TextDecoder('utf-8');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, string>();
  let offset = 0;

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    if (method !== 0) {
      throw new Error(`Unsupported ZIP compression method: ${method}`);
    }
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLen;
    const dataStart = nameEnd + extraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) {
      throw new Error('Truncated ZIP archive.');
    }
    const path = decoder.decode(bytes.subarray(nameStart, nameEnd));
    const content = decoder.decode(bytes.subarray(dataStart, dataEnd));
    entries.set(path, content);
    offset = dataEnd;
  }

  return entries;
}

/**
 * Build a complete 6-sheet (or user-selected subset) OOXML `.xlsx` workbook in memory.
 */
export function buildHubXlsxWorkbook(options: BuildHubXlsxOptions): Uint8Array {
  const { data, locale } = options;
  if (
    !Number.isFinite(data.fromMs) ||
    !Number.isFinite(data.toMs) ||
    data.fromMs > data.toMs ||
    data.toMs - data.fromMs > BURDEN_LIMITS.maxWindowMs
  ) {
    throw new Error(`Export window cannot exceed 12 months (${BURDEN_LIMITS.maxWindowDays} days).`);
  }

  const baseLabels = locale === 'ar' ? ARABIC_DEFAULT_LABELS : DEFAULT_LABELS;
  const L: HubXlsxLabels = { ...baseLabels, ...options.labels };
  const rtl = locale === 'ar';
  const selectedIds = new Set<ExportSheetId>(
    options.sheets && options.sheets.length > 0 ? options.sheets : EXPORT_SHEET_IDS,
  );
  if (selectedIds.size === 0) {
    throw new Error('Select at least one sheet to export.');
  }

  const fin = data.summary.finance;
  const ops = data.summary.queueOps;
  const customCatMap = new Map<string, string>();
  for (const cc of data.customCategories) {
    customCatMap.set(`custom:${cc.id}`, cc.name);
  }
  const catName = (key: string): string => customCatMap.get(key) ?? key;

  const usedNames = new Set<string>();
  const sheets: XlsxSheetSpec[] = [];

  if (selectedIds.has('exec')) {
    sheets.push({
      id: 'exec',
      name: sanitizeSheetName(L.sheetExec, 'Executive Summary', usedNames),
      colWidths: [34, 24],
      rows: [
        headerRow([L.metric, L.value]),
        [textCell(L.store), textCell(data.storeName)],
        [textCell(L.currency), textCell(data.currency)],
        [textCell(L.periodStart), textCell(formatUtcIsoDate(data.fromMs))],
        [textCell(L.periodEnd), textCell(formatUtcIsoDate(data.toMs))],
        [textCell(L.totalSales), numCell(minorToMajor(fin.totalSalesMinor), 3)],
        [textCell(L.operationalBurdens), numCell(minorToMajor(fin.operationalBurdensMinor), 3)],
        [textCell(L.stockPurchases), numCell(minorToMajor(fin.stockPurchasesMinor), 3)],
        [textCell(L.totalCosts), numCell(minorToMajor(fin.totalCostsMinor), 3)],
        [textCell(L.netCashProfit), numCell(minorToMajor(fin.netCashProfitMinor), 3)],
        [textCell(L.productGrossMargin), numCell(minorToMajor(fin.productGrossMarginMinor), 3)],
        [textCell(L.marginCoverage), numCell(Math.round(fin.marginCoverageRatio * 1000) / 10, 3)],
        [textCell(L.dailyFixedOverhead), numCell(minorToMajor(fin.dailyFixedOverheadMinor), 3)],
        [
          textCell(L.monthlyGoal),
          fin.monthlyGoalMinor !== null ? numCell(minorToMajor(fin.monthlyGoalMinor), 3) : textCell('—'),
        ],
        [textCell(L.completedTickets), numCell(fin.completedTicketCount, 2)],
        [textCell(L.orderedTickets), numCell(fin.orderedTicketCount, 2)],
        [textCell(L.emptyTickets), numCell(fin.emptyTicketCount, 2)],
        [textCell(L.trueAov), numCell(minorToMajor(fin.trueAovMinor), 3)],
      ],
    });
  }

  if (selectedIds.has('queue')) {
    const rows: XlsxCell[][] = [
      headerRow([L.metric, L.value, '']),
      [textCell(L.queue), textCell(ops.queueName), textCell('')],
      [textCell(L.served), numCell(ops.servedCount, 2), textCell('')],
      [textCell(L.noShow), numCell(ops.noShowCount, 2), textCell('')],
      [textCell(L.cancelled), numCell(ops.cancelledCount, 2), textCell('')],
      [textCell(L.enRoute), numCell(ops.enRouteCount, 2), textCell('')],
      [textCell(L.avgWaitSec), numCell(Math.round(ops.avgWaitSeconds), 2), textCell('')],
      [textCell(L.avgServiceSec), numCell(Math.round(ops.avgServiceSeconds), 2), textCell('')],
      [textCell(''), textCell(''), textCell('')],
      headerRow([formatHourHeader(L.hour, ops.tzOffsetMinutes ?? 0), L.tickets, '']),
    ];
    for (let h = 0; h < 24; h += 1) {
      rows.push([
        textCell(`${String(h).padStart(2, '0')}:00`),
        numCell(ops.peakHours[h] ?? 0, 2),
        textCell(''),
      ]);
    }
    rows.push([textCell(''), textCell(''), textCell('')]);
    rows.push(headerRow([L.subQueue, L.tickets, L.served]));
    for (const sq of ops.subQueueDistribution) {
      rows.push([textCell(sq.name), numCell(sq.ticketCount, 2), numCell(sq.servedCount, 2)]);
    }
    rows.push([textCell(''), textCell(''), textCell('')]);
    rows.push(headerRow([L.callerIdentity, L.called, L.served]));
    for (const c of ops.callerIdentityStats) {
      rows.push([textCell(c.callerIdentity), numCell(c.calledCount, 2), numCell(c.servedCount, 2)]);
    }
    sheets.push({
      id: 'queue',
      name: sanitizeSheetName(L.sheetQueue, 'Queue Operations', usedNames),
      colWidths: [28, 16, 16],
      rows,
    });
  }

  if (selectedIds.has('sales')) {
    const rows: XlsxCell[][] = [
      headerRow([L.ticketCode, L.queue, L.subQueue, L.guest, L.callerIdentity, L.completedAt, L.amount, L.items]),
    ];
    for (const sale of data.salesLedger) {
      rows.push([
        textCell(sale.ticketCode),
        textCell(sale.queueName),
        textCell(sale.subQueueName),
        textCell(sale.guestName),
        textCell(sale.callerIdentity),
        textCell(formatUtcIsoDate(sale.completedAtMs)),
        numCell(minorToMajor(sale.orderTotalMinor), 3),
        textCell(sale.itemsSummary),
      ]);
    }
    sheets.push({
      id: 'sales',
      name: sanitizeSheetName(L.sheetSales, 'Sales Ledger', usedNames),
      colWidths: [14, 20, 18, 20, 18, 22, 14, 38],
      rows,
    });
  }

  if (selectedIds.has('burdens')) {
    const rows: XlsxCell[][] = [
      headerRow([L.date, L.kind, L.category, L.title, L.quantity, L.unitPrice, L.amount, L.fixedMonthly, L.note]),
    ];
    for (const b of data.burdensLedger) {
      rows.push([
        textCell(formatUtcIsoDate(b.incurredAtMs)),
        textCell(b.kind === 'stock_purchase' ? L.stockPurchase : L.operational),
        textCell(catName(b.categoryKey)),
        textCell(b.title),
        b.quantity !== null ? numCell(b.quantity, 2) : textCell(''),
        b.unitPriceMinor !== null ? numCell(minorToMajor(b.unitPriceMinor), 3) : textCell(''),
        numCell(minorToMajor(b.amountMinor), 3),
        textCell(b.isFixedMonthly ? L.yes : L.no),
        textCell(b.note),
      ]);
    }
    sheets.push({
      id: 'burdens',
      name: sanitizeSheetName(L.sheetBurdens, 'Burdens & Purchases', usedNames),
      colWidths: [20, 20, 18, 26, 12, 14, 14, 14, 32],
      rows,
    });
  }

  if (selectedIds.has('catalog')) {
    const rows: XlsxCell[][] = [
      headerRow([L.itemName, L.unitsSold, L.revenue, L.grossMargin]),
    ];
    for (const item of fin.topCatalogItems) {
      rows.push([
        textCell(item.name),
        numCell(item.unitsSold, 2),
        numCell(minorToMajor(item.revenueMinor), 3),
        item.hasCostPrice && item.grossMarginMinor !== null
          ? numCell(minorToMajor(item.grossMarginMinor), 3)
          : textCell('—'),
      ]);
    }
    sheets.push({
      id: 'catalog',
      name: sanitizeSheetName(L.sheetCatalog, 'Catalog Performance', usedNames),
      colWidths: [28, 14, 16, 18],
      rows,
    });
  }

  if (selectedIds.has('trend')) {
    const rows: XlsxCell[][] = [
      headerRow([L.date, L.totalSales, L.operationalBurdens, L.stockPurchases, L.netCashProfit, L.served]),
    ];
    for (const day of fin.dailyTrend) {
      rows.push([
        textCell(day.date),
        numCell(minorToMajor(day.salesMinor), 3),
        numCell(minorToMajor(day.burdensMinor), 3),
        numCell(minorToMajor(day.stockPurchasesMinor), 3),
        numCell(minorToMajor(day.netCashProfitMinor), 3),
        numCell(day.servedCount, 2),
      ]);
    }
    sheets.push({
      id: 'trend',
      name: sanitizeSheetName(L.sheetTrend, 'Daily Trend', usedNames),
      colWidths: [14, 16, 18, 18, 18, 12],
      rows,
    });
  }

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheets
      .map(
        (sh, i) =>
          `<sheet name="${escapeXml(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
      )
      .join('')}</sheets>` +
    '</workbook>';

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('') +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  // Styles: 0 = default text, 1 = bold header with soft mint fill, 2 = integer, 3 = decimal (0.00)
  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.00"/></numFmts>' +
    '<fonts count="2">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF184D30"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFCFEAD9"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '</cellXfs>' +
    '</styleSheet>';

  const files: Array<{ path: string; content: string }> = [
    { path: '[Content_Types].xml', content: contentTypesXml },
    { path: '_rels/.rels', content: rootRelsXml },
    { path: 'xl/workbook.xml', content: workbookXml },
    { path: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { path: 'xl/styles.xml', content: stylesXml },
    ...sheets.map((sh, i) => ({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      content: renderWorksheetXml(sh, rtl),
    })),
  ];

  return buildZipStored(files);
}
