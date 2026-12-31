import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPreferences, savePreference } from '@/lib/storage';

const setDevice = (tag: string) => vi.spyOn(navigator, 'language', 'get').mockReturnValue(tag);

describe('app language', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['ar-SA', 'ar'],
    ['fr-CA', 'fr'],
    ['es-419', 'es'],
    ['de', 'de'],
    ['tr-TR', 'tr'],
    ['en-GB', 'en'],
    ['hi-IN', 'en'],
    ['zh-Hans-CN', 'en'],
    ['', 'en'],
  ])('follows device language %s with %s', async (tag, expected) => {
    setDevice(tag);
    expect((await loadPreferences()).locale).toBe(expected);
  });

  it('keeps the language chosen in Settings over the device language', async () => {
    setDevice('ar-SA');
    await savePreference('locale', 'de');
    expect((await loadPreferences()).locale).toBe('de');
  });
});
