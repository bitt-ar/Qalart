'use client';

import { Capacitor } from '@capacitor/core';
import {
  CATALOG_LIMITS,
  generateSampleCsv,
  parseCatalogCsv,
  t,
  type CatalogCsvErrorRow,
  type CatalogCsvRow,
  type CatalogDuplicatePolicy,
  type CatalogImportResult,
  type CatalogRepository,
  type CurrencyCode,
  type LocaleCode,
} from '@qalart/shared';
import { useCallback, useRef, useState, type ChangeEvent } from 'react';
import { closeSubScreen } from '@/lib/motion';
import { saveNativeFileToDownloads } from '@/lib/printer';
import { QFoodArt, QIcon, type QalartFoodName } from './QalartArt';

const CSV_SUMMARY_FORMAT: Record<
  LocaleCode,
  (created: number, updated: number, skipped: number) => string
> = {
  en: (c, u, s) => `${c} new · ${u} updated · ${s} skipped`,
  ar: (c, u, s) => `${c} جديد · ${u} محدّث · ${s} تم تخطيه`,
  fr: (c, u, s) => `${c} nouveaux · ${u} mis à jour · ${s} ignorés`,
  es: (c, u, s) => `${c} nuevos · ${u} actualizados · ${s} omitidos`,
  de: (c, u, s) => `${c} neu · ${u} aktualisiert · ${s} übersprungen`,
  tr: (c, u, s) => `${c} yeni · ${u} güncellendi · ${s} atlandı`,
};

export interface CsvImportViewProps {
  locale: LocaleCode;
  currency: CurrencyCode;
  existingItemCount: number;
  catalogRepository: CatalogRepository;
  onBack: () => void;
  onImported: (result: CatalogImportResult) => void;
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
    reader.readAsText(file);
  });
}

function guessFoodArt(categoryName: string): QalartFoodName {
  const n = categoryName.toLowerCase();
  if (n.includes('drink') || n.includes('bar') || n.includes('coffee') || n.includes('tea') || n.includes('cold')) {
    return 'coffee_cup';
  }
  if (n.includes('bak') || n.includes('pastry') || n.includes('bread')) {
    return 'croissant';
  }
  if (n.includes('kitchen') || n.includes('grill') || n.includes('food')) {
    return 'burger';
  }
  if (n.includes('sweet') || n.includes('dessert') || n.includes('cake')) {
    return 'layer_cake';
  }
  return 'bread_loaf';
}

