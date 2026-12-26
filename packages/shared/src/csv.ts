import {
  CATALOG_LIMITS,
  type CatalogCsvRow,
  type CatalogItemVariant,
} from './domain.js';
import { sanitizeText } from './validation.js';

export interface CatalogCsvErrorRow {
  rowNumber: number;
  column: string;
  reason: string;
}

export type ParseCatalogCsvResult =
  | {
      ok: true;
      headers: string[];
      totalRows: number;
      validRows: CatalogCsvRow[];
      errorRows: CatalogCsvErrorRow[];
    }
  | {
      ok: false;
      code:
        | 'empty_file'
        | 'file_too_large'
        | 'binary_content'
        | 'too_many_rows'
        | 'too_many_columns'
        | 'missing_columns'
        | 'malformed_csv';
      error: string;
    };

const BINARY_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;
const utf8Encoder = new TextEncoder();

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseBooleanCell(raw: string, fallback: boolean): boolean | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return fallback;
  if (['yes', 'true', '1', 'y', 'on', 'live', 'available'].includes(normalized)) return true;
  if (['no', 'false', '0', 'n', 'off', 'paused', 'hidden', 'unavailable'].includes(normalized)) {
    return false;
  }
  return null;
}

function parseNonNegativeNumber(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > CATALOG_LIMITS.maxPrice) return null;
  return roundMoney(num);
}

function parseNonNegativeInt(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number.parseInt(cleaned, 10);
  if (!Number.isSafeInteger(num) || num < 0 || num > CATALOG_LIMITS.maxStock) return null;
  return num;
}

function parseVariantsCell(raw: string): { ok: true; value: CatalogItemVariant[] } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: [] };

  const parts = trimmed.split('|').map((p) => p.trim()).filter((p) => p.length > 0);
  if (parts.length > CATALOG_LIMITS.maxVariants) {
    return { ok: false, reason: `Up to ${CATALOG_LIMITS.maxVariants} variants are allowed per item.` };
  }

  const variants: CatalogItemVariant[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]!;
    const sep = part.lastIndexOf(':');
    if (sep <= 0 || sep === part.length - 1) {
      return { ok: false, reason: `Variant "${part}" must use Label:Price format.` };
    }
    const label = sanitizeText(part.slice(0, sep), CATALOG_LIMITS.maxVariantLabel);
    const price = parseNonNegativeNumber(part.slice(sep + 1));
    if (!label) {
      return { ok: false, reason: 'Variant label is required.' };
    }
    if (price === null) {
      return { ok: false, reason: `Variant "${label}" must have a non-negative price.` };
    }
    variants.push({ id: `var_${i + 1}`, label, price });
  }
  return { ok: true, value: variants };
}

function normalizeHeaderName(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

type ColumnKey =
  | 'category'
  | 'name'
  | 'price'
  | 'trackStock'
  | 'stock'
  | 'lowStockThreshold'
  | 'costPrice'
  | 'variants'
  | 'available'
  | 'description';

const HEADER_ALIASES: Record<string, ColumnKey> = {
  category: 'category',
  cat: 'category',
  name: 'name',
  item: 'name',
  item_name: 'name',
  price: 'price',
  selling_price: 'price',
  track_stock: 'trackStock',
  tracked: 'trackStock',
  stock: 'stock',
  quantity: 'stock',
  qty: 'stock',
  low_stock_threshold: 'lowStockThreshold',
  low_stock: 'lowStockThreshold',
  low_threshold: 'lowStockThreshold',
  alert_at: 'lowStockThreshold',
  cost_price: 'costPrice',
  cost: 'costPrice',
  unit_cost: 'costPrice',
  variants: 'variants',
  sizes: 'variants',
  available: 'available',
  is_available: 'available',
  live: 'available',
  description: 'description',
  desc: 'description',
};

function parseCsvRecords(text: string): { ok: true; records: string[][] } | { ok: false; error: string } {
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length > 0) {
        return { ok: false, error: 'Unexpected quote character inside unquoted field.' };
      }
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim().length > 0)) {
        records.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    return { ok: false, error: 'Unclosed quoted field in CSV.' };
  }

  row.push(field);
  if (row.some((cell) => cell.trim().length > 0)) {
    records.push(row);
  }
  return { ok: true, records };
}

