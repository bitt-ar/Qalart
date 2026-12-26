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
import { useState } from 'react';
import { CheckIcon, CloseIcon } from './Icons';
import { SPECIALTY_LIST, SpecialtyArtwork } from './SpecialtyArtwork';

export interface StoreIdentitySheetProps {
  locale: LocaleCode;
  store: Store | null;
  onClose: () => void;
  onSave: (patch: StoreUpdateInput) => Promise<void>;
}

/**
 * Store Identity configuration sheet (Ticket #21).
 * Renders a clean vertical Queue & Business Type list (no 2-column grid, no developer jargon)
 * with all 6 bespoke Forest Garden specialty SVGs, Basic Information, Opening Hours, and Currency.
 */
export function StoreIdentitySheet({
  locale,
  store,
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (!trimmedName) return;
    setSaving(true);
    setError(null);
    try {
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
      className="q-scrim"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'storeIdentity.title')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div>
            <h2 className="sheet-title">{t(locale, 'storeIdentity.title')}</h2>
            <p className="sheet-sub">{t(locale, 'storeIdentity.subtitle')}</p>
          </div>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.close')}
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {error && (
          <div className="info-banner danger" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="q-field">
            <span className="q-label">{t(locale, 'storeIdentity.businessTypeTitle')}</span>
            <div
              className="biz-list"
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
                    <span className={`biz-art ${item.toneClass}`}>
                      <SpecialtyArtwork specialty={item.id} size={32} />
                    </span>
                    <span className="biz-txt">
                      <span className="biz-title">{t(locale, item.nameKey)}</span>
                      <span className="biz-sub">{t(locale, item.subKey)}</span>
                    </span>
                    <span className={`biz-chk${selected ? ' on' : ''}`} aria-hidden="true">
                      {selected ? <CheckIcon size={14} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="q-field">
            <span className="q-label">{t(locale, 'storeIdentity.basicInfoTitle')}</span>
            <div className="q-card-group" style={{ background: 'var(--well)', boxShadow: 'none', padding: 12 }}>
              <div className="q-field">
                <label className="q-label" htmlFor="storeNameInput">
                  {t(locale, 'operator.storeNameLabel')}
                </label>
                <input
                  id="storeNameInput"
                  className="q-input"
                  style={{ background: 'var(--card)' }}
                  maxLength={80}
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="q-field">
                <label className="q-label" htmlFor="storePhoneInput">
                  {t(locale, 'storeIdentity.phoneLabel')}
                </label>
                <input
                  id="storePhoneInput"
                  type="tel"
                  className="q-input num"
                  style={{ background: 'var(--card)' }}
                  maxLength={40}
                  placeholder={t(locale, 'storeIdentity.phonePlaceholder')}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="q-field">
                <label className="q-label" htmlFor="storeAddressInput">
                  {t(locale, 'storeIdentity.addressLabel')}
                </label>
                <input
                  id="storeAddressInput"
                  className="q-input"
                  style={{ background: 'var(--card)' }}
                  maxLength={160}
                  placeholder={t(locale, 'storeIdentity.addressPlaceholder')}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <div className="q-field">
                <label className="q-label" htmlFor="storeHoursInput">
                  {t(locale, 'storeIdentity.openingHoursLabel')}
                </label>
                <input
                  id="storeHoursInput"
                  className="q-input num"
                  style={{ background: 'var(--card)' }}
                  maxLength={80}
                  placeholder={t(locale, 'storeIdentity.openingHoursPlaceholder')}
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                />
              </div>

              <div className="q-field">
                <label className="q-label" htmlFor="storeCurrencySelect">
                  {t(locale, 'storeIdentity.currencyLabel')}
                </label>
                <select
                  id="storeCurrencySelect"
                  className="q-input num"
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

              <div className="q-field" style={{ marginBottom: 0 }}>
                <label className="q-label" htmlFor="storeFooterInput">
                  {t(locale, 'storeIdentity.receiptFooterLabel')}
                </label>
                <input
                  id="storeFooterInput"
                  className="q-input"
                  style={{ background: 'var(--card)' }}
                  maxLength={200}
                  placeholder={t(locale, 'storeIdentity.receiptFooterPlaceholder')}
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="q-btn q-btn-forest q-btn-block"
            disabled={saving || !displayName.trim()}
          >
            {t(locale, 'operator.saveStore')}
          </button>
        </form>
      </div>
    </div>
  );
}
