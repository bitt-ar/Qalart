'use client';

import {
  BG_PATTERNS,
  LOCALE_META,
  t,
  type BgPattern,
  type LocaleCode,
  type ThemePalette,
} from '@qalart/shared';
import { useCallback, useEffect, useState } from 'react';
import { registerBackHandler } from '@/lib/motion';
import { getLibraryEntriesByBusiness } from '@/v3/look';
import { Sheet, type StackPageEntry } from '@/v3/motion';
import { Button, Icon, Page, Row } from '@/v3/ui';
import { V3BackSwipeHost } from './V3BackSwipeStack';
import { V3SwitchRow } from './V3SwitchRow';

const PROTOTYPE_LOCALE_ORDER: readonly LocaleCode[] = ['ar', 'en', 'fr', 'es', 'de', 'tr'];

export const V3_THEME_DEFS: ReadonlyArray<{
  id: ThemePalette;
  hex: string;
  nameKey:
    | 'settings.themeForest'
    | 'settings.themeOcean'
    | 'settings.themeLavender'
    | 'settings.themeRose'
    | 'settings.themeClay'
    | 'settings.themeGraphite';
}> = [
  { id: 'forest', hex: '#128A54', nameKey: 'settings.themeForest' },
  { id: 'ocean', hex: '#2340E8', nameKey: 'settings.themeOcean' },
  { id: 'lavender', hex: '#8A54E0', nameKey: 'settings.themeLavender' },
  { id: 'rose', hex: '#E8386D', nameKey: 'settings.themeRose' },
  { id: 'clay', hex: '#FF6A3A', nameKey: 'settings.themeClay' },
  { id: 'graphite', hex: '#3B3F45', nameKey: 'settings.themeGraphite' },
];

const BG_NAME_KEYS: Record<
  BgPattern,
  | 'settings.bgCafe'
  | 'settings.bgRestaurant'
  | 'settings.bgClinic'
  | 'settings.bgSalon'
  | 'settings.bgOffice'
  | 'settings.bgRetail'
  | 'settings.bgBotanical'
  | 'settings.bgStars'
  | 'settings.bgWaves'
  | 'settings.bgDots'
  | 'settings.bgGrid'
  | 'settings.bgPlain'
> = {
  cafe: 'settings.bgCafe',
  restaurant: 'settings.bgRestaurant',
  clinic: 'settings.bgClinic',
  salon: 'settings.bgSalon',
  office: 'settings.bgOffice',
  retail: 'settings.bgRetail',
  botanical: 'settings.bgBotanical',
  stars: 'settings.bgStars',
  waves: 'settings.bgWaves',
  dots: 'settings.bgDots',
  grid: 'settings.bgGrid',
  plain: 'settings.bgPlain',
};

const BG_SVG_PATHS: Partial<Record<BgPattern, string>> = {
  botanical:
    "<path d='M10 38c0-14 8-24 24-28-2 16-10 26-24 28zM50 74c0-14 8-24 24-28-2 16-10 26-24 28z'/>",
  stars:
    "<path d='m20 8 3.500 8 8.500 1-6.500 6 2 8.500-7.500-4.500L12.500 31.500l2-8.500L8 17l8.500-1zM60 48l3.500 8 8.500 1-6.500 6 2 8.500-7.500-4.500-7.500 4.500 2-8.500-6.500-6 8.500-1z'/>",
  waves:
    "<path d='M0 20q10-12 20 0t20 0 20 0 20 0v10q-10 12-20 0t-20 0-20 0-20 0zM0 60q10-12 20 0t20 0 20 0 20 0v10q-10 12-20 0t-20 0-20 0-20 0z'/>",
  dots: "<circle cx='20' cy='20' r='8'/><circle cx='60' cy='60' r='8'/>",
  grid: "<path d='M0 0h80v5H0zM0 40h80v5H0zM0 0h5v80H0zM40 0h5v80h-5z'/>",
  plain: '',
};

const BIZ_BG_SPECS: ReadonlyArray<BgPattern> = [
  'cafe',
  'restaurant',
  'clinic',
  'salon',
  'office',
  'retail',
];

