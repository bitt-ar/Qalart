'use client';

import type { CurrencyCode, LocaleCode, ThemePalette } from '@qalart/shared';
import {
  useEffect,
  useState,
  type CSSProperties,
} from 'react';
import {
  LIBRARY_COLORS,
  LIBRARY_ENTRIES,
  getLibraryEntriesByBusiness,
  ITEM_LOOK_STORAGE_KEY,
  lookForItem,
  lookForItemByData,
  parseItemLookKey,
  specialtyToLibraryBusiness,
  type LibraryColorKey,
  type LibraryEntry,
  type LookItemInput,
  type ResolvedLook,
} from '@/v3/look';
import { formatMoneyParts, formatMoneyText } from '@/v3/screens/operator/helpers';
import { buildV3RootClass } from '@/v3/screens/shell/theme';

export const V3_ALL_COLOR_KEYS: readonly LibraryColorKey[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

const THEME_CLASSES: ReadonlyArray<{ cls: string; palette: ThemePalette }> = [
  { cls: 'th-forest', palette: 'forest' },
  { cls: 'th-ocean', palette: 'ocean' },
  { cls: 'th-lavender', palette: 'lavender' },
  { cls: 'th-rose', palette: 'rose' },
  { cls: 'th-clay', palette: 'clay' },
  { cls: 'th-graphite', palette: 'graphite' },
];

export interface V3ThemeState {
  theme: ThemePalette;
  isDark: boolean;
}

// The pages' own portal hosts carry the same attribute but no theme classes.
const SHELL_OVERLAY = '[data-v3-overlay-root]:not(.v3-local-overlay-root)';

function readShellThemeState(): V3ThemeState {
  if (typeof document === 'undefined') {
    return { theme: 'clay', isDark: false };
  }
  const overlay = document.querySelector(SHELL_OVERLAY);
  if (overlay) {
    const cls = overlay.classList;
    const found = THEME_CLASSES.find((entry) => cls.contains(entry.cls));
    return {
      theme: found?.palette ?? 'clay',
      isDark: cls.contains('dk'),
    };
  }
  const root = document.documentElement;
  const rawTheme = root.getAttribute('data-theme') ?? '';
  const found = THEME_CLASSES.find((entry) => rawTheme.includes(entry.palette));
  return {
    theme: found?.palette ?? 'clay',
    isDark: root.classList.contains('dark') || root.getAttribute('data-mode') === 'dark',
  };
}

/**
 * Keeps standalone `.v3` screen roots synced with the shell's active theme palette
 * and dark mode without modifying `AppShell.tsx`.
 */
export function useV3ThemeState(
  explicitTheme?: ThemePalette,
  explicitDark?: boolean,
): V3ThemeState {
  const [state, setState] = useState<V3ThemeState>(() => ({
    theme: explicitTheme ?? readShellThemeState().theme,
    isDark: explicitDark ?? readShellThemeState().isDark,
  }));

  useEffect(() => {
    if (explicitTheme !== undefined && explicitDark !== undefined) {
      setState({ theme: explicitTheme, isDark: explicitDark });
      return;
    }
    const sync = () => {
      const next = readShellThemeState();
      setState({
        theme: explicitTheme ?? next.theme,
        isDark: explicitDark ?? next.isDark,
      });
    };
    sync();
    const target = document.querySelector(SHELL_OVERLAY) ?? document.documentElement;
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(target, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-mode'] });
    return () => observer.disconnect();
  }, [explicitDark, explicitTheme]);

  return state;
}

export function useV3RootClass(options: {
  theme?: ThemePalette;
  isDark?: boolean;
  surfaceKey?: LibraryColorKey | 't';
  extra?: string;
}): string {
  const resolved = useV3ThemeState(options.theme, options.isDark);
  return buildV3RootClass({
    theme: resolved.theme,
    isDark: resolved.isDark,
    surfaceKey: options.surfaceKey,
    extra: options.extra,
  });
}

export function buildV3FixedRootStyle(zIndex: number): CSSProperties {
  return {
    position: 'fixed',
    inset: 0,
    width: 'min(100vw, 480px)',
    height: '100dvh',
    marginInline: 'auto',
    zIndex,
  };
}

export interface ItemLookOverride {
  libId?: string;
  colorKey?: LibraryColorKey;
}

export interface PosterLookOverride {
  imageSrc?: string;
  libId?: string;
  colorKey?: LibraryColorKey;
  label?: string;
  isUploaded?: boolean;
}

const POSTER_LOOK_STORAGE_KEY = 'qalart.v3.posterLooks.v1';

function readJsonMap<T>(key: string): Record<string, T> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeJsonMap<T>(key: string, data: Record<string, T>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function loadItemLookOverrides(): Record<string, ItemLookOverride> {
  return readJsonMap<ItemLookOverride>(ITEM_LOOK_STORAGE_KEY);
}

export function saveItemLookOverride(itemId: string, override: ItemLookOverride | null): void {
  const map = readJsonMap<ItemLookOverride>(ITEM_LOOK_STORAGE_KEY);
  if (!override || (!override.libId && !override.colorKey)) {
    delete map[itemId];
  } else {
    map[itemId] = override;
  }
  writeJsonMap(ITEM_LOOK_STORAGE_KEY, map);
}

export function loadPosterLookOverride(queueId: string): PosterLookOverride | null {
  const map = readJsonMap<PosterLookOverride>(POSTER_LOOK_STORAGE_KEY);
  return map[queueId] ?? null;
}

export function savePosterLookOverride(queueId: string, override: PosterLookOverride | null): void {
  const map = readJsonMap<PosterLookOverride>(POSTER_LOOK_STORAGE_KEY);
  if (!override) delete map[queueId];
  else map[queueId] = override;
  writeJsonMap(POSTER_LOOK_STORAGE_KEY, map);
}

export function getLibraryEntryById(id: string | undefined | null): LibraryEntry | null {
  if (!id) return null;
  return LIBRARY_ENTRIES.find((entry) => entry.id === id) ?? null;
}

/**
 * Resolves the display look for a catalog item, applying any user-selected
 * library picture or card colour override while guaranteeing no item ever lacks a picture.
 */
export function resolveStoreItemLook(
  item: LookItemInput | null | undefined,
  specialty: string | null | undefined,
  override?: ItemLookOverride | null,
): ResolvedLook {
  const business = specialtyToLibraryBusiness(specialty);
  const hasItemIdentity = Boolean(item && (item.id || item.name || item.imagePath));
  const heroEntry = getLibraryEntriesByBusiness(specialty)[0] ?? LIBRARY_ENTRIES[0]!;
  // A valid key saved with the item is authoritative; the device override is only a fallback.
  const activeOverride = parseItemLookKey(item?.foodArt) ? undefined : override;
  const base: ResolvedLook = hasItemIdentity
    ? (activeOverride === undefined ? lookForItem : lookForItemByData)(item, specialty)
    : {
        kind: 'library',
        id: heroEntry.id,
        business: heroEntry.business,
        colorKey: heroEntry.colorKey,
        colors: LIBRARY_COLORS[heroEntry.colorKey],
        cutout: heroEntry.cutout,
        texture: heroEntry.texture,
        matchedBy: 'fallback',
      };
  const chosenLib = getLibraryEntryById(activeOverride?.libId);
  const colorKey: LibraryColorKey =
    activeOverride?.colorKey ??
    (base.kind === 'uploaded' ? base.colorKey : chosenLib?.colorKey ?? base.colorKey);

  if (base.kind === 'uploaded') {
    return {
      ...base,
      business,
      colorKey,
      colors: LIBRARY_COLORS[colorKey],
    };
  }

  if (chosenLib) {
    return {
      kind: 'library',
      id: chosenLib.id,
      business: chosenLib.business,
      colorKey,
      colors: LIBRARY_COLORS[colorKey],
      cutout: chosenLib.cutout,
      texture: chosenLib.texture,
      matchedBy: 'keyword',
    };
  }

  return {
    ...base,
    colorKey,
    colors: LIBRARY_COLORS[colorKey],
  };
}

export function formatV3CurrencyText(
  minor: number,
  currency: CurrencyCode,
  locale: LocaleCode,
): string {
  return formatMoneyText(minor, currency, locale);
}

export { formatMoneyParts };

export function formatStoreItemCountLabel(
  count: number,
  locale: LocaleCode,
  itemsLabel: string,
): string {
  if (locale === 'ar') {
    if (count === 0) return '0 عناصر';
    if (count === 1) return '1 عنصر';
    if (count === 2) return 'عنصران';
    const mod100 = Math.abs(count) % 100;
    return `${count} ${mod100 >= 3 && mod100 <= 10 ? 'عناصر' : 'عنصر'}`;
  }
  return `${count} ${itemsLabel}`;
}

export function formatVariantCountLabel(
  count: number,
  locale: LocaleCode,
  shortLabel: string,
): string {
  if (locale === 'ar') {
    if (count === 1) return '1 خيار';
    return `${count} خيارات`;
  }
  return `${count} ${shortLabel}`;
}

export function formatCurrencySymbol(currency: CurrencyCode, locale: LocaleCode): string {
  if (locale === 'ar' && currency === 'SAR') return 'ر.س';
  if (locale === 'ar') {
    const { cur } = formatMoneyParts(0, currency, locale);
    return cur;
  }
  return currency;
}

export const OWN_PHOTO_HONEST_HINT: Record<LocaleCode, string> = {
  en: 'Your photo is shown in a clean rounded frame on the selected card colour.',
  ar: 'تظهر صورتك بإطار دائري نظيف فوق لون البطاقة المختار.',
  fr: 'Votre photo apparaît dans un cadre arrondi propre sur la couleur choisie.',
  es: 'Tu foto se muestra en un marco redondeado limpio sobre el color elegido.',
  de: 'Dein Foto erscheint in einem klaren runden Rahmen auf der gewählten Kartenfarbe.',
  tr: 'Fotoğrafınız seçilen kart renginin üzerinde temiz yuvarlatılmış bir çerçevede görünür.',
};

export const POSTER_CHANGE_PIC_LABEL: Record<LocaleCode, string> = {
  en: 'Change picture',
  ar: 'غيّر الصورة',
  fr: 'Changer l’image',
  es: 'Cambiar imagen',
  de: 'Bild ändern',
  tr: 'Görseli değiştir',
};

export const DECREASE_STOCK_LABEL: Record<LocaleCode, string> = {
  en: 'Decrease stock',
  ar: 'تقليل المخزون',
  fr: 'Diminuer le stock',
  es: 'Reducir stock',
  de: 'Bestand verringern',
  tr: 'Stoku azalt',
};

export const INCREASE_STOCK_LABEL: Record<LocaleCode, string> = {
  en: 'Increase stock',
  ar: 'زيادة المخزون',
  fr: 'Augmenter le stock',
  es: 'Aumentar stock',
  de: 'Bestand erhöhen',
  tr: 'Stoku artır',
};

export const DECREASE_VALUE_LABEL: Record<LocaleCode, string> = {
  en: 'Decrease',
  ar: 'تقليل',
  fr: 'Diminuer',
  es: 'Reducir',
  de: 'Verringern',
  tr: 'Azalt',
};

export const INCREASE_VALUE_LABEL: Record<LocaleCode, string> = {
  en: 'Increase',
  ar: 'زيادة',
  fr: 'Augmenter',
  es: 'Aumentar',
  de: 'Erhöhen',
  tr: 'Artır',
};

export const SELECT_ITEM_LABEL: Record<LocaleCode, string> = {
  en: 'Select',
  ar: 'تحديد',
  fr: 'Sélectionner',
  es: 'Seleccionar',
  de: 'Auswählen',
  tr: 'Seç',
};

export function priceScaleClass(formattedNum: string): string {
  const len = formattedNum.replace(/\s+/g, '').length;
  if (len >= 9) return ' v3-price-sm';
  if (len >= 6) return ' v3-price-md';
  return '';
}
