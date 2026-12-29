'use client';

import {
  TEAM_LIMITS,
  normalizeEmail,
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type TeamDetailResponse,
  type TeamMember,
  type UpdateTeamInput,
  type UpdateTeamMemberInput,
} from '@qalart/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { closeSubScreen } from '@/lib/motion';
import { QIcon, QScene } from './QalartArt';
import { TeamFormSheet } from './TeamsView';

const PASTELS = ['mint', 'butter', 'peach', 'sky', 'lav'] as const;
const LONG_PRESS_MS = 480;

function memberInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'TM';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function formatSinceDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

export interface TeamDetailViewProps {
  locale: LocaleCode;
  detail: TeamDetailResponse | null;
  currentUserUid: string | null;
  currentUserEmail: string | null;
  loading?: boolean;
  busy?: boolean;
  error?: string | null;
  onBack: () => void;
  onUpdateTeam: (teamId: string, patch: UpdateTeamInput) => Promise<void>;
  onInviteMember: (teamId: string, email: string) => Promise<void>;
  onCancelInvitation: (teamId: string, invitationId: string) => Promise<void>;
  onUpdateMyProfile: (teamId: string, patch: UpdateTeamMemberInput) => Promise<void>;
  onUpdateMemberProfile: (
    teamId: string,
    memberUid: string,
    patch: UpdateTeamMemberInput,
  ) => Promise<void>;
  onKickMember: (teamId: string, memberUid: string) => Promise<void>;
  onLeaveTeam: (teamId: string) => Promise<void>;
  onOpenTeamQueue: (queue: MainQueue) => void;
  onOpenTeamQueueOptions: (queue: MainQueue) => void;
  onOpenTeamQueueQr: (queue: MainQueue) => void;
  onCloseTeamQueue: (queue: MainQueue) => void;
  onOpenNewTeamQueue: (teamId: string, defaultName: string) => void;
  onAddSubQueue: (queueId: string) => void;
  onOpenSubQueueOptions: (queueId: string, subQueue: SubQueue) => void;
  onOpenSubQueueQr: (subQueue: SubQueue) => void;
}

/**
 * Full `team_detail` sub-page (NOT a bottom sheet!) matching `renderTeamDetail`
 * in `qalart-app.html` (L10297-10440) 1:1.
 *
 * Uses the exact same modern `.qp-card.on` Main Queue card + Sub-Queues (long-press
 * management) + Close Queue + shared `New queue` creation flow as Solo queues.
 * ZERO legacy `Regenerate Code` control!
 */
