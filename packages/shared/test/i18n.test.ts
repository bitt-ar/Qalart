import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_LOCALES,
  getLocaleDirection,
  getMessages,
} from '../src/i18n.js';

describe('6-locale i18n bundle', () => {
  it('supports en, ar, fr, es, de, and tr with Arabic marked RTL', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en', 'ar', 'fr', 'es', 'de', 'tr']);
    expect(getLocaleDirection('ar')).toBe('rtl');
    for (const locale of ['en', 'fr', 'es', 'de', 'tr'] as const) {
      expect(getLocaleDirection(locale)).toBe('ltr');
    }
  });

  it('provides complete non-empty strings matching every English key in all 6 locales', () => {
    const en = getMessages('en');
    const enKeys = Object.keys(en).sort();
    expect(enKeys.length).toBeGreaterThan(40);

    for (const locale of SUPPORTED_LOCALES) {
      const messages = getMessages(locale);
      expect(Object.keys(messages).sort()).toEqual(enKeys);
      for (const key of enKeys) {
        const value = messages[key as keyof typeof messages];
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('preserves identical {placeholder} tokens across all 6 locales', () => {
    const en = getMessages('en');
    const enKeys = Object.keys(en) as Array<keyof typeof en>;
    const extractPlaceholders = (text: string) =>
      [...text.matchAll(/\{[a-zA-Z0-9_]+\}/g)].map((m) => m[0]).sort();

    for (const locale of SUPPORTED_LOCALES) {
      const messages = getMessages(locale);
      for (const key of enKeys) {
        expect(
          extractPlaceholders(messages[key]),
          `${locale}.${key} placeholders`,
        ).toEqual(extractPlaceholders(en[key]));
      }
    }
  });

  it('avoids untranslated English stubs and awkward phrasing in all 6 locales', () => {
    const allowedSharedTerms = new Set([
      'Qalart',
      'ABC123',
      'name@store.co',
    ]);
    const en = getMessages('en');

    // Arabic must not retain untranslated UI copy like "Up Next" or "كالارت" brand drift
    const ar = getMessages('ar');
    expect(ar['tour.o4.body']).not.toContain('Up Next');
    for (const [key, value] of Object.entries(ar)) {
      expect(value, `ar.${key} should use Qalart brand name`).not.toContain('كالارت');
      if (value === en[key as keyof typeof en] && /[a-zA-Z]{2,}/.test(value)) {
        expect(
          allowedSharedTerms.has(value),
          `ar.${key} unexpectedly matches English "${value}"`,
        ).toBe(true);
      }
    }

    // Spanish must not leak "Custom" button label and EN must stay pure English
    expect(en['printer.sizeA4']).toBe('A4 Poster');
    expect(en['printer.sizeA5']).toBe('A5 Stand');
    expect(en['hub.exportXlsx']).toBe('Export .xlsx');
    expect(en['burden.addCustomCat']).toBe('Custom');
    expect(getMessages('es')['burden.addCustomCat']).toBe('Personalizada');
    expect(getMessages('de')['hub.exportXlsx']).toBe('.xlsx exportieren');
    expect(getMessages('tr')['printer.sizeA4']).toBe('A4 Afiş');
    expect(getMessages('tr')['printer.sizeA5']).toBe('A5 Stant');

    // Queue Ops count suffix must read naturally after a number (e.g. "17 tickets")
    expect(en['queueOps.ofTickets']).toBe('tickets');
    expect(ar['queueOps.ofTickets']).toBe('تذكرة');
    expect(getMessages('es')['queueOps.ofTickets']).toBe('turnos');
  });

  it('locks in Phase 3C linguistic refinements across tr, es, de, fr, and ar', () => {
    const tr = getMessages('tr');
    expect(tr['hub.burdens']).toBe('Giderler');
    expect(tr['hub.burdenBreakdown']).toBe('İşletme Giderleri');
    expect(tr['hub.noBurdensInPeriod']).toBe('Bu dönemde kayıtlı işletme gideri yok.');
    expect(tr['hub.noLedgerBody']).toBe('Kaydettiğiniz giderler ve stok alımları burada görünür. Satışlar yukarıda sayılır.');
    expect(tr['export.sheetBurdens']).toBe('Giderler');
    expect(tr['hub.tabQueueOps']).toBe('Sıra İşlemleri');
    expect(tr['hub.tickets']).toBe('Bilet');
    expect(tr['queueOps.ofTickets']).toBe('bilet');
    expect(tr['catalog.lowStockLabel']).toBe('düşük stok');
    expect(tr['order.lowStock']).toBe('Düşük stok');
    for (const [key, value] of Object.entries(tr)) {
      if (key.startsWith('hub.burden') || key.startsWith('hub.noBurdens') || key === 'export.sheetBurdens') {
        expect(value, `tr.${key} must not use cargo term Yük/Yükler`).not.toMatch(/Yük|yükü|yük\b/i);
      }
    }

    const es = getMessages('es');
    expect(es['hub.burdens']).toBe('Gastos');
    expect(es['hub.burdenBreakdown']).toBe('Gastos operativos');
    expect(es['hub.noBurdensInPeriod']).toBe('No hay gastos operativos en este período.');
    expect(es['hub.monthlyDueTitle']).toBe('Gastos mensuales fijos pendientes');
    expect(es['hub.monthlyLogged']).toBe('Gasto mensual registrado');
    expect(es['export.sheetBurdens']).toBe('Gastos');

    const de = getMessages('de');
    expect(de['hub.burdens']).toBe('Ausgaben');
    expect(de['export.sheetBurdens']).toBe('Ausgaben');

    const fr = getMessages('fr');
    expect(fr['catalog.pausedBadge']).toBe('En pause');
    expect(fr['catalog.lowStockLabel']).toBe('stock bas');

    const ar = getMessages('ar');
    expect(ar['tv.nowServing']).toBe('قيد الخدمة الآن');
    expect(ar['tv.nowServing']).toBe(ar['operator.servingLabel']);
    expect(ar['tv.nowServing']).toBe(ar['guest.nowServingLabel']);
    expect(ar['nav.join']).toBe('انضمام');
    for (const [key, value] of Object.entries(ar)) {
      expect(value, `ar.${key} should not use الكاونتر`).not.toContain('الكاونتر');
    }
  });

  it('covers all 4 onboarding slides and avoids battery-optimization nags', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const m = getMessages(locale);
      expect(m['onboarding.slide1.title']).toBeTruthy();
      expect(m['onboarding.slide2.title']).toBeTruthy();
      expect(m['onboarding.slide3.title']).toBeTruthy();
      expect(m['onboarding.slide4.title']).toBeTruthy();
      expect(m['onboarding.slide4.body'].toLowerCase()).not.toContain('battery optimization');
    }
  });

  it('includes Phase 5 profit breakdown and top catalog item keys in all 6 locales', () => {
    const phase5Keys = [
      'hub.profitBreakdown',
      'hub.productCost',
      'hub.dailyCosts',
      'hub.grossProfit',
      'hub.trueNetProfit',
      'hub.netMargin',
      'hub.soldShort',
      'hub.costShort',
      'hub.profitShort',
      'hub.costCoverage',
      'hub.noProfitData',
    ] as const;

    expect(getMessages('en')['hub.profitBreakdown']).toBe('Profit Breakdown');
    expect(getMessages('ar')['hub.profitBreakdown']).toBe('تحليل الأرباح');
    expect(getMessages('fr')['hub.profitBreakdown']).toBe('Bilan des profits');
    expect(getMessages('es')['hub.profitBreakdown']).toBe('Análisis de ganancias');
    expect(getMessages('de')['hub.profitBreakdown']).toBe('Gewinnanalyse');
    expect(getMessages('tr')['hub.profitBreakdown']).toBe('Kâr Analizi');

    for (const locale of SUPPORTED_LOCALES) {
      const m = getMessages(locale);
      for (const key of phase5Keys) {
        expect(m[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });

  it('includes account deletion keys in all 6 locales', () => {
    const deleteAccountKeys = [
      'settings.deleteAccount',
      'settings.deleteAccountTitle',
      'settings.deleteAccountBody',
      'settings.deleteAccountConfirm',
      'settings.deletingAccount',
      'settings.deleteAccountError',
    ] as const;

    expect(getMessages('en')['settings.deleteAccount']).toBe('Delete account');
    expect(getMessages('ar')['settings.deleteAccount']).toBe('حذف الحساب');
    expect(getMessages('fr')['settings.deleteAccount']).toBe('Supprimer le compte');
    expect(getMessages('es')['settings.deleteAccount']).toBe('Eliminar cuenta');
    expect(getMessages('de')['settings.deleteAccount']).toBe('Konto löschen');
    expect(getMessages('tr')['settings.deleteAccount']).toBe('Hesabı sil');

    for (const locale of SUPPORTED_LOCALES) {
      const m = getMessages(locale);
      for (const key of deleteAccountKeys) {
        expect(m[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });

  it('includes device ban management and max price error keys in all 6 locales', () => {
    const expectedEn = {
      'queue.bannedDevices': 'Blocked devices',
      'queue.bannedEmpty': 'No blocked devices in this queue.',
      'queue.bannedSearchPlaceholder': 'Search by name, ticket #, note, or ID',
      'queue.unbanBtn': 'Unblock',
      'queue.unbannedToast': 'Device unblocked',
      'queue.bannedToast': 'Device blocked',
      'queue.banUndo': 'Undo',
      'queue.banReasonPlaceholder': 'Optional note to identify later (e.g. spam)',
      'queue.banAnonymousGuest': 'Guest',
      'queue.blockedAllScope': 'All',
      'queue.blockedMainOnly': 'Main Queue',
      'queue.blockedHint': 'Blocked devices cannot rejoin this queue or any of its sub-queues.',
      'catalog.priceTooHigh': 'Price exceeds the maximum supported value.',
    } as const;

    const en = getMessages('en');
    for (const [key, value] of Object.entries(expectedEn)) {
      expect(en[key as keyof typeof expectedEn]).toBe(value);
    }

    expect(getMessages('ar')['queue.bannedDevices']).toBe('الأجهزة المحظورة');
    expect(getMessages('ar')['queue.blockedAllScope']).toBe('الكل');
    expect(getMessages('ar')['queue.blockedMainOnly']).toBe('الطابور الرئيسي');
    expect(getMessages('ar')['catalog.priceTooHigh']).toBe('السعر يتجاوز الحد الأقصى المسموح به.');
    expect(getMessages('fr')['queue.unbanBtn']).toBe('Débloquer');
    expect(getMessages('fr')['queue.blockedAllScope']).toBe('Tous');
    expect(getMessages('es')['queue.unbanBtn']).toBe('Desbloquear');
    expect(getMessages('es')['queue.blockedAllScope']).toBe('Todos');
    expect(getMessages('de')['queue.unbanBtn']).toBe('Entsperren');
    expect(getMessages('de')['queue.blockedAllScope']).toBe('Alle');
    expect(getMessages('tr')['queue.unbanBtn']).toBe('Engeli kaldır');
    expect(getMessages('tr')['queue.blockedAllScope']).toBe('Tümü');

    for (const locale of SUPPORTED_LOCALES) {
      const m = getMessages(locale);
      for (const key of Object.keys(expectedEn) as Array<keyof typeof expectedEn>) {
        expect(m[key], `${locale}.${key}`).toBeTruthy();
      }
    }
  });
});
