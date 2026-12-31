'use client';

import {
  t,
  type CatalogCsvErrorRow,
  type CatalogCsvRow,
  type CatalogDuplicatePolicy,
  type CatalogImportResult,
  type CurrencyCode,
  type LocaleCode,
} from '@qalart/shared';
import { useState, type ChangeEvent } from 'react';
import {
  Button,
  Icon,
  Page,
  Row,
  Section,
  Segmented,
  TextToast,
} from '@/v3/ui';
import { useV3SlidePage } from './useV3SlidePage';
import {
  buildV3FixedRootStyle,
  formatMoneyParts,
  useV3RootClass,
} from './v3Root';
import './store.css';

export interface V3CsvImportProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  picked: boolean;
  validRows: CatalogCsvRow[];
  errorRows: CatalogCsvErrorRow[];
  fileError: string | null;
  showErrors: boolean;
  duplicatePolicy: CatalogDuplicatePolicy;
  importing: boolean;
  result: CatalogImportResult | null;
  remainingCapacity: number;
  summaryText: string;
  onBack: () => void;
  onDownloadSample: () => void;
  notice?: string | null;
  onNoticeDone?: () => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onToggleErrors: () => void;
  onDuplicatePolicyChange: (policy: CatalogDuplicatePolicy) => void;
  onCommit: () => void;
}

function MoneyInline({ amountMajor, currency, locale }: { amountMajor: number; currency: CurrencyCode; locale: LocaleCode }) {
  const { num, cur } = formatMoneyParts(Math.round(amountMajor * 100), currency, locale);
  return (
    <bdi className="mny">
      <span className="num">{num}</span> <small>{cur}</small>
    </bdi>
  );
}

/**
 * Exact prototype `SC.csv` layout (`.drop`, `.b2.stt`, `.rws`, `.seg`).
 */
const PREVIEW_ROWS = 4;

