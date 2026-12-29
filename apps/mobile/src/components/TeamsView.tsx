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
import { useCallback, useEffect, useRef, useState } from 'react';
import { closeSubScreen } from '@/lib/motion';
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
  loading?: boolean;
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
  loading = false,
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
  const [activeTab, setActiveTab] = useState<'teams' | 'invites'>(() =>
    teams.length === 0 && invitations.length > 0 ? 'invites' : 'teams',
  );
  const userPickedTabRef = useRef(false);
  const screenRef = useRef<HTMLElement | null>(null);
  const handleBack = useCallback(() => {
    closeSubScreen(screenRef.current, onBack);
  }, [onBack]);
  const canCreate = ownedCount < maxOwned;

  useEffect(() => {
    if (!userPickedTabRef.current && teams.length === 0 && invitations.length > 0) {
      setActiveTab('invites');
    }
  }, [invitations.length, teams.length]);

  return (
    <section
      ref={screenRef}
      className="screen"
      id="screen-teams"
      data-testid="teams-screen"
      aria-label={t(locale, 'teams.title')}
    >
      <div className="sub-top tm-top">
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={handleBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">{t(locale, 'teams.title')}</h2>
        <div className="sub-act">
          <button
            type="button"
            className="icon-btn forest aui-ripple"
            aria-label={t(locale, 'teams.createBtn')}
            title={!canCreate ? t(locale, 'teams.maxOwnedNotice') : t(locale, 'teams.createTitle')}
            disabled={busy || !canCreate}
            data-testid="teams-create-btn"
            onClick={() => setCreateOpen(true)}
          >
            <QIcon name="plus" size={18} />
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

      <div
        className="aui-tabs tm-tabs"
        id="teamsTabs"
        role="tablist"
        aria-label={t(locale, 'teams.title')}
      >
        <button
          type="button"
          role="tab"
          id="tm-tab-teams"
          aria-controls="tm-panel-teams"
          aria-selected={activeTab === 'teams'}
          className={`aui-tab${activeTab === 'teams' ? ' active' : ''}`}
          onClick={() => {
            userPickedTabRef.current = true;
            setActiveTab('teams');
          }}
        >
          <span className="tm-tab-lbl">{t(locale, 'teams.title')}</span>
          <span className="tm-tab-count num" aria-hidden="true">
            {teams.length}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          id="tm-tab-invites"
          aria-controls="tm-panel-invites"
          data-testid="teams-tab-invites"
          aria-selected={activeTab === 'invites'}
          className={`aui-tab${activeTab === 'invites' ? ' active' : ''}`}
          onClick={() => {
            userPickedTabRef.current = true;
            setActiveTab('invites');
          }}
        >
          <span className="tm-tab-lbl">{t(locale, 'teams.tabInvites')}</span>
          <span className="tm-tab-count num" aria-hidden="true">
            {invitations.length}
          </span>
        </button>
      </div>

      <div
        key={activeTab}
        className="tm-panel"
        role="tabpanel"
        id={activeTab === 'invites' ? 'tm-panel-invites' : 'tm-panel-teams'}
        aria-labelledby={activeTab === 'invites' ? 'tm-tab-invites' : 'tm-tab-teams'}
      >
        {loading && teams.length === 0 && invitations.length === 0 ? (
          <div className="card-group" role="status" aria-busy="true" data-testid="teams-loading-skeleton">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="row-card" style={{ pointerEvents: 'none', opacity: 0.72 }}>
                <span className="row-sq" style={{ background: 'var(--well)' }} />
                <span className="row-txt" style={{ gap: 6, display: 'flex', flexDirection: 'column' }}>
                  <span style={{ height: 12, width: idx === 1 ? '44%' : '58%', borderRadius: 6, background: 'var(--well)' }} />
                  <span style={{ height: 10, width: idx === 2 ? '34%' : '42%', borderRadius: 6, background: 'var(--well)' }} />
                </span>
              </div>
            ))}
          </div>
        ) : activeTab === 'invites' ? (
          invitations.length === 0 ? (
            <div className="empty-state tm-empty aui-stagger" data-testid="team-invitations-empty">
              <div className="empty-art">
                <QScene name="empty_teams" />
              </div>
              <div className="empty-title">{t(locale, 'teams.emptyInvitesTitle')}</div>
              <div className="empty-text" style={{ maxWidth: 260, marginInline: 'auto' }}>
                {t(locale, 'teams.emptyInvitesBody')}
              </div>
            </div>
          ) : (
          <div className="aui-stagger" data-testid="team-invitations-list" aria-busy={busy}>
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
                      {inv.activeQueueCode ? (
                        <>
                          {' · '}
                          <bdi>{inv.activeQueueCode}</bdi>
                        </>
                      ) : null}
                    </span>
                  </span>
                </div>
                {inv.teamDescription && (
                  <p className="hub-desc-in tm-inv-desc">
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
                    className="btn forest sm aui-ripple"
                    disabled={busy}
                    onClick={() => void onAcceptInvitation(inv.id)}
                  >
                    {t(locale, 'teams.accept')}
                  </button>
                </div>
              </div>
            ))}
          </div>
          )
        ) : teams.length === 0 ? (
          <div className="empty-state tm-empty aui-stagger">
            <div className="empty-art">
              <QScene name="empty_teams" />
            </div>
            <div className="empty-title">{t(locale, 'teams.emptyTitle')}</div>
            <div className="empty-text" style={{ maxWidth: 260, marginInline: 'auto' }}>
              {t(locale, 'teams.emptyBody')}
            </div>
          </div>
        ) : (
          <div
            className="card-group aui-stagger"
            data-testid="teams-list"
            aria-label={t(locale, 'teams.title')}
          >
            {teams.map((team, idx) => {
              const isOwner = team.role === 'owner';
              const isActive = activeTeamId === team.id;
              const pastel = PASTELS[idx % PASTELS.length];

              return (
                <button
                  key={team.id}
                  type="button"
                  className="row-card tm-team"
                  aria-current={isActive ? 'true' : undefined}
                  data-testid={`team-row-${team.id}`}
                  onClick={() => onOpenTeam(team.id)}
                >
                  <span className={`row-sq bg-${pastel}`}>
                    <QIcon name={resolveTeamLogoIcon(team.logoKey)} size={22} />
                  </span>
                  <span className="row-txt">
                    <span className="row-title">{team.name}</span>
                    <span className="row-sub num">
                      {isOwner
                        ? t(locale, 'teams.roleOwner')
                        : (team.ownerName || t(locale, 'teams.roleMember'))}
                      {` · ${team.memberCount} ${t(locale, 'teams.crewSuffix')}`}
                      {team.activeQueue?.code ? (
                        <>
                          {' · '}
                          <bdi>{team.activeQueue.code}</bdi>
                        </>
                      ) : null}
                    </span>
                  </span>
                  {isActive && <span className="chip mint">{t(locale, 'teams.active')}</span>}
                  {isOwner && !isActive && (
                    <span className="chip tm-owner-chip">{t(locale, 'teams.roleOwner')}</span>
                  )}
                  <span className="tm-chev" aria-hidden="true">
                    <QIcon name="chevron_right" size={16} className="q-flip-rtl" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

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
              className="btn forest sheet-full aui-ripple"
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
