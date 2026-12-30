import type { ThemePalette } from '@qalart/shared';
import type { SurfaceKey } from '@/v3/motion';

/**
 * Maps every existing THEME_CARDS palette (SettingsView.tsx) to its v3 theme class.
 * clay is the v3 default (`--ac: #FF6A3A; --ak: #1C130C`).
 */
export const V3_THEME_CLASS_MAP: Record<ThemePalette, string> = {
  forest: 'th-forest',
  ocean: 'th-ocean',
  lavender: 'th-lavender',
  rose: 'th-rose',
  clay: 'th-clay',
  graphite: 'th-graphite',
};

export function resolveV3ThemeClass(theme: ThemePalette): string {
  return V3_THEME_CLASS_MAP[theme] ?? 'th-clay';
}

export function buildV3RootClass(options: {
  theme: ThemePalette;
  isDark: boolean;
  surfaceKey?: SurfaceKey | 't';
  extra?: string;
}): string {
  const parts = ['v3', resolveV3ThemeClass(options.theme)];
  if (options.isDark) parts.push('dk');
  if (options.surfaceKey) parts.push(`k-${options.surfaceKey}`);
  if (options.extra) parts.push(options.extra);
  return parts.join(' ');
}