export function V3CsvImport({
  locale,
  currency,
  picked,
  validRows,
  errorRows,
  fileError,
  showErrors,
  duplicatePolicy,
  importing,
  result,
  remainingCapacity,
  summaryText,
  onBack,
  onDownloadSample,
  notice = null,
  onNoticeDone,
  onFileChange,
  onToggleErrors,
  onDuplicatePolicyChange,
  onCommit,
}: V3CsvImportProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const rootClass = useV3RootClass({ surfaceKey: 't' });
  const slide = useV3SlidePage({ onClose: onBack, systemBack: true });
  const [showAllRows, setShowAllRows] = useState(false);
  const visibleRows = showAllRows ? validRows : validRows.slice(0, PREVIEW_ROWS);

  return (
    <div
      ref={slide.ref}
      className={`${rootClass} v3-slide-page`}
      dir={dir}
      lang={locale}
      style={buildV3FixedRootStyle(45)}
      id="screen-csv-import"
      onPointerDown={slide.handlers.onPointerDown}
      onClickCapture={slide.handlers.onClickCapture}
    >
      <Page
        title={result ? t(locale, 'catalog.csvDoneTitle') : t(locale, 'catalog.csvTitle')}
        colorKey="t"
        backLabel={t(locale, 'common.back')}
        onBack={slide.dismiss}
        footer={
          result ? (
            <Button variant="p" onClick={slide.dismiss}>
              {t(locale, 'common.done')}
            </Button>
          ) : picked ? (
            <>
              <label
                className="bt s"
                style={{ flex: 1, cursor: 'pointer' }}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  event.currentTarget.querySelector('input')?.click();
                }}
              >
                <span>{t(locale, 'catalog.csvChooseAnother')}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  hidden
                  onChange={onFileChange}
                />
              </label>
              <Button
                variant="p"
                className={importing ? 'v3-csv-commit is-importing' : 'v3-csv-commit'}
                data-testid="csv-import-commit"
                disabled={
                  validRows.length === 0 ||
                  importing ||
                  (duplicatePolicy === 'skip' && remainingCapacity === 0)
                }
                onClick={onCommit}
              >
                {importing ? t(locale, 'catalog.csvImporting') : t(locale, 'catalog.csvImportBtn')}
              </Button>
            </>
          ) : undefined
        }
      >
        {result ? (
          <div className="b2 stt">
            <div className="k-e">
              <b className="num">{result.createdItems + result.updatedItems}</b>
              <span>{summaryText}</span>
            </div>
          </div>
        ) : !picked ? (
          <>
            <label
              className="drop"
              style={{ cursor: 'pointer' }}
              role="button"
              tabIndex={0}
              aria-label={`${t(locale, 'catalog.csvDropTitle')} ${t(locale, 'catalog.csvDropSub')}`}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                event.currentTarget.querySelector('input')?.click();
              }}
            >
              <Icon name="up" />
              <b>{t(locale, 'catalog.csvDropTitle')}</b>
              <small>{t(locale, 'catalog.csvDropSub')}</small>
              <input
                type="file"
                data-testid="csv-file-input"
                accept=".csv,text/csv"
                hidden
                onChange={onFileChange}
              />
            </label>
            <div className="mt l">
              <span className="pi">{t(locale, 'catalog.csvRuleSize')}</span>
              <span className="pi">{t(locale, 'catalog.csvRuleRows')}</span>
              <span className="pi">{t(locale, 'catalog.csvRuleCols')}</span>
            </div>
            <Button variant="s" icon="down" onClick={onDownloadSample}>
              {t(locale, 'catalog.csvDownloadSample')}
            </Button>
          </>
        ) : (
          <>
            {fileError && (
              <p className="errt" role="alert">
                {fileError}
              </p>
            )}

            <div className="b2 stt">
              <div className="k-e">
                <b className="num">{validRows.length}</b>
                <span>{t(locale, 'catalog.csvValidRows')}</span>
              </div>
              <div className="k-b">
                <b className="num">{errorRows.length}</b>
                <span>{t(locale, 'catalog.csvErrorRows')}</span>
              </div>
            </div>

            {validRows.length > 0 ? (
              <>
                <div className="rws" data-testid="csv-valid-list">
                  {visibleRows.map((row, idx) => (
                    <Row
                      key={`${row.category}-${row.name}-${idx}`}
                      title={row.name}
                      subtitle={row.category}
                      end={
                        <MoneyInline amountMajor={row.price} currency={currency} locale={locale} />
                      }
                      showChevron={false}
                    />
                  ))}
                </div>
                {visibleRows.length < validRows.length && (
                  <button type="button" className="lk" onClick={() => setShowAllRows(true)}>
                    {t(locale, 'hub.seeAll')} <b className="num">{validRows.length}</b>
                  </button>
                )}

                <Section title={t(locale, 'catalog.csvDupPolicy')} />
                <Segmented
                  items={[
                    { id: 'update', label: t(locale, 'catalog.csvDupUpdate') },
                    { id: 'skip', label: t(locale, 'catalog.csvDupSkip') },
                  ]}
                  activeId={duplicatePolicy}
                  onChange={onDuplicatePolicyChange}
                  ariaLabel={t(locale, 'catalog.csvDupPolicy')}
                />
              </>
            ) : (
              !fileError && <p className="nob">{t(locale, 'catalog.csvNoValid')}</p>
            )}

            {errorRows.length > 0 && (
              <>
                <button
                  type="button"
                  className="lk"
                  aria-expanded={showErrors}
                  onClick={onToggleErrors}
                >
                  <Icon name="warn" />
                  <span>
                    {t(locale, 'catalog.csvErrorRows')}: {errorRows.length}
                  </span>
                </button>
                {showErrors && (
                  <div className="v3-csv-err-list" data-testid="csv-error-list">
                    {errorRows.map((err, idx) => (
                      <div className="v3-csv-err-row" key={`${err.rowNumber}-${err.column}-${idx}`}>
                        <b className="num">#{err.rowNumber}</b>
                        <span>
                          {err.column}: {err.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </Page>
      <TextToast text={notice} onDismiss={() => onNoticeDone?.()} />
    </div>
  );
}
