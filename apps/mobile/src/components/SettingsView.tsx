'use client';

import {
  t,
  type BgPattern,
  type LocaleCode,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useEffect, useState } from 'react';
import { V3SettingsScreen } from '@/v3/screens/settings';
import { type LegalKind } from './LegalModal';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.qalart';

interface ThemeCardDef {
  id: ThemePalette;
  nameKey:
    | 'settings.themeForest'
    | 'settings.themeOcean'
    | 'settings.themeLavender'
    | 'settings.themeRose'
    | 'settings.themeClay'
    | 'settings.themeGraphite';
  bg: string;
  main: string;
  soft: string;
  line: string;
  deep: string;
}

/** Exact 6 THEME_CARDS palette definitions preserved for existing theme mapping tests. */
export const THEME_CARDS: readonly ThemeCardDef[] = [
  {
    id: 'forest',
    nameKey: 'settings.themeForest',
    bg: '#FAF7F0',
    main: '#236B43',
    soft: '#CFEAD9',
    line: '#639E7C',
    deep: '#1A5233',
  },
  {
    id: 'ocean',
    nameKey: 'settings.themeOcean',
    bg: '#FAF7F0',
    main: '#1F5D9A',
    soft: '#CFE5FE',
    line: '#6292C8',
    deep: '#174776',
  },
  {
    id: 'lavender',
    nameKey: 'settings.themeLavender',
    bg: '#FAF7F0',
    main: '#654B90',
    soft: '#E6DCFB',
    line: '#9882BF',
    deep: '#4D396F',
  },
  {
    id: 'rose',
    nameKey: 'settings.themeRose',
    bg: '#FAF7F0',
    main: '#8B3D5A',
    soft: '#FBD7E1',
    line: '#BD778C',
    deep: '#6B2E44',
  },
  {
    id: 'clay',
    nameKey: 'settings.themeClay',
    bg: '#FAF7F0',
    main: '#884821',
    soft: '#F8DBCC',
    line: '#B9805F',
    deep: '#693619',
  },
  {
    id: 'graphite',
    nameKey: 'settings.themeGraphite',
    bg: '#FAF7F0',
    main: '#565C63',
    soft: '#E0E2E5',
    line: '#8A8F96',
    deep: '#42464C',
  },
];

export interface SettingsViewProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  isDark: boolean;
  theme: ThemePalette;
  bg: BgPattern;
  queueListView?: boolean;
  specialty?: string;
  onBack: () => void;
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (theme: ThemePalette) => void;
  onChangeBg: (bg: BgPattern) => void;
  onToggleDarkMode: (dark: boolean) => void;
  onToggleQueueListView?: (next: boolean) => void;
  onOpenNotifications: () => void;
  onOpenStoreIdentity: () => void;
  onReplayWalkthrough: () => void;
  onOpenLegal: (kind: LegalKind) => void;
  onDeleteAccount?: () => Promise<void>;
}

/**
 * Thin container owning share/rate/account-deletion state and delegating markup
 * to `V3SettingsScreen`.
 */
export function SettingsView({
  role,
  locale,
  isDark,
  theme,
  bg,
  queueListView = false,
  specialty,
  onBack,
  onChangeLocale,
  onChangeTheme,
  onChangeBg,
  onToggleDarkMode,
  onToggleQueueListView,
  onOpenNotifications,
  onOpenStoreIdentity,
  onReplayWalkthrough,
  onOpenLegal,
  onDeleteAccount,
}: SettingsViewProps) {
  const [aboutNotice, setAboutNotice] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleRateApp = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(PLAY_STORE_URL, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // Best-effort external launch.
    }
  }, []);

  const handleShareApp = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'Qalart', url: PLAY_STORE_URL });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      // Fall through to clipboard/toast fallback.
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(PLAY_STORE_URL);
      }
    } catch {
      // Best-effort clipboard copy.
    }
    setAboutNotice(t(locale, 'about.shareToast'));
  }, [locale]);

  const handleConfirmDeleteAccount = useCallback(async () => {
    if (!onDeleteAccount || deletingAccount) return;
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await onDeleteAccount();
      setDeleteConfirmOpen(false);
    } catch {
      setDeleteError(t(locale, 'settings.deleteAccountError'));
    } finally {
      setDeletingAccount(false);
    }
  }, [deletingAccount, locale, onDeleteAccount]);

  useEffect(() => {
    if (!aboutNotice) return;
    const timer = setTimeout(() => setAboutNotice(null), 2400);
    return () => clearTimeout(timer);
  }, [aboutNotice]);

  return (
    <V3SettingsScreen
      role={role}
      locale={locale}
      isDark={isDark}
      theme={theme}
      bg={bg}
      queueListView={queueListView}
      specialty={specialty}
      aboutNotice={aboutNotice}
      deleteConfirmOpen={deleteConfirmOpen}
      deletingAccount={deletingAccount}
      deleteError={deleteError}
      onBack={onBack}
      onChangeLocale={onChangeLocale}
      onChangeTheme={onChangeTheme}
      onChangeBg={onChangeBg}
      onToggleDarkMode={onToggleDarkMode}
      onToggleQueueListView={onToggleQueueListView}
      onOpenNotifications={onOpenNotifications}
      onOpenStoreIdentity={onOpenStoreIdentity}
      onReplayWalkthrough={onReplayWalkthrough}
      onOpenLegal={(kind) => onOpenLegal(kind)}
      onShareApp={() => void handleShareApp()}
      onRateApp={handleRateApp}
      onRequestDeleteAccount={
        role === 'operator' && onDeleteAccount
          ? () => {
              setDeleteError(null);
              setDeleteConfirmOpen(true);
            }
          : undefined
      }
      onCancelDeleteAccount={() => {
        if (!deletingAccount) {
          setDeleteConfirmOpen(false);
          setDeleteError(null);
        }
      }}
      onConfirmDeleteAccount={() => void handleConfirmDeleteAccount()}
    />
  );
}
