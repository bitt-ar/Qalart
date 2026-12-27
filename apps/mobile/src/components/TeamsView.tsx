'use client';

import {
  TEAM_LIMITS,
  t,
  type CreateTeamInput,
  type LocaleCode,
  type Team,
  type TeamInvitation,
  type UpdateTeamInput,
} from '@qalart/shared';
import { useEffect, useState } from 'react';
import { QIcon, QScene, type QalartIconName } from './QalartArt';

const PASTELS = ['mint', 'butter', 'peach', 'sky', 'lav'] as const;

export const TEAM_LOGO_OPTIONS: ReadonlyArray<{
  id: string;
  label: string;
  icon: QalartIconName;
}> = [
  { id: 'users', label: 'Crew', icon: 'users' },
  { id: 'store', label: 'Store', icon: 'store' },
  { id: 'ticket', label: 'Ticket', icon: 'ticket' },
  { id: 'bag', label: 'Orders', icon: 'bag' },
  { id: 'bell', label: 'Alerts', icon: 'bell' },
  { id: 'sparkles', label: 'Star', icon: 'sparkles' },
  { id: 'chart', label: 'Desk', icon: 'chart' },
  { id: 'clock', label: 'Shift', icon: 'clock' },
];

export function resolveTeamLogoIcon(logoKey: string | null | undefined): QalartIconName {
  const key = (logoKey ?? 'users').toLowerCase();
  const match = TEAM_LOGO_OPTIONS.find((opt) => opt.id === key);
  return match ? match.icon : 'users';
}

export interface TeamsViewProps {
  locale: LocaleCode;
  teams: Team[];
  invitations: TeamInvitation[];
  ownedCount: number;
  maxOwned?: number;
  activeTeamId: string | null;
  busy?: boolean;
  notice?: string | null;
  error?: string | null;
  onBack: () => void;
  onOpenTeam: (teamId: string) => void;
  onCreateTeam: (input: CreateTeamInput) => Promise<void>;
  onAcceptInvitation: (invitationId: string) => Promise<void>;
  onRejectInvitation: (invitationId: string) => Promise<void>;
}

/**
 * 1:1 port of `renderTeams` from `qalart-app.html` (L10498-10557).
 * Uses strictly `qalart-design.css` classes and `QalartArt.tsx` (zero raw HTML injection).
 */
