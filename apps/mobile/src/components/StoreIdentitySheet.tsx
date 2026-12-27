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
import { useEffect, useState } from 'react';
import { capacitorPrinterBridge, type QalartPrinterBridge } from '@/lib/printer';
import { SPECIALTY_LIST } from '@/lib/specialty';
import { loadPrinterConfig, savePrinterConfig } from '@/lib/storage';
import { QBizArt, QIcon } from './QalartArt';

export interface StoreIdentitySheetProps {
  locale: LocaleCode;
  store: Store | null;
  printerBridge?: QalartPrinterBridge;
  onClose: () => void;
  onSave: (patch: StoreUpdateInput) => Promise<void>;
}

/**
 * Store Identity configuration sheet (Ticket #21 + Ticket #26 printer config & test print).
 * Uses exact `qalart-design.css` tokens/classes and `QalartArt.tsx`'s `QBizArt` SVGs.
 */
export function StoreIdentitySheet({
  locale,
  store,
  printerBridge = capacitorPrinterBridge,
  onClose,
  onSave,
}: StoreIdentitySheetProps) {
  const [specialty, setSpecialty] = useState(() =>
    normalizeStoreSpecialty(store?.specialty),
  );
  const [displayName, setDisplayName] = useState(
    store?.displayName ?? 'My Qalart Store',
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

  useEffect(() => {
    let mounted = true;
    void loadPrinterConfig().then((cfg) => {
      if (!mounted) return;
      if (cfg.printerIp) setPrinterIp(cfg.printerIp);
      if (cfg.printerPort) setPrinterPort(String(cfg.printerPort));
    });
    return () => {
      mounted = false;
    };
  }, []);

  const parsePort = (): number => {
    const n = Number.parseInt(printerPort.trim(), 10);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) return;
    setSaving(true);
    setError(null);
    try {
      await savePrinterConfig({ printerIp: printerIp.trim(), printerPort: parsePort() });
      await onSave({
        displayName: trimmedName,
        specialty,
        phone: phone.trim(),
        address: address.trim(),
        openingHours: openingHours.trim(),
        currency,
        receiptFooter: receiptFooter.trim(),
      });
      onClose();
    } catch {
      setError(t(locale, 'storeIdentity.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'storeIdentity.title')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div>
            <h2 className="sheet-title">{t(locale, 'storeIdentity.title')}</h2>
            <p className="sheet-sub">{t(locale, 'storeIdentity.subtitle')}</p>
          </div>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <QIcon name="close" size={18} />
          </button>
        </div>

        {error && (
          <div className="info-banner danger" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <span className="label">{t(locale, 'storeIdentity.businessTypeTitle')}</span>
            <div
              className="card-group biz-list"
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
                    onClick={() => setSpecialty(item.id)}
                  >
                    <span
                      className={`biz-art ${item.bgClass}`}
                      data-specialty-art={item.bizKey}
                    >
                      <QBizArt name={item.bizKey} size={34} />
                    </span>
                    <span className="biz-txt">
                      <span className="row-title">{t(locale, item.nameKey)}</span>
                      <span className="row-sub">{t(locale, item.subKey)}</span>
                    </span>
                    <span className={`biz-chk${selected ? ' on' : ''}`} aria-hidden="true">
                      {selected ? <QIcon name="check" size={14} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <span className="label">{t(locale, 'storeIdentity.basicInfoTitle')}</span>
            <div
              className="card-group"
              style={{ background: 'var(--well)', boxShadow: 'none', padding: 12 }}
            >
              <div className="field">
                <label className="label" htmlFor="storeNameInput">
                  {t(locale, 'operator.storeNameLabel')}
                </label>
                <input
                  id="storeNameInput"
                  className="input"
                  style={{ background: 'var(--card)' }}
                  maxLength={80}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="storePhoneInput">
                  {t(locale, 'storeIdentity.phoneLabel')}
                </label>
                <input
                  id="storePhoneInput"
                  type="tel"
                  className="input num"
                  style={{ background: 'var(--card)' }}
                  maxLength={40}
                  placeholder={t(locale, 'storeIdentity.phonePlaceholder')}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="storeAddressInput">
                  {t(locale, 'storeIdentity.addressLabel')}
                </label>
                <input
                  id="storeAddressInput"
                  className="input"
                  style={{ background: 'var(--card)' }}
                  maxLength={160}
                  placeholder={t(locale, 'storeIdentity.addressPlaceholder')}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="storeHoursInput">
                  {t(locale, 'storeIdentity.openingHoursLabel')}
                </label>
                <input
                  id="storeHoursInput"
                  className="input num"
                  style={{ background: 'var(--card)' }}
                  maxLength={80}
                  placeholder={t(locale, 'storeIdentity.openingHoursPlaceholder')}
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="storeCurrencySelect">
                  {t(locale, 'storeIdentity.currencyLabel')}
                </label>
                <select
                  id="storeCurrencySelect"
                  className="input num"
                  style={{ background: 'var(--card)' }}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                >
                  {SUPPORTED_CURRENCIES.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label className="label" htmlFor="storeFooterInput">
                  {t(locale, 'storeIdentity.receiptFooterLabel')}
                </label>
                <input
                  id="storeFooterInput"
                  className="input"
                  style={{ background: 'var(--card)' }}
                  maxLength={200}
                  placeholder={t(locale, 'storeIdentity.receiptFooterPlaceholder')}
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="sw-row" style={{ marginBottom: 14 }}>
            <span className="row-sq bg-mint">
              <QIcon name="users" size={18} />
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'subq.pickerSettingTitle')}</span>
              <span className="row-sub">{t(locale, 'subq.pickerSettingHint')}</span>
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
            <span className="row-sq bg-butter">
              <QIcon name="store" size={18} />
            </span>
            <span className="sw-txt">
              <span className="row-title">{t(locale, 'storeIdentity.productMenuMode')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                data-testid="toggle-product-menu-mode"
                aria-label={t(locale, 'storeIdentity.productMenuMode')}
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
                data-testid="toggle-allow-join-without-order"
                aria-label={t(locale, 'storeIdentity.allowJoinWithoutOrder')}
                checked={store?.allowJoinWithoutOrdering !== false}
                onChange={(e) => {
                  void onSave({ allowJoinWithoutOrdering: e.target.checked });
                }}
              />
              <span />
            </label>
          </div>

          <div className="field">
            <span className="label">{t(locale, 'printer.sectionTitle')}</span>
            <div
              className="card-group"
              style={{ background: 'var(--well)', boxShadow: 'none', padding: 12 }}
            >
              <div className="form-2">
                <div className="field" style={{ marginBottom: 8 }}>
                  <label className="label" htmlFor="printerIpInput">
                    {t(locale, 'printer.ipLabel')}
                  </label>
                  <input
                    id="printerIpInput"
                    data-testid="printer-ip-input"
                    className="input num"
                    style={{ background: 'var(--card)' }}
                    inputMode="decimal"
                    maxLength={64}
                    placeholder={t(locale, 'printer.ipPlaceholder')}
                    value={printerIp}
                    onChange={(e) => setPrinterIp(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 8 }}>
                  <label className="label" htmlFor="printerPortInput">
                    {t(locale, 'printer.portLabel')}
                  </label>
                  <input
                    id="printerPortInput"
                    data-testid="printer-port-input"
                    type="number"
                    min={1}
                    max={65535}
                    className="input num"
                    style={{ background: 'var(--card)' }}
                    inputMode="numeric"
                    value={printerPort}
                    onChange={(e) => setPrinterPort(e.target.value)}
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
              <button
                type="button"
                className="btn soft sheet-full aui-ripple"
                data-testid="printer-test-btn"
                disabled={testingPrint}
                onClick={() => void handleTestPrint()}
              >
                <QIcon name="printer" size={16} />
                <span>{t(locale, 'printer.testPrint')}</span>
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn forest q-solid-forest sheet-full aui-ripple"
            disabled={saving || !displayName.trim()}
          >
            {t(locale, 'operator.saveStore')}
          </button>
        </form>
      </div>
    </div>
  );
}
