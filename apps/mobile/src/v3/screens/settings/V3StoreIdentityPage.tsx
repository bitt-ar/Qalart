'use client';

import {
  SUPPORTED_CURRENCIES,
  t,
  type CanonicalSpecialty,
  type CurrencyCode,
  type LocaleCode,
  type Store,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback } from 'react';
import { normalizeLocalizedNumber } from '@/lib/input-utils';
import { SPECIALTY_LIST, getSpecialtyMeta } from '@/lib/specialty';
import { getLibraryEntriesByBusiness, specialtyToLibraryBusiness } from '@/v3/look';
import type { StackPageEntry } from '@/v3/motion';
import { Button, Cut, Field, Icon, Page, Section } from '@/v3/ui';
import { V3BackSwipeHost } from './V3BackSwipeStack';
import { V3SwitchRow } from './V3SwitchRow';

export interface V3StoreIdentityPageProps {
  locale: LocaleCode;
  store: Store | null;
  subPage: 'main' | 'biztype' | 'hours';
  specialty: CanonicalSpecialty;
  displayName: string;
  phone: string;
  address: string;
  receiptFooter: string;
  openingHoursOpen: string;
  openingHoursClose: string;
  currency: CurrencyCode;
  printerIp: string;
  printerPort: string;
  testingPrint: boolean;
  printStatus: { kind: 'ok' | 'err'; text: string } | null;
  error: string | null;
  hcSearch: string;
  hcLabels: {
    hoursCurrency: string;
    dailyHours: string;
    openTime: string;
    closeTime: string;
    pricePreview: string;
    searchCurrency: string;
    sameTimeErr: string;
    chooseBothErr: string;
  };
  getCurrencyDisplayName: (code: CurrencyCode, locale: LocaleCode) => string;
  theme?: ThemePalette;
  isDark?: boolean;
  hapticsEnabled?: boolean;
  onClose: () => void;
  onOpenSubPage: (page: 'main' | 'biztype' | 'hours') => void;
  onSelectSpecialty: (next: CanonicalSpecialty) => void;
  onFieldChange: (
    field:
      | 'displayName'
      | 'phone'
      | 'address'
      | 'receiptFooter'
      | 'openTime'
      | 'closeTime'
      | 'printerIp'
      | 'printerPort',
    value: string,
  ) => void;
  onFieldBlur: () => void;
  onToggleSubQueuePicker: (checked: boolean) => void;
  onToggleProductMenu: (checked: boolean) => void;
  onToggleAllowWithoutOrder: (checked: boolean) => void;
  onSelectCurrency: (code: CurrencyCode) => void;
  onHcSearchChange: (q: string) => void;
  onTestPrint: () => void;
}

/**
 * Exact prototype `SC.stid`, `SH.biz` (full page), and `SH.cur` (32-currency full page)
 * with 1:1 edge drag-back via `PageStack`.
 */
