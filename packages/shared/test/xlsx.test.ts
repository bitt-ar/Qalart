import { describe, expect, it } from 'vitest';
import {
  buildHubXlsxWorkbook,
  parseZipStoredEntries,
  type HubExportResponse,
} from '../src/index.js';

function makeSampleExport(): HubExportResponse {
  const fromMs = Date.UTC(2026, 11, 1, 0, 0, 0);
  const toMs = Date.UTC(2026, 11, 31, 23, 59, 59);
  return {
    fromMs,
    toMs,
    currency: 'USD',
    storeName: '=CMD|\' /C calc\'!A0',
    truncated: false,
    customCategories: [{ id: 'cc1', operatorId: 'op1', name: '+Packaging', createdAtMs: fromMs }],
    burdensLedger: [
      {
        id: 'b1',
        operatorId: 'op1',
        kind: 'operational',
        categoryKey: 'custom:cc1',
        title: '@SUM(A1:A10)',
        amountMinor: 4550,
        quantity: null,
        unitPriceMinor: null,
        catalogItemId: null,
        isFixedMonthly: true,
        incurredAtMs: fromMs + 86_400_000,
        note: '-2+3 & <script>',
        presetId: null,
        createdAtMs: fromMs + 86_400_000,
      },
      {
        id: 'b2',
        operatorId: 'op1',
        kind: 'stock_purchase',
        categoryKey: 'supplies',
        title: 'Milk Cartons',
        amountMinor: 12000,
        quantity: 10,
        unitPriceMinor: 1200,
        catalogItemId: 'item_1',
        isFixedMonthly: false,
        incurredAtMs: fromMs + 172_800_000,
        note: '+1+1 invoice',
        presetId: null,
        createdAtMs: fromMs + 172_800_000,
      },
    ],
    salesLedger: [
      {
        ticketId: 't1',
        ticketCode: '#001',
        queueName: 'Main Queue',
        subQueueName: 'Window 1',
        guestName: '=HYPERLINK("http://evil")',
        callerIdentity: 'Counter 1',
        completedAtMs: fromMs + 3_600_000,
        orderTotalMinor: 2500,
        itemsSummary: '2x Latte',
      },
    ],
    summary: {
      fromMs,
      toMs,
      currency: 'USD',
      storeName: '=CMD|\' /C calc\'!A0',
      finance: {
        totalSalesMinor: 25000,
        operationalBurdensMinor: 4550,
        stockPurchasesMinor: 12000,
        totalCostsMinor: 16550,
        netCashProfitMinor: 8450,
        productGrossMarginMinor: 15000,
        costedSalesMinor: 20000,
        marginCoverageRatio: 0.8,
        monthlyFixedBurdensMinor: 4550,
        daysInReferenceMonth: 31,
        dailyFixedOverheadMinor: 147,
        monthlyGoalMinor: 50000,
        completedTicketCount: 10,
        orderedTicketCount: 5,
        emptyTicketCount: 5,
        trueAovMinor: 5000,
        burdensByCategory: [
          {
            categoryKey: 'custom:cc1',
            label: '+Packaging',
            amountMinor: 4550,
            count: 1,
            sharePercent: 100,
          },
        ],
        topCatalogItems: [
          {
            itemId: 'item_1',
            name: '+Latte',
            foodArt: 'coffee_cup',
            unitsSold: 12,
            revenueMinor: 12000,
            grossMarginMinor: 7200,
            hasCostPrice: true,
          },
        ],
        dailyTrend: [
          {
            date: '2026-12-01',
            salesMinor: 25000,
            burdensMinor: 4550,
            stockPurchasesMinor: 12000,
            netCashProfitMinor: 8450,
            servedCount: 10,
          },
        ],
      },
      queueOps: {
        queueName: 'Main Queue',
        servedCount: 10,
        noShowCount: 1,
        cancelledCount: 2,
        enRouteCount: 1,
        avgWaitSeconds: 120,
        avgServiceSeconds: 90,
        peakHours: Array.from({ length: 24 }, (_, h) => (h === 10 ? 5 : 0)),
        subQueueDistribution: [
          { subQueueId: 'sq1', name: 'Window 1', ticketCount: 6, servedCount: 5, avgWaitSeconds: 100 },
        ],
        callerIdentityStats: [
          { callerIdentity: 'Counter 1', calledCount: 11, servedCount: 10, avgServiceSeconds: 90 },
        ],
      },
    },
  };
}

