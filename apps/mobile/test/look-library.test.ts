import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ABSTRACT_TEXTURES,
  LIBRARY_ENTRIES,
  getAbstractLook,
  lookForItem,
  lookForTicket,
  normalizeLookText,
} from '@/v3/look';

const LIB_DIR = resolve(import.meta.dirname, '../public/assets/library');

describe('v3 picture library and look resolver', () => {
  it('ships all 72 WebP files (36 cutouts + 36 textures) under 3.5 MB total', () => {
    expect(LIBRARY_ENTRIES).toHaveLength(36);
    const files = readdirSync(LIB_DIR).filter((f) => f.endsWith('.webp'));
    expect(files).toHaveLength(72);

    let totalBytes = 0;
    for (const entry of LIBRARY_ENTRIES) {
      const cutPath = join(LIB_DIR, `c_${entry.id}.webp`);
      const texPath = join(LIB_DIR, `m_${entry.id}.webp`);
      expect(existsSync(cutPath), cutPath).toBe(true);
      expect(existsSync(texPath), texPath).toBe(true);
      totalBytes += statSync(cutPath).size + statSync(texPath).size;
    }
    expect(totalBytes).toBeGreaterThan(100_000);
    expect(totalBytes).toBeLessThan(3.5 * 1024 * 1024);
  });

  it('normalizes Arabic alef forms, taa marbuta, diacritics, tatweel, and definite article', () => {
    expect(normalizeLookText('القَهْوَةُ')).toBe('قهوه');
    expect(normalizeLookText('الأَسْنَـــان')).toBe('اسنان');
    expect(normalizeLookText('إسْپريسو')).toContain('اس');
    expect(normalizeLookText('Zahnreinigung')).toBe('zahnreinigung');
  });

  it('matches required multilingual item names deterministically', () => {
    expect(lookForItem({ id: 'x1', name: 'قهوة تركية' }, 'cafe_bakery').id).toBe('cafe0');
    expect(lookForItem({ id: 'x2', name: 'كيكة شوكولاتة' }, 'cafe_bakery').id).toBe('cafe4');
    expect(lookForItem({ id: 'x3', name: 'قص شعر' }, 'barber_salon').id).toBe('salon0');
    expect(lookForItem({ id: 'x4', name: 'Zahnreinigung' }, 'clinic_pharmacy').id).toBe('clinic1');
    expect(lookForItem({ id: 'x5', name: 'القَهْوَةُ' }, 'cafe_bakery').id).toBe('cafe0');
  });

  it('falls back stably by business and item id for nonsense names', () => {
    const a = lookForItem({ id: 'item-99', name: 'zxqvblorp' }, 'clinic_pharmacy');
    const b = lookForItem({ id: 'item-99', name: 'zxqvblorp' }, 'clinic_pharmacy');
    expect(a).toEqual(b);
    expect(a.matchedBy).toBe('fallback');
    expect(a.business).toBe('clinic');
    expect(a.cutout).toMatch(/^\/assets\/library\/c_clinic\d\.webp$/);
  });

  it('prefers safe owner-uploaded imagePath over library matching and rejects unsafe URLs', () => {
    const uploaded = lookForItem(
      {
        id: 'u1',
        name: 'قهوة تركية',
        imagePath: '/v1/images/op_123/img_456',
      },
      'cafe_bakery',
    );
    expect(uploaded.kind).toBe('uploaded');
    expect(uploaded.matchedBy).toBe('uploaded');
    expect(uploaded.cutout).toContain('/v1/images/op_123/img_456');

    const rejected = lookForItem(
      {
        id: 'u2',
        name: 'قهوة تركية',
        imagePath: 'https://evil.example/steal.png',
      },
      'cafe_bakery',
    );
    expect(rejected.kind).toBe('library');
    expect(rejected.id).toBe('cafe0');
  });

  it('matches the six abstract textures from core.js ABS for no-store mode', () => {
    expect(ABSTRACT_TEXTURES.map((a) => [a.colorKey, a.id])).toEqual([
      ['b', 'office4'],
      ['e', 'retail2'],
      ['a', 'clinic2'],
      ['d', 'clinic5'],
      ['c', 'salon0'],
      ['f', 'salon4'],
    ]);
    expect(getAbstractLook(undefined).id).toBe('salon0');
    expect(getAbstractLook(42).id).toBe('office4');
    expect(
      lookForTicket({ id: 't42', ticketSeq: 42 }, [], 'cafe_bakery', { standard: true }).kind,
    ).toBe('abstract');
  });

  it('resolves lookForTicket from first ordered item, sub-queue fallback, or ticket seq', () => {
    const items = [
      { id: 'i0', name: 'فلات وايت' },
      { id: 'i1', name: 'كيكة شوكولاتة' },
    ];
    expect(
      lookForTicket(
        { id: 't1', ticketSeq: 42, orderItems: [{ itemId: 'i1', name: 'كيكة شوكولاتة' }] },
        items,
        'cafe_bakery',
      ).id,
    ).toBe('cafe4');

    const emptyOrder = lookForTicket({ id: 't2', ticketSeq: 46 }, items, 'cafe_bakery');
    expect(emptyOrder.business).toBe('cafe');
    expect(emptyOrder.cutout).toBeTruthy();
  });
});
