'use client';

import {
  LOCALE_META,
  SUPPORTED_LOCALES,
  THEME_MODES,
  getLocaleDirection,
  t,
  type LocaleCode,
  type Store,
  type StoreUpdateInput,
  type ThemeMode,
} from '@qalart/shared';
import { useState, type CSSProperties } from 'react';
import {
  BellIcon,
  CatalogIcon,
  CloseIcon,
  GlobeIcon,
  HomeIcon,
  PlusIcon,
  QrIcon,
  ReceiptIcon,
  SearchIcon,
  SettingsIcon,
  StoreIcon,
  TicketIcon,
  UsersIcon,
} from './Icons';
import { QalartLogo } from './QalartLogo';

interface AppShellProps {
  role: 'operator' | 'guest';
  locale: LocaleCode;
  themeMode: ThemeMode;
  notificationsEnabled: boolean;
  store: Store | null;
  storeStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  onChangeLocale: (locale: LocaleCode) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onToggleNotifications: (enabled: boolean) => void;
  onUpdateStore: (patch: StoreUpdateInput) => Promise<void>;
  onSwitchRole: (role: 'operator' | 'guest' | 'signed_out') => void;
  onReplayOnboarding: () => void;
}

type ActiveTab = 'home' | 'catalog' | 'tickets' | 'hub';
type ActiveSheet = 'search' | 'bell' | 'settings' | 'store' | null;

