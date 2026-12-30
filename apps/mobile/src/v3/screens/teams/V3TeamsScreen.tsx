'use client';

import {
  TEAM_LIMITS,
  t,
  type CreateTeamInput,
  type LocaleCode,
  type Team,
  type TeamInvitation,
} from '@qalart/shared';
import { getLibraryEntriesByBusiness } from '@/v3/look';
import { Chips, Empty, Icon, IconButton, Page, Skeleton, Button } from '@/v3/ui';
import { V3BackSwipeHost } from '@/v3/screens/settings';
import { V3TeamFormSheet, resolveV3TeamIcon } from './V3TeamSheets';
import './teams.css';

const TEAM_CARD_COLORS = ['e', 'b', 'd', 'f', 'a'] as const;
const AVATAR_COLORS = ['d', 'b', 'e', 'f', 'g', 'a'] as const;

export interface V3TeamsScreenProps {
  locale: LocaleCode;
  teams: Team[];
  invitations: TeamInvitation[];
  ownedCount: number;
  maxOwned?: number;
  activeTeamId: string | null;
  activeTab: 'teams' | 'invites';
  loading?: boolean;
  busy?: boolean;
  notice?: string | null;
  error?: string | null;
  createOpen: boolean;
  onBack: () => void;
  onSelectTab: (tab: 'teams' | 'invites') => void;
  onOpenCreate: () => void;
  onCloseCreate: () => void;
  onOpenTeam: (teamId: string) => void;
  onCreateTeam: (input: CreateTeamInput) => Promise<void>;
  onAcceptInvitation: (invitationId: string) => Promise<void>;
  onRejectInvitation: (invitationId: string) => Promise<void>;
}

/**
 * Exact prototype `SC.teams` layout (`.tmc`, `.invc`, `.pvs`, `.pav`, sliding `.chs`).
 */