export function TeamDetailView({
  locale,
  detail,
  currentUserUid,
  currentUserEmail,
  loading = false,
  busy = false,
  error = null,
  onBack,
  onUpdateTeam,
  onInviteMember,
  onCancelInvitation,
  onUpdateMyProfile,
  onUpdateMemberProfile,
  onKickMember,
  onLeaveTeam,
  onOpenTeamQueue,
  onOpenTeamQueueOptions,
  onOpenTeamQueueQr,
  onCloseTeamQueue,
  onOpenNewTeamQueue,
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
}: TeamDetailViewProps) {
  const [editTeamOpen, setEditTeamOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteErr, setInviteErr] = useState<string | null>(null);
  const [editingMember, setEditingMember] = useState<{
    member: TeamMember;
    isSelf: boolean;
  } | null>(null);
  const [kickTarget, setKickTarget] = useState<TeamMember | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const screenRef = useRef<HTMLElement | null>(null);
  const handleBack = useCallback(() => {
    closeSubScreen(screenRef.current, onBack);
  }, [onBack]);

  const qPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const qLongPressedRef = useRef(false);
  const sqPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sqLongPressedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (qPressTimerRef.current !== null) clearTimeout(qPressTimerRef.current);
      if (sqPressTimerRef.current !== null) clearTimeout(sqPressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!kickTarget && !leaveOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (kickTarget) setKickTarget(null);
      else if (leaveOpen) setLeaveOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [kickTarget, leaveOpen]);

  if (!detail) {
    return (
      <section ref={screenRef} className="screen" id="screen-team-detail" data-testid="team-detail-screen">
        <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr 44px', paddingInline: 0 }}>
          <button
            type="button"
            className="icon-btn flat"
            aria-label={t(locale, 'common.back')}
            onClick={handleBack}
          >
            <QIcon name="back" size={18} className="q-flip-rtl" />
          </button>
          <h2 className="sub-title">{t(locale, 'teams.title')}</h2>
          <div className="sub-spacer" />
        </div>
        {loading ? (
          <div role="status" aria-busy="true" data-testid="team-detail-loading-skeleton" style={{ marginTop: 8 }}>
            <div className="card" style={{ margin: '6px 0 14px', padding: '18px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, opacity: 0.75 }}>
              <div style={{ width: 96, height: 64, borderRadius: 16, background: 'var(--well)' }} />
              <div style={{ width: '48%', height: 16, borderRadius: 8, background: 'var(--well)' }} />
              <div style={{ width: '64%', height: 11, borderRadius: 6, background: 'var(--well)' }} />
            </div>
            <div className="card-group">
              {[0, 1].map((idx) => (
                <div key={idx} className="row-card" style={{ pointerEvents: 'none', opacity: 0.72 }}>
                  <span className="row-sq" style={{ background: 'var(--well)' }} />
                  <span className="row-txt" style={{ gap: 6, display: 'flex', flexDirection: 'column' }}>
                    <span style={{ height: 12, width: idx === 0 ? '52%' : '40%', borderRadius: 6, background: 'var(--well)' }} />
                    <span style={{ height: 10, width: '36%', borderRadius: 6, background: 'var(--well)' }} />
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="empty-state" style={{ marginTop: 14 }}>
            <div className="empty-art">
              <QScene name="empty_teams" />
            </div>
            <div className="empty-title">{t(locale, 'teams.notFound')}</div>
            <button type="button" className="btn forest aui-ripple" onClick={handleBack}>
              {t(locale, 'teams.backToTeams')}
            </button>
          </div>
        )}
      </section>
    );
  }

  const { team, members, invitations, activeQueue, subQueues } = detail;
  const isOwner = team.role === 'owner';
  const normalizedUserEmail = normalizeEmail(currentUserEmail);

  const isSelfMember = (m: TeamMember): boolean => {
    if (currentUserUid && m.memberUid === currentUserUid) return true;
    if (normalizedUserEmail && normalizeEmail(m.email) === normalizedUserEmail) return true;
    return false;
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeEmail(inviteEmail);
    if (!cleaned) {
      setInviteErr(t(locale, 'teams.errorEmail'));
      return;
    }
    setInviteErr(null);
    await onInviteMember(team.id, cleaned);
    setInviteEmail('');
  };

  const startQueuePress = (queue: MainQueue) => {
    qLongPressedRef.current = false;
    if (qPressTimerRef.current !== null) clearTimeout(qPressTimerRef.current);
    qPressTimerRef.current = setTimeout(() => {
      qLongPressedRef.current = true;
      onOpenTeamQueueOptions(queue);
    }, LONG_PRESS_MS);
  };

  const endQueuePress = () => {
    if (qPressTimerRef.current !== null) {
      clearTimeout(qPressTimerRef.current);
      qPressTimerRef.current = null;
    }
  };

  const startSubPress = (queueId: string, sq: SubQueue) => {
    sqLongPressedRef.current = false;
    if (sqPressTimerRef.current !== null) clearTimeout(sqPressTimerRef.current);
    sqPressTimerRef.current = setTimeout(() => {
      sqLongPressedRef.current = true;
      onOpenSubQueueOptions(queueId, sq);
    }, LONG_PRESS_MS);
  };

  const endSubPress = () => {
    if (sqPressTimerRef.current !== null) {
      clearTimeout(sqPressTimerRef.current);
      sqPressTimerRef.current = null;
    }
  };

  const sinceLabel = formatSinceDate(team.createdAtMs);

  return (
    <section
      ref={screenRef}
      className="screen"
      id="screen-team-detail"
      data-testid="team-detail-screen"
      aria-label={team.name}
    >
      <div className="sub-top" style={{ gridTemplateColumns: '44px 1fr 44px', paddingInline: 0 }}>
        <button
          type="button"
          className="icon-btn flat"
          aria-label={t(locale, 'common.back')}
          onClick={handleBack}
        >
          <QIcon name="back" size={18} className="q-flip-rtl" />
        </button>
        <h2 className="sub-title">{team.name}</h2>
        <div className="sub-act">
          {isOwner ? (
            <button
              type="button"
              className="icon-btn flat"
              aria-label={t(locale, 'teams.editTitle')}
              onClick={() => setEditTeamOpen(true)}
            >
              <QIcon name="edit" size={17} />
            </button>
          ) : (
            <div className="sub-spacer" />
          )}
        </div>
      </div>

      {error && (
        <div className="info-banner danger" role="alert">
          {error}
        </div>
      )}

      {/* Bespoke Team Crew Hero Banner + Identity (1:1 renderTeamDetail) */}
      <div className="card" style={{ margin: '6px 0 14px', padding: '14px 14px 16px', textAlign: 'center' }}>
        <div style={{ width: '100%', maxWidth: 220, margin: '0 auto 8px' }} data-testid="team-crew-art">
          <QScene name="team_crew" />
        </div>
        <div className="row-between" style={{ justifyContent: 'center', gap: 8, marginBottom: 4 }}>
          <span className="prof-name" style={{ fontSize: 18 }}>
            {team.name}
          </span>
          <span className={`chip${isOwner ? ' mint' : ''}`}>
            {isOwner ? t(locale, 'teams.roleOwner') : t(locale, 'teams.roleMember')}
          </span>
        </div>
        <div className="prof-sub num">
          {isOwner
            ? t(locale, 'teams.roleOwner')
            : `${t(locale, 'teams.roleOwner')} ${team.ownerName || t(locale, 'teams.roleOwner')}`}
          {sinceLabel ? ` · ${t(locale, 'teams.since')} ${sinceLabel}` : ''}
          {` · ${members.length} ${t(locale, 'teams.crewSuffix')}`}
        </div>
        {team.description && (
          <div className="hub-desc-in" style={{ marginTop: 6 }}>
            {team.description}
          </div>
        )}
      </div>

      {/* Modern Team Queue Card (matches solo queue card + bespoke team SVG + full Sub-Queue support) */}
      <div className="sheet-sec">{t(locale, 'teams.sectionQueue')}</div>
      {activeQueue ? (
        <div className="qp-card on" style={{ marginBottom: 14 }} data-testid="team-queue-card">
          <div className="qp-line">
            <button
              type="button"
              className="qp-main"
              onPointerDown={() => startQueuePress(activeQueue)}
              onPointerUp={endQueuePress}
              onPointerCancel={endQueuePress}
              onPointerLeave={endQueuePress}
              onClick={() => {
                if (qLongPressedRef.current) {
                  qLongPressedRef.current = false;
                  return;
                }
                onOpenTeamQueue(activeQueue);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                endQueuePress();
                onOpenTeamQueueOptions(activeQueue);
              }}
            >
              <span className="row-sq bg-mint" style={{ padding: 3 }} data-testid="team-queue-icon">
                <QScene name="team_queue_icon" />
              </span>
              <span className="qp-txt">
                <b>{activeQueue.name}</b>
                <small className="num">
                  {activeQueue.code} ·{' '}
                  {activeQueue.status === 'paused'
                    ? t(locale, 'queue.statusPaused')
                    : `${activeQueue.waitingCount ?? 0} ${t(locale, 'operator.waitingLabel').toLowerCase()}`}
                </small>
              </span>
            </button>
            <button
              type="button"
              className="qp-btn"
              aria-label={`${t(locale, 'queue.qrCode')} ${activeQueue.name}`}
              onClick={() => onOpenTeamQueueQr(activeQueue)}
            >
              <QIcon name="qr" size={18} />
            </button>
          </div>

          {subQueues.map((sq) => (
            <div
              key={sq.id}
              className="qp-line sub"
              data-testid={`team-subq-${sq.code}`}
              onContextMenu={(e) => {
                e.preventDefault();
                endSubPress();
                onOpenSubQueueOptions(activeQueue.id, sq);
              }}
            >
              <button
                type="button"
                className="qp-main"
                onPointerDown={() => startSubPress(activeQueue.id, sq)}
                onPointerUp={endSubPress}
                onPointerCancel={endSubPress}
                onPointerLeave={endSubPress}
                onClick={() => {
                  if (sqLongPressedRef.current) {
                    sqLongPressedRef.current = false;
                    return;
                  }
                  onOpenTeamQueue(activeQueue);
                }}
              >
                <span className="qp-txt">
                  <b>{sq.name}</b>
                  {sq.effectiveAvailability === 'occupied' && (
                    <small style={{ color: 'var(--warn)' }}>
                      {t(locale, 'subq.availabilityOccupied')}
                    </small>
                  )}
                </span>
                {sq.waitingCount > 0 && (
                  <span className="qp-count num">{sq.waitingCount}</span>
                )}
              </button>
              <button
                type="button"
                className="qp-btn"
                aria-label={`${t(locale, 'subq.qrCode')} ${sq.name}`}
                onClick={() => onOpenSubQueueQr(sq)}
              >
                <QIcon name="qr" size={18} />
              </button>
            </div>
          ))}

          {isOwner && (
            <>
              <button
                type="button"
                className="qp-add"
                disabled={busy}
                onClick={() => onAddSubQueue(activeQueue.id)}
              >
                <QIcon name="plus" size={14} /> {t(locale, 'subq.addBtn')}
              </button>
              <div style={{ padding: '4px 6px 6px' }}>
                <button
                  type="button"
                  className="btn danger-soft sm sheet-full aui-ripple"
                  disabled={busy}
                  onClick={() => onCloseTeamQueue(activeQueue)}
                >
                  {t(locale, 'teams.closeQueueBtn')}
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="card" style={{ padding: '18px 16px', textAlign: 'center', marginBottom: 14 }}>
          <div className="row-title" style={{ marginBottom: 4 }}>
            {t(locale, 'teams.noActiveQueueTitle')}
          </div>
          <div className="row-sub" style={{ whiteSpace: 'normal', marginBottom: 14 }}>
            {t(locale, 'teams.noActiveQueueBody')}
          </div>
          {isOwner ? (
            <button
              type="button"
              className="btn forest aui-ripple block"
              disabled={busy}
              onClick={() => onOpenNewTeamQueue(team.id, team.name)}
            >
              <QIcon name="plus" size={15} /> {t(locale, 'teams.newQueueBtn')}
            </button>
          ) : (
            <span className="chip">{t(locale, 'teams.waitingOwnerQueue')}</span>
          )}
        </div>
      )}

      {/* Inline Invite Member form (owner only) */}
      {isOwner && (
        <>
          <div className="sheet-sec">{t(locale, 'teams.inviteTitle')}</div>
          <form className="hub-invite-form" onSubmit={(e) => void handleInviteSubmit(e)}>
            <input
              id="teamInviteEmail"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t(locale, 'teams.invitePlaceholder')}
              aria-label={t(locale, 'teams.inviteTitle')}
              value={inviteEmail}
              onChange={(e) => {
                setInviteEmail(e.target.value);
                if (inviteErr) setInviteErr(null);
              }}
            />
            <button
              type="submit"
              className="btn forest aui-ripple"
              disabled={busy || members.length + invitations.length >= TEAM_LIMITS.maxMembersPerTeam}
            >
              <QIcon name="plus" size={15} /> {t(locale, 'teams.inviteBtn')}
            </button>
          </form>
          {inviteErr && (
            <div className="form-err" role="alert">
              {inviteErr}
            </div>
          )}
        </>
      )}

      {/* Pending Invitations (owner only) */}
      {isOwner && invitations.length > 0 && (
        <div className="card-group" style={{ marginBottom: 10 }}>
          {invitations.map((inv) => (
            <div key={inv.id} className="set-row">
              <span className="row-sq bg-butter">
                <QIcon name="bell" size={17} />
              </span>
              <span className="row-txt">
                <span className="row-title">{inv.inviteeEmail}</span>
                <span className="row-sub">{t(locale, 'teams.invitePending')}</span>
              </span>
              <button
                type="button"
                className="act-circle soft small aui-ripple"
                aria-label={`${t(locale, 'teams.cancelInviteAria')} ${inv.inviteeEmail}`}
                disabled={busy}
                onClick={() => void onCancelInvitation(team.id, inv.id)}
              >
                <QIcon name="close" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Team Members */}
      <div className="sheet-sec">
        {t(locale, 'teams.membersTitle')} · {members.length}
      </div>
      <div className="card-group aui-stagger" data-testid="team-members-list">
        {members.map((m, idx) => {
          const self = isSelfMember(m);
          const isHead = m.role === 'owner';
          const editable = isOwner || self;
          const kickable = isOwner && !isHead && !self;
          const labelName = m.displayName || m.email || t(locale, 'teams.roleMember');
          return (
            <div
              key={m.memberUid}
              className="hub-member"
              data-testid={`team-member-${m.memberUid}`}
            >
              <div className="hub-member-top">
                <span className={`hub-mem-av bg-${PASTELS[idx % PASTELS.length]}`}>
                  {memberInitials(labelName)}
                </span>
                <span className="row-txt">
                  <span className="row-title">
                    {labelName}
                    {self ? ` · ${t(locale, 'teams.youSuffix')}` : ''}
                  </span>
                  <span className="row-sub">{m.email}</span>
                </span>
                <span className={`chip${isHead ? ' mint' : ''}`}>
                  {isHead ? t(locale, 'teams.roleOwner') : t(locale, 'teams.roleMember')}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginTop: 8,
                  paddingInlineStart: 48,
                }}
              >
                {editable ? (
                  <button
                    type="button"
                    className={`chip${m.callerIdentity ? ' sky' : ''}`}
                    style={{ cursor: 'pointer', border: 'none' }}
                    data-testid={`caller-chip-${m.memberUid}`}
                    onClick={() => setEditingMember({ member: m, isSelf: self })}
                  >
                    <QIcon name="edit" size={12} />{' '}
                    <span>{m.callerIdentity || t(locale, 'teams.noCallerIdentity')}</span>
                  </button>
                ) : (
                  <span className="chip" data-testid={`caller-chip-${m.memberUid}`}>
                    {m.callerIdentity || m.displayName || t(locale, 'teams.roleMember')}
                  </span>
                )}
                {kickable && (
                  <button
                    type="button"
                    className="btn danger-soft sm aui-ripple"
                    data-testid={`kick-btn-${m.memberUid}`}
                    disabled={busy}
                    onClick={() => setKickTarget(m)}
                  >
                    {t(locale, 'teams.kickMember')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Member Leave Team Action (non-owner only) */}
      {!isOwner && (
        <div style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn danger-soft sheet-full aui-ripple"
            data-testid="leave-team-btn"
            disabled={busy}
            onClick={() => setLeaveOpen(true)}
          >
            {t(locale, 'teams.leaveTeam')}
          </button>
        </div>
      )}

      {editTeamOpen && (
        <TeamFormSheet
          locale={locale}
          mode="edit"
          initialTeam={team}
          busy={busy}
          onClose={() => setEditTeamOpen(false)}
          onSubmit={async (patch) => {
            await onUpdateTeam(team.id, patch);
            setEditTeamOpen(false);
          }}
        />
      )}

      {editingMember && (
        <MemberProfileSheet
          locale={locale}
          teamName={team.name}
          member={editingMember.member}
          busy={busy}
          onClose={() => setEditingMember(null)}
          onSave={async (patch) => {
            if (editingMember.isSelf) {
              await onUpdateMyProfile(team.id, patch);
            } else {
              await onUpdateMemberProfile(team.id, editingMember.member.memberUid, patch);
            }
            setEditingMember(null);
          }}
        />
      )}

      {kickTarget && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'teams.kickConfirmTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setKickTarget(null);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h3 className="sheet-title">{t(locale, 'teams.kickConfirmTitle')}</h3>
              </div>
            </div>
            <p className="dlg-text" style={{ marginBottom: 14 }}>
              {kickTarget.displayName || kickTarget.email} — {t(locale, 'teams.kickConfirmBody')}
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn well"
                disabled={busy}
                onClick={() => setKickTarget(null)}
              >
                {t(locale, 'common.cancel')}
              </button>
              <button
                type="button"
                className="btn danger aui-ripple"
                data-testid="confirm-kick-btn"
                disabled={busy}
                onClick={async () => {
                  await onKickMember(team.id, kickTarget.memberUid);
                  setKickTarget(null);
                }}
              >
                {t(locale, 'teams.kickMember')}
              </button>
            </div>
          </div>
        </div>
      )}

      {leaveOpen && (
        <div
          className="q-scrim open"
          role="dialog"
          aria-modal="true"
          aria-label={t(locale, 'teams.leaveConfirmTitle')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLeaveOpen(false);
          }}
        >
          <div className="q-sheet open">
            <div className="sheet-grip" />
            <div className="sheet-head">
              <div className="sheet-head-left">
                <h3 className="sheet-title">{t(locale, 'teams.leaveConfirmTitle')}</h3>
              </div>
            </div>
            <p className="dlg-text" style={{ marginBottom: 14 }}>
              {t(locale, 'teams.leaveConfirmBody')}
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn well"
                disabled={busy}
                onClick={() => setLeaveOpen(false)}
              >
                {t(locale, 'common.cancel')}
              </button>
              <button
                type="button"
                className="btn danger aui-ripple"
                data-testid="confirm-leave-btn"
                disabled={busy}
                onClick={async () => {
                  await onLeaveTeam(team.id);
                  setLeaveOpen(false);
                }}
              >
                {t(locale, 'teams.leaveTeam')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function MemberProfileSheet({
  locale,
  teamName,
  member,
  busy,
  onClose,
  onSave,
}: {
  locale: LocaleCode;
  teamName: string;
  member: TeamMember;
  busy: boolean;
  onClose: () => void;
  onSave: (patch: UpdateTeamMemberInput) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(member.displayName);
  const [callerIdentity, setCallerIdentity] = useState(member.callerIdentity);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      displayName: displayName.trim().slice(0, TEAM_LIMITS.maxDisplayName),
      callerIdentity: callerIdentity.trim().slice(0, TEAM_LIMITS.maxCallerIdentity),
    });
  };

  return (
    <div
      className="q-scrim open"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, 'teams.editMemberTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="q-sheet open">
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="sheet-head-left">
            <div>
              <h3 className="sheet-title">{t(locale, 'teams.editMemberTitle')}</h3>
              <span className="row-sub">{teamName}</span>
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field">
            <label className="label" htmlFor="memDisplayNameInput">
              {t(locale, 'teams.displayNameLabel')}
            </label>
            <input
              id="memDisplayNameInput"
              className="input"
              maxLength={TEAM_LIMITS.maxDisplayName}
              placeholder={t(locale, 'teams.displayNamePlaceholder')}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="memCallerIdentityInput">
              {t(locale, 'teams.callerIdentityLabel')}
            </label>
            <input
              id="memCallerIdentityInput"
              className="input"
              maxLength={TEAM_LIMITS.maxCallerIdentity}
              placeholder={t(locale, 'teams.callerIdentityPlaceholder')}
              value={callerIdentity}
              onChange={(e) => setCallerIdentity(e.target.value)}
            />
            <span className="row-sub" style={{ marginTop: 4, display: 'block' }}>
              {t(locale, 'teams.callerIdentityHint')}
            </span>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button
              type="submit"
              className="btn forest sheet-full aui-ripple"
              disabled={busy}
            >
              {t(locale, 'teams.saveProfile')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
