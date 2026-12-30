'use client';

import {
  SUPPORTED_CURRENCIES,
  t,
  type CanonicalSpecialty,
  type CurrencyCode,
  type LocaleCode,
  type Store,
} from '@qalart/shared';
import {
  normalizeLocalizedNumber,
} from '@/lib/input-utils';
import { SPECIALTY_LIST, getSpecialtyMeta } from '@/lib/specialty';
import { getLibraryEntriesByBusiness, specialtyToLibraryBusiness } from '@/v3/look';
import {
  Button,
  Cut,
  Field,
  Icon,
  Page,
  Section,
  Toggle,
} from '@/v3/ui';
import {
  buildV3FixedRootStyle,
  formatMoneyParts,
  useV3RootClass,
} from './v3Root';
import './store.css';

export interface V3StoreIdentityProps {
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
  hapticsEnabled?: boolean;
  onClose: () => void;
  onOpenSubPage: (page: 'main' | 'biztype' | 'hours') => void;
  onSelectSpecialty: (next: CanonicalSpecialty) => void;
  onFieldChange: (
    field: 'displayName' | 'phone' | 'address' | 'receiptFooter' | 'openTime' | 'closeTime' | 'printerIp' | 'printerPort',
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
 * Exact prototype `SC.stid`, `SH.biz`, and `SH.cur` layout.
 */
export function V3StoreIdentity({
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
}: V3StoreIdentityProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const currentSpec = getSpecialtyMeta(specialty);
  const specEntries = getLibraryEntriesByBusiness(specialty);
  const headerCut = specEntries[0]?.cutout ?? undefined;
  const bizCut = specEntries[1]?.cutout ?? specEntries[0]?.cutout ?? undefined;
  const bizColorKey = specEntries[0]?.colorKey ?? 'a';

  const missingTime = !openingHoursOpen || !openingHoursClose;
  const sameTime = Boolean(openingHoursOpen && openingHoursClose && openingHoursOpen === openingHoursClose);
  const previewParts = formatMoneyParts(125050, currency, locale);

  const filteredCurrencies = SUPPORTED_CURRENCIES.filter((code) => {
    const needle = hcSearch.trim().toLowerCase();
    if (!needle) return true;
    const localizedName = getCurrencyDisplayName(code, locale);
    return `${code} ${localizedName}`.toLowerCase().includes(needle);
  });

  if (subPage === 'biztype') {
    return (
      <div
        className={rootClass}
        dir={dir}
        lang={locale}
        style={buildV3FixedRootStyle(46)}
        role="dialog"
        aria-modal="true"
        aria-label={t(locale, 'storeIdentity.businessTypeTitle')}
        data-testid="biztype-sheet"
      >
        <Page
          title={t(locale, 'storeIdentity.businessTypeTitle')}
          colorKey="t"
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
                </button>
              );
            })}
          </div>
        </Page>
      </div>
    );
  }

  if (subPage === 'hours') {
    return (
      <div
        className={rootClass}
        dir={dir}
        lang={locale}
        style={buildV3FixedRootStyle(46)}
        role="dialog"
        aria-modal="true"
        aria-label={t(locale, 'storeIdentity.currencyLabel')}
        data-testid="currency-picker-sheet"
      >
        <Page
          title={t(locale, 'storeIdentity.currencyLabel')}
          colorKey="t"
          backLabel={t(locale, 'common.back')}
          onBack={() => onOpenSubPage('main')}
        >
          <p className="lead">
            {hcLabels.pricePreview}{' '}
            <bdi className="mny">
              <span className="num">{previewParts.num}</span> <small>{previewParts.cur}</small>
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
    );
  }

  return (
    <div
      className={rootClass}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'storeIdentity.title')}
    >
      <Page
        title={t(locale, 'storeIdentity.title')}
        subtitle={t(locale, 'storeIdentity.basicInfoSub')}
        colorKey="t"
        headerImageSrc={headerCut}
        backLabel={t(locale, 'common.back')}
        onBack={onClose}
      >
        {error && (
          <p className="errt" role="alert">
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
              value={openingHoursClose}
              onChange={(e) => onFieldChange('closeTime', e.target.value)}
              onBlur={onFieldBlur}
            />
          </label>
        </div>

        {missingTime ? (
          <p className="errt">{hcLabels.chooseBothErr}</p>
        ) : sameTime ? (
          <p className="errt">{hcLabels.sameTimeErr}</p>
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

        <Section title={t(locale, 'storeIdentity.basicInfoTitle')} />
        <div className="rws">
          <Toggle
            label={t(locale, 'subq.pickerSettingTitle')}
            checked={Boolean(store?.subQueuePickerEnabled)}
            hapticsEnabled={hapticsEnabled}
            onChange={onToggleSubQueuePicker}
          />
          <button
            type="button"
            className="rw tg"
            role="switch"
            aria-label={t(locale, 'storeIdentity.productMenuMode')}
            aria-checked={store?.queueMode === 'product_menu'}
            data-testid="toggle-product-menu-mode"
            onClick={() => onToggleProductMenu(store?.queueMode !== 'product_menu')}
          >
            <span className="rt">
              <b>{t(locale, 'storeIdentity.productMenuMode')}</b>
            </span>
            <i className="sw" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="rw tg"
            role="switch"
            aria-label={t(locale, 'storeIdentity.allowJoinWithoutOrder')}
            aria-checked={store?.allowJoinWithoutOrdering !== false}
            data-testid="toggle-allow-join-without-order"
            onClick={() => onToggleAllowWithoutOrder(store?.allowJoinWithoutOrdering === false)}
          >
            <span className="rt">
              <b>{t(locale, 'storeIdentity.allowJoinWithoutOrder')}</b>
            </span>
            <i className="sw" aria-hidden="true" />
          </button>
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
              placeholder="192.168.1.100"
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
            {printStatus.kind === 'ok' ? <Icon name="check" /> : null}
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
    </div>
  );
}