describe('Hardened 6-sheet RTL-ready .xlsx exporter', () => {
  it('generates all 6 sheets in a valid stored ZIP archive with numeric money cells', () => {
    const bytes = buildHubXlsxWorkbook({
      data: makeSampleExport(),
      locale: 'en',
    });

    const entries = parseZipStoredEntries(bytes);
    expect(entries.has('[Content_Types].xml')).toBe(true);
    expect(entries.has('_rels/.rels')).toBe(true);
    expect(entries.has('xl/workbook.xml')).toBe(true);
    expect(entries.has('xl/_rels/workbook.xml.rels')).toBe(true);
    expect(entries.has('xl/styles.xml')).toBe(true);

    const workbookXml = entries.get('xl/workbook.xml')!;
    expect(workbookXml).toContain('Executive Summary');
    expect(workbookXml).toContain('Queue Operations');
    expect(workbookXml).toContain('Sales Ledger');
    expect(workbookXml).toContain('Burdens &amp; Purchases');
    expect(workbookXml).toContain('Catalog Performance');
    expect(workbookXml).toContain('Daily Trend');

    for (let i = 1; i <= 6; i += 1) {
      const sheetXml = entries.get(`xl/worksheets/sheet${i}.xml`);
      expect(sheetXml).toBeTruthy();
      expect(sheetXml).not.toContain('rightToLeft="1"');
      // ZERO formula tags anywhere in the workbook.
      expect(sheetXml).not.toMatch(/<f[\s>]/);
    }

    // Monetary values strictly written as numeric OOXML cells (t="n").
    const execXml = entries.get('xl/worksheets/sheet1.xml')!;
    expect(execXml).toContain('t="n"><v>250</v>');
    expect(execXml).toContain('t="n"><v>45.5</v>');
    expect(execXml).toContain('t="n"><v>120</v>');
    expect(execXml).toContain('t="n"><v>84.5</v>');
  });

  it('prevents formula injection via explicit inlineStr without apostrophe corruption', () => {
    const bytes = buildHubXlsxWorkbook({
      data: makeSampleExport(),
      locale: 'en',
    });
    const entries = parseZipStoredEntries(bytes);

    const execXml = entries.get('xl/worksheets/sheet1.xml')!;
    expect(execXml).toContain('t="inlineStr"><is><t xml:space="preserve">=CMD|&apos; /C calc&apos;!A0</t></is>');
    expect(execXml).not.toContain("'=CMD");

    const salesXml = entries.get('xl/worksheets/sheet3.xml')!;
    expect(salesXml).toContain(
      't="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;http://evil&quot;)</t></is>',
    );
    expect(salesXml).not.toContain("'=HYPERLINK");

    const burdensXml = entries.get('xl/worksheets/sheet4.xml')!;
    expect(burdensXml).toContain('t="inlineStr"><is><t xml:space="preserve">@SUM(A1:A10)</t></is>');
    expect(burdensXml).toContain('t="inlineStr"><is><t xml:space="preserve">+Packaging</t></is>');
    expect(burdensXml).toContain('t="inlineStr"><is><t xml:space="preserve">-2+3 &amp; &lt;script&gt;</t></is>');
    expect(burdensXml).toContain('t="inlineStr"><is><t xml:space="preserve">+1+1 invoice</t></is>');
    expect(burdensXml).not.toContain("'@SUM");
    expect(burdensXml).not.toContain("'+Packaging");
    expect(burdensXml).not.toContain("'-2+3");
  });

  it('emits Arabic RTL sheetView rightToLeft="1" and localized Arabic sheet names', () => {
    const bytes = buildHubXlsxWorkbook({
      data: makeSampleExport(),
      locale: 'ar',
    });
    const entries = parseZipStoredEntries(bytes);
    const workbookXml = entries.get('xl/workbook.xml')!;
    expect(workbookXml).toContain('الملخص التنفيذي');
    expect(workbookXml).toContain('عمليات الطابور');

    for (let i = 1; i <= 6; i += 1) {
      const sheetXml = entries.get(`xl/worksheets/sheet${i}.xml`)!;
      expect(sheetXml).toContain('rightToLeft="1"');
      expect(sheetXml).not.toMatch(/<f[\s>]/);
    }
  });

  it('rejects export windows exceeding 12 months', () => {
    const data = makeSampleExport();
    data.toMs = data.fromMs + 400 * 86_400_000;
    expect(() => buildHubXlsxWorkbook({ data, locale: 'en' })).toThrow(/12 months/i);
  });

  it('supports exporting a selected subset of sheets', () => {
    const bytes = buildHubXlsxWorkbook({
      data: makeSampleExport(),
      locale: 'en',
      sheets: ['exec', 'sales'],
    });
    const entries = parseZipStoredEntries(bytes);
    expect(entries.has('xl/worksheets/sheet1.xml')).toBe(true);
    expect(entries.has('xl/worksheets/sheet2.xml')).toBe(true);
    expect(entries.has('xl/worksheets/sheet3.xml')).toBe(false);
  });

  it('labels Queue Operations hour header with UTC or offset when provided', () => {
    const utcData = makeSampleExport();
    const utcEntries = parseZipStoredEntries(buildHubXlsxWorkbook({ data: utcData, locale: 'en' }));
    expect(utcEntries.get('xl/worksheets/sheet2.xml')).toContain('Hour (UTC)');

    const localData = makeSampleExport();
    localData.summary.queueOps.tzOffsetMinutes = 330;
    const localEntries = parseZipStoredEntries(buildHubXlsxWorkbook({ data: localData, locale: 'en' }));
    expect(localEntries.get('xl/worksheets/sheet2.xml')).toContain('Hour (UTC+05:30)');
  });
});
