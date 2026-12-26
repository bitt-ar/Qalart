import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_LOCALES,
  getLocaleDirection,
  getMessages,
} from '../src/i18n.js';

describe('6-locale i18n bundle', () => {
  it('supports en, ar, fr, es, de, and tr with Arabic marked RTL', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en', 'ar', 'fr', 'es', 'de', 'tr']);
    expect(getLocaleDirection('ar')).toBe('rtl');
    for (const locale of ['en', 'fr', 'es', 'de', 'tr'] as const) {
      expect(getLocaleDirection(locale)).toBe('ltr');
    }
  });

  it('provides complete non-empty strings matching every English key in all 6 locales', () => {
    const en = getMessages('en');
    const enKeys = Object.keys(en).sort();
    expect(enKeys.length).toBeGreaterThan(40);

    for (const locale of SUPPORTED_LOCALES) {
      const messages = getMessages(locale);
      expect(Object.keys(messages).sort()).toEqual(enKeys);
      for (const key of enKeys) {
        const value = messages[key as keyof typeof messages];
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('covers all 4 onboarding slides and avoids battery-optimization nags', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const m = getMessages(locale);
      expect(m['onboarding.slide1.title']).toBeTruthy();
      expect(m['onboarding.slide2.title']).toBeTruthy();
      expect(m['onboarding.slide3.title']).toBeTruthy();
      expect(m['onboarding.slide4.title']).toBeTruthy();
      expect(m['onboarding.slide4.body'].toLowerCase()).not.toContain('battery optimization');
    }
  });
});
