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
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useState, type ChangeEvent } from 'react';
import { saveNativeFileToDownloads } from '@/lib/printer';
import { V3CsvImport } from '@/v3/screens/store/V3CsvImport';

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
  theme?: ThemePalette;
  isDark?: boolean;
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

export function CsvImportView({
  locale,
  currency,
  existingItemCount,
  catalogRepository,
  onBack,
  onImported,
}: CsvImportViewProps) {
  const [picked, setPicked] = useState(false);
  const [validRows, setValidRows] = useState<CatalogCsvRow[]>([]);
  const [errorRows, setErrorRows] = useState<CatalogCsvErrorRow[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [duplicatePolicy, setDuplicatePolicy] = useState<CatalogDuplicatePolicy>('update');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<CatalogImportResult | null>(null);

  const [notice, setNotice] = useState<string | null>(null);

  const remainingCapacity = Math.max(0, CATALOG_LIMITS.maxItems - existingItemCount);

  const handleDownloadSample = useCallback(async () => {
    const csv = generateSampleCsv();
    if (Capacitor.isNativePlatform()) {
      try {
        const bytes = new TextEncoder().encode(csv);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!);
        await saveNativeFileToDownloads({
          filename: 'qalart-catalog-sample.csv',
          mimeType: 'text/csv',
          base64: btoa(binary),
        });
        setNotice(t(locale, 'catalog.csvSampleSaved'));
      } catch {
        setNotice(t(locale, 'catalog.csvSampleFailed'));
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
  }, [locale]);

  const handleFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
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
    },
    [locale],
  );

  const handleCommit = useCallback(async () => {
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
  }, [catalogRepository, duplicatePolicy, importing, locale, onImported, validRows]);

  const summaryText = result
    ? CSV_SUMMARY_FORMAT[locale](result.createdItems, result.updatedItems, result.skippedItems)
    : '';

  return (
    <V3CsvImport
      locale={locale}
      currency={currency}
      picked={picked}
      validRows={validRows}
      errorRows={errorRows}
      fileError={fileError}
      showErrors={showErrors}
      duplicatePolicy={duplicatePolicy}
      importing={importing}
      result={result}
      remainingCapacity={remainingCapacity}
      summaryText={summaryText}
      onBack={onBack}
      onDownloadSample={() => void handleDownloadSample()}
      notice={notice}
      onNoticeDone={() => setNotice(null)}
      onFileChange={(e) => void handleFileChange(e)}
      onToggleErrors={() => setShowErrors((prev) => !prev)}
      onDuplicatePolicyChange={setDuplicatePolicy}
      onCommit={() => void handleCommit()}
    />
  );
}