export function V3StoreIdentityPage({
  locale,
  store,
  subPage,
  specialty,
  displayName,
  phone,
  address,
  receiptFooter,
  openingHoursOpen,
  openingHoursClose,
  currency,
  printerIp,
  printerPort,
  testingPrint,
  printStatus,
  error,
  hcSearch,
  hcLabels,
  getCurrencyDisplayName,
  theme,
  isDark,
  hapticsEnabled = true,
  onClose,
  onOpenSubPage,
  onSelectSpecialty,
  onFieldChange,
  onFieldBlur,
  onToggleSubQueuePicker,
  onToggleProductMenu,
  onToggleAllowWithoutOrder,
  onSelectCurrency,
  onHcSearchChange,
  onTestPrint,
}: V3StoreIdentityPageProps) {
  const currentSpec = getSpecialtyMeta(specialty);
  const specEntries = getLibraryEntriesByBusiness(specialty);
  const headerCut = specEntries[0]?.cutout ?? undefined;
  const bizCut = specEntries[1]?.cutout ?? specEntries[0]?.cutout ?? undefined;
  const bizColorKey = specEntries[0]?.colorKey ?? 'a';

  const missingTime = !openingHoursOpen || !openingHoursClose;
  const sameTime = Boolean(
    openingHoursOpen && openingHoursClose && openingHoursOpen === openingHoursClose,
  );
  const previewCur = currency === 'SAR' && locale === 'ar' ? 'ر.س' : currency;
  const previewNum = (1250.5).toLocaleString('en', { maximumFractionDigits: 2 });
  const productMenuEnabled = store?.queueMode === 'product_menu';

  const orderedCurrencies = [
    'SAR' as CurrencyCode,
    ...SUPPORTED_CURRENCIES.filter((c) => c !== 'SAR'),
  ];
  const filteredCurrencies = orderedCurrencies.filter((code) => {
    const needle = hcSearch.trim().toLowerCase();
    if (!needle) return true;
    const localizedName = getCurrencyDisplayName(code, locale);
    return `${code} ${localizedName}`.toLowerCase().includes(needle);
  });

  const handlePop = useCallback(() => {
    if (subPage !== 'main') {
      onOpenSubPage('main');
      return;
    }
    onClose();
  }, [onClose, onOpenSubPage, subPage]);

  const mainPage: StackPageEntry = {
    key: 'stid-main',
    render: () => (
      <Page
        title={t(locale, 'storeIdentity.title')}
        subtitle={t(locale, 'storeIdentity.subtitle')}
        colorKey="t"
        headerImageSrc={headerCut}
        backLabel={t(locale, 'common.back')}
        onBack={onClose}
      >
        {error && (
          <p className="errt" role="alert">
            <Icon name="warn" />
            {error}
          </p>
        )}

        <button
          type="button"
          className={`biz k-${bizColorKey}`}
          data-testid="open-biztype-row"
          onClick={() => onOpenSubPage('biztype')}
        >
          {bizCut ? <Cut src={bizCut} alt="" /> : null}
          <span>
            <small>{t(locale, 'storeIdentity.businessTypeTitle')}</small>
            <b>{t(locale, currentSpec.nameKey)}</b>
          </span>
          <Icon name="fw" />
        </button>

        <Section title={t(locale, 'storeIdentity.basicInfoTitle')} />
        <Field
          id="storeNameInput"
          label={t(locale, 'operator.storeNameLabel')}
          maxLength={80}
          value={displayName}
          onValueChange={(next) => onFieldChange('displayName', next)}
          onBlur={onFieldBlur}
        />
        <Field
          id="storePhoneInput"
          type="tel"
          dir="ltr"
          inputMode="tel"
          label={t(locale, 'storeIdentity.phoneLabel')}
          maxLength={40}
          placeholder={t(locale, 'storeIdentity.phonePlaceholder')}
          value={phone}
          onValueChange={(next) => onFieldChange('phone', next)}
          onBlur={onFieldBlur}
        />
        <Field
          id="storeAddressInput"
          label={t(locale, 'storeIdentity.addressLabel')}
          maxLength={160}
          placeholder={t(locale, 'storeIdentity.addressPlaceholder')}
          value={address}
          onValueChange={(next) => onFieldChange('address', next)}
          onBlur={onFieldBlur}
        />
        <Field
          id="storeFooterInput"
          label={t(locale, 'storeIdentity.receiptFooterLabel')}
          maxLength={200}
          placeholder={t(locale, 'storeIdentity.receiptFooterPlaceholder')}
          value={receiptFooter}
          onValueChange={(next) => onFieldChange('receiptFooter', next)}
          onBlur={onFieldBlur}
        />

        <Section title={hcLabels.hoursCurrency} />
        <div className="b2">
          <label className="fd">
            <span>{hcLabels.openTime}</span>
            <input
              id="storeOpenTimeInput"
              type="time"
              dir="ltr"
              aria-label={hcLabels.openTime}
              value={openingHoursOpen}
              onChange={(e) => onFieldChange('openTime', e.target.value)}
              onBlur={onFieldBlur}
            />
          </label>
          <label className="fd">
            <span>{hcLabels.closeTime}</span>
            <input
              id="storeCloseTimeInput"
              type="time"
              dir="ltr"
              aria-label={hcLabels.closeTime}
              value={openingHoursClose}
              onChange={(e) => onFieldChange('closeTime', e.target.value)}
              onBlur={onFieldBlur}
            />
          </label>
        </div>

        {missingTime ? (
          <p className="errt" role="alert">
            <Icon name="warn" />
            {hcLabels.chooseBothErr}
          </p>
        ) : sameTime ? (
          <p className="errt" role="alert">
            <Icon name="warn" />
            {hcLabels.sameTimeErr}
          </p>
        ) : (
          <p className="hint l">
            {hcLabels.dailyHours}{' '}
            <bdi className="num">
              {openingHoursOpen} – {openingHoursClose}
            </bdi>
          </p>
        )}

        <div className="rws">
          <button
            type="button"
            className="rw"
            data-testid="open-currency-picker-btn"
            onClick={() => onOpenSubPage('hours')}
          >
            <span className="ri">
              <Icon name="coin" />
            </span>
            <span className="rt">
              <b>{t(locale, 'storeIdentity.currencyLabel')}</b>
            </span>
            <span className="re">
              <b className="num">{currency}</b>
            </span>
            <Icon name="fw" />
          </button>
        </div>

        <Section title={t(locale, 'storeIdentity.sectionPreferences')} />
        <div className="rws" data-no-back="">
          <V3SwitchRow
            ariaLabel={t(locale, 'subq.pickerSettingTitle')}
            label={t(locale, 'subq.pickerSettingTitle')}
            subtitle={t(locale, 'subq.pickerSettingHint')}
            checked={Boolean(store?.subQueuePickerEnabled)}
            hapticsEnabled={hapticsEnabled}
            onChange={onToggleSubQueuePicker}
          />
          <V3SwitchRow
            testId="toggle-product-menu-mode"
            ariaLabel={t(locale, 'storeIdentity.productMenuMode')}
            label={t(locale, 'storeIdentity.productMenuMode')}
            checked={productMenuEnabled}
            hapticsEnabled={hapticsEnabled}
            onChange={onToggleProductMenu}
          />
          {productMenuEnabled && (
            <V3SwitchRow
              testId="toggle-allow-join-without-order"
              ariaLabel={t(locale, 'storeIdentity.allowJoinWithoutOrder')}
              label={t(locale, 'storeIdentity.allowJoinWithoutOrder')}
              checked={store?.allowJoinWithoutOrdering !== false}
              hapticsEnabled={hapticsEnabled}
              onChange={onToggleAllowWithoutOrder}
            />
          )}
        </div>

        <Section title={t(locale, 'printer.sectionTitle')} />
        <div className="b2 ip">
          <label className="fd">
            <span>{t(locale, 'printer.ipLabel')}</span>
            <input
              id="storePrinterIpInput"
              data-testid="printer-ip-input"
              inputMode="decimal"
              dir="ltr"
              aria-label={t(locale, 'printer.ipLabel')}
              placeholder={t(locale, 'printer.ipPlaceholder')}
              value={printerIp}
              onChange={(e) => onFieldChange('printerIp', e.target.value)}
              onBlur={onFieldBlur}
            />
          </label>
          <label className="fd">
            <span>{t(locale, 'printer.portLabel')}</span>
            <input
              id="storePrinterPortInput"
              data-testid="printer-port-input"
              inputMode="numeric"
              dir="ltr"
              aria-label={t(locale, 'printer.portLabel')}
              value={printerPort}
              onChange={(e) =>
                onFieldChange(
                  'printerPort',
                  normalizeLocalizedNumber(e.target.value, { allowDecimal: false }),
                )
              }
              onBlur={onFieldBlur}
            />
          </label>
        </div>

        {printStatus && (
          <p
            className={printStatus.kind === 'ok' ? 'okt' : 'errt'}
            role="status"
            data-testid="printer-test-status"
          >
            {printStatus.kind === 'ok' ? <Icon name="check" /> : <Icon name="warn" />}
            {printStatus.text}
          </p>
        )}

        <Button
          variant="s"
          icon="print"
          data-testid="printer-test-btn"
          disabled={testingPrint}
          onClick={onTestPrint}
        >
          {t(locale, 'printer.testPrint')}
        </Button>
      </Page>
    ),
  };

  const bizPage: StackPageEntry = {
    key: 'stid-biztype',
    render: () => (
      <div data-testid="biztype-sheet" style={{ position: 'absolute', inset: 0 }}>
        <Page
          title={t(locale, 'storeIdentity.businessTypeTitle')}
          colorKey="t"
          className="lp"
          backLabel={t(locale, 'common.back')}
          onBack={() => onOpenSubPage('main')}
        >
          <div
            className="bzs"
            role="radiogroup"
            aria-label={t(locale, 'storeIdentity.businessTypeTitle')}
            data-testid="specialty-vertical-list"
          >
            {SPECIALTY_LIST.map((item) => {
              const selected = specialty === item.id;
              const entry = getLibraryEntriesByBusiness(item.id)[0];
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`k-${entry?.colorKey ?? 'a'}`}
                  data-specialty-art={specialtyToLibraryBusiness(item.id)}
                  data-testid={`specialty-option-${item.id}`}
                  onClick={() => onSelectSpecialty(item.id)}
                >
                  {entry?.cutout ? <img src={entry.cutout} alt="" draggable={false} /> : null}
                  <b>{t(locale, item.nameKey)}</b>
                  <small>{t(locale, item.subKey)}</small>
                </button>
              );
            })}
          </div>
        </Page>
      </div>
    ),
  };

  const currencyPage: StackPageEntry = {
    key: 'stid-currency',
    render: () => (
      <div data-testid="currency-picker-sheet" style={{ position: 'absolute', inset: 0 }}>
        <Page
          title={t(locale, 'storeIdentity.currencyLabel')}
          colorKey="t"
          className="lp"
          backLabel={t(locale, 'common.back')}
          onBack={() => onOpenSubPage('main')}
        >
          <p className="lead">
            {hcLabels.pricePreview}{' '}
            <bdi className="mny">
              <span className="num">{previewNum}</span> <small>{previewCur}</small>
            </bdi>
          </p>
          <Field
            ariaLabel={hcLabels.searchCurrency}
            placeholder={hcLabels.searchCurrency}
            autoComplete="off"
            value={hcSearch}
            onValueChange={onHcSearchChange}
          />
          <div className="rws" data-testid="currency-list">
            {filteredCurrencies.map((code) => {
              const selected = currency === code;
              return (
                <button
                  key={code}
                  type="button"
                  className="rw"
                  data-testid={`currency-option-${code}`}
                  onClick={() => onSelectCurrency(code)}
                >
                  <span className="rt">
                    <b>{getCurrencyDisplayName(code, locale)}</b>
                  </span>
                  <span className="re">
                    <b className="num">{code}</b>
                    {selected ? <Icon name="check" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </Page>
      </div>
    ),
  };

  const pages: StackPageEntry[] = [mainPage];
  if (subPage === 'biztype') pages.push(bizPage);
  else if (subPage === 'hours') pages.push(currencyPage);

  return (
    <V3BackSwipeHost
      locale={locale}
      theme={theme}
      isDark={isDark}
      zIndex={46}
      pages={pages}
      onPop={handlePop}
      role="dialog"
      ariaModal
      ariaLabel={t(locale, 'storeIdentity.title')}
    />
  );
}
