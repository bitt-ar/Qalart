'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { Page, Row } from '@/v3/ui';
import { useV3RootProps } from '../entry/v3Scope';
import './guest.css';

export interface V3GuestHubViewProps {
  locale: LocaleCode;
  storeName?: string | null;
  hasStore: boolean;
  backToStoreLabel: string;
  onBack: () => void;
  onBackToStore: () => void;
  onOpenArchive: () => void;
  onOpenSettings: () => void;
  onLogOut: () => void;
  onLogIn: () => void;
}

/**
 * Full-screen v3 guest hub matching `SC.ghub` in `docs/app-redesign/full-source/gu.js`.
 */
export function V3GuestHubView({
  locale,
  storeName,
  hasStore,
  backToStoreLabel,
  onBack,
  onBackToStore,
  onOpenArchive,
  onOpenSettings,
  onLogOut,
  onLogIn,
}: V3GuestHubViewProps) {
  const { className, dir, lang } = useV3RootProps(locale, 'v3-guest-fixed v3-guest-hub-overlay');

  return (
    <div
      className={className}
      dir={dir}
      lang={lang}
      id="screen-guest-hub"
      data-testid="guest-hub-screen"
    >
      <div className="v3-guest-col">
        <Page
          title={t(locale, 'nav.hub')}
          subtitle={hasStore ? (storeName || t(locale, 'app.name')) : t(locale, 'drawer.guestMode')}
          backLabel={t(locale, 'common.back')}
          onBack={onBack}
        >
          <div className="rws">
            {hasStore && (
              <Row
                icon="store"
                title={backToStoreLabel}
                onClick={onBackToStore}
                testId="guest-back-to-store-btn"
              />
            )}
            <Row
              icon="box"
              title={t(locale, 'drawer.archive')}
              onClick={onOpenArchive}
            />
            <Row
              icon="gear"
              title={t(locale, 'settings.title')}
              onClick={onOpenSettings}
            />
            {hasStore ? (
              <Row
                icon="out"
                title={t(locale, 'drawer.logOut')}
                showChevron={false}
                onClick={onLogOut}
              />
            ) : (
              <Row
                icon="users"
                title={t(locale, 'drawer.logIn')}
                onClick={onLogIn}
              />
            )}
          </div>
        </Page>
      </div>
    </div>
  );
}
