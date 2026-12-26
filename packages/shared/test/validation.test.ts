import { describe, expect, it } from 'vitest';
import {
  INPUT_LIMITS,
  sanitizeText,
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
});
