'use client';

import {
  BG_PATTERNS,
  LOCALE_META,
  SUPPORTED_LOCALES,
  t,
  type BgPattern,
  type LocaleCode,
  type ThemePalette,
} from '@qalart/shared';
import { useEffect, useState } from 'react';
import { type LegalKind } from './LegalModal';
import { QIcon, QalartBrandLogo } from './QalartArt';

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

/** Exact 6 THEME_CARDS palette definitions from qalart-app.html L3341. */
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

const BG_LABELS: Record<
  BgPattern,
  'settings.bgCafe' | 'settings.bgWaves' | 'settings.bgDots' | 'settings.bgPlain'
> = {
  cafe: 'settings.bgCafe',
  waves: 'settings.bgWaves',
  dots: 'settings.bgDots',
  plain: 'settings.bgPlain',
};

export interface SettingsViewProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  isDark: boolean;
  theme: ThemePalette;
  bg: BgPattern;
  onBack: () => void;
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (theme: ThemePalette) => void;
  onChangeBg: (bg: BgPattern) => void;
  onToggleDarkMode: (dark: boolean) => void;
  onOpenNotifications: () => void;
  onOpenStoreIdentity: () => void;
  onReplayWalkthrough: () => void;
  onOpenLegal: (kind: LegalKind) => void;
}

type SettingsOverlay = 'language' | 'theme' | 'about' | null;

/**
 * Exact 1:1 port of `renderSettings`, `buildSettingsSectionsHtml`,
 * `buildThemeSheet`, and `buildAboutSheet` from `qalart-app.html` L3337–3525.
 */
