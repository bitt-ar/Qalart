'use client';

import { t, type LocaleCode } from '@qalart/shared';
import { getSpecialtyMeta } from '@/lib/specialty';
import { Drawer, type SurfaceKey } from '@/v3/motion';
import { Cut, Icon } from '@/v3/ui';
import { OPERATOR_LABELS } from '../operator/helpers';

export interface V3DrawerProps {
  open: boolean;
  onClose: () => void;
  role: 'operator' | 'guest';
  locale: LocaleCode;
  storeName?: string | null;
  specialty?: string | null;
  hasStore: boolean;
  ownerDisplayName: string;
  queuesCount: number;
  teamsCount: number;
  invitationsCount: number;
  colorKey: SurfaceKey;
  cutoutSrc?: string | null;
  onBackToStore?: () => void;
  onOpenQueues: () => void;
  onOpenArchive: () => void;
  onOpenTeams: () => void;
  onOpenTvBoard: () => void;
  onOpenReports: () => void;
  onOpenSettings: () => void;
  onAuthAction: () => void;
  onOpenLegal: (kind: 'faq' | 'terms' | 'privacy') => void;
}

/**
 * Full-screen v3 slide-in drawer matching `SH.drawer` in `docs/app-redesign/full-source/op.js`.
 */
export function V3Drawer({
  open,
  onClose,
  role,
  locale,
  storeName,
  specialty,
  hasStore,
  ownerDisplayName,
  queuesCount,
  teamsCount,
  invitationsCount,
  colorKey,
  cutoutSrc,
  onBackToStore,
  onOpenQueues,
  onOpenArchive,
  onOpenTeams,
  onOpenTvBoard,
  onOpenReports,
  onOpenSettings,
  onAuthAction,
  onOpenLegal,
}: V3DrawerProps) {
  const isGuest = role === 'guest';
  const specMeta = getSpecialtyMeta(specialty);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      ariaLabel={t(locale, 'nav.menu')}
      className={`k-${colorKey}`}
    >
      <div className="v3-drw-inner" data-testid="app-drawer">
        <div className="dwh">
          {cutoutSrc ? <Cut src={cutoutSrc} /> : null}
          <div className="v3-dwh-txt">
            <small>
              {t(locale, 'drawer.hello')} {isGuest ? t(locale, 'drawer.guest') : ownerDisplayName}
            </small>
            <strong>
              {isGuest ? t(locale, 'drawer.guestMode') : (storeName || t(locale, 'app.name'))}
            </strong>
            {!isGuest && <em>{t(locale, specMeta.nameKey)}</em>}
          </div>
        </div>

        <nav className="dwl" aria-label={t(locale, 'nav.menu')}>
          {isGuest && hasStore && onBackToStore ? (
            <button
              type="button"
              className="dwb k-a"
              onClick={() => {
                onClose();
                onBackToStore();
              }}
            >
              <Icon name="store" />
              <span>{OPERATOR_LABELS.backToStore[locale]}</span>
            </button>
          ) : null}

          {!isGuest && (
            <button
              type="button"
              className="dwb k-b"
              onClick={() => {
                onClose();
                onOpenQueues();
              }}
            >
              <Icon name="list" />
              <span>{t(locale, 'nav.queues')}</span>
              {queuesCount > 0 ? <b className="num">{queuesCount}</b> : null}
            </button>
          )}

          <button
            type="button"
            className="dwb k-a"
            onClick={() => {
              onClose();
              onOpenArchive();
            }}
          >
            <Icon name="box" />
            <span>{t(locale, 'drawer.archive')}</span>
          </button>

          {!isGuest && (
            <>
              <button
                type="button"
                className="dwb k-e"
                data-testid="drawer-teams-item"
                aria-label={
                  invitationsCount > 0
                    ? `${t(locale, 'drawer.teams')} — ${invitationsCount} ${t(locale, 'teams.pendingInvites')}`
                    : undefined
                }
                onClick={() => {
                  onClose();
                  onOpenTeams();
                }}
              >
                <Icon name="users" />
                <span>{t(locale, 'drawer.teams')}</span>
                {invitationsCount > 0 ? (
                  <b className="num v3-dwb-invite" data-testid="drawer-teams-invite-badge">
                    {invitationsCount > 9 ? '9+' : invitationsCount}
                  </b>
                ) : teamsCount > 0 ? (
                  <b className="num">{teamsCount}</b>
                ) : null}
              </button>

              <button
                type="button"
                className="dwb k-c"
                data-testid="drawer-tv-board-item"
                onClick={() => {
                  onClose();
                  onOpenTvBoard();
                }}
              >
                <Icon name="tv" />
                <span>{t(locale, 'drawer.fullscreenDisplay')}</span>
              </button>

              <button
                type="button"
                className="dwb k-d"
                onClick={() => {
                  onClose();
                  onOpenReports();
                }}
              >
                <Icon name="chart" />
                <span>{t(locale, 'nav.reports')}</span>
              </button>
            </>
          )}

          <button
            type="button"
            className="dwb k-g"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
          >
            <Icon name="gear" />
            <span>{t(locale, 'settings.title')}</span>
          </button>
        </nav>

        <div className="dwo">
          <button
            type="button"
            onClick={() => {
              onClose();
              onAuthAction();
            }}
          >
            <Icon name={isGuest ? 'users' : 'out'} />
            <span>{isGuest ? t(locale, 'drawer.logIn') : t(locale, 'drawer.logOut')}</span>
          </button>
        </div>

        <div className="dwf">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLegal('faq');
            }}
          >
            {t(locale, 'drawer.faq')}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLegal('terms');
            }}
          >
            {t(locale, 'auth.terms')}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLegal('privacy');
            }}
          >
            {t(locale, 'auth.privacy')}
          </button>
          <a
            href="https://www.quantomatter.uk/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t(locale, 'drawer.contactUs')}
          </a>
        </div>
      </div>
    </Drawer>
  );
}