/**
 * Pure TypeScript client-side Catalog CSV parser.
 * Strips leading UTF-8 BOM, rejects binary/NUL bytes, enforces 512 KiB / 100 rows / 10 columns,
 * accepts the 3-column minimum (`Category, Name, Price`), and returns valid vs error rows.
 */
export function parseCatalogCsv(input: string): ParseCatalogCsvResult {
  if (typeof input !== 'string') {
    return { ok: false, code: 'malformed_csv', error: 'CSV content must be text.' };
  }

  const byteLength = utf8Encoder.encode(input).byteLength;
  if (byteLength > CATALOG_LIMITS.maxCsvBytes) {
    return {
      ok: false,
      code: 'file_too_large',
      error: `CSV file exceeds the ${CATALOG_LIMITS.maxCsvBytes / 1024} KiB limit.`,
    };
  }

  const withoutBom = input.startsWith('\ufeff') ? input.slice(1) : input;
  if (!withoutBom.trim()) {
    return { ok: false, code: 'empty_file', error: 'CSV file is empty.' };
  }

  if (BINARY_CONTROL_RE.test(withoutBom)) {
    return {
      ok: false,
      code: 'binary_content',
      error: 'CSV file contains invalid binary or NUL bytes.',
    };
  }

  const parsed = parseCsvRecords(withoutBom);
  if (!parsed.ok) {
    return { ok: false, code: 'malformed_csv', error: parsed.error };
  }

  const [headerRow, ...dataRows] = parsed.records;
  if (!headerRow || headerRow.length === 0) {
    return { ok: false, code: 'empty_file', error: 'CSV header row is missing.' };
  }

  if (headerRow.length > CATALOG_LIMITS.maxCsvColumns) {
    return {
      ok: false,
      code: 'too_many_columns',
      error: `CSV has ${headerRow.length} columns. Maximum is ${CATALOG_LIMITS.maxCsvColumns}.`,
    };
  }

  if (dataRows.length > CATALOG_LIMITS.maxImportRows) {
    return {
      ok: false,
      code: 'too_many_rows',
      error: `CSV has ${dataRows.length} rows. Maximum is ${CATALOG_LIMITS.maxImportRows}.`,
    };
  }

  const headers = headerRow.map((h) => h.trim());
  const colIndex = new Map<ColumnKey, number>();
  headers.forEach((h, idx) => {
    const key = HEADER_ALIASES[normalizeHeaderName(h)];
    if (key && !colIndex.has(key)) colIndex.set(key, idx);
  });

  if (!colIndex.has('category') || !colIndex.has('name') || !colIndex.has('price')) {
    return {
      ok: false,
      code: 'missing_columns',
      error: 'CSV must include Category, Name, and Price columns.',
    };
  }

  const getCell = (row: string[], key: ColumnKey): string => {
    const idx = colIndex.get(key);
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  const validRows: CatalogCsvRow[] = [];
  const errorRows: CatalogCsvErrorRow[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i]!;
    const rowNumber = i + 2;

    if (row.length > CATALOG_LIMITS.maxCsvColumns) {
      errorRows.push({
        rowNumber,
        column: 'Columns',
        reason: `Expected at most ${CATALOG_LIMITS.maxCsvColumns} columns.`,
      });
      continue;
    }

    const category = sanitizeText(getCell(row, 'category'), CATALOG_LIMITS.maxCategoryName);
    if (!category) {
      errorRows.push({ rowNumber, column: 'Category', reason: 'Category is required.' });
      continue;
    }

    const name = sanitizeText(getCell(row, 'name'), CATALOG_LIMITS.maxItemName);
    if (!name) {
      errorRows.push({ rowNumber, column: 'Name', reason: 'Name is required.' });
      continue;
    }

    const priceRaw = getCell(row, 'price');
    const price = parseNonNegativeNumber(priceRaw);
    if (price === null) {
      errorRows.push({
        rowNumber,
        column: 'Price',
        reason: 'Price must be a non-negative number.',
      });
      continue;
    }

    const stockRaw = getCell(row, 'stock');
    const trackRaw = getCell(row, 'trackStock');
    let trackStock = false;
    if (trackRaw) {
      const parsedTrack = parseBooleanCell(trackRaw, false);
      if (parsedTrack === null) {
        errorRows.push({
          rowNumber,
          column: 'Track Stock',
          reason: 'Track Stock must be yes/no or true/false.',
        });
        continue;
      }
      trackStock = parsedTrack;
    } else if (stockRaw) {
      trackStock = true;
    }

    let stock: number | null = null;
    if (trackStock) {
      if (!stockRaw) {
        stock = 0;
      } else {
        const parsedStock = parseNonNegativeInt(stockRaw);
        if (parsedStock === null) {
          errorRows.push({
            rowNumber,
            column: 'Stock',
            reason: 'Stock must be a whole number zero or more.',
          });
          continue;
        }
        stock = parsedStock;
      }
    } else if (stockRaw) {
      const parsedStock = parseNonNegativeInt(stockRaw);
      if (parsedStock === null) {
        errorRows.push({
          rowNumber,
          column: 'Stock',
          reason: 'Stock must be a whole number zero or more.',
        });
        continue;
      }
    }

    const lowRaw = getCell(row, 'lowStockThreshold');
    let lowStockThreshold: number | null = null;
    if (lowRaw) {
      const parsedLow = parseNonNegativeInt(lowRaw);
      if (parsedLow === null) {
        errorRows.push({
          rowNumber,
          column: 'Low Stock Threshold',
          reason: 'Low Stock Threshold must be a whole number zero or more.',
        });
        continue;
      }
      lowStockThreshold = trackStock ? parsedLow : null;
    }

    const costRaw = getCell(row, 'costPrice');
    let costPrice: number | null = null;
    if (costRaw) {
      const parsedCost = parseNonNegativeNumber(costRaw);
      if (parsedCost === null) {
        errorRows.push({
          rowNumber,
          column: 'Cost Price',
          reason: 'Cost Price must be a non-negative number.',
        });
        continue;
      }
      costPrice = parsedCost;
    }

    const variantsResult = parseVariantsCell(getCell(row, 'variants'));
    if (!variantsResult.ok) {
      errorRows.push({ rowNumber, column: 'Variants', reason: variantsResult.reason });
      continue;
    }

    const availRaw = getCell(row, 'available');
    const isAvailable = parseBooleanCell(availRaw, true);
    if (isAvailable === null) {
      errorRows.push({
        rowNumber,
        column: 'Available',
        reason: 'Available must be yes/no or true/false.',
      });
      continue;
    }

    const description = sanitizeText(getCell(row, 'description'), CATALOG_LIMITS.maxDescription);

    validRows.push({
      category,
      name,
      price,
      trackStock,
      stock,
      lowStockThreshold,
      costPrice,
      variants: variantsResult.value,
      isAvailable,
      description,
    });
  }

  return {
    ok: true,
    headers,
    totalRows: dataRows.length,
    validRows,
    errorRows,
  };
}

export const CATALOG_SAMPLE_CSV_HEADER =
  'Category,Name,Price,Track Stock,Stock,Low Stock Threshold,Cost Price,Variants,Available,Description';

export function generateSampleCsv(): string {
  const rows = [
    'Cold Bar,Mint Lemonade,3.80,yes,10,3,1.10,Small:3.50|Large:4.80,yes,"Sparkling lemonade with fresh mint."',
    'Bakery,Cinnamon Roll,3.25,yes,8,2,0.95,,yes,"Soft brioche roll with cinnamon glaze."',
    'Kitchen,Tomato Basil Soup,5.40,no,,,1.85,,yes,"Slow-simmered tomato soup with basil."',
    'Sweets,Pistachio Baklava,5.75,yes,4,2,2.10,,no,"Flaky layers with pistachio cream."',
  ];
  return `${CATALOG_SAMPLE_CSV_HEADER}\r\n${rows.join('\r\n')}\r\n`;
}
