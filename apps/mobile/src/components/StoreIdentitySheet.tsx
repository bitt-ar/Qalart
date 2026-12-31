'use client';

import {
  normalizeStoreSpecialty,
  t,
  type CurrencyCode,
  type LocaleCode,
  type Store,
  type StoreUpdateInput,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { capacitorPrinterBridge, type QalartPrinterBridge } from '@/lib/printer';
import { parseLocalizedInt } from '@/lib/input-utils';
import { loadPrinterConfig, savePrinterConfig } from '@/lib/storage';
import { V3StoreIdentityPage } from '@/v3/screens/settings';

export interface StoreIdentitySheetProps {
  locale: LocaleCode;
  store: Store | null;
  printerBridge?: QalartPrinterBridge;
  onClose: () => void;
  onSave: (patch: StoreUpdateInput) => Promise<void>;
  /** Optional v3 props. */
  theme?: ThemePalette;
  isDark?: boolean;
  hapticsEnabled?: boolean;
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

export function StoreIdentitySheet({
  locale,
  store,
  printerBridge = capacitorPrinterBridge,
  onClose,
  onSave,
  hapticsEnabled = true,
  theme,
  isDark,
}: StoreIdentitySheetProps) {
  const [subPage, setSubPage] = useState<'main' | 'biztype' | 'hours'>('main');
  const [specialty, setSpecialty] = useState(() => normalizeStoreSpecialty(store?.specialty));
  const [displayName, setDisplayName] = useState(
    store?.displayName?.trim() ? store.displayName : 'My Qalart Store',
  );
  const [phone, setPhone] = useState(store?.phone ?? '');
  const [address, setAddress] = useState(store?.address ?? '');
  const [openingHours, setOpeningHours] = useState(store?.openingHours ?? '08:00 - 22:00');
  const [currency, setCurrency] = useState<CurrencyCode>(store?.currency ?? 'USD');
  const [receiptFooter, setReceiptFooter] = useState(store?.receiptFooter ?? '');
  const [printerIp, setPrinterIp] = useState(store?.printerIp ?? '');
  const [printerPort, setPrinterPort] = useState(String(store?.printerPort ?? 9100));
  const [testingPrint, setTestingPrint] = useState(false);
  const [printStatus, setPrintStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hcSearch, setHcSearch] = useState('');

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

  const hydratedStoreIdRef = useRef<string | null>(store?.id ?? null);
  useEffect(() => {
    if (!store) return;
    if (hydratedStoreIdRef.current === store.id) {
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
    const trimmedHours = cur.openingHours.trim();

    const printerChanged =
      hydratedPrinterRef.current &&
      (trimmedIp !== prev.printerIp || normalizedPort !== prev.printerPort);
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

  useEffect(() => {
    if (subPage === 'main') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setSubPage('main');
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [subPage]);

  const handleSelectSpecialty = async (nextSpecialty: typeof specialty) => {
    const prev = specialty;
    setSpecialty(nextSpecialty);
    setError(null);
    setSubPage('main');
    try {
      await onSave({ specialty: nextSpecialty });
    } catch {
      setSpecialty(prev);
      setError(t(locale, 'storeIdentity.saveError'));
    }
  };

  const handleTestPrint = async () => {
    const port = parsePortValue(printerPort);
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

  const parsedHours = parseOpeningHours(openingHours);

  return (
    <V3StoreIdentityPage
      locale={locale}
      store={store}
      subPage={subPage}
      specialty={specialty}
      displayName={displayName}
      phone={phone}
      address={address}
      receiptFooter={receiptFooter}
      openingHoursOpen={parsedHours.open}
      openingHoursClose={parsedHours.close}
      currency={currency}
      printerIp={printerIp}
      printerPort={printerPort}
      testingPrint={testingPrint}
      printStatus={printStatus}
      error={error}
      hcSearch={hcSearch}
      hcLabels={HC_LABELS[locale]}
      getCurrencyDisplayName={getCurrencyDisplayName}
      theme={theme}
      isDark={isDark}
      hapticsEnabled={hapticsEnabled}
      onClose={() => {
        void flushAutoSave();
        onClose();
      }}
      onOpenSubPage={(page) => {
        setHcSearch('');
        setSubPage(page);
      }}
      onSelectSpecialty={(next) => void handleSelectSpecialty(next)}
      onFieldChange={(field, value) => {
        if (field === 'displayName') {
          setDisplayName(value);
          latestRef.current.displayName = value;
        } else if (field === 'phone') {
          setPhone(value);
          latestRef.current.phone = value;
        } else if (field === 'address') {
          setAddress(value);
          latestRef.current.address = value;
        } else if (field === 'receiptFooter') {
          setReceiptFooter(value);
          latestRef.current.receiptFooter = value;
        } else if (field === 'openTime') {
          const nextHours = `${value} - ${parsedHours.close}`;
          setOpeningHours(nextHours);
          latestRef.current.openingHours = nextHours;
        } else if (field === 'closeTime') {
          const nextHours = `${parsedHours.open} - ${value}`;
          setOpeningHours(nextHours);
          latestRef.current.openingHours = nextHours;
        } else if (field === 'printerIp') {
          setPrinterIp(value);
          latestRef.current.printerIp = value;
        } else if (field === 'printerPort') {
          setPrinterPort(value);
          latestRef.current.printerPort = value;
        }
        scheduleAutoSave();
      }}
      onFieldBlur={() => void flushAutoSave()}
      onToggleSubQueuePicker={(checked) => void onSave({ subQueuePickerEnabled: checked })}
      onToggleProductMenu={(checked) =>
        void onSave({ queueMode: checked ? 'product_menu' : 'standard' })
      }
      onToggleAllowWithoutOrder={(checked) =>
        void onSave({ allowJoinWithoutOrdering: checked })
      }
      onSelectCurrency={(code) => {
        setCurrency(code);
        latestRef.current.currency = code;
        setSubPage('main');
        void flushAutoSave();
      }}
      onHcSearchChange={setHcSearch}
      onTestPrint={() => void handleTestPrint()}
    />
  );
}
