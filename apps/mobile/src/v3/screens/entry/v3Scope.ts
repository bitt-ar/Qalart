'use client';

import { getLocaleDirection, type LocaleCode, type ThemePalette } from '@qalart/shared';
import { useEffect, useState } from 'react';
import type { SurfaceKey } from '@/v3/motion';

export interface V3ThemeState {
  theme: ThemePalette;
  dark: boolean;
}

const VALID_THEMES = new Set<string>(['clay', 'forest', 'ocean', 'lavender', 'rose', 'graphite']);

function readDomTheme(): V3ThemeState {
  if (typeof document === 'undefined') {
    return { theme: 'clay', dark: false };
  }
  const attr = document.documentElement.getAttribute('data-theme') ?? 'clay';
  const theme: ThemePalette = VALID_THEMES.has(attr) ? (attr as ThemePalette) : 'clay';
  const root = document.querySelector('.q-root');
  const dark =
    Boolean(root?.classList.contains('q-dark')) ||
    document.documentElement.classList.contains('q-dark');
  return { theme, dark };
}

/**
 * Reads active theme palette and dark mode from the host shell DOM (no new props required
 * from AppShell/QalartApp) and stays reactive when either changes.
 */
export function useV3ThemeState(): V3ThemeState {
  const [state, setState] = useState<V3ThemeState>(readDomTheme);

  useEffect(() => {
    setState(readDomTheme());
    if (typeof MutationObserver === 'undefined') return undefined;
    const obs = new MutationObserver(() => {
      setState((prev) => {
        const next = readDomTheme();
        return prev.theme === next.theme && prev.dark === next.dark ? prev : next;
      });
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    const root = document.querySelector('.q-root');
    if (root) {
      obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    }
    return () => obs.disconnect();
  }, []);

  return state;
}

export function buildV3RootClass(state: V3ThemeState, extra?: string): string {
  const parts = ['v3', `th-${state.theme}`];
  if (state.dark) parts.push('dk');
  if (extra) parts.push(extra);
  return parts.join(' ');
}

export function useV3RootProps(locale: LocaleCode, extraClass?: string) {
  const state = useV3ThemeState();
  return {
    className: buildV3RootClass(state, extraClass),
    dir: getLocaleDirection(locale),
    lang: locale,
    themeState: state,
  };
}

export interface EntrySlideLook {
  colorKey: SurfaceKey;
  libId: string;
  digits: string;
}

/** Matches SGN in docs/app-redesign/full-source/op3.js. */
export const SIGN_IN_SLIDES: readonly EntrySlideLook[] = [
  { colorKey: 'e', libId: 'salon3', digits: '028' },
  { colorKey: 'g', libId: 'restaurant0', digits: '061' },
  { colorKey: 'f', libId: 'retail0', digits: '126' },
  { colorKey: 'b', libId: 'clinic0', digits: '017' },
  { colorKey: 'a', libId: 'cafe0', digits: '042' },
];

/** Matches onboarding slides in docs/app-redesign/full-source/op3.js (cafe default). */
export const ONBOARDING_SLIDE_LOOKS: readonly EntrySlideLook[] = [
  { colorKey: 'a', libId: 'cafe0', digits: '042' },
  { colorKey: 'd', libId: 'cafe3', digits: '043' },
  { colorKey: 'b', libId: 'cafe1', digits: '044' },
  { colorKey: 'e', libId: 'cafe4', digits: '045' },
];

export function libraryCutoutPath(libId: string): string {
  return `/assets/library/c_${libId}.webp`;
}

export function libraryTexturePath(libId: string): string {
  return `/assets/library/m_${libId}.webp`;
}