function buildBgSwatchStyle(bgId: BgPattern): React.CSSProperties {
  if (BIZ_BG_SPECS.includes(bgId)) {
    const entry = getLibraryEntriesByBusiness(bgId)[0];
    if (entry?.texture) {
      return {
        background: `url(${entry.texture}) center/cover`,
      };
    }
  }
  const path = BG_SVG_PATHS[bgId] ?? '';
  if (!path) {
    return { background: '#FFC73A' };
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80' fill='#FFC73A'>${path}</svg>`;
  return {
    background: `#40140A url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0/46px`,
  };
}

export interface V3SettingsScreenProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  isDark: boolean;
  theme: ThemePalette;
  bg: BgPattern;
  queueListView?: boolean;
  specialty?: string;
  aboutNotice: string | null;
  deleteConfirmOpen: boolean;
  deletingAccount: boolean;
  deleteError: string | null;
  hapticsEnabled?: boolean;
  onBack: () => void;
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (theme: ThemePalette) => void;
  onChangeBg: (bg: BgPattern) => void;
  onToggleDarkMode: (dark: boolean) => void;
  onToggleQueueListView?: (next: boolean) => void;
  onOpenNotifications: () => void;
  onOpenStoreIdentity: () => void;
  onReplayWalkthrough: () => void;
  onOpenLegal: (kind: 'faq' | 'terms' | 'privacy') => void;
  onShareApp: () => void;
  onRateApp: () => void;
  onRequestDeleteAccount?: () => void;
  onCancelDeleteAccount: () => void;
  onConfirmDeleteAccount: () => void;
}

/**
 * Exact prototype `SC.settings`, `SH.lang` (sheet), `SH.theme` (full page),
 * `SH.about` (full page), and `SH.delac` (sheet).
 */