export function SettingsView({
  role,
  locale,
  isDark,
  theme,
  bg,
  onBack,
  onChangeLocale,
  onChangeTheme,
  onChangeBg,
  onToggleDarkMode,
  onOpenNotifications,
  onOpenStoreIdentity,
  onReplayWalkthrough,
  onOpenLegal,
}: SettingsViewProps) {
  const [overlay, setOverlay] = useState<SettingsOverlay>(null);
  const [aboutNotice, setAboutNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!overlay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOverlay(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overlay]);

  useEffect(() => {
    if (!aboutNotice) return;
    const timer = setTimeout(() => setAboutNotice(null), 2400);
    return () => clearTimeout(timer);
  }, [aboutNotice]);

  const activeThemeCard =
    THEME_CARDS.find((card) => card.id === theme) ?? THEME_CARDS[0]!;

  return (
    <div className="screen settings-screen" id="screen-settings" data-testid="settings-screen">
      <div className="sub-top">
        <button
          type="button"
          className="icon-btn flat aui-ripple"
          aria-label={t(locale, 'common.back')}
          onClick={onBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <div className="sub-title">{t(locale, 'settings.title')}</div>
        <div className="sub-act">
          <span className="sub-spacer" />
        </div>
      </div>

      {/* Card group 1: General Preferences */}
      <div className="set-sec">
        <div className="card-group">
          <button
            type="button"
            className="set-row"
            onClick={() => setOverlay('language')}
          >
            <span className="row-sq bg-sky">
              <QIcon name="globe" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'settings.language')}</span>
              <span className="row-sub">{LOCALE_META[locale].nativeName}</span>
            </span>
            <span className="chev">
              <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
            </span>
          </button>

          <button
            type="button"
            className="set-row"
            data-testid="settings-theme-row"
            onClick={() => setOverlay('theme')}
          >
            <span className="row-sq bg-mint">
              <QIcon name="palette" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'settings.theme')}</span>
              <span className="row-sub">{t(locale, activeThemeCard.nameKey)}</span>
            </span>
            <span className="chev">
              <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
            </span>
          </button>

          <div className="set-row">
            <span className="row-sq bg-lav">
              <QIcon name={isDark ? 'sun' : 'moon'} size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'settings.darkMode')}</span>
            </span>
            <label className="q-sw">
              <input
                type="checkbox"
                id="setDarkMode"
                checked={isDark}
                aria-label={t(locale, 'settings.darkMode')}
                onChange={(e) => onToggleDarkMode(e.target.checked)}
              />
              <span />
            </label>
          </div>

          <button
            type="button"
            className="set-row"
            onClick={onOpenNotifications}
          >
            <span className="row-sq bg-peach">
              <QIcon name="bell" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'notif.title')}</span>
              <span className="row-sub">{t(locale, 'settings.notificationsSub')}</span>
            </span>
            <span className="chev">
              <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
            </span>
          </button>

          {role === 'operator' && (
            <button
              type="button"
              className="set-row"
              onClick={onOpenStoreIdentity}
            >
              <span className="row-sq bg-mint">
                <QIcon name="store" size={19} />
              </span>
              <span className="row-txt">
                <span className="row-title">{t(locale, 'settings.storeAndPrinter')}</span>
              </span>
              <span className="chev">
                <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Card group 2: Walkthrough & About App */}
      <div className="set-sec">
        <div className="card-group">
          <button
            type="button"
            className="set-row"
            onClick={onReplayWalkthrough}
          >
            <span className="row-sq bg-butter">
              <QIcon name="play" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'settings.replayWalkthrough')}</span>
            </span>
            <span className="chev">
              <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
            </span>
          </button>

          <button
            type="button"
            className="set-row"
            data-testid="settings-about-row"
            onClick={() => setOverlay('about')}
          >
            <span className="row-sq bg-lav">
              <QIcon name="info" size={19} />
            </span>
            <span className="row-txt">
              <span className="row-title">{t(locale, 'settings.aboutApp')}</span>
            </span>
            <span className="chev">
              <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
            </span>
          </button>
        </div>
      </div>

      {/* Language bottom sheet (no × button — dismiss by scrim, Escape, or picking a language) */}
      {overlay === 'language' && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.language')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverlay(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h2 className="sheet-title">{t(locale, 'settings.language')}</h2>
              </div>
            </div>
            <div className="card-group">
              {SUPPORTED_LOCALES.map((code) => {
                const selected = locale === code;
                return (
                  <button
                    key={code}
                    type="button"
                    className="set-row"
                    aria-pressed={selected}
                    onClick={() => {
                      onChangeLocale(code);
                      setOverlay(null);
                    }}
                  >
                    <span className="row-txt">
                      <span className="row-title">{LOCALE_META[code].nativeName}</span>
                    </span>
                    {selected && (
                      <span className="chev" style={{ color: 'var(--forest)' }}>
                        <QIcon name="check" size={18} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Theme full-page sheet (1:1 buildThemeSheet) */}
      {overlay === 'theme' && (
        <div
          className="q-scrim full open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.theme')}
          data-testid="theme-sheet"
        >
          <div className="q-sheet full open">
            <div className="sub-top full-top" data-page="theme">
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.back')}
                onClick={() => setOverlay(null)}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <h3 className="sub-title">{t(locale, 'settings.theme')}</h3>
              <span className="sub-spacer" />
            </div>

            <div className="theme-grid">
              {THEME_CARDS.map((card) => {
                const active = card.id === theme;
                return (
                  <button
                    key={card.id}
                    type="button"
                    className={`theme-card${active ? ' on' : ''}`}
                    data-theme-id={card.id}
                    aria-pressed={active}
                    onClick={() => onChangeTheme(card.id)}
                  >
                    <span className="theme-mini" style={{ background: card.bg }}>
                      <i
                        className="theme-hero"
                        style={{
                          background: `linear-gradient(140deg,${card.main},${card.deep})`,
                        }}
                      >
                        <i />
                        <i />
                      </i>
                      <i className="theme-row">
                        <i style={{ background: card.soft }} />
                        <i style={{ background: '#E9E4D8' }} />
                      </i>
                      <i className="theme-row">
                        <i style={{ background: card.soft }} />
                        <i style={{ background: '#E9E4D8' }} />
                      </i>
                      <i className="theme-btn" style={{ background: card.line }} />
                    </span>
                    <span className="theme-name">
                      {t(locale, card.nameKey)}
                      <span className="theme-tick">
                        <QIcon name="check" size={12} />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="sheet-sec">{t(locale, 'settings.background')}</div>
            <div className="bg-row">
              {BG_PATTERNS.map((bgId) => {
                const active = bgId === bg;
                return (
                  <button
                    key={bgId}
                    type="button"
                    className={`bg-card${active ? ' on' : ''}`}
                    data-bg-id={bgId}
                    aria-pressed={active}
                    onClick={() => onChangeBg(bgId)}
                  >
                    <i />
                    {t(locale, BG_LABELS[bgId])}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* About App full-page sheet (1:1 buildAboutSheet) */}
      {overlay === 'about' && (
        <div
          className="q-scrim full open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.aboutApp')}
          data-testid="about-sheet"
        >
          <div className="q-sheet full open">
            <div className="sub-top full-top" data-page="about">
              <button
                type="button"
                className="icon-btn flat"
                aria-label={t(locale, 'common.back')}
                onClick={() => setOverlay(null)}
              >
                <QIcon name="back" size={18} className="q-flip-rtl" />
              </button>
              <h3 className="sub-title">{t(locale, 'settings.aboutApp')}</h3>
              <span className="sub-spacer" />
            </div>

            <div className="about-hero">
              <span className="about-mark">
                <QalartBrandLogo size={76} />
              </span>
              <div className="about-name">{t(locale, 'app.name')}</div>
              <span className="chip mint about-ver num">{t(locale, 'about.version')}</span>
              <p className="about-desc">{t(locale, 'about.desc')}</p>
              <div className="btn-row" style={{ width: '100%', marginTop: 4 }}>
                <button
                  type="button"
                  className="btn soft aui-ripple"
                  onClick={() => setAboutNotice(t(locale, 'about.shareToast'))}
                >
                  <QIcon name="share" size={16} />
                  <span>{t(locale, 'about.shareApp')}</span>
                </button>
                <button
                  type="button"
                  className="btn ghost aui-ripple"
                  onClick={() => setAboutNotice(t(locale, 'about.rateToast'))}
                >
                  <QIcon name="star" size={16} />
                  <span>{t(locale, 'about.rateApp')}</span>
                </button>
              </div>
              {aboutNotice && (
                <div className="info-banner mint" role="status" style={{ width: '100%', marginBottom: 0 }}>
                  {aboutNotice}
                </div>
              )}
            </div>

            <div className="set-sec">
              <div className="set-sec-title">{t(locale, 'about.helpAndLegal')}</div>
              <div className="card-group">
                <button
                  type="button"
                  className="set-row"
                  onClick={() => onOpenLegal('faq')}
                >
                  <span className="row-sq bg-mint">
                    <QIcon name="help" size={19} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'drawer.faq')}</span>
                    <span className="row-sub">{t(locale, 'about.faqSub')}</span>
                  </span>
                  <span className="chev">
                    <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                  </span>
                </button>

                <button
                  type="button"
                  className="set-row"
                  onClick={() => onOpenLegal('terms')}
                >
                  <span className="row-sq bg-sky">
                    <QIcon name="info" size={19} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'auth.terms')}</span>
                    <span className="row-sub">{t(locale, 'about.termsSub')}</span>
                  </span>
                  <span className="chev">
                    <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                  </span>
                </button>

                <button
                  type="button"
                  className="set-row"
                  onClick={() => onOpenLegal('privacy')}
                >
                  <span className="row-sq bg-lav">
                    <QIcon name="shield" size={19} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'auth.privacy')}</span>
                    <span className="row-sub">{t(locale, 'about.privacySub')}</span>
                  </span>
                  <span className="chev">
                    <QIcon name="chevron_right" size={18} className="q-flip-rtl" />
                  </span>
                </button>

                <a
                  className="set-row"
                  href="https://www.quantomatter.uk/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="row-sq bg-peach">
                    <QIcon name="external" size={19} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{t(locale, 'drawer.contactUs')}</span>
                    <span className="row-sub">quantomatter.uk</span>
                  </span>
                  <span className="chev">
                    <QIcon name="external" size={16} />
                  </span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