export function V3TeamsScreen({
  locale,
  teams,
  invitations,
  ownedCount,
  maxOwned = TEAM_LIMITS.maxOwnedTeams,
  activeTeamId,
  activeTab,
  loading = false,
  busy = false,
  notice = null,
  error = null,
  createOpen,
  onBack,
  onSelectTab,
  onOpenCreate,
  onCloseCreate,
  onOpenTeam,
  onCreateTeam,
  onAcceptInvitation,
  onRejectInvitation,
}: V3TeamsScreenProps) {
  const canCreate = ownedCount < maxOwned;
  const isInvites = activeTab === 'invites';
  const emptyCutout = getLibraryEntriesByBusiness('cafe_bakery')[0]?.cutout ?? undefined;

  return (
    <V3BackSwipeHost
      locale={locale}
      id="screen-teams"
      testId="teams-screen"
      extraClass="v3-teams-host"
      ariaLabel={t(locale, 'teams.title')}
      onPop={onBack}
      pages={[
        {
          key: 'teams-main',
          render: () => (
            <Page
              title={t(locale, 'teams.title')}
              subtitle={t(locale, 'teams.rowSub')}
              colorKey="t"
              backLabel={t(locale, 'common.back')}
              onBack={onBack}
              right={
                <IconButton
                  icon="plus"
                  ariaLabel={t(locale, 'teams.createBtn')}
                  title={
                    !canCreate
                      ? t(locale, 'teams.maxOwnedNotice')
                      : t(locale, 'teams.createTitle')
                  }
                  disabled={busy || !canCreate}
                  data-testid="teams-create-btn"
                  onClick={onOpenCreate}
                />
              }
            >
              {notice && (
                <p className="okt" role="status" data-testid="teams-notice">
                  <Icon name="check" />
                  {notice}
                </p>
              )}
              {error && (
                <p className="errt" role="alert" data-testid="teams-error">
                  <Icon name="warn" />
                  {error}
                </p>
              )}

              <div data-no-back="">
                <Chips
                  ariaLabel={t(locale, 'teams.title')}
                  activeId={activeTab}
                  onChange={onSelectTab}
                  items={[
                    {
                      id: 'teams',
                      label: t(locale, 'teams.yourTeams'),
                      count: teams.length,
                    },
                    {
                      id: 'invites',
                      label: (
                        <span data-testid="teams-tab-invites">
                          {t(locale, 'teams.tabInvites')}
                        </span>
                      ),
                      count: invitations.length,
                    },
                  ]}
                />
              </div>

              {loading && teams.length === 0 && invitations.length === 0 ? (
                <div role="status" aria-busy="true" data-testid="teams-loading-skeleton">
                  <Skeleton variant="list" lines={3} />
                </div>
              ) : isInvites ? (
                invitations.length === 0 ? (
                  <div data-testid="team-invitations-empty">
                    <Empty
                      imageSrc={emptyCutout}
                      title={t(locale, 'teams.emptyInvitesTitle')}
                      body={t(locale, 'teams.emptyInvitesBody')}
                    />
                  </div>
                ) : (
                  <div data-testid="team-invitations-list" aria-busy={busy}>
                    <p className="hint l">{t(locale, 'teams.pendingInvites')}</p>
                    {invitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="invc k-g"
                        data-testid={`team-invite-${inv.id}`}
                      >
                        <small>
                          {t(locale, 'teams.fromOwner')}{' '}
                          {inv.ownerName || t(locale, 'teams.roleOwner')}
                          {typeof inv.memberCount === 'number'
                            ? ` · ${inv.memberCount} ${t(locale, 'teams.membersSuffix')}`
                            : ''}
                          {inv.activeQueueCode ? (
                            <>
                              {' · '}
                              <bdi className="num">{inv.activeQueueCode}</bdi>
                            </>
                          ) : null}
                        </small>
                        <h2>{inv.teamName || t(locale, 'teams.title')}</h2>
                        {inv.teamDescription ? (
                          <p className="v3-tm-inv-desc">{inv.teamDescription}</p>
                        ) : null}
                        <div className="b2">
                          <Button
                            variant="s"
                            disabled={busy}
                            onClick={() => void onRejectInvitation(inv.id)}
                          >
                            {t(locale, 'teams.reject')}
                          </Button>
                          <Button
                            variant="p"
                            disabled={busy}
                            onClick={() => void onAcceptInvitation(inv.id)}
                          >
                            {t(locale, 'teams.accept')}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : teams.length === 0 ? (
                <Empty
                  imageSrc={emptyCutout}
                  title={t(locale, 'teams.emptyTitle')}
                  body={t(locale, 'teams.emptyBody')}
                  action={
                    canCreate ? (
                      <Button
                        variant="p"
                        icon="plus"
                        disabled={busy}
                        onClick={onOpenCreate}
                      >
                        {t(locale, 'teams.createBtn')}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div data-testid="teams-list" aria-label={t(locale, 'teams.title')}>
                  <p className="hint l">
                    {t(locale, 'teams.ownedQuota')
                      .replace('{owned}', String(ownedCount))
                      .replace('{max}', String(maxOwned))}
                  </p>
                  {teams.map((team, idx) => {
                    const isOwner = team.role === 'owner';
                    const isActive = activeTeamId === team.id;
                    const colorKey = TEAM_CARD_COLORS[idx % TEAM_CARD_COLORS.length];
                    return (
                      <button
                        key={team.id}
                        type="button"
                        className={`tmc k-${colorKey}`}
                        aria-current={isActive ? 'true' : undefined}
                        data-testid={`team-row-${team.id}`}
                        onClick={() => onOpenTeam(team.id)}
                      >
                        <Icon name={resolveV3TeamIcon(team.logoKey)} />
                        <h2>{team.name}</h2>
                        <p>
                          {isOwner ? t(locale, 'teams.roleOwner') : t(locale, 'teams.roleMember')}
                          {` · ${team.memberCount} ${t(locale, 'teams.crewSuffix')}`}
                          {team.activeQueue?.code ? ` · ${t(locale, 'teams.active')}` : ''}
                        </p>
                        <span className="pvs" aria-hidden="true">
                          {(() => {
                            const palette = AVATAR_COLORS.filter((c) => c !== colorKey);
                            const ownerLetter =
                              [...(team.ownerName || team.name || 'T')][0] ?? 'T';
                            const extraCount = Math.max(0, team.memberCount - 1);
                            return (
                              <>
                                <span className={`pav k-${palette[0]}`}>{ownerLetter}</span>
                                {extraCount > 0 ? (
                                  <span className={`pav k-${palette[1]} num`}>
                                    +{extraCount}
                                  </span>
                                ) : null}
                              </>
                            );
                          })()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Page>
          ),
        },
      ]}
      overlay={
        <V3TeamFormSheet
          open={createOpen}
          locale={locale}
          mode="create"
          busy={busy}
          onClose={onCloseCreate}
          onSubmit={async (payload) => {
            await onCreateTeam({
              name: payload.name ?? '',
              description: payload.description ?? '',
              logoKey: payload.logoKey ?? 'users',
            });
            onCloseCreate();
          }}
        />
      }
    />
  );
}
