'use client';

import {
  SUPPORTED_CURRENCIES,
  normalizeStoreSpecialty,
  t,
  type CurrencyCode,
  type LocaleCode,
  type Store,
  type StoreUpdateInput,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { capacitorPrinterBridge, type QalartPrinterBridge } from '@/lib/printer';
import {
  ImeInput,
  formatCatalogMoney,
  normalizeLocalizedNumber,
  parseLocalizedInt,
} from '@/lib/input-utils';
import { closeFullSheet } from '@/lib/motion';
import { SPECIALTY_LIST, getSpecialtyMeta } from '@/lib/specialty';
import { loadPrinterConfig, savePrinterConfig } from '@/lib/storage';
import { QBizArt, QIcon } from './QalartArt';

export interface StoreIdentitySheetProps {
  locale: LocaleCode;
  store: Store | null;
  printerBridge?: QalartPrinterBridge;
  onClose: () => void;
  onSave: (patch: StoreUpdateInput) => Promise<void>;
}

const CURRENCY_META: Record<CurrencyCode, { symbol: string; name: string }> = {
  USD: { symbol: '$', name: 'US Dollar' },
  EUR: { symbol: '€', name: 'Euro' },
  GBP: { symbol: '£', name: 'British Pound' },
  SAR: { symbol: 'SAR', name: 'Saudi Riyal' },
  AED: { symbol: 'AED', name: 'UAE Dirham' },
  EGP: { symbol: 'EGP', name: 'Egyptian Pound' },
  DZD: { symbol: 'DZD', name: 'Algerian Dinar' },
  MAD: { symbol: 'MAD', name: 'Moroccan Dirham' },
  TND: { symbol: 'TND', name: 'Tunisian Dinar' },
  IQD: { symbol: 'IQD', name: 'Iraqi Dinar' },
  JOD: { symbol: 'JOD', name: 'Jordanian Dinar' },
  KWD: { symbol: 'KWD', name: 'Kuwaiti Dinar' },
  QAR: { symbol: 'QAR', name: 'Qatari Riyal' },
  BHD: { symbol: 'BHD', name: 'Bahraini Dinar' },
  OMR: { symbol: 'OMR', name: 'Omani Rial' },
  LBP: { symbol: 'LBP', name: 'Lebanese Pound' },
  LYD: { symbol: 'LYD', name: 'Libyan Dinar' },
  SYP: { symbol: 'SYP', name: 'Syrian Pound' },
  TRY: { symbol: '₺', name: 'Turkish Lira' },
  CAD: { symbol: 'CA$', name: 'Canadian Dollar' },
  AUD: { symbol: 'A$', name: 'Australian Dollar' },
  CHF: { symbol: 'CHF', name: 'Swiss Franc' },
  JPY: { symbol: '¥', name: 'Japanese Yen' },
  KRW: { symbol: '₩', name: 'South Korean Won' },
  IDR: { symbol: 'Rp', name: 'Indonesian Rupiah' },
  VND: { symbol: '₫', name: 'Vietnamese Dong' },
  INR: { symbol: '₹', name: 'Indian Rupee' },
  PKR: { symbol: 'PKR', name: 'Pakistani Rupee' },
  BRL: { symbol: 'R$', name: 'Brazilian Real' },
  MXN: { symbol: 'MX$', name: 'Mexican Peso' },
  NGN: { symbol: '₦', name: 'Nigerian Naira' },
  ZAR: { symbol: 'ZAR', name: 'South African Rand' },
};

const HC_LABELS: Record<
  LocaleCode,
  {
    hoursCurrency: string;
    dailyHours: string;
    openTime: string;
    closeTime: string;
    pricePreview: string;
    searchCurrency: string;
    sameTimeErr: string;
    chooseBothErr: string;
  }
> = {
  en: {
    hoursCurrency: 'Opening Hours & Currency',
    dailyHours: 'Daily Opening Hours',
    openTime: 'Opening Time',
    closeTime: 'Closing Time',
    pricePreview: 'Price preview',
    searchCurrency: 'Search currency',
    sameTimeErr: 'Opening and closing times must differ.',
    chooseBothErr: 'Choose both an opening and a closing time.',
  },
  ar: {
    hoursCurrency: 'ساعات العمل والعملة',
    dailyHours: 'ساعات العمل اليومية',
    openTime: 'وقت الفتح',
    closeTime: 'وقت الإغلاق',
    pricePreview: 'معاينة السعر',
    searchCurrency: 'ابحث عن عملة',
    sameTimeErr: 'يجب أن يختلف وقت الفتح عن وقت الإغلاق.',
    chooseBothErr: 'اختر وقت الفتح ووقت الإغلاق.',
  },
  fr: {
    hoursCurrency: 'Horaires & Devise',
    dailyHours: 'Horaires d’ouverture',
    openTime: 'Ouverture',
    closeTime: 'Fermeture',
    pricePreview: 'Aperçu du prix',
    searchCurrency: 'Rechercher une devise',
    sameTimeErr: 'Les heures doivent être différentes.',
    chooseBothErr: 'Choisissez les deux horaires.',
  },
  es: {
    hoursCurrency: 'Horario y Moneda',
    dailyHours: 'Horario diario',
    openTime: 'Apertura',
    closeTime: 'Cierre',
    pricePreview: 'Vista previa',
    searchCurrency: 'Buscar moneda',
    sameTimeErr: 'Las horas deben ser distintas.',
    chooseBothErr: 'Elige apertura y cierre.',
  },
  de: {
    hoursCurrency: 'Öffnungszeiten & Währung',
    dailyHours: 'Tägliche Öffnungszeiten',
    openTime: 'Öffnet',
    closeTime: 'Schließt',
    pricePreview: 'Preisvorschau',
    searchCurrency: 'Währung suchen',
    sameTimeErr: 'Öffnungs- und Schließzeit müssen unterschiedlich sein.',
    chooseBothErr: 'Beide Zeiten wählen.',
  },
  tr: {
    hoursCurrency: 'Çalışma Saatleri ve Para Birimi',
    dailyHours: 'Günlük Çalışma Saatleri',
    openTime: 'Açılış Saati',
    closeTime: 'Kapanış Saati',
    pricePreview: 'Fiyat önizleme',
    searchCurrency: 'Para birimi ara',
    sameTimeErr: 'Açılış ve kapanış saatleri farklı olmalıdır.',
    chooseBothErr: 'İki saati de seçin.',
  },
};

function parseOpeningHours(raw: string | undefined): { open: string; close: string } {
  const match = /(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/.exec(raw ?? '');
  if (!match) return { open: '08:00', close: '22:00' };
  const pad = (v: string) => {
    const [h, m] = v.split(':');
    return `${(h ?? '08').padStart(2, '0')}:${(m ?? '00').padStart(2, '0')}`;
  };
  return { open: pad(match[1]!), close: pad(match[2]!) };
}

function getCurrencyDisplayName(code: CurrencyCode, locale: LocaleCode): string {
  const fallback = CURRENCY_META[code]?.name ?? code;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const display = new Intl.DisplayNames([locale], { type: 'currency' }).of(code);
      if (display && display !== code) return display;
    }
  } catch {
    // Fallback to English metadata when DisplayNames is unavailable.
  }
  return fallback;
}