function formatMoney(amount: number, currency: CurrencyCode): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function CsvImportView({
  locale,
  currency,
  existingItemCount,
  catalogRepository,
  onBack,
  onImported,
}: CsvImportViewProps) {
  const [picked, setPicked] = useState(false);
  const [fileName, setFileName] = useState('');
  const [validRows, setValidRows] = useState<CatalogCsvRow[]>([]);
  const [errorRows, setErrorRows] = useState<CatalogCsvErrorRow[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [duplicatePolicy, setDuplicatePolicy] = useState<CatalogDuplicatePolicy>('update');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<CatalogImportResult | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const handleBack = useCallback(() => {
    closeSubScreen(screenRef.current, onBack);
  }, [onBack]);

  const remainingCapacity = Math.max(0, CATALOG_LIMITS.maxItems - existingItemCount);

  const handleDownloadSample = async () => {
    const csv = generateSampleCsv();
    if (Capacitor.isNativePlatform()) {
      try {
        const bytes = new TextEncoder().encode(csv);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
        await saveNativeFileToDownloads({
          filename: 'qalart-catalog-sample.csv',
          mimeType: 'text/csv',
          base64: btoa(binary),
        });
      } catch {
        // Ignore best-effort sample download errors.
      }
      return;
    }
    try {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qalart-catalog-sample.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }, 2000);
    } catch {
      // Download unavailable in non-DOM test env.
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setFileError(null);
    setResult(null);
    setShowErrors(false);

    if (file.size > CATALOG_LIMITS.maxCsvBytes) {
      setPicked(true);
      setValidRows([]);
      setErrorRows([]);
      setFileError(t(locale, 'catalog.csvRuleSize'));
      return;
    }

    try {
      const text = await readFileAsText(file);
      const parsed = parseCatalogCsv(text);
      setPicked(true);
      if (!parsed.ok) {
        setValidRows([]);
        setErrorRows([]);
        setFileError(parsed.error);
        return;
      }
      setValidRows(parsed.validRows);
      setErrorRows(parsed.errorRows);
      setShowErrors(parsed.errorRows.length > 0 && parsed.validRows.length === 0);
    } catch {
      setPicked(true);
      setValidRows([]);
      setErrorRows([]);
      setFileError(t(locale, 'catalog.errorGeneric'));
    }
  };

  const handleCommit = async () => {
    if (validRows.length === 0 || importing) return;
    setImporting(true);
    setFileError(null);
    try {
      const res = await catalogRepository.importCsvRows(validRows, duplicatePolicy);
      setResult(res);
      onImported(res);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : t(locale, 'catalog.errorGeneric'));
    } finally {
      setImporting(false);
    }
  };

  if (result) {
    return (
      <div ref={screenRef} className="screen qs-import" id="screen-csv-import">
        <div className="sub-top">
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={handleBack}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <h2 className="sub-title">{t(locale, 'catalog.csvTitle')}</h2>
          <div className="sub-spacer" />
        </div>

        <div className="qs-center">
          <span className="qs-big">
            <QIcon name="check" size={28} />
          </span>
          <strong>{t(locale, 'catalog.csvDoneTitle')}</strong>
          <p className="num">
            {CSV_SUMMARY_FORMAT[locale](result.createdItems, result.updatedItems, result.skippedItems)}
          </p>
          <button type="button" className="btn forest aui-ripple" onClick={handleBack}>
            {t(locale, 'common.done')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={screenRef} className="screen qs-import" id="screen-csv-import">
      <div className="sub-top">
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={handleBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">{t(locale, 'catalog.csvTitle')}</h2>
        <div className="sub-spacer" />
      </div>

      {!picked ? (
        <>
          <label className="qs-drop aui-ripple">
            <span className="qs-big">
              <QIcon name="upload" size={28} />
            </span>
            <strong>{t(locale, 'catalog.csvDropTitle')}</strong>
            <span>{t(locale, 'catalog.csvDropSub')}</span>
            <span
              className="q-meta num"
              style={{
                marginTop: 8,
                fontSize: 11.5,
                opacity: 0.85,
                textAlign: 'center',
              }}
            >
              {t(locale, 'catalog.csvRuleSize')} · {t(locale, 'catalog.csvRuleRows')} · {t(locale, 'catalog.csvRuleCols')}
            </span>
            <input
              type="file"
              data-testid="csv-file-input"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => void handleFileChange(e)}
            />
          </label>
          <button
            type="button"
            className="qs-link qs-template"
            onClick={handleDownloadSample}
          >
            <QIcon name="download" size={15} /> {t(locale, 'catalog.csvDownloadSample')}
          </button>
        </>
      ) : (
        <>
          {fileName && (
            <p className="q-meta" style={{ margin: '0 0 8px' }}>
              {fileName}
            </p>
          )}

          {fileError && (
            <div className="form-err" style={{ display: 'block', marginBottom: 10 }} role="alert">
              {fileError}
            </div>
          )}

          {errorRows.length > 0 && (
            <>
              <button
                type="button"
                className="qs-skip"
                aria-expanded={showErrors}
                onClick={() => setShowErrors((prev) => !prev)}
              >
                <span>
                  <QIcon name="warning" size={16} /> {t(locale, 'catalog.csvErrorRows')}: {errorRows.length}
                </span>
                <QIcon name={showErrors ? 'chevron_down' : 'chevron_right'} size={16} />
              </button>
              {showErrors && (
                <div className="qs-group" data-testid="csv-error-list">
                  {errorRows.map((err, idx) => (
                    <div className="qs-err" key={`${err.rowNumber}-${err.column}-${idx}`}>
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

          {validRows.length > 0 ? (
            <>
              <div className="section-head" style={{ margin: '10px 2px 6px' }}>
                <span className="bm-mini-label">
                  {t(locale, 'catalog.csvValidRows')} ({validRows.length})
                </span>
              </div>
              <div className="qs-group" data-testid="csv-valid-list">
                {validRows.map((row, idx) => (
                  <div className="qs-item" key={`${row.category}-${row.name}-${idx}`}>
                    <span className="qs-item-art">
                      <QFoodArt name={guessFoodArt(row.category)} size={30} />
                    </span>
                    <span className="qs-item-txt">
                      <b>{row.name}</b>
                      <small>
                        {row.category}
                        {row.variants.length > 0 ? ` · ${row.variants.length} var` : ''}
                        {row.trackStock ? ` · ${row.stock ?? 0}` : ' · ∞'}
                      </small>
                    </span>
                    <span className="num qs-item-amt">{formatMoney(row.price, currency)}</span>
                  </div>
                ))}
              </div>

              <div className="qs-group" style={{ marginTop: 10 }}>
                <div className="qs-set" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                  <span>{t(locale, 'catalog.csvDupPolicy')}</span>
                  <div className="aui-tabs" role="tablist">
                    <button
                      type="button"
                      className={`aui-tab${duplicatePolicy === 'update' ? ' active' : ''}`}
                      onClick={() => setDuplicatePolicy('update')}
                    >
                      {t(locale, 'catalog.csvDupUpdate')}
                    </button>
                    <button
                      type="button"
                      className={`aui-tab${duplicatePolicy === 'skip' ? ' active' : ''}`}
                      onClick={() => setDuplicatePolicy('skip')}
                    >
                      {t(locale, 'catalog.csvDupSkip')}
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            !fileError && (
              <div className="empty-mini">{t(locale, 'catalog.csvNoValid')}</div>
            )
          )}

          <div className="qs-save">
            <button
              type="button"
              className="btn forest aui-ripple block"
              data-testid="csv-import-commit"
              disabled={validRows.length === 0 || importing || (duplicatePolicy === 'skip' && remainingCapacity === 0)}
              onClick={() => void handleCommit()}
            >
              {importing
                ? t(locale, 'catalog.csvImporting')
                : `${t(locale, 'catalog.csvImportBtn')} (${validRows.length})`}
            </button>
            <label className="qs-link">
              {t(locale, 'catalog.csvChooseAnother')}
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => void handleFileChange(e)}
              />
            </label>
          </div>
        </>
      )}
    </div>
  );
}
