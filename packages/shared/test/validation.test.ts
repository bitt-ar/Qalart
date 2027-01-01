import { describe, expect, it } from 'vitest';
import {
  BURDEN_LIMITS,
  CANONICAL_SPECIALTIES,
  CATALOG_LIMITS,
  SUPPORTED_CURRENCIES,
  normalizeStoreSpecialty,
} from '../src/domain.js';
import {
  INPUT_LIMITS,
  VARIANT_ID_RE,
  formatTicketCode,
  isValidImagePath,
  normalizeQueueCode,
  parseJoinPayload,
  sanitizeText,
  validateBulkCatalogAction,
  validateCatalogImportInput,
  validateCreateCatalogItemInput,
  validateCreateCategoryInput,
  validateCreateQueueInput,
  validateGuestJoinInput,
  validateOrderItemsInput,
  validateQueueUpdateInput,
  validateStorePatch,
  validateUpdateCatalogItemInput,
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

  it('strictly parses qalart://join QR and deep-link payloads without pre-decoding', () => {
    expect(parseJoinPayload('qalart://join?code=ABC123')).toEqual({
      code: 'ABC123',
      rawPayload: 'qalart://join?code=ABC123',
    });
    expect(
      parseJoinPayload('qalart://join?code=ABCD1234EFGH5678&t=inv_Tok-987654'),
    ).toEqual({
      code: 'ABCD1234EFGH5678',
      inviteToken: 'inv_Tok-987654',
      rawPayload: 'qalart://join?code=ABCD1234EFGH5678&t=inv_Tok-987654',
    });
    expect(parseJoinPayload('https://qalart.quantomatter.uk/j/ABC123')).toEqual({
      code: 'ABC123',
      rawPayload: 'https://qalart.quantomatter.uk/j/ABC123',
    });
    expect(
      parseJoinPayload('https://qalart.quantomatter.uk/j/ABCD1234EFGH5678'),
    ).toEqual({
      code: 'ABCD1234EFGH5678',
      rawPayload: 'https://qalart.quantomatter.uk/j/ABCD1234EFGH5678',
    });

    // Rejects arbitrary schemes, bare codes, lowercase, percent-encoding, control chars, extras, >256B.
    for (const bad of [
      '',
      null,
      undefined,
      'ABC123',
      'https://qalart.app/join?code=ABC123',
      'http://example.com/?code=ABC123',
      'javascript:alert(1)',
      'queue://join?code=ABC123',
      'qalart://join?code=abc123',
      'qalart://join?code=ABC12',
      'qalart://join?code=ABCDEFGHIJKLMNOPQ',
      'qalart://join?code=ABC123%26x=1',
      'qalart://join?code=%41%42%43%31%32%33',
      'qalart://join?code=ABC123&extra=1',
      'qalart://join?code=ABC123#frag',
      'qalart://join?code=ABC123&t=',
      'qalart://join?code=ABC123&t=short',
      `qalart://join?code=ABC123&t=${'a'.repeat(65)}`,
      'qalart://join?code=ABC123\n',
      'qalart://join?code=ABC\u0000123',
      ' qalart://join?code=ABC123',
      `qalart://join?code=ABC123&t=${'a'.repeat(235)}`,
      'https://qalart.quantomatter.uk.evil.com/j/ABC123',
      'https://qalart.quantomatter.uk@evil.com/j/ABC123',
      'HTTPS://qalart.quantomatter.uk/j/ABC123',
      'https://QALART.quantomatter.uk/j/ABC123',
      'https://qalart.quantomatter.uk/j/ABC123/',
      'https://qalart.quantomatter.uk/j/ABC123?code=ABC123',
      'https://qalart.quantomatter.uk/j/ABC123#frag',
      'https://qalart.quantomatter.uk:443/j/ABC123',
      'http://qalart.quantomatter.uk/j/ABC123',
      'https://qalart.quantomatter.uk/j/ABC12',
      'https://qalart.quantomatter.uk/j/ABCDEFGHIJKLMNOPQ',
      'https://qalart.quantomatter.uk/j/abc123',
      'https://qalart.quantomatter.uk/j/ABC123&t=inv_Tok-987654',
      'https://qalart.quantomatter.uk/j/ABC%31%32%33',
      'https://qalart.quantomatter.uk/join?code=ABC123',
      'https://qalart.quantomatter.uk/j/ABC123\n',
    ]) {
      expect(parseJoinPayload(bad as string | null | undefined), String(bad)).toBeNull();
    }
  });

  it('validates Store Identity fields and normalizes canonical + legacy specialties', () => {
    expect(CANONICAL_SPECIALTIES).toEqual([
      'cafe_bakery',
      'restaurant_dining',
      'clinic_pharmacy',
      'barber_salon',
      'bank_service',
      'retail_general',
    ]);
    expect(normalizeStoreSpecialty('cafe')).toBe('cafe_bakery');
    expect(normalizeStoreSpecialty('bakery')).toBe('cafe_bakery');
    expect(normalizeStoreSpecialty('restaurant')).toBe('restaurant_dining');
    expect(normalizeStoreSpecialty('clinic')).toBe('clinic_pharmacy');
    expect(normalizeStoreSpecialty('pharmacy')).toBe('clinic_pharmacy');
    expect(normalizeStoreSpecialty('salon')).toBe('barber_salon');
    expect(normalizeStoreSpecialty('barbershop')).toBe('barber_salon');
    expect(normalizeStoreSpecialty('service_desk')).toBe('bank_service');
    expect(normalizeStoreSpecialty('general')).toBe('retail_general');
    expect(normalizeStoreSpecialty('unknown')).toBe('retail_general');

    const ok = validateStorePatch({
      specialty: 'clinic_pharmacy',
      phone: '  +1 555\u0000 0199  ',
      address: '  42 Garden Way\nSuite 3 ',
      openingHours: ' 09:00 - 19:00 ',
      currency: 'EUR',
      receiptFooter: ' Get well soon ',
    });
    expect(ok).toEqual({
      ok: true,
      value: {
        specialty: 'clinic_pharmacy',
        phone: '+1 555 0199',
        address: '42 Garden Way Suite 3',
        openingHours: '09:00 - 19:00',
        currency: 'EUR',
        receiptFooter: 'Get well soon',
      },
    });
    expect(validateStorePatch({ phone: '1'.repeat(41) }).ok).toBe(false);
    expect(validateStorePatch({ address: 'a'.repeat(161) }).ok).toBe(false);
    expect(validateStorePatch({ openingHours: 'h'.repeat(81) }).ok).toBe(false);
  });

  it('uses shared VARIANT_ID_RE so 1- and 2-character variant IDs pass validateOrderItemsInput', () => {
    expect(VARIANT_ID_RE.test('S')).toBe(true);
    expect(VARIANT_ID_RE.test('M')).toBe(true);
    expect(VARIANT_ID_RE.test('lg')).toBe(true);
    expect(VARIANT_ID_RE.test('')).toBe(false);
    expect(VARIANT_ID_RE.test('a'.repeat(41))).toBe(false);

    expect(
      validateOrderItemsInput([
        { itemId: 'item_latte', variantId: 'S', qty: 1 },
        { itemId: 'item_latte', variantId: 'M', qty: 2 },
        { itemId: 'item_latte', variantId: 'lg', qty: 1 },
      ]),
    ).toEqual({
      ok: true,
      value: [
        { itemId: 'item_latte', variantId: 'S', qty: 1 },
        { itemId: 'item_latte', variantId: 'M', qty: 2 },
        { itemId: 'item_latte', variantId: 'lg', qty: 1 },
      ],
    });

    // Empty variantId normalizes to null; non-empty invalid chars or >40 chars fail.
    expect(validateOrderItemsInput([{ itemId: 'item_latte', variantId: '', qty: 1 }])).toEqual({
      ok: true,
      value: [{ itemId: 'item_latte', variantId: null, qty: 1 }],
    });
    expect(validateOrderItemsInput([{ itemId: 'item_latte', variantId: 'a'.repeat(41), qty: 1 }]).ok).toBe(
      false,
    );
    expect(validateOrderItemsInput([{ itemId: 'item_latte', variantId: 'S!', qty: 1 }]).ok).toBe(
      false,
    );
    expect(validateOrderItemsInput([], { allowEmpty: false }).ok).toBe(false);
  });

  it('supports all 32 ISO 4217 currencies and high-denomination limits safely', () => {
    expect(SUPPORTED_CURRENCIES).toHaveLength(32);
    expect(new Set(SUPPORTED_CURRENCIES).size).toBe(32);
    for (const currency of SUPPORTED_CURRENCIES) {
      expect(currency).toMatch(/^[A-Z]{3}$/);
      const res = validateStorePatch({ currency });
      expect(res.ok, `currency ${currency} should be accepted`).toBe(true);
    }

    expect(CATALOG_LIMITS.maxPrice).toBe(999_999_999);
    expect(CATALOG_LIMITS.maxStock).toBe(9_999_999);
    expect(BURDEN_LIMITS.maxAmountMinor).toBe(99_999_999_900);
    expect(Number.isSafeInteger(CATALOG_LIMITS.maxPrice * 100)).toBe(true);
    expect(Number.isSafeInteger(BURDEN_LIMITS.maxAmountMinor)).toBe(true);

    const highPriceCreate = validateCreateCatalogItemInput({
      categoryId: 'cat_1',
      name: 'Luxury Item',
      price: 999_999_999,
      costPrice: 500_000_000,
      trackStock: true,
      stock: 9_999_999,
    });
    expect(highPriceCreate.ok).toBe(true);

    const tooHighCreate = validateCreateCatalogItemInput({
      categoryId: 'cat_1',
      name: 'Too Expensive',
      price: 1_000_000_000,
    });
    expect(tooHighCreate).toEqual({
      ok: false,
      error: `price must be between 0 and ${CATALOG_LIMITS.maxPrice}.`,
    });

    const tooHighUpdate = validateUpdateCatalogItemInput({
      price: 1_000_000_000,
    });
    expect(tooHighUpdate).toEqual({
      ok: false,
      error: `price must be between 0 and ${CATALOG_LIMITS.maxPrice}.`,
    });
  });

  it('preserves full Unicode text across Arabic, French, Spanish, German, and Turkish', () => {
    const samples = [
      'قَهْوَةٌ عَرَبِيَّةٌ مَخْصُوصَة — أَصْلِيَّة',
      'Café crème brûlée & croissant',
      'Menú especial ñ jalapeño',
      'Süßigkeiten & Brötchenstraße',
      'Türk kahvesi, ılık süt, şeker, çağla',
    ];
    for (const sample of samples) {
      expect(sanitizeText(sample, 120)).toBe(sample);
      const res = validateCreateCatalogItemInput({
        categoryId: 'cat_1',
        name: sample,
        description: sample,
        price: 1500,
      });
      expect(res.ok, `should preserve Unicode: ${sample}`).toBe(true);
      if (res.ok) {
        expect(res.value.name).toBe(sample);
        expect(res.value.description).toBe(sample);
      }
    }
  });
});
