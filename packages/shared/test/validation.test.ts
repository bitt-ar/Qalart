import { describe, expect, it } from 'vitest';
import {
  INPUT_LIMITS,
  formatTicketCode,
  isValidImagePath,
  normalizeQueueCode,
  sanitizeText,
  validateBulkCatalogAction,
  validateCatalogImportInput,
  validateCreateCatalogItemInput,
  validateCreateCategoryInput,
  validateCreateQueueInput,
  validateGuestJoinInput,
  validateQueueUpdateInput,
  validateStorePatch,
} from '../src/validation.js';

describe('validation & sanitization', () => {
  it('strips ASCII control characters and trims surrounding whitespace', () => {
    expect(sanitizeText('  Garden\u0000 Bistro\u0007\n\tCafe\u001F  ', 80)).toBe(
      'Garden Bistro Cafe',
    );
  });

  it('enforces canonical spec length limits', () => {
    expect(INPUT_LIMITS.guestName).toBe(60);
    expect(INPUT_LIMITS.itemName).toBe(80);
    expect(INPUT_LIMITS.note).toBe(200);
    expect(sanitizeText('a'.repeat(100), INPUT_LIMITS.guestName)).toHaveLength(60);
    expect(sanitizeText('b'.repeat(120), INPUT_LIMITS.itemName)).toHaveLength(80);
    expect(sanitizeText('c'.repeat(260), INPUT_LIMITS.note)).toHaveLength(200);
  });

  it('accepts valid store patch fields and strips control chars', () => {
    const result = validateStorePatch({
      displayName: '  Cedar\u0000 Bakery  ',
      specialty: 'bakery',
      locale: 'ar',
      currency: 'EUR',
      queueMode: 'product_menu',
      themeMode: 'dark',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        displayName: 'Cedar Bakery',
        specialty: 'bakery',
        locale: 'ar',
        currency: 'EUR',
        queueMode: 'product_menu',
        themeMode: 'dark',
      });
    }
  });

  it('rejects empty display name, oversized name, unsupported locale, and unknown fields', () => {
    expect(validateStorePatch({ displayName: '   ' }).ok).toBe(false);
    expect(validateStorePatch({ displayName: 'x'.repeat(81) }).ok).toBe(false);
    expect(validateStorePatch({ locale: 'jp' as 'en' }).ok).toBe(false);
    expect(validateStorePatch({ currency: 'INVALID' }).ok).toBe(false);
    expect(validateStorePatch({ queueMode: 'legacy' as 'standard' }).ok).toBe(false);
    expect(validateStorePatch({ ownerUid: 'hijack' } as Record<string, unknown>).ok).toBe(false);
    expect(validateStorePatch({}).ok).toBe(false);
  });

  it('normalizes 6-char queue codes and formats ticket display codes', () => {
    expect(normalizeQueueCode(' ab12cd ')).toBe('AB12CD');
    expect(normalizeQueueCode('ab-12')).toBeNull();
    expect(normalizeQueueCode('ABCDEFG')).toBeNull();
    expect(normalizeQueueCode('')).toBeNull();

    expect(formatTicketCode(1)).toBe('#001');
    expect(formatTicketCode(42)).toBe('#042');
    expect(formatTicketCode(1234)).toBe('#1234');
  });

  it('validates Main Queue create & update payloads strictly', () => {
    expect(validateCreateQueueInput({ name: '  Morning\u0000 Line ', capacity: 25 })).toEqual({
      ok: true,
      value: { name: 'Morning Line', capacity: 25 },
    });
    expect(validateCreateQueueInput({ name: 'Main' })).toEqual({
      ok: true,
      value: { name: 'Main', capacity: null },
    });
    expect(validateCreateQueueInput({ name: '   ' }).ok).toBe(false);
    expect(validateCreateQueueInput({ name: 'Main', capacity: 0 }).ok).toBe(false);
    expect(validateCreateQueueInput({ name: 'Main', capacity: -3 }).ok).toBe(false);
    expect(validateCreateQueueInput({ name: 'Main', capacity: 10.5 }).ok).toBe(false);

    expect(validateQueueUpdateInput({ status: 'paused', capacity: null, name: 'Express' })).toEqual({
      ok: true,
      value: { status: 'paused', capacity: null, name: 'Express' },
    });
    expect(validateQueueUpdateInput({ status: 'archived' }).ok).toBe(false);
    expect(validateQueueUpdateInput({ operatorId: 'spoof' }).ok).toBe(false);
    expect(validateQueueUpdateInput({}).ok).toBe(false);
  });

  it('validates Guest join payloads and strips control characters', () => {
    expect(
      validateGuestJoinInput({
        code: 'ab23cd',
        guestDeviceId: 'dev_0123456789abcdef',
        guestName: '  Sara\u0007  ',
        locale: 'ar',
        inviteToken: 'inv_tok_abc123',
      }),
    ).toEqual({
      ok: true,
      value: {
        code: 'AB23CD',
        guestDeviceId: 'dev_0123456789abcdef',
        guestName: 'Sara',
        locale: 'ar',
        inviteToken: 'inv_tok_abc123',
      },
    });
    expect(validateGuestJoinInput({ code: '12345', guestDeviceId: 'dev_abc12345' }).ok).toBe(false);
    expect(validateGuestJoinInput({ code: 'ABC123', guestDeviceId: '   ' }).ok).toBe(false);
    expect(validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', locale: 'xx' }).ok).toBe(false);
    expect(validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', inviteToken: '' }).ok).toBe(false);
    expect(validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', inviteToken: '   ' }).ok).toBe(false);
    expect(validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', inviteToken: null }).ok).toBe(false);
    expect(validateGuestJoinInput({ code: 'ABC123', guestDeviceId: 'dev_abc12345', inviteToken: undefined }).ok).toBe(true);
  });

  it('validates Catalog v2 categories, items, image paths, bulk actions, and imports', () => {
    expect(isValidImagePath('/v1/images/op_123/img-456')).toBe(true);
    expect(isValidImagePath('https://evil.example/a.png')).toBe(false);
    expect(isValidImagePath('/v1/images/../secret/x')).toBe(false);
    expect(isValidImagePath('/v1/images/op_123/img.webp')).toBe(false);

    expect(validateCreateCategoryInput({ name: '  Cold\u0000 Bar  ' })).toEqual({
      ok: true,
      value: { name: 'Cold Bar' },
    });

    const itemRes = validateCreateCatalogItemInput({
      categoryId: 'cat_1',
      name: '  Matcha\u0007 Latte ',
      description: 'Organic\nmatcha',
      price: 4.5,
      costPrice: 1.456,
      trackStock: true,
      stock: 10,
      lowStockThreshold: 3,
      variants: [{ label: 'Large', price: 5.2 }],
      imagePath: '/v1/images/op_1/img_1',
      foodArt: 'matcha_cup',
    });
    expect(itemRes.ok).toBe(true);
    if (itemRes.ok) {
      expect(itemRes.value.name).toBe('Matcha Latte');
      expect(itemRes.value.costPrice).toBe(1.46);
      expect(itemRes.value.variants).toHaveLength(1);
    }

    expect(
      validateCreateCatalogItemInput({
        categoryId: 'cat_1',
        name: 'Bad URL',
        price: 1,
        imagePath: 'https://cdn.evil.com/x.webp',
      }).ok,
    ).toBe(false);

    expect(
      validateCreateCatalogItemInput({
        categoryId: 'cat_1',
        name: 'Too many variants',
        price: 1,
        variants: Array.from({ length: 6 }, (_, i) => ({ label: `V${i}`, price: i })),
      }).ok,
    ).toBe(false);

    expect(
      validateBulkCatalogAction({
        action: 'move_category',
        itemIds: ['i1', 'i2', 'i1'],
        categoryId: 'cat_2',
      }),
    ).toEqual({
      ok: true,
      value: { action: 'move_category', itemIds: ['i1', 'i2'], categoryId: 'cat_2' },
    });

    expect(
      validateCatalogImportInput({
        duplicatePolicy: 'skip',
        rows: [{ category: 'Coffee', name: 'Espresso', price: 3.5 }],
      }).ok,
    ).toBe(true);
  });
});