export function V3SettingsScreen({
  role,
  locale,
  isDark,
  theme,
  bg,
  queueListView = false,
  specialty = 'cafe_bakery',
  aboutNotice,
  deleteConfirmOpen,
  deletingAccount,
  deleteError,
  hapticsEnabled = true,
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
  onShareApp,
  onRateApp,
  onRequestDeleteAccount,
  onCancelDeleteAccount,
  onConfirmDeleteAccount,
}: V3SettingsScreenProps) {
  const [subPage, setSubPage] = useState<'main' | 'theme' | 'about'>('main');
  const [langSheetOpen, setLangSheetOpen] = useState(false);

  const heroEntry = getLibraryEntriesByBusiness(specialty)[0];
  const activeTheme = V3_THEME_DEFS.find((d) => d.id === theme) ?? V3_THEME_DEFS[4]!;

  // Block Escape & hardware Back while deletion request is in flight
  useEffect(() => {
    if (!deleteConfirmOpen) return;
    const unreg = registerBackHandler(() => {
      if (!deletingAccount) onCancelDeleteAccount();
      return true;
    });
    if (!deletingAccount) return unreg;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      unreg();
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [deleteConfirmOpen, deletingAccount, onCancelDeleteAccount]);

  const handlePop = useCallback(() => {
    if (subPage !== 'main') {
      setSubPage('main');
      return;
    }
    onBack();
  }, [onBack, subPage]);

  const mainPage: StackPageEntry = {
    key: 'settings-main',
    render: () => (
      <Page
        title={t(locale, 'settings.title')}
        colorKey="t"
        headerImageSrc={heroEntry?.cutout ?? undefined}
        backLabel={t(locale, 'common.back')}
        onBack={onBack}
      >
        <div className="rws">
          <Row
            icon="globe"
            title={t(locale, 'settings.language')}
            end={LOCALE_META[locale].nativeName}
            onClick={() => setLangSheetOpen(true)}
          />
          <button
            type="button"
            className="rw"
            data-testid="settings-theme-row"
            onClick={() => setSubPage('theme')}
          >
            <span className="ri">
              <Icon name="pal" />
            </span>
            <span className="rt">
              <b>{t(locale, 'settings.theme')}</b>
            </span>
            <span className="re">
              <i className="dot" style={{ background: activeTheme.hex }} aria-hidden="true" />
              {t(locale, activeTheme.nameKey)}
            </span>
            <Icon name="fw" />
          </button>
          <V3SwitchRow
            icon="moon"
            ariaLabel={t(locale, 'settings.darkMode')}
            label={t(locale, 'settings.darkMode')}
            checked={isDark}
            hapticsEnabled={hapticsEnabled}
            onChange={onToggleDarkMode}
          />
          <Row
            icon="bell"
            title={t(locale, 'notif.title')}
            subtitle={t(locale, 'settings.notificationsSub')}
            onClick={onOpenNotifications}
          />
          {role === 'operator' && onToggleQueueListView && (
            <span data-testid="settings-queue-list-row" data-no-back="">
              <V3SwitchRow
                id="setQueueListView"
                testId="settings-queue-list-toggle"
                icon="list"
                ariaLabel={t(locale, 'v3.qlist')}
                label={t(locale, 'v3.qlist')}
                subtitle={t(locale, 'v3.qlistS')}
                checked={queueListView}
                hapticsEnabled={hapticsEnabled}
                onChange={onToggleQueueListView}
              />
            </span>
          )}
          {role === 'operator' && (
            <Row
              icon="store"
              title={t(locale, 'settings.storeAndPrinter')}
              subtitle={t(locale, 'storeIdentity.basicInfoSub')}
              onClick={onOpenStoreIdentity}
            />
          )}
          <Row
            icon="play"
            title={t(locale, 'settings.replayWalkthrough')}
            subtitle={t(locale, 'tour.launcherSub')}
            onClick={onReplayWalkthrough}
          />
          <button
            type="button"
            className="rw"
            data-testid="settings-about-row"
            onClick={() => setSubPage('about')}
          >
            <span className="ri">
              <Icon name="help" />
            </span>
            <span className="rt">
              <b>{t(locale, 'settings.aboutApp')}</b>
            </span>
            <Icon name="fw" />
          </button>
          {role === 'operator' && onRequestDeleteAccount && (
            <button
              type="button"
              className="rw dg"
              data-testid="settings-delete-account-row"
              onClick={onRequestDeleteAccount}
            >
              <span className="ri">
                <Icon name="trash" />
              </span>
              <span className="rt">
                <b>{t(locale, 'settings.deleteAccount')}</b>
              </span>
              <Icon name="fw" />
            </button>
          )}
        </div>
      </Page>
    ),
  };

  const themePage: StackPageEntry = {
    key: 'settings-theme',
    render: () => (
      <div data-testid="theme-sheet" style={{ position: 'absolute', inset: 0 }}>
        <Page
          title={t(locale, 'settings.theme')}
          colorKey="t"
          className="lp"
          backLabel={t(locale, 'common.back')}
          onBack={() => setSubPage('main')}
        >
          <div className="ths" role="group" aria-label={t(locale, 'settings.theme')}>
            {V3_THEME_DEFS.map((def) => {
              const active = def.id === theme;
              return (
                <button
                  key={def.id}
                  type="button"
                  data-theme-id={def.id}
                  aria-pressed={active}
                  style={{ '--t': def.hex } as React.CSSProperties}
                  onClick={() => onChangeTheme(def.id)}
                >
                  <i aria-hidden="true" />
                  {t(locale, def.nameKey)}
                </button>
              );
            })}
          </div>
          <div className="lbl">{t(locale, 'settings.background')}</div>
          <div className="bgs" role="group" aria-label={t(locale, 'settings.background')}>
            {BG_PATTERNS.map((bgId) => {
              const active = bgId === bg;
              return (
                <button
                  key={bgId}
                  type="button"
                  data-bg-id={bgId}
                  aria-pressed={active}
                  onClick={() => onChangeBg(bgId)}
                >
                  <i style={buildBgSwatchStyle(bgId)} aria-hidden="true" />
                  {t(locale, BG_NAME_KEYS[bgId])}
                </button>
              );
            })}
          </div>
          <div className="rws" data-no-back="">
            <V3SwitchRow
              icon="moon"
              ariaLabel={t(locale, 'settings.darkMode')}
              label={t(locale, 'settings.darkMode')}
              checked={isDark}
              hapticsEnabled={hapticsEnabled}
              onChange={onToggleDarkMode}
            />
          </div>
        </Page>
      </div>
    ),
  };

  const aboutPage: StackPageEntry = {
    key: 'settings-about',
    render: () => (
      <div data-testid="about-sheet" style={{ position: 'absolute', inset: 0 }}>
        <Page
          title={t(locale, 'settings.aboutApp')}
          colorKey="t"
          className="lp"
          backLabel={t(locale, 'common.back')}
          onBack={() => setSubPage('main')}
        >
          <div className={`abt k-${heroEntry?.colorKey ?? 'a'}`}>
            <b
              className="dg"
              style={
                heroEntry?.texture
                  ? { backgroundImage: `url(${heroEntry.texture})` }
                  : undefined
              }
            >
              Qalart
            </b>
            <small>{t(locale, 'about.version')}</small>
          </div>
          <p className="lead">{t(locale, 'about.desc')}</p>
          {aboutNotice && (
            <p className="okt" role="status">
              <Icon name="check" />
              {aboutNotice}
            </p>
          )}
          <div className="rws">
            <button
              type="button"
              className="rw"
              data-testid="about-share-btn"
              onClick={onShareApp}
            >
              <span className="ri">
                <Icon name="share" />
              </span>
              <span className="rt">
                <b>{t(locale, 'about.shareApp')}</b>
              </span>
            </button>
            <button
              type="button"
              className="rw"
              data-testid="about-rate-btn"
              onClick={onRateApp}
            >
              <span className="ri">
                <Icon name="star" />
              </span>
              <span className="rt">
                <b>{t(locale, 'about.rateApp')}</b>
              </span>
            </button>
            <Row
              icon="help"
              title={t(locale, 'drawer.faq')}
              subtitle={t(locale, 'about.faqSub')}
              onClick={() => onOpenLegal('faq')}
            />
            <Row
              icon="edit"
              title={t(locale, 'auth.terms')}
              subtitle={t(locale, 'about.termsSub')}
              onClick={() => onOpenLegal('terms')}
            />
            <Row
              icon="box"
              title={t(locale, 'auth.privacy')}
              subtitle={t(locale, 'about.privacySub')}
              onClick={() => onOpenLegal('privacy')}
            />
            <a
              className="rw"
              href="https://www.quantomatter.uk/"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="ri">
                <Icon name="mail" />
              </span>
              <span className="rt">
                <b>{t(locale, 'drawer.contactUs')}</b>
              </span>
            </a>
          </div>
        </Page>
      </div>
    ),
  };

  const pages: StackPageEntry[] = [mainPage];
  if (subPage === 'theme') pages.push(themePage);
  else if (subPage === 'about') pages.push(aboutPage);

  return (
    <V3BackSwipeHost
      locale={locale}
      theme={theme}
      isDark={isDark}
      pages={pages}
      onPop={handlePop}
      id="screen-settings"
      testId="settings-screen"
      ariaLabel={t(locale, 'settings.title')}
      overlay={
        <>
          <Sheet
            open={langSheetOpen}
            onClose={() => setLangSheetOpen(false)}
            ariaLabel={t(locale, 'settings.language')}
            title={t(locale, 'settings.language')}
          >
            <div className="lgs" data-testid="language-sheet">
              {PROTOTYPE_LOCALE_ORDER.map((code) => {
                const selected = locale === code;
                return (
                  <button
                    key={code}
                    type="button"
                    data-lang={code}
                    lang={code}
                    aria-pressed={selected}
                    onClick={() => {
                      onChangeLocale(code);
                      setLangSheetOpen(false);
                    }}
                  >
                    <span>{LOCALE_META[code].nativeName}</span>
                    {selected ? <Icon name="check" /> : null}
                  </button>
                );
              })}
            </div>
          </Sheet>

          <Sheet
            open={deleteConfirmOpen}
            onClose={() => {
              if (!deletingAccount) onCancelDeleteAccount();
            }}
            ariaLabel={t(locale, 'settings.deleteAccountTitle')}
            title={t(locale, 'settings.deleteAccountTitle')}
          >
            <div data-testid="delete-account-confirm-sheet">
              <p className="lead">{t(locale, 'settings.deleteAccountBody')}</p>
              {deleteError && (
                <p
                  className="errt"
                  role="alert"
                  data-testid="delete-account-error"
                >
                  <Icon name="warn" />
                  {deleteError}
                </p>
              )}
              <div className="b2">
                <Button
                  variant="s"
                  data-testid="delete-account-cancel-btn"
                  disabled={deletingAccount}
                  onClick={onCancelDeleteAccount}
                >
                  {t(locale, 'common.cancel')}
                </Button>
                <Button
                  variant="d"
                  data-testid="delete-account-confirm-btn"
                  disabled={deletingAccount}
                  onClick={onConfirmDeleteAccount}
                >
                  {deletingAccount
                    ? t(locale, 'settings.deletingAccount')
                    : t(locale, 'settings.deleteAccountConfirm')}
                </Button>
              </div>
            </div>
          </Sheet>
        </>
      }
    />
  );
}
