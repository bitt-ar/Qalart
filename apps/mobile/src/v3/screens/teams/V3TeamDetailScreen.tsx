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
  type UpdateTeamMemberInput,
} from '@qalart/shared';
import { useEffect, useRef, type FormEvent } from 'react';
import { Sheet } from '@/v3/motion';
import { getLibraryEntriesByBusiness } from '@/v3/look';
import { availabilityLabel, queueStatusLabel } from '@/v3/screens/queues/V3QueuesDirectory';
import { V3BackSwipeHost } from '@/v3/screens/settings';
import { Button, Empty, Field, Icon, IconButton, Page, Section, Skeleton } from '@/v3/ui';
import { V3MemberProfileSheet, V3TeamFormSheet } from './V3TeamSheets';
import './teams.css';

const AVATAR_COLORS = ['d', 'b', 'e', 'f', 'g', 'a'] as const;
const LONG_PRESS_MS = 480;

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
  onSaveMember: (patch: UpdateTeamMemberInput) => Promise<void>;
  onRequestKick: (member: TeamMember) => void;
  onCancelKick: () => void;
  onConfirmKick: (teamId: string, memberUid: string) => Promise<void>;
  onOpenLeave: () => void;
  onCancelLeave: () => void;
  onConfirmLeave: (teamId: string) => Promise<void>;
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
  onOpenTeamQueue,
  onOpenTeamQueueOptions,
  onOpenTeamQueueQr,
  onCloseTeamQueue,
  onOpenNewTeamQueue,
  onAddSubQueue,
  onOpenSubQueueOptions,
  onOpenSubQueueQr,
}: V3TeamDetailScreenProps) {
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
                    action={
                      <Button variant="p" onClick={onBack}>
                        {t(locale, 'teams.backToTeams')}
                      </Button>
                    }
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
              right={
                isOwner ? (
                  <IconButton
                    icon="edit"
                    ariaLabel={t(locale, 'teams.editTitle')}
                    onClick={onOpenEditTeam}
                  />
                ) : undefined
              }
            >
              {error && (
                <p className="errt" role="alert">
                  <Icon name="warn" />
                  {error}
                </p>
              )}

              {activeQueue ? (
                <>
                  <button
                    type="button"
                    className={`tmq k-${queueLook?.colorKey ?? 'a'}`}
                    data-testid="team-queue-card"
                    onPointerDown={() => startQueuePress(activeQueue)}
                    onPointerUp={endQueuePress}
                    onPointerCancel={endQueuePress}
                    onPointerLeave={endQueuePress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      endQueuePress();
                      onOpenTeamQueueOptions(activeQueue);
                    }}
                    onClick={() => {
                      if (qLongPressedRef.current) {
                        qLongPressedRef.current = false;
                        return;
                      }
                      onOpenTeamQueue(activeQueue);
                    }}
                  >
                    <span>
                      <small>
                        {t(locale, 'teams.sectionQueue')} · {queueStatusLabel(locale, activeQueue)}
                      </small>
                      <strong>{activeQueue.name}</strong>
                      <em>
                        {activeQueue.waitingCount ?? 0} {t(locale, 'operator.waitingLabel')}
                      </em>
                    </span>
                    <b
                      className="num dg"
                      style={
                        queueLook?.texture
                          ? { backgroundImage: `url(${queueLook.texture})` }
                          : undefined
                      }
                    >
                      {servingNum}
                    </b>
                  </button>

                  <div className="tsb">
                    {subQueues.map((sq) => (
                      <button
                        key={sq.id}
                        type="button"
                        data-testid={`team-subq-${sq.code}`}
                        onPointerDown={() => startSubPress(activeQueue.id, sq)}
                        onPointerUp={endSubPress}
                        onPointerCancel={endSubPress}
                        onPointerLeave={endSubPress}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          endSubPress();
                          onOpenSubQueueOptions(activeQueue.id, sq);
                        }}
                        onClick={() => {
                          if (sqLongPressedRef.current) {
                            sqLongPressedRef.current = false;
                            return;
                          }
                          onOpenSubQueueQr(sq);
                        }}
                      >
                        <b>{sq.name}</b>
                        <em className={`av ${sq.effectiveAvailability}`}>
                          {availabilityLabel(locale, sq.effectiveAvailability)}
                        </em>
                        <Icon name="qr" />
                      </button>
                    ))}
                    {isOwner && (
                      <button
                        type="button"
                        className="ad"
                        disabled={busy}
                        onClick={() => onAddSubQueue(activeQueue.id)}
                      >
                        <Icon name="plus" />
                        <b>{t(locale, 'subq.addBtn')}</b>
                      </button>
                    )}
                  </div>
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
                        <small>
                          {m.callerIdentity || t(locale, 'teams.noCallerIdentity')}
                          {sinceLabel ? (
                            <>
                              {' · '}
                              {t(locale, 'teams.since')} <span className="num">{sinceLabel}</span>
                            </>
                          ) : null}
                        </small>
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
                      onClick={() => onOpenMember(m, self)}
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
                  <Section title={t(locale, 'teams.inviteTitle')} />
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
                  {activeQueue && (
                    <>
                      <button
                        type="button"
                        className="lk"
                        disabled={busy}
                        onClick={() => onOpenTeamQueueQr(activeQueue)}
                      >
                        <Icon name="qr" />
                        {t(locale, 'queue.qrCode')}
                      </button>{' '}
                      <button
                        type="button"
                        className="lk dgr"
                        disabled={busy}
                        onClick={() => onCloseTeamQueue(activeQueue)}
                      >
                        <Icon name="x" />
                        {t(locale, 'teams.closeQueueBtn')}
                      </button>
                    </>
                  )}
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
        </>
      }
    />
  );
}
