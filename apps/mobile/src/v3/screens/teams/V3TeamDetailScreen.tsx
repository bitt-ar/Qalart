'use client';

import {
  TEAM_LIMITS,
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type TeamDetailResponse,
  type TeamMember,
  type UpdateTeamInput,
  type UpdateTeamMemberByOwnerInput,
} from '@qalart/shared';
import { useState, type FormEvent, type ReactNode } from 'react';
import { queueAccess } from '@/lib/team-access';
import { Sheet } from '@/v3/motion';
import { triggerHaptic } from '@/v3/motion/haptics';
import { useTapHold } from '@/v3/motion/tapHold';
import { getLibraryEntriesByBusiness } from '@/v3/look';
import { availabilityLabel, queueStatusLabel } from '@/v3/screens/queues/labels';
import { V3BackSwipeHost } from '@/v3/screens/settings';
import { Button, Empty, Field, Icon, IconButton, Page, Section, Skeleton } from '@/v3/ui';
import { V3MemberProfileSheet, V3TeamFormSheet } from './V3TeamSheets';
import './teams.css';

const AVATAR_COLORS = ['d', 'b', 'e', 'f', 'g', 'a'] as const;

function formatSinceDate(ms: number): string {
  try {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

export interface V3TeamDetailScreenProps {
  locale: LocaleCode;
  detail: TeamDetailResponse | null;
  currentUserUid: string | null;
  currentUserEmail: string | null;
  loading?: boolean;
  busy?: boolean;
  error?: string | null;
  editTeamOpen: boolean;
  inviteEmail: string;
  inviteErr: string | null;
  editingMember: { member: TeamMember; isSelf: boolean } | null;
  kickTarget: TeamMember | null;
  leaveOpen: boolean;
  deleteOpen: boolean;
  isSelfMember: (m: TeamMember) => boolean;
  onBack: () => void;
  onOpenEditTeam: () => void;
  onCloseEditTeam: () => void;
  onUpdateTeam: (teamId: string, patch: UpdateTeamInput) => Promise<void>;
  onInviteEmailChange: (value: string) => void;
  onInviteSubmit: (e: FormEvent) => void;
  onCancelInvitation: (teamId: string, invitationId: string) => Promise<void>;
  onOpenMember: (member: TeamMember, isSelf: boolean) => void;
  onCloseMember: () => void;
  onSaveMember: (patch: UpdateTeamMemberByOwnerInput) => Promise<void>;
  onRequestKick: (member: TeamMember) => void;
  onCancelKick: () => void;
  onConfirmKick: (teamId: string, memberUid: string) => Promise<void>;
  onOpenLeave: () => void;
  onCancelLeave: () => void;
  onConfirmLeave: (teamId: string) => Promise<void>;
  onOpenDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: (teamId: string) => Promise<void>;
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
 * Exact prototype `SC.team`, `SH.mem`, `SH.kick`, and `SH.leavet`.
 * Zero `Regenerate Code` control.
 */
export function V3TeamDetailScreen({
  locale,
  detail,
  loading = false,
  busy = false,
  error = null,
  editTeamOpen,
  inviteEmail,
  inviteErr,
  editingMember,
  kickTarget,
  leaveOpen,
  deleteOpen,
  isSelfMember,
  onBack,
  onOpenEditTeam,
  onCloseEditTeam,
  onUpdateTeam,
  onInviteEmailChange,
  onInviteSubmit,
  onCancelInvitation,
  onOpenMember,
  onCloseMember,
  onSaveMember,
  onRequestKick,
  onCancelKick,
  onConfirmKick,
  onOpenLeave,
  onCancelLeave,
  onConfirmLeave,
  onOpenDelete,
  onCancelDelete,
  onConfirmDelete,
  onOpenTeamQueue,
  onOpenTeamQueueOptions,
  onOpenTeamQueueQr,
  onCloseTeamQueue,
  onOpenNewTeamQueue,
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
}: V3TeamDetailScreenProps) {
  const bindTapHold = useTapHold();
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!detail) {
    return (
      <V3BackSwipeHost
        locale={locale}
        id="screen-team-detail"
        testId="team-detail-screen"
        extraClass="v3-teams-host"
        ariaLabel={t(locale, 'teams.title')}
        onPop={onBack}
        pages={[
          {
            key: 'team-detail-empty',
            render: () => (
              <Page
                title={t(locale, 'teams.title')}
                colorKey="t"
                backLabel={t(locale, 'common.back')}
                onBack={onBack}
              >
                {loading ? (
                  <div
                    role="status"
                    aria-busy="true"
                    data-testid="team-detail-loading-skeleton"
                  >
                    <Skeleton variant="card" />
                    <Skeleton variant="list" lines={2} />
                  </div>
                ) : (
                  <Empty
                    imageSrc={getLibraryEntriesByBusiness('cafe_bakery')[0]?.cutout ?? undefined}
                    title={t(locale, 'teams.notFound')}
                    body={t(locale, 'teams.evictedNotice')}
                  />
                )}
              </Page>
            ),
          },
        ]}
      />
    );
  }

  const { team, members, invitations, activeQueue, subQueues } = detail;
  const isOwner = team.role === 'owner';
  const hasOpenQueue = Boolean(activeQueue && activeQueue.status !== 'closed');

  const handleConfirmDelete = async () => {
    if (deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await onConfirmDelete(team.id);
      onCancelDelete();
    } catch {
      setDeleteError(t(locale, 'teams.errorGeneric'));
    } finally {
      setDeleteBusy(false);
    }
  };
  const canManageSubQueues = queueAccess(activeQueue, [], team).can.manageSubQueues;

  const servingNum = String(activeQueue?.nowServingSeq || activeQueue?.nextTicketSeq || 1).padStart(
    3,
    '0',
  );
  const queueLook = getLibraryEntriesByBusiness('cafe_bakery')[0];

  return (
    <V3BackSwipeHost
      locale={locale}
      id="screen-team-detail"
      testId="team-detail-screen"
      extraClass="v3-teams-host"
      ariaLabel={team.name}
      onPop={onBack}
      pages={[
        {
          key: `team-detail-${team.id}`,
          render: () => (
            <Page
              title={team.name}
              subtitle={team.description || undefined}
              colorKey="t"
              className="tmp"
              backLabel={t(locale, 'common.back')}
              onBack={onBack}
            >
              {error && (
                <p className="errt" role="alert">
                  <Icon name="warn" />
                  {error}
                </p>
              )}

              {activeQueue ? (
                <>
                  <div className={`v3-tmk k-${queueLook?.colorKey ?? 'a'}`}>
                    <button
                      type="button"
                      className="v3-tmk-main"
                      data-testid="team-queue-card"
                      {...bindTapHold(
                        () => onOpenTeamQueue(activeQueue),
                        () => onOpenTeamQueueOptions(activeQueue),
                      )}
                    >
                      <span className="v3-tmk-tx">
                        <em className="av">{queueStatusLabel(locale, activeQueue)}</em>
                        <strong>{activeQueue.name}</strong>
                        <small>
                          <b className="num">{activeQueue.waitingCount ?? 0}</b>{' '}
                          {t(locale, 'operator.waitingLabel')}
                        </small>
                      </span>
                      <b
                        className="num dg"
                        data-len={servingNum.length}
                        style={
                          queueLook?.texture
                            ? { backgroundImage: `url(${queueLook.texture})` }
                            : undefined
                        }
                      >
                        {servingNum}
                      </b>
                    </button>
                    {isOwner && (
                      <div className="v3-tmk-ac">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onOpenTeamQueueQr(activeQueue)}
                        >
                          <Icon name="qr" />
                          {t(locale, 'queue.qrCode')}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onCloseTeamQueue(activeQueue)}
                        >
                          <Icon name="x" />
                          {t(locale, 'teams.closeQueueBtn')}
                        </button>
                      </div>
                    )}
                  </div>

                  {(canManageSubQueues || subQueues.length > 0) && (
                    <>
                      <Section title={t(locale, 'subq.sectionTitle')} />
                      {subQueues.length > 0 && (
                        <div className="rws">
                          {subQueues.map((sq) => (
                            <button
                              key={sq.id}
                              type="button"
                              className="rw"
                              data-testid={`team-subq-${sq.code}`}
                              {...bindTapHold(
                                () => onOpenSubQueueQr(sq),
                                () =>
                                  canManageSubQueues
                                    ? onOpenSubQueueOptions(activeQueue.id, sq)
                                    : onOpenSubQueueQr(sq),
                              )}
                            >
                              <span className="rt">
                                <b>{sq.name}</b>
                                <small className={`av ${sq.effectiveAvailability}`}>
                                  {availabilityLabel(locale, sq.effectiveAvailability)}
                                </small>
                              </span>
                              <Icon name="qr" />
                            </button>
                          ))}
                        </div>
                      )}
                      {canManageSubQueues && (
                        <div className="rws">
                          <button
                            type="button"
                            className="rw"
                            disabled={busy}
                            onClick={() => onAddSubQueue(activeQueue.id)}
                          >
                            <Icon name="plus" />
                            <span className="rt">
                              <b>{t(locale, 'subq.addBtn')}</b>
                            </span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : (
                <div className="tmn">
                  <Icon name="door" />
                  <b>
                    {isOwner
                      ? t(locale, 'teams.noActiveQueueTitle')
                      : t(locale, 'teams.waitingOwnerQueue')}
                  </b>
                  {isOwner && (
                    <>
                      <p>{t(locale, 'teams.noActiveQueueBody')}</p>
                      <Button
                        variant="p"
                        icon="plus"
                        disabled={busy}
                        onClick={() => onOpenNewTeamQueue(team.id, team.name)}
                      >
                        {t(locale, 'teams.newQueueBtn')}
                      </Button>
                    </>
                  )}
                </div>
              )}

              <Section
                title={t(locale, 'teams.membersTitle')}
                end={
                  <span className="num">
                    {members.length}/{TEAM_LIMITS.maxMembersPerTeam}
                  </span>
                }
              />

              <div className="rws" data-testid="team-members-list">
                {members.map((m, idx) => {
                  const self = isSelfMember(m);
                  const isHead = m.role === 'owner';
                  const editable = isOwner || self;
                  const labelName = m.displayName || m.email || t(locale, 'teams.roleMember');
                  const avatarLetter = [...labelName][0] ?? 'T';
                  const sinceLabel = formatSinceDate(m.joinedAtMs);
                  const secondLine: ReactNode[] = [];
                  if (m.callerIdentity) secondLine.push(m.callerIdentity);
                  if (sinceLabel) {
                    secondLine.push(
                      <>
                        {t(locale, 'teams.since')} <span className="num">{sinceLabel}</span>
                      </>,
                    );
                  }
                  const rowBody = (
                    <>
                      <span className={`pav k-${AVATAR_COLORS[idx % AVATAR_COLORS.length]}`}>
                        {avatarLetter}
                      </span>
                      <span className="rt">
                        <b>
                          {labelName}
                          {self ? (
                            <>
                              {' '}
                              <em className="av">{t(locale, 'teams.youSuffix')}</em>
                            </>
                          ) : isHead ? (
                            <>
                              {' '}
                              <em className="av">{t(locale, 'teams.roleOwner')}</em>
                            </>
                          ) : null}
                        </b>
                        {secondLine.length > 0 ? (
                          <small>
                            {secondLine.map((part, i) => (
                              <span key={i}>
                                {i > 0 ? ' · ' : null}
                                {part}
                              </span>
                            ))}
                          </small>
                        ) : null}
                      </span>
                      {editable ? <Icon name="fw" /> : null}
                    </>
                  );

                  return editable ? (
                    <button
                      key={m.memberUid}
                      type="button"
                      className="rw"
                      data-testid={`caller-chip-${m.memberUid}`}
                      {...bindTapHold(
                        () => onOpenMember(m, self),
                        () => {
                          triggerHaptic('tick');
                          onOpenMember(m, self);
                        },
                      )}
                    >
                      {rowBody}
                    </button>
                  ) : (
                    <div
                      key={m.memberUid}
                      className="rw"
                      data-testid={`team-member-${m.memberUid}`}
                    >
                      {rowBody}
                    </div>
                  );
                })}

                {isOwner &&
                  invitations.map((inv) => (
                    <div key={inv.id} className="rw">
                      <span className="pav wt">
                        <Icon name="mail" />
                      </span>
                      <span className="rt">
                        <b>
                          <bdi>{inv.inviteeEmail}</bdi>
                        </b>
                        <small>{t(locale, 'teams.invitePending')}</small>
                      </span>
                      <IconButton
                        icon="x"
                        className="gst"
                        ariaLabel={`${t(locale, 'teams.cancelInviteAria')} ${inv.inviteeEmail}`}
                        disabled={busy}
                        onClick={() => void onCancelInvitation(team.id, inv.id)}
                      />
                    </div>
                  ))}
              </div>

              {isOwner ? (
                <>
                  <form className="inl" noValidate onSubmit={onInviteSubmit}>
                    <Field
                      id="teamInviteEmail"
                      type="email"
                      inputMode="email"
                      dir="ltr"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder={t(locale, 'teams.invitePlaceholder')}
                      ariaLabel={t(locale, 'teams.inviteTitle')}
                      value={inviteEmail}
                      onValueChange={onInviteEmailChange}
                    />
                    <Button
                      type="submit"
                      variant="p"
                      disabled={
                        busy ||
                        members.length + invitations.length >= TEAM_LIMITS.maxMembersPerTeam
                      }
                    >
                      {t(locale, 'teams.inviteBtn')}
                    </Button>
                  </form>
                  {inviteErr && (
                    <p className="errt" role="alert">
                      <Icon name="warn" />
                      {inviteErr}
                    </p>
                  )}
                  <div className="rws v3-tm-owner-actions">
                    <button
                      type="button"
                      className="rw"
                      data-testid="edit-team-btn"
                      disabled={busy}
                      onClick={onOpenEditTeam}
                    >
                      <Icon name="edit" />
                      <span className="rt">
                        <b>{t(locale, 'teams.editTitle')}</b>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="rw dgr"
                      data-testid="delete-team-btn"
                      disabled={busy}
                      onClick={() => {
                        setDeleteError(null);
                        onOpenDelete();
                      }}
                    >
                      <Icon name="trash" />
                      <span className="rt">
                        <b>{t(locale, 'teams.deleteTeam')}</b>
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="lk dgr"
                  data-testid="leave-team-btn"
                  disabled={busy}
                  onClick={onOpenLeave}
                >
                  <Icon name="out" />
                  {t(locale, 'teams.leaveTeam')}
                </button>
              )}
            </Page>
          ),
        },
      ]}
      overlay={
        <>
          <V3TeamFormSheet
            open={editTeamOpen}
            locale={locale}
            mode="edit"
            initialTeam={team}
            busy={busy}
            onClose={onCloseEditTeam}
            onSubmit={async (patch) => {
              await onUpdateTeam(team.id, patch);
              onCloseEditTeam();
            }}
          />

          {editingMember && (
            <V3MemberProfileSheet
              key={editingMember.member.memberUid}
              open
              locale={locale}
              teamName={team.name}
              member={editingMember.member}
              canKick={isOwner && editingMember.member.role !== 'owner' && !editingMember.isSelf}
              busy={busy}
              onClose={onCloseMember}
              onSave={onSaveMember}
              onRequestKick={() => {
                const target = editingMember.member;
                onCloseMember();
                onRequestKick(target);
              }}
            />
          )}

          <Sheet
            open={Boolean(kickTarget)}
            onClose={onCancelKick}
            ariaLabel={t(locale, 'teams.kickConfirmTitle')}
            title={t(locale, 'teams.kickConfirmTitle')}
          >
            {kickTarget && (
              <>
                <p className="lead">
                  <b>{kickTarget.displayName || kickTarget.email}</b>
                </p>
                <p className="lead">{t(locale, 'teams.kickConfirmBody')}</p>
                <div className="b2">
                  <Button variant="s" disabled={busy} onClick={onCancelKick}>
                    {t(locale, 'common.cancel')}
                  </Button>
                  <Button
                    variant="d"
                    data-testid="confirm-kick-btn"
                    disabled={busy}
                    onClick={async () => {
                      await onConfirmKick(team.id, kickTarget.memberUid);
                      onCancelKick();
                    }}
                  >
                    {t(locale, 'teams.kickMember')}
                  </Button>
                </div>
              </>
            )}
          </Sheet>

          <Sheet
            open={leaveOpen}
            onClose={onCancelLeave}
            ariaLabel={t(locale, 'teams.leaveConfirmTitle')}
            title={t(locale, 'teams.leaveConfirmTitle')}
          >
            <p className="lead">{t(locale, 'teams.leaveConfirmBody')}</p>
            <div className="b2">
              <Button variant="s" disabled={busy} onClick={onCancelLeave}>
                {t(locale, 'common.cancel')}
              </Button>
              <Button
                variant="d"
                data-testid="confirm-leave-btn"
                disabled={busy}
                onClick={async () => {
                  await onConfirmLeave(team.id);
                  onCancelLeave();
                }}
              >
                {t(locale, 'teams.leaveTeam')}
              </Button>
            </div>
          </Sheet>

          <Sheet
            open={deleteOpen}
            onClose={() => {
              if (!deleteBusy) onCancelDelete();
            }}
            ariaLabel={t(locale, 'teams.deleteConfirmTitle')}
            title={t(locale, 'teams.deleteConfirmTitle')}
          >
            <p className="lead">
              <b>{team.name}</b>
            </p>
            <p className="lead">{t(locale, 'teams.deleteConfirmBody')}</p>
            {hasOpenQueue && (
              <p className="lead">{t(locale, 'teams.deleteConfirmBodyOpenQueue')}</p>
            )}
            {deleteError && (
              <p className="errt" role="alert" data-testid="delete-error">
                <Icon name="warn" />
                {deleteError}
              </p>
            )}
            <div className="b2">
              <Button
                variant="s"
                disabled={busy || deleteBusy}
                onClick={onCancelDelete}
              >
                {t(locale, 'common.cancel')}
              </Button>
              <Button
                variant="d"
                data-testid="confirm-delete-btn"
                disabled={busy || deleteBusy}
                onClick={() => void handleConfirmDelete()}
              >
                {hasOpenQueue
                  ? t(locale, 'teams.deleteCloseQueueBtn')
                  : t(locale, 'teams.deleteTeam')}
              </Button>
            </div>
          </Sheet>
        </>
      }
    />
  );
}