function formatPreviewMoney(amount: number, currency: CurrencyCode, locale: LocaleCode): string {
  return formatCatalogMoney(amount, currency, locale);
}

/**
 * Store Identity configuration sheet (Ticket #21 + Ticket #26 printer config & test print).
 * Matches `qalart-app.html` `buildStorePrinterSheet`, `buildBusinessTypeSheet`, and
 * `buildHoursCurrencySheet` with dedicated sub-pages for Business Type and Hours & Currency.
 */
export function StoreIdentitySheet({
  locale,
  store,
  printerBridge = capacitorPrinterBridge,
  onClose,
  onSave,
}: StoreIdentitySheetProps) {
  const [subPage, setSubPage] = useState<'main' | 'biztype' | 'hours'>('main');
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const mainScrimRef = useRef<HTMLDivElement | null>(null);
  const subScrimRef = useRef<HTMLDivElement | null>(null);
  const subScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (subPage !== 'main' && subScrollRef.current) {
      subScrollRef.current.scrollTop = 0;
    }
  }, [subPage]);
  const [specialty, setSpecialty] = useState(() =>
    normalizeStoreSpecialty(store?.specialty),
  );
  const [displayName, setDisplayName] = useState(
    store?.displayName?.trim() ? store.displayName : 'My Qalart Store',
  );
  const [phone, setPhone] = useState(store?.phone ?? '');
  const [address, setAddress] = useState(store?.address ?? '');
  const [openingHours, setOpeningHours] = useState(
    store?.openingHours ?? '08:00 - 22:00',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    store?.currency ?? 'USD',
  );
  const [receiptFooter, setReceiptFooter] = useState(
    store?.receiptFooter ?? '',
  );
  const [printerIp, setPrinterIp] = useState(store?.printerIp ?? '');
  const [printerPort, setPrinterPort] = useState(String(store?.printerPort ?? 9100));
  const [testingPrint, setTestingPrint] = useState(false);
  const [printStatus, setPrintStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedPrinterRef = useRef(false);

  const lastSavedFieldsRef = useRef({
    displayName: (store?.displayName?.trim() ? store.displayName : 'My Qalart Store').trim(),
    phone: (store?.phone ?? '').trim(),
    address: (store?.address ?? '').trim(),
    receiptFooter: (store?.receiptFooter ?? '').trim(),
    openingHours: (store?.openingHours ?? '08:00 - 22:00').trim(),
    currency: (store?.currency ?? 'USD') as CurrencyCode,
    printerIp: (store?.printerIp ?? '').trim(),
    printerPort: String(store?.printerPort ?? 9100),
  });

  const latestRef = useRef({
    displayName,
    phone,
    address,
    receiptFooter,
    printerIp,
    printerPort,
    specialty,
    openingHours,
    currency,
  });
  latestRef.current = {
    displayName,
    phone,
    address,
    receiptFooter,
    printerIp,
    printerPort,
    specialty,
    openingHours,
    currency,
  };

  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const localeRef = useRef(locale);
  localeRef.current = locale;

  // Hours & Currency draft state
  const [hcOpen, setHcOpen] = useState(() => parseOpeningHours(store?.openingHours).open);
  const [hcClose, setHcClose] = useState(() => parseOpeningHours(store?.openingHours).close);
  const [hcCurrency, setHcCurrency] = useState<CurrencyCode>(store?.currency ?? 'USD');
  const [hcSearch, setHcSearch] = useState('');
  const [hcErr, setHcErr] = useState<string | null>(null);

  const hydratedStoreIdRef = useRef<string | null>(store?.id ?? null);
  useEffect(() => {
    if (!store) return;
    if (hydratedStoreIdRef.current === store.id) {
      // Never overwrite in-progress local edits when an auto-save promise echoes back.
      setSpecialty(normalizeStoreSpecialty(store.specialty));
      return;
    }
    hydratedStoreIdRef.current = store.id;
    const nextName = store.displayName?.trim() ? store.displayName : 'My Qalart Store';
    const nextPhone = store.phone ?? '';
    const nextAddr = store.address ?? '';
    const nextFooter = store.receiptFooter ?? '';
    const nextHours = store.openingHours ?? '08:00 - 22:00';
    const nextCurrency = store.currency ?? 'USD';
    setSpecialty(normalizeStoreSpecialty(store.specialty));
    setDisplayName(nextName);
    setPhone(nextPhone);
    setAddress(nextAddr);
    setOpeningHours(nextHours);
    setCurrency(nextCurrency);
    setReceiptFooter(nextFooter);
    lastSavedFieldsRef.current = {
      ...lastSavedFieldsRef.current,
      displayName: nextName.trim(),
      phone: nextPhone.trim(),
      address: nextAddr.trim(),
      receiptFooter: nextFooter.trim(),
      openingHours: nextHours.trim(),
      currency: nextCurrency,
    };
  }, [store]);

  useEffect(() => {
    let mounted = true;
    void loadPrinterConfig().then((cfg) => {
      if (!mounted) return;
      hydratedPrinterRef.current = true;
      if (cfg.printerIp) {
        setPrinterIp(cfg.printerIp);
        lastSavedFieldsRef.current.printerIp = cfg.printerIp.trim();
      }
      if (cfg.printerPort) {
        const portStr = String(cfg.printerPort);
        setPrinterPort(portStr);
        lastSavedFieldsRef.current.printerPort = portStr;
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const parsePortValue = (raw: string): number => {
    const n = parseLocalizedInt(raw);
    return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 9100;
  };

  const clearAutoSaveTimer = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const flushAutoSave = useCallback(async () => {
    clearAutoSaveTimer();
    const cur = latestRef.current;
    const prev = lastSavedFieldsRef.current;
    const trimmedName = cur.displayName.trim();
    const trimmedPhone = cur.phone.trim();
    const trimmedAddr = cur.address.trim();
    const trimmedFooter = cur.receiptFooter.trim();
    const trimmedIp = cur.printerIp.trim();
    const normalizedPort = String(parsePortValue(cur.printerPort));

    const printerChanged =
      hydratedPrinterRef.current &&
      (trimmedIp !== prev.printerIp || normalizedPort !== prev.printerPort);

    const trimmedHours = cur.openingHours.trim();
    const storeChanged =
      Boolean(trimmedName) &&
      (trimmedName !== prev.displayName ||
        trimmedPhone !== prev.phone ||
        trimmedAddr !== prev.address ||
        trimmedFooter !== prev.receiptFooter ||
        trimmedHours !== prev.openingHours ||
        cur.currency !== prev.currency);

    if (!printerChanged && !storeChanged) return;

    if (printerChanged) {
      lastSavedFieldsRef.current = {
        ...lastSavedFieldsRef.current,
        printerIp: trimmedIp,
        printerPort: normalizedPort,
      };
      void savePrinterConfig({
        printerIp: trimmedIp,
        printerPort: parsePortValue(normalizedPort),
      });
    }

    if (storeChanged) {
      lastSavedFieldsRef.current = {
        ...lastSavedFieldsRef.current,
        displayName: trimmedName,
        phone: trimmedPhone,
        address: trimmedAddr,
        receiptFooter: trimmedFooter,
        openingHours: trimmedHours,
        currency: cur.currency,
      };
      setError(null);
      try {
        await onSaveRef.current({
          displayName: trimmedName,
          specialty: cur.specialty,
          phone: trimmedPhone,
          address: trimmedAddr,
          openingHours: trimmedHours,
          currency: cur.currency,
          receiptFooter: trimmedFooter,
        });
      } catch {
        // Restore previous saved snapshot so retry works on next blur/back
        lastSavedFieldsRef.current = {
          ...lastSavedFieldsRef.current,
          displayName: prev.displayName,
          phone: prev.phone,
          address: prev.address,
          receiptFooter: prev.receiptFooter,
          openingHours: prev.openingHours,
          currency: prev.currency,
        };
        setError(t(localeRef.current, 'storeIdentity.saveError'));
      }
    }
  }, [clearAutoSaveTimer]);

  const scheduleAutoSave = useCallback(() => {
    clearAutoSaveTimer();
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      void flushAutoSave();
    }, 600);
  }, [clearAutoSaveTimer, flushAutoSave]);

  useEffect(() => {
    return () => {
      void flushAutoSave();
    };
  }, [flushAutoSave]);

  const handleCloseSubPage = useCallback(() => {
    closeFullSheet(subScrimRef.current, () => setSubPage('main'));
  }, []);

  const handleCloseSheet = useCallback(() => {
    void flushAutoSave();
    closeFullSheet(mainScrimRef.current, onClose);
  }, [flushAutoSave, onClose]);

  useEffect(() => {
    if (subPage === 'main') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleCloseSubPage();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleCloseSubPage, subPage]);

  const handleSelectSpecialty = async (nextSpecialty: typeof specialty) => {
    const prev = specialty;
    setSpecialty(nextSpecialty);
    setError(null);
    handleCloseSubPage();
    try {
      await onSave({ specialty: nextSpecialty });
    } catch {
      setSpecialty(prev);
      setError(t(locale, 'storeIdentity.saveError'));
    }
  };

  const openHoursPage = () => {
    const parsed = parseOpeningHours(openingHours);
    setHcOpen(parsed.open);
    setHcClose(parsed.close);
    setHcCurrency(currency);
    setHcSearch('');
    setHcErr(null);
    setSubPage('hours');
  };

  const handleSaveHoursCurrency = async () => {
    const labels = HC_LABELS[locale];
    const openVal = hcOpen.trim();
    const closeVal = hcClose.trim();
    if (!openVal || !closeVal) {
      setHcErr(labels.chooseBothErr);
      return;
    }
    if (openVal === closeVal) {
      setHcErr(labels.sameTimeErr);
      return;
    }
    const nextHours = `${openVal} - ${closeVal}`;
    setHcErr(null);
    setOpeningHours(nextHours);
    setCurrency(hcCurrency);
    setSaving(true);
    try {
      await onSave({ openingHours: nextHours, currency: hcCurrency });
      setSubPage('main');
    } catch {
      setHcErr(t(locale, 'storeIdentity.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const parsePort = (): number => {
    const n = parseLocalizedInt(printerPort);
    return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 9100;
  };

  const handleTestPrint = async () => {
    const port = parsePort();
    setTestingPrint(true);
    setPrintStatus(null);
    try {
      await savePrinterConfig({ printerIp: printerIp.trim(), printerPort: port });
      const res = await printerBridge.testPrint({
        storeName: displayName.trim() || 'Qalart',
        locale,
        printerIp: printerIp.trim() || undefined,
        printerPort: port,
      });
      if (res.ok) {
        setPrintStatus({
          kind: 'ok',
          text:
            res.mode === 'thermal'
              ? t(locale, 'printer.testOkThermal')
              : t(locale, 'printer.testOkPdf'),
        });
      } else {
        setPrintStatus({
          kind: 'err',
          text: res.error || t(locale, 'printer.printFailed'),
        });
      }
    } finally {
      setTestingPrint(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void flushAutoSave();
  };

  const currentSpec = getSpecialtyMeta(specialty);
  const hcLabels = HC_LABELS[locale];
  const filteredCurrencies = SUPPORTED_CURRENCIES.filter((code) => {
    const needle = hcSearch.trim().toLowerCase();
    if (!needle) return true;
    const meta = CURRENCY_META[code] ?? { symbol: code, name: code };
    const localizedName = getCurrencyDisplayName(code, locale);
    return `${code} ${localizedName} ${meta.name} ${meta.symbol}`.toLowerCase().includes(needle);
  });

  return (
    <>
      <div
        ref={mainScrimRef}
        className="q-scrim full open"
        role="dialog"
        aria-modal="true"
        aria-hidden={subPage !== 'main' ? true : undefined}
        aria-label={t(locale, 'storeIdentity.title')}
      >
        <div className="q-sheet full open" ref={sheetRef}>
        <div className="sub-top full-top" data-page="store">
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={handleCloseSheet}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <h3 className="sub-title">{t(locale, 'storeIdentity.title')}</h3>
          <span className="sub-spacer" />
        </div>

        {error && (
          <div className="info-banner danger" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)}>
          {/* Setting row opening dedicated Business Type page */}
          <div className="card-group" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className="set-row"
              data-testid="open-biztype-row"
              onClick={() => setSubPage('biztype')}
            >
              <span
                className={`row-sq ${currentSpec.bgClass}`}
                data-specialty-art={currentSpec.bizKey}
              >
                <QBizArt name={currentSpec.bizKey} size={24} />
              </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'storeIdentity.businessTypeTitle')}</span>
                <span className="row-sub">{t(locale, currentSpec.nameKey)}</span>
              </span>
              <span className="chev">
                <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
              </span>
            </button>
          </div>

          <div className="sheet-sec">{t(locale, 'storeIdentity.basicInfoTitle')}</div>
          <div className="field">
            <label className="label" htmlFor="storeNameInput">
              {t(locale, 'operator.storeNameLabel')}
            </label>
            <ImeInput
              id="storeNameInput"
              className="input"
              maxLength={80}
              required
              value={displayName}
              onValueChange={(next) => {
                setDisplayName(next);
                latestRef.current.displayName = next;
                scheduleAutoSave();
              }}
              onBlur={() => void flushAutoSave()}
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="storePhoneInput">
              {t(locale, 'storeIdentity.phoneLabel')}
            </label>
            <ImeInput
              id="storePhoneInput"
              type="tel"
              dir="ltr"
              className="input num"
              maxLength={40}
              placeholder={t(locale, 'storeIdentity.phonePlaceholder')}
              value={phone}
              onValueChange={(next) => {
                setPhone(next);
                latestRef.current.phone = next;
                scheduleAutoSave();
              }}
              onBlur={() => void flushAutoSave()}
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="storeAddressInput">
              {t(locale, 'storeIdentity.addressLabel')}
            </label>
            <ImeInput
              id="storeAddressInput"
              className="input"
              maxLength={160}
              placeholder={t(locale, 'storeIdentity.addressPlaceholder')}
              value={address}
              onValueChange={(next) => {
                setAddress(next);
                latestRef.current.address = next;
                scheduleAutoSave();
              }}
              onBlur={() => void flushAutoSave()}
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="storeFooterInput">
              {t(locale, 'storeIdentity.receiptFooterLabel')}
            </label>
            <ImeInput
              id="storeFooterInput"
              className="input"
              maxLength={200}
              placeholder={t(locale, 'storeIdentity.receiptFooterPlaceholder')}
              value={receiptFooter}
              onValueChange={(next) => {
                setReceiptFooter(next);
                latestRef.current.receiptFooter = next;
                scheduleAutoSave();
              }}
              onBlur={() => void flushAutoSave()}
            />
          </div>

          <div className="form-2">
            <div className="field">
              <label className="label" htmlFor="storeOpenTimeInput">
                {hcLabels.openTime}
              </label>
              <input
                id="storeOpenTimeInput"
                type="time"
                dir="ltr"
                className="input num"
                value={parseOpeningHours(openingHours).open}
                onChange={(e) => {
                  const nextOpen = e.target.value;
                  if (!nextOpen) return;
                  const closePart = parseOpeningHours(latestRef.current.openingHours).close;
                  const nextHours = `${nextOpen} - ${closePart}`;
                  setOpeningHours(nextHours);
                  latestRef.current.openingHours = nextHours;
                  scheduleAutoSave();
                }}
                onBlur={() => void flushAutoSave()}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="storeCloseTimeInput">
                {hcLabels.closeTime}
              </label>
              <input
                id="storeCloseTimeInput"
                type="time"
                dir="ltr"
                className="input num"
                value={parseOpeningHours(openingHours).close}
                onChange={(e) => {
                  const nextClose = e.target.value;
                  if (!nextClose) return;
                  const openPart = parseOpeningHours(latestRef.current.openingHours).open;
                  const nextHours = `${openPart} - ${nextClose}`;
                  setOpeningHours(nextHours);
                  latestRef.current.openingHours = nextHours;
                  scheduleAutoSave();
                }}
                onBlur={() => void flushAutoSave()}
              />
            </div>
          </div>

          <button
            type="button"
            className="sw-row store-cur-btn aui-ripple"
            style={{ marginBottom: 14 }}
            data-testid="open-currency-picker-btn"
            onClick={() => {
              setHcCurrency(currency);
              setHcSearch('');
              setSubPage('hours');
            }}
          >
            <span
              className="row-sq bg-butter store-cur-sq num"
              style={{ fontSize: CURRENCY_META[currency].symbol.length > 2 ? 12 : 16 }}
              aria-hidden="true"
            >
              {CURRENCY_META[currency].symbol}
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'storeIdentity.currencyLabel')}</span>
              <span className="row-sub num">
                {currency} · {getCurrencyDisplayName(currency, locale)}
              </span>
            </span>
            <span className="chev" aria-hidden="true">
              <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
            </span>
          </button>

          <div className="sw-row" style={{ marginBottom: 14 }}>
            <span className="row-sq bg-mint">
              <QIcon name="users" size={18} />
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'subq.pickerSettingTitle')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                aria-label={t(locale, 'subq.pickerSettingTitle')}
                checked={Boolean(store?.subQueuePickerEnabled)}
                onChange={(e) => {
                  void onSave({ subQueuePickerEnabled: e.target.checked });
                }}
              />
              <span />
            </label>
          </div>

          <div className="sw-row" style={{ marginBottom: 14 }}>
            <span className="row-sq bg-peach">
              <QIcon name="bag" size={18} />
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'storeIdentity.productMenuMode')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                aria-label={t(locale, 'storeIdentity.productMenuMode')}
                data-testid="toggle-product-menu-mode"
                checked={store?.queueMode === 'product_menu'}
                onChange={(e) => {
                  void onSave({
                    queueMode: e.target.checked ? 'product_menu' : 'standard',
                  });
                }}
              />
              <span />
            </label>
          </div>

          <div className="sw-row" style={{ marginBottom: 14 }}>
            <span className="row-sq bg-sky">
              <QIcon name="ticket" size={18} />
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'storeIdentity.allowJoinWithoutOrder')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                aria-label={t(locale, 'storeIdentity.allowJoinWithoutOrder')}
                data-testid="toggle-allow-join-without-order"
                checked={store?.allowJoinWithoutOrdering !== false}
                onChange={(e) => {
                  void onSave({ allowJoinWithoutOrdering: e.target.checked });
                }}
              />
              <span />
            </label>
          </div>

          {/* 80mm Thermal Printer configuration (exact 1:1 qalart-app.html form-ip) */}
          <div className="sheet-sec">{t(locale, 'printer.sectionTitle')}</div>
          <div className="form-ip">
            <div className="field">
              <label className="label" htmlFor="storePrinterIpInput">
                {t(locale, 'printer.ipLabel')}
              </label>
              <input
                id="storePrinterIpInput"
                data-testid="printer-ip-input"
                className="input num"
                inputMode="decimal"
                placeholder="192.168.1.100"
                value={printerIp}
                onChange={(e) => {
                  setPrinterIp(e.target.value);
                  scheduleAutoSave();
                }}
                onBlur={() => void flushAutoSave()}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="storePrinterPortInput">
                {t(locale, 'printer.portLabel')}
              </label>
              <input
                id="storePrinterPortInput"
                data-testid="printer-port-input"
                type="text"
                dir="ltr"
                className="input num"
                inputMode="numeric"
                value={printerPort}
                onChange={(e) => {
                  const next = normalizeLocalizedNumber(e.target.value, { allowDecimal: false });
                  setPrinterPort(next);
                  scheduleAutoSave();
                }}
                onBlur={() => void flushAutoSave()}
              />
            </div>
          </div>
          {printStatus && (
            <div
              className={`info-banner ${printStatus.kind === 'ok' ? 'mint' : 'danger'}`}
              role="status"
              data-testid="printer-test-status"
              style={{ marginBottom: 8 }}
            >
              {printStatus.text}
            </div>
          )}

          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn soft aui-ripple block"
              data-testid="printer-test-btn"
              disabled={testingPrint}
              onClick={() => void handleTestPrint()}
            >
              <QIcon name="printer" size={16} />
              <span>{t(locale, 'printer.testPrint')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

      {subPage === 'biztype' && (
        <div
          ref={subScrimRef}
          className="q-scrim full open"
          style={{ zIndex: 920 }}
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'storeIdentity.businessTypeTitle')}
          data-testid="biztype-sheet"
        >
          <div className="q-sheet full open" ref={subScrollRef}>
            <div className="sub-top full-top" data-page="biztype">
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.back')}
                onClick={handleCloseSubPage}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <h3 className="sub-title">{t(locale, 'storeIdentity.businessTypeTitle')}</h3>
              <span className="sub-spacer" />
            </div>
            <div
              className="card-group biz-list aui-stagger"
              role="radiogroup"
              aria-label={t(locale, 'storeIdentity.businessTypeTitle')}
              data-testid="specialty-vertical-list"
            >
              {SPECIALTY_LIST.map((item) => {
                const selected = specialty === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`biz-row${selected ? ' on' : ''}`}
                    data-testid={`specialty-option-${item.id}`}
                    onClick={() => void handleSelectSpecialty(item.id)}
                  >
                    <span
                      className={`biz-art ${item.bgClass}`}
                      data-specialty-art={item.bizKey}
                    >
                      <QBizArt name={item.bizKey} size={34} />
                    </span>
                    <span className="biz-txt">
                      <span className="row-title">{t(locale, item.nameKey)}</span>
                    </span>
                    <span className={`biz-chk${selected ? ' on' : ''}`} aria-hidden="true">
                      {selected ? <QIcon name="check" size={14} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {subPage === 'hours' && (
        <div
          ref={subScrimRef}
          className="q-scrim full open"
          style={{ zIndex: 920 }}
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'storeIdentity.currencyLabel')}
          data-testid="currency-picker-sheet"
        >
          <div className="q-sheet full open" ref={subScrollRef}>
            <div className="sub-top full-top" data-page="currency">
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.back')}
                onClick={handleCloseSubPage}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <h3 className="sub-title">{t(locale, 'storeIdentity.currencyLabel')}</h3>
              <span className="sub-spacer" />
            </div>

            <div className="hc-preview" style={{ marginTop: 6 }}>
              <span>{hcLabels.pricePreview}</span>
              <strong className="num">
                <bdi dir="ltr">{formatPreviewMoney(4.2, currency, locale)}</bdi>
              </strong>
            </div>

            <div className="search-pill sheet-search" style={{ marginTop: 12 }}>
              <QIcon name="search" size={18} />
              <ImeInput
                type="search"
                placeholder={hcLabels.searchCurrency}
                autoComplete="off"
                value={hcSearch}
                onValueChange={(next) => setHcSearch(next)}
              />
            </div>

            <div className="card-group" data-testid="currency-list">
              {filteredCurrencies.map((code) => {
                const meta = CURRENCY_META[code];
                const selected = currency === code;
                return (
                  <button
                    key={code}
                    type="button"
                    className={`cur-row${selected ? ' on' : ''}`}
                    data-testid={`currency-option-${code}`}
                    aria-pressed={selected}
                    onClick={() => {
                      setCurrency(code);
                      setHcCurrency(code);
                      latestRef.current.currency = code;
                      handleCloseSubPage();
                      void flushAutoSave();
                    }}
                  >
                    <span className="cur-sym">{meta.symbol}</span>
                    <span className="row-txt">
                      <span className="row-title">{code}</span>
                      <span className="row-sub">{getCurrencyDisplayName(code, locale)}</span>
                    </span>
                    <span className={`aui-chk${selected ? ' on' : ''}`} aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path d="M5 12.5 9.5 17 19 7.5" />
                      </svg>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