export function AppShell({
  role,
  locale,
  themeMode,
  notificationsEnabled,
  store,
  storeStatus,
  onChangeLocale,
  onChangeTheme,
  onToggleNotifications,
  onUpdateStore,
  onSwitchRole,
  onReplayOnboarding,
}: AppShellProps) {
  const [tab, setTab] = useState<ActiveTab>('home');
  const [arcOpen, setArcOpen] = useState(false);
  const [sheet, setSheet] = useState<ActiveSheet>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draftName, setDraftName] = useState(store?.displayName ?? 'My Qalart Store');
  const isRtl = getLocaleDirection(locale) === 'rtl';

  const arcRadius = 92;
  const arcItems = [
    { id: 'queue', label: t(locale, 'arc.newQueue'), deg: -62, icon: <StoreIcon size={18} /> },
    { id: 'subq', label: t(locale, 'arc.newSubQueue'), deg: -21, icon: <UsersIcon size={18} /> },
    { id: 'burden', label: t(locale, 'arc.recordBurden'), deg: 21, icon: <ReceiptIcon size={18} /> },
    { id: 'join', label: t(locale, 'arc.joinTicket'), deg: 62, icon: <QrIcon size={18} /> },
  ];

  const openStoreEditor = () => {
    setDraftName(store?.displayName ?? 'My Qalart Store');
    setSheet('store');
  };

  return (
    <div className="shell-wrap">
      {/* Top bar: Operator Home strictly has ONLY Search and Bell (no QR button). */}
      <header className="top-bar">
        <div className="brand-row">
          <QalartLogo size={34} />
          <span className="brand-title">
            {role === 'operator' && store?.displayName
              ? store.displayName
              : t(locale, 'app.name')}
          </span>
          <span className="role-chip">
            {t(locale, role === 'operator' ? 'operator.badge' : 'guest.badge')}
          </span>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.search')}
            onClick={() => setSheet('search')}
          >
            <SearchIcon size={18} />
          </button>
          <button
            type="button"
            className="q-icon-btn"
            aria-label={t(locale, 'common.notifications')}
            onClick={() => setSheet('bell')}
          >
            <BellIcon size={18} />
          </button>
        </div>
      </header>

      <main className="shell-main">
        {role === 'operator' ? (
          <div className="split-layout is-operator">
            <div className="split-pane-left">
              {storeStatus !== 'idle' && (
                <div
                  className={`sync-banner ${
                    storeStatus === 'synced'
                      ? 'ok'
                      : storeStatus === 'offline'
                        ? 'warn'
                        : ''
                  }`}
                >
                  {storeStatus === 'syncing'
                    ? t(locale, 'operator.storeSyncing')
                    : storeStatus === 'offline'
                      ? t(locale, 'operator.storeOffline')
                      : t(locale, 'operator.storeSynced')}
                </div>
              )}

              <section className="hero-card" aria-label={t(locale, 'operator.mainQueueTitle')}>
                <div>
                  <div className="hero-label">{t(locale, 'operator.servingLabel')}</div>
                  <div className="hero-metric num">—</div>
                </div>
                <div className="hero-waiting num">
                  <span>0</span>
                  <span>{t(locale, 'operator.waitingLabel')}</span>
                </div>
              </section>

              <div className="tile-grid">
                <button
                  type="button"
                  className="pastel-tile tile-butter"
                  onClick={() => setTab('catalog')}
                >
                  <CatalogIcon size={20} />
                  <span>{t(locale, 'nav.catalog')}</span>
                </button>
                <button
                  type="button"
                  className="pastel-tile tile-peach"
                  onClick={() => setTab('tickets')}
                >
                  <TicketIcon size={20} />
                  <span>{t(locale, 'nav.tickets')}</span>
                </button>
                <button
                  type="button"
                  className="pastel-tile tile-sky"
                  onClick={openStoreEditor}
                >
                  <StoreIcon size={20} />
                  <span>{t(locale, 'settings.storeProfile')}</span>
                </button>
                <button
                  type="button"
                  className="pastel-tile tile-lav"
                  onClick={() => setSheet('settings')}
                >
                  <SettingsIcon size={20} />
                  <span>{t(locale, 'common.settings')}</span>
                </button>
              </div>

              <div className="section-head">
                <h2 className="section-title">{t(locale, 'operator.mainQueueTitle')}</h2>
                <button
                  type="button"
                  className="q-btn q-btn-well q-btn-sm"
                  onClick={() => onSwitchRole('guest')}
                >
                  {t(locale, 'operator.quickGuest')}
                </button>
              </div>

              <div className="q-card empty-state">
                <h3 className="empty-title">{t(locale, 'operator.emptyQueueTitle')}</h3>
                <p className="empty-body">{t(locale, 'operator.emptyQueueBody')}</p>
              </div>
            </div>

            <aside className="split-pane-right q-card" aria-label={t(locale, 'settings.title')}>
              <div className="section-head">
                <h2 className="section-title">{t(locale, 'settings.storeProfile')}</h2>
              </div>
              <div className="q-card-group">
                <button type="button" className="q-list-row" onClick={openStoreEditor}>
                  <span>{t(locale, 'operator.storeNameLabel')}</span>
                  <strong>{store?.displayName ?? t(locale, 'app.name')}</strong>
                </button>
                <button type="button" className="q-list-row" onClick={() => setSheet('settings')}>
                  <span>{t(locale, 'settings.language')}</span>
                  <strong>{LOCALE_META[locale].nativeName}</strong>
                </button>
                <button type="button" className="q-list-row" onClick={() => setSheet('settings')}>
                  <span>{t(locale, 'settings.appearance')}</span>
                  <strong>{themeMode}</strong>
                </button>
              </div>
            </aside>
          </div>
        ) : (
          <div style={{ maxWidth: 820, margin: '0 auto' }}>
            <section className="hero-card" aria-label={t(locale, 'guest.title')}>
              <div>
                <div className="hero-label">{t(locale, 'guest.badge')}</div>
                <h1 className="hero-metric" style={{ fontSize: 'clamp(22px, 5vw, 28px)' }}>
                  {t(locale, 'guest.title')}
                </h1>
              </div>
              <div className="hero-waiting">
                {t(
                  locale,
                  notificationsEnabled ? 'guest.alertsStatusOn' : 'guest.alertsStatusOff',
                )}
              </div>
            </section>

            <div className="tile-grid">
              <button
                type="button"
                className="pastel-tile tile-butter"
                onClick={() => setSheet('search')}
              >
                <QrIcon size={20} />
                <span>{t(locale, 'guest.scanQrBtn')}</span>
              </button>
              <button
                type="button"
                className="pastel-tile tile-sky"
                onClick={() => setSheet('search')}
              >
                <TicketIcon size={20} />
                <span>{t(locale, 'guest.joinCodeBtn')}</span>
              </button>
              <button
                type="button"
                className="pastel-tile tile-lav"
                onClick={() => setSheet('settings')}
              >
                <GlobeIcon size={20} />
                <span>{LOCALE_META[locale].nativeName}</span>
              </button>
            </div>

            <div className="section-head">
              <h2 className="section-title">{t(locale, 'guest.activeTicketTitle')}</h2>
              <button
                type="button"
                className="q-btn q-btn-well q-btn-sm"
                onClick={() => onSwitchRole('signed_out')}
              >
                {t(locale, 'guest.signInOperator')}
              </button>
            </div>

            <div className="q-card empty-state">
              <h3 className="empty-title">{t(locale, 'guest.noTicketTitle')}</h3>
              <p className="empty-body">{t(locale, 'guest.noTicketBody')}</p>
            </div>
          </div>
        )}
      </main>

      {/* Curved radial arc menu triggered by center + FAB */}
      {arcOpen && (
        <>
          <div className="arc-scrim" onClick={() => setArcOpen(false)} />
          <div className="arc-menu" role="menu" aria-label={t(locale, 'nav.quickActions')}>
            {arcItems.map((item) => {
              const deg = isRtl ? -item.deg : item.deg;
              const rad = (deg * Math.PI) / 180;
              const ax = Math.round(Math.sin(rad) * arcRadius);
              const ay = Math.round(-Math.cos(rad) * arcRadius) - 8;
              const style = {
                '--ax': `${ax}px`,
                '--ay': `${ay}px`,
              } as CSSProperties;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  className="arc-item"
                  style={style}
                  onClick={() => {
                    setArcOpen(false);
                    if (item.id === 'join') setSheet('search');
                    else setSheet('settings');
                  }}
                >
                  <span className="arc-bubble">{item.icon}</span>
                  <span className="arc-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Floating pill bottom dock (440px centered on tablet) */}
      <nav className="bottom-dock" aria-label="Primary navigation">
        <button
          type="button"
          className={`dock-item${tab === 'home' ? ' active' : ''}`}
          onClick={() => setTab('home')}
        >
          <HomeIcon size={20} />
          <span>{t(locale, 'nav.home')}</span>
        </button>

        <button
          type="button"
          className={`dock-item${tab === 'catalog' ? ' active' : ''}`}
          onClick={() => setTab('catalog')}
        >
          <CatalogIcon size={20} />
          <span>{t(locale, 'nav.catalog')}</span>
        </button>

        <div className="dock-fab-wrap">
          <button
            type="button"
            className={`dock-fab${arcOpen ? ' open' : ''}`}
            aria-label={t(locale, 'nav.quickActions')}
            aria-expanded={arcOpen}
            onClick={() => setArcOpen((prev) => !prev)}
          >
            <PlusIcon size={24} />
          </button>
        </div>

        <button
          type="button"
          className={`dock-item${tab === 'tickets' ? ' active' : ''}`}
          onClick={() => setTab('tickets')}
        >
          <TicketIcon size={20} />
          <span>{t(locale, 'nav.tickets')}</span>
        </button>

        <button
          type="button"
          className={`dock-item${tab === 'hub' ? ' active' : ''}`}
          onClick={() => {
            setTab('hub');
            setSheet('settings');
          }}
        >
          <SettingsIcon size={20} />
          <span>{t(locale, 'nav.hub')}</span>
        </button>
      </nav>

      {/* Search Sheet */}
      {sheet === 'search' && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'common.search')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'common.search')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <input
              type="search"
              className="q-input"
              placeholder={t(locale, 'operator.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Bell Notifications Sheet */}
      {sheet === 'bell' && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'common.notifications')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'common.notifications')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <p className="empty-body" style={{ maxWidth: 'none', marginBottom: 14 }}>
              {t(locale, 'operator.bellEmpty')}
            </p>
            <div className="onb-perm-pill" style={{ maxWidth: 'none', marginTop: 0 }}>
              <span className="onb-perm-title">{t(locale, 'settings.turnAlerts')}</span>
              <label className="q-switch">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  aria-label={t(locale, 'settings.turnAlerts')}
                  onChange={(e) => onToggleNotifications(e.target.checked)}
                />
                <span className="q-switch-track" />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Settings / Locale / Theme Sheet */}
      {sheet === 'settings' && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.title')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'settings.title')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <div className="q-field">
              <span className="q-label">{t(locale, 'settings.language')}</span>
              <div className="chip-grid">
                {SUPPORTED_LOCALES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={`q-chip${locale === code ? ' active' : ''}`}
                    onClick={() => onChangeLocale(code)}
                  >
                    {LOCALE_META[code].nativeName}
                  </button>
                ))}
              </div>
            </div>

            <div className="q-field">
              <span className="q-label">{t(locale, 'settings.appearance')}</span>
              <div className="chip-grid">
                {THEME_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`q-chip${themeMode === mode ? ' active' : ''}`}
                    onClick={() => onChangeTheme(mode)}
                  >
                    {mode === 'light'
                      ? t(locale, 'settings.themeLight')
                      : mode === 'dark'
                        ? t(locale, 'settings.themeDark')
                        : t(locale, 'settings.themeSystem')}
                  </button>
                ))}
              </div>
            </div>

            <div className="q-field">
              <button
                type="button"
                className="q-btn q-btn-well q-btn-block"
                onClick={() => {
                  setSheet(null);
                  onReplayOnboarding();
                }}
              >
                {t(locale, 'settings.replayOnboarding')}
              </button>
            </div>

            <button
              type="button"
              className="q-btn q-btn-danger-soft q-btn-block"
              onClick={() => {
                setSheet(null);
                onSwitchRole('signed_out');
              }}
            >
              {t(locale, 'auth.signOut')}
            </button>
          </div>
        </div>
      )}

      {/* Store Profile Editor Sheet */}
      {sheet === 'store' && (
        <div
          className="q-scrim"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'settings.storeProfile')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div className="q-sheet">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <h2 className="sheet-title">{t(locale, 'settings.storeProfile')}</h2>
              <button
                type="button"
                className="q-icon-btn"
                aria-label={t(locale, 'common.close')}
                onClick={() => setSheet(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!draftName.trim()) return;
                await onUpdateStore({ displayName: draftName.trim() });
                setSheet(null);
              }}
            >
              <div className="q-field">
                <label className="q-label" htmlFor="storeNameInput">
                  {t(locale, 'operator.storeNameLabel')}
                </label>
                <input
                  id="storeNameInput"
                  className="q-input"
                  maxLength={80}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </div>
              <button type="submit" className="q-btn q-btn-forest q-btn-block">
                {t(locale, 'operator.saveStore')}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