export function TeamsView({
  locale,
  teams,
  invitations,
  ownedCount,
  maxOwned = TEAM_LIMITS.maxOwnedTeams,
  activeTeamId,
  busy = false,
  notice = null,
  error = null,
  onBack,
  onOpenTeam,
  onCreateTeam,
  onAcceptInvitation,
  onRejectInvitation,
}: TeamsViewProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const canCreate = ownedCount < maxOwned;

  const quotaText = t(locale, 'teams.ownedQuota')
    .replace('{owned}', String(ownedCount))
    .replace('{max}', String(maxOwned));

  return (
    <section
      className="screen"
      id="screen-teams"
      data-testid="teams-screen"
      aria-label={t(locale, 'teams.title')}
    >
      <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr auto', paddingInline: 0 }}>
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={onBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">{t(locale, 'teams.title')}</h2>
        <div className="sub-act">
          <button
            type="button"
            className="btn forest q-solid-forest sm aui-ripple"
            disabled={busy || !canCreate}
            title={!canCreate ? t(locale, 'teams.maxOwnedNotice') : undefined}
            onClick={() => setCreateOpen(true)}
          >
            {t(locale, 'teams.createShort')}
          </button>
        </div>
      </div>

      {notice && (
        <div className="info-banner mint" role="status" data-testid="teams-notice">
          {notice}
        </div>
      )}
      {error && (
        <div className="info-banner danger" role="alert" data-testid="teams-error">
          {error}
        </div>
      )}

      {invitations.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="section-title">{t(locale, 'teams.pendingInvites')}</h2>
            <span className="count-pill num">{invitations.length}</span>
          </div>
          <div className="aui-stagger" data-testid="team-invitations-list">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="invite-card"
                data-testid={`team-invite-${inv.id}`}
              >
                <div className="invite-top">
                  <span className="row-sq bg-lav">
                    <QIcon name={resolveTeamLogoIcon(inv.teamLogoKey)} size={22} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{inv.teamName || t(locale, 'teams.title')}</span>
                    <span className="row-sub">
                      {t(locale, 'teams.fromOwner')} {inv.ownerName || t(locale, 'teams.roleOwner')}
                      {typeof inv.memberCount === 'number'
                        ? ` · ${inv.memberCount} ${t(locale, 'teams.membersSuffix')}`
                        : ''}
                      {inv.activeQueueCode ? ` · ${inv.activeQueueCode}` : ''}
                    </span>
                  </span>
                </div>
                {inv.teamDescription && (
                  <p className="hub-desc-in" style={{ margin: '8px 2px 0' }}>
                    {inv.teamDescription}
                  </p>
                )}
                <div className="invite-actions">
                  <button
                    type="button"
                    className="btn danger-soft sm aui-ripple"
                    disabled={busy}
                    onClick={() => void onRejectInvitation(inv.id)}
                  >
                    {t(locale, 'teams.reject')}
                  </button>
                  <button
                    type="button"
                    className="btn forest q-solid-forest sm aui-ripple"
                    disabled={busy}
                    onClick={() => void onAcceptInvitation(inv.id)}
                  >
                    {t(locale, 'teams.accept')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-head">
        <h2 className="section-title">{t(locale, 'teams.yourTeams')}</h2>
        <span className="count-pill num" data-testid="teams-owned-quota">
          {quotaText}
        </span>
      </div>

      {teams.length === 0 ? (
        <div className="empty-state aui-stagger">
          <div className="empty-art">
            <QScene name="empty_teams" />
          </div>
          <div className="empty-title">{t(locale, 'teams.emptyTitle')}</div>
          <div className="empty-text">{t(locale, 'teams.emptyBody')}</div>
          <button
            type="button"
            className="btn forest q-solid-forest aui-ripple"
            disabled={busy || !canCreate}
            onClick={() => setCreateOpen(true)}
          >
            + {t(locale, 'teams.createBtn')}
          </button>
        </div>
      ) : (
        <div className="card-group aui-stagger" data-testid="teams-list">
          {teams.map((team, idx) => {
            const isOwner = team.role === 'owner';
            const isActive = activeTeamId === team.id;
            const pastel = PASTELS[idx % PASTELS.length];
            const sub = [
              isOwner
                ? t(locale, 'teams.roleOwner')
                : (team.ownerName || t(locale, 'teams.roleMember')),
              `${team.memberCount} ${t(locale, 'teams.crewSuffix')}`,
              team.activeQueue?.code ?? '',
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <button
                key={team.id}
                type="button"
                className="row-card"
                data-testid={`team-row-${team.id}`}
                style={{ padding: '13px 14px' }}
                onClick={() => onOpenTeam(team.id)}
              >
                <span className={`row-sq bg-${pastel}`}>
                  <QIcon name={resolveTeamLogoIcon(team.logoKey)} size={22} />
                </span>
                <span className="row-txt">
                  <span className="row-title">{team.name}</span>
                  <span className="row-sub num">{sub}</span>
                </span>
                {isActive ? (
                  <span className="chip mint">{t(locale, 'teams.active')}</span>
                ) : (
                  <span className={`chip${isOwner ? ' mint' : ''}`}>
                    {isOwner ? t(locale, 'teams.roleOwner') : t(locale, 'teams.roleMember')}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {createOpen && (
        <TeamFormSheet
          locale={locale}
          mode="create"
          busy={busy}
          onClose={() => setCreateOpen(false)}
          onSubmit={async (payload) => {
            await onCreateTeam({
              name: payload.name ?? '',
              description: payload.description ?? '',
              logoKey: payload.logoKey ?? 'users',
            });
            setCreateOpen(false);
          }}
        />
      )}
    </section>
  );
}

/**
 * 1:1 Create / Edit Team Sheet matching `buildTeamFormSheet` in `qalart-app.html`.
 */
export function TeamFormSheet({
  locale,
  mode,
  initialTeam,
  busy = false,
  onClose,
  onSubmit,
}: {
  locale: LocaleCode;
  mode: 'create' | 'edit';
  initialTeam?: Team | null;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (patch: UpdateTeamInput) => Promise<void>;
}) {
  const [name, setName] = useState(initialTeam?.name ?? '');
  const [description, setDescription] = useState(initialTeam?.description ?? '');
  const [logoKey, setLogoKey] = useState(initialTeam?.logoKey ?? 'users');
  const [formErr, setFormErr] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormErr(t(locale, 'teams.errorGeneric'));
      return;
    }
    setFormErr(null);
    await onSubmit({
      name: trimmed,
      description: description.trim().slice(0, TEAM_LIMITS.maxDescription),
      logoKey,
    });
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'edit' ? t(locale, 'teams.editTitle') : t(locale, 'teams.createTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <h3 className="sheet-title">
              {mode === 'edit' ? t(locale, 'teams.editTitle') : t(locale, 'teams.createTitle')}
            </h3>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="label" htmlFor="tmName">
              {t(locale, 'teams.nameLabel')}
            </label>
            <input
              id="tmName"
              className="input"
              maxLength={TEAM_LIMITS.maxName}
              required
              autoComplete="off"
              placeholder={t(locale, 'teams.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="field">
            <div className="row-between">
              <label className="label" htmlFor="tmDesc">
                {t(locale, 'teams.descLabel')}
              </label>
              <span className="hub-counter num" data-testid="team-desc-counter">
                {description.length}/{TEAM_LIMITS.maxDescription}
              </span>
            </div>
            <textarea
              id="tmDesc"
              className="input"
              maxLength={TEAM_LIMITS.maxDescription}
              rows={3}
              placeholder={t(locale, 'teams.descPlaceholder')}
              value={description}
              onChange={(e) =>
                setDescription(e.target.value.slice(0, TEAM_LIMITS.maxDescription))
              }
            />
          </div>

          <div className="sheet-sec">{t(locale, 'teams.iconLabel')}</div>
          <div className="hub-pick-grid" style={{ marginBottom: 12 }}>
            {TEAM_LOGO_OPTIONS.map((opt) => {
              const on = logoKey === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`hub-pick${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => setLogoKey(opt.id)}
                >
                  <QIcon name={opt.icon} size={22} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {formErr && (
            <div className="form-err" role="alert">
              {formErr}
            </div>
          )}

          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="submit"
              className="btn forest q-solid-forest sheet-full aui-ripple"
              disabled={busy || !name.trim()}
            >
              {mode === 'edit' ? t(locale, 'teams.saveChanges') : t(locale, 'teams.createBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
