import { describe, expect, it } from 'vitest';
import {
  isValidColorKey,
  pickCardColorFromRgb,
  segmentSubjectCutout,
} from '../src/lib/subject-cutout';
import { resolveStoreItemLook } from '../src/v3/screens/store/v3Root';
import { getLibraryEntriesByBusiness } from '../src/v3/look';

describe('subject-cutout helper', () => {
  it('picks contrasting card colors across luminance and hue bands', () => {
    expect(pickCardColorFromRgb(20, 20, 20)).toBe('a'); // dark subject -> cream
    expect(pickCardColorFromRgb(240, 240, 240)).toBe('c'); // very light -> plum
    expect(pickCardColorFromRgb(180, 60, 40)).toBe('e'); // warm red/orange -> mint
    expect(pickCardColorFromRgb(60, 170, 80)).toBe('b'); // green -> blush
    expect(pickCardColorFromRgb(40, 120, 210)).toBe('g'); // blue -> gold
    expect(pickCardColorFromRgb(180, 60, 180)).toBe('a'); // magenta -> cream
    expect(pickCardColorFromRgb(110, 110, 110)).toBe('g'); // mid-dark neutral -> gold
    expect(pickCardColorFromRgb(170, 170, 170)).toBe('c'); // mid-light neutral -> plum
  });

  it('validates library color keys strictly', () => {
    expect(isValidColorKey('a')).toBe(true);
    expect(isValidColorKey('g')).toBe(true);
    expect(isValidColorKey('z')).toBe(false);
    expect(isValidColorKey(undefined)).toBe(false);
  });

  it('returns honest fallback on web and rejects invalid input without throwing', async () => {
    expect(await segmentSubjectCutout('')).toEqual({ ok: false, reason: 'invalid_input' });
    expect(await segmentSubjectCutout('https://example.com/photo.jpg')).toEqual({
      ok: false,
      reason: 'invalid_input',
    });
    expect(await segmentSubjectCutout('data:image/png;base64,iVBORw0KGgo=')).toEqual({
      ok: false,
      reason: 'web',
    });
  });

  it('uses each business type hero [0] entry when there is no product', () => {
    const specialties = [
      'cafe_bakery',
      'restaurant',
      'clinic_pharmacy',
      'barber_salon',
      'service_office',
      'retail_shop',
    ] as const;
    for (const sp of specialties) {
      const hero = getLibraryEntriesByBusiness(sp)[0];
      const look = resolveStoreItemLook(null, sp);
      expect(look.id).toBe(hero?.id);
      expect(look.colorKey).toBe(hero?.colorKey);
      expect(look.cutout).toBe(hero?.cutout);
    }
  });
});
