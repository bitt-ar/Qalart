import { describe, expect, it } from 'vitest';
import { CATALOG_LIMITS } from '../src/domain.js';
import { generateSampleCsv, parseCatalogCsv } from '../src/csv.js';

describe('Catalog CSV parser', () => {
  it('strips leading UTF-8 BOM and accepts the 3-column minimum', () => {
    const raw = '\ufeffCategory,Name,Price\r\nCoffee,Espresso,3.50\r\nBakery,"Butter Croissant, Warm",4.25\r\n';
    const result = parseCatalogCsv(raw);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.errorRows).toEqual([]);
    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0]).toEqual({
      category: 'Coffee',
      name: 'Espresso',
      price: 3.5,
      trackStock: false,
      stock: null,
      lowStockThreshold: null,
      costPrice: null,
      variants: [],
      isAvailable: true,
      description: '',
    });
    expect(result.validRows[1]?.name).toBe('Butter Croissant, Warm');
    expect(result.validRows[1]?.price).toBe(4.25);
  });

  it('parses all optional columns including variants syntax (Small:3.5|Large:5.0)', () => {
    const raw = [
      'Category,Name,Price,Track Stock,Stock,Low Stock Threshold,Cost Price,Variants,Available,Description',
      'Cold Bar,Matcha Latte,4.50,yes,12,3,1.45,Small:3.80|Medium:4.50|Large:5.20,true,"Stone-ground matcha"',
      'Sweets,Celebration Cake,28,no,,,9.50,,no,"Made to order"',
    ].join('\n');

    const result = parseCatalogCsv(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.errorRows).toEqual([]);
    expect(result.validRows).toHaveLength(2);
    expect(result.validRows[0]).toMatchObject({
      category: 'Cold Bar',
      name: 'Matcha Latte',
      price: 4.5,
      trackStock: true,
      stock: 12,
      lowStockThreshold: 3,
      costPrice: 1.45,
      isAvailable: true,
      description: 'Stone-ground matcha',
    });
    expect(result.validRows[0]?.variants.map((v) => ({ label: v.label, price: v.price }))).toEqual([
      { label: 'Small', price: 3.8 },
      { label: 'Medium', price: 4.5 },
      { label: 'Large', price: 5.2 },
    ]);
    expect(result.validRows[1]).toMatchObject({
      trackStock: false,
      stock: null,
      lowStockThreshold: null,
      costPrice: 9.5,
      isAvailable: false,
      variants: [],
    });
  });

  it('reports row-level validation errors without aborting valid rows', () => {
    const raw = [
      'Category,Name,Price,Track Stock,Stock,Variants',
      'Coffee,Latte,4.00,yes,5,Small:3.5|Large:4.5',
      ',Missing Cat,2.00,no,,',
      'Coffee,Bad Price,-1,no,,',
      'Coffee,Bad Stock,3.00,yes,2.5,',
      'Coffee,Too Many Vars,3.00,no,,A:1|B:2|C:3|D:4|E:5|F:6',
      'Coffee,Bad Var Format,3.00,no,,BrokenVariant',
    ].join('\n');

    const result = parseCatalogCsv(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.validRows).toHaveLength(1);
    expect(result.validRows[0]?.name).toBe('Latte');
    expect(result.errorRows.map((e) => e.rowNumber)).toEqual([3, 4, 5, 6, 7]);
  });

  it('rejects NUL bytes and binary control bytes', () => {
    const withNul = 'Category,Name,Price\nCoffee,Espre\0sso,3.50';
    expect(parseCatalogCsv(withNul)).toMatchObject({ ok: false, code: 'binary_content' });

    const withBinary = 'Category,Name,Price\nCoffee,Espre\x01sso,3.50';
    expect(parseCatalogCsv(withBinary)).toMatchObject({ ok: false, code: 'binary_content' });
  });

  it('rejects files larger than 512 KiB, more than 100 rows, or more than 10 columns', () => {
    const oversized = 'a'.repeat(CATALOG_LIMITS.maxCsvBytes + 1);
    expect(parseCatalogCsv(oversized)).toMatchObject({ ok: false, code: 'file_too_large' });

    const manyRows = [
      'Category,Name,Price',
      ...Array.from({ length: 101 }, (_, i) => `Coffee,Item ${i + 1},3.00`),
    ].join('\n');
    expect(parseCatalogCsv(manyRows)).toMatchObject({ ok: false, code: 'too_many_rows' });

    const manyCols = 'C1,C2,C3,C4,C5,C6,C7,C8,C9,C10,C11\n1,2,3,4,5,6,7,8,9,10,11';
    expect(parseCatalogCsv(manyCols)).toMatchObject({ ok: false, code: 'too_many_columns' });
  });

  it('round-trips the generated sample CSV with zero errors', () => {
    const sample = generateSampleCsv();
    const parsed = parseCatalogCsv(sample);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.errorRows).toEqual([]);
    expect(parsed.validRows.length).toBeGreaterThanOrEqual(4);
    expect(parsed.validRows.some((r) => r.variants.length > 0)).toBe(true);
  });
});
