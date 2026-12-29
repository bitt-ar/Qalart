import { Capacitor } from '@capacitor/core';
import {
  buildHubXlsxWorkbook,
  t,
  type ExportSheetId,
  type HubExportResponse,
  type LocaleCode,
} from '@qalart/shared';
import { saveNativeFileToDownloads } from './printer';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function buildHubXlsxFilename(storeName: string, toMs: number): string {
  const slug =
    storeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'qalart-store';
  const datePart = Number.isFinite(toMs)
    ? new Date(toMs).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return `${slug}-report-${datePart}.xlsx`;
}

export function generateHubXlsxBytes(
  data: HubExportResponse,
  locale: LocaleCode,
  sheets?: readonly ExportSheetId[],
): Uint8Array {
  return buildHubXlsxWorkbook({
    data,
    locale,
    sheets,
    labels: {
      sheetExec: t(locale, 'export.sheetExec'),
      sheetQueue: t(locale, 'export.sheetQueue'),
      sheetSales: t(locale, 'export.sheetSales'),
      sheetBurdens: t(locale, 'export.sheetBurdens'),
      sheetCatalog: t(locale, 'export.sheetCatalog'),
      sheetTrend: t(locale, 'export.sheetTrend'),
      totalSales: t(locale, 'hub.sales'),
      operationalBurdens: t(locale, 'hub.burdenBreakdown'),
      stockPurchases: t(locale, 'hub.stockPurchases'),
      totalCosts: t(locale, 'hub.costs'),
      netCashProfit: t(locale, 'hub.netCashProfit'),
      productGrossMargin: t(locale, 'hub.productGrossMargin'),
      dailyFixedOverhead: t(locale, 'hub.dailyFixedOverhead'),
      monthlyGoal: t(locale, 'goal.label'),
      trueAov: t(locale, 'hub.trueAov'),
      served: t(locale, 'queueOps.served'),
      noShow: t(locale, 'queueOps.noShow'),
      cancelled: t(locale, 'queueOps.cancelled'),
      enRoute: t(locale, 'queueOps.enRoute'),
      subQueue: t(locale, 'queueOps.subQueues'),
      callerIdentity: t(locale, 'queueOps.callers'),
      revenue: t(locale, 'hub.sortRevenue'),
      grossMargin: t(locale, 'hub.sortMargin'),
      quantity: t(locale, 'burden.quantityLabel'),
      unitPrice: t(locale, 'burden.unitPriceLabel'),
      fixedMonthly: t(locale, 'burden.fixedMonthlyTitle'),
      date: t(locale, 'burden.dateLabel'),
      note: t(locale, 'burden.noteLabel'),
    },
  });
}

export async function downloadHubXlsxAsync(
  data: HubExportResponse,
  locale: LocaleCode,
  sheets?: readonly ExportSheetId[],
): Promise<{ filename: string; uri?: string; sizeBytes: number; savedNative: boolean }> {
  const bytes = generateHubXlsxBytes(data, locale, sheets);
  const filename = buildHubXlsxFilename(data.storeName, data.toMs);

  if (Capacitor.isNativePlatform()) {
    const res = await saveNativeFileToDownloads({
      filename,
      mimeType: XLSX_MIME,
      base64: bytesToBase64(bytes),
    });
    if (!res.ok) {
      throw new Error(res.error || 'Failed to save workbook.');
    }
    return {
      filename: res.filename || filename,
      uri: res.uri,
      sizeBytes: res.sizeBytes ?? bytes.byteLength,
      savedNative: true,
    };
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: XLSX_MIME });

  if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { filename, sizeBytes: bytes.byteLength, savedNative: false };
}

export function downloadHubXlsx(
  data: HubExportResponse,
  locale: LocaleCode,
  sheets?: readonly ExportSheetId[],
): string {
  const bytes = generateHubXlsxBytes(data, locale, sheets);
  const filename = buildHubXlsxFilename(data.storeName, data.toMs);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: XLSX_MIME });

  if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return filename;
}
