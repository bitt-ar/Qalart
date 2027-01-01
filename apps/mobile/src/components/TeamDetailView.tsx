'use client';

import {
  normalizeEmail,
  t,
  type LocaleCode,
  type MainQueue,
  type SubQueue,
  type TeamDetailResponse,
  type TeamMember,
  type UpdateTeamInput,
  type UpdateTeamMemberByOwnerInput,
  type UpdateTeamMemberInput,
} from '@qalart/shared';
import { useState, type FormEvent } from 'react';
import { V3TeamDetailScreen } from '@/v3/screens/teams';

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
    patch: UpdateTeamMemberByOwnerInput,
  ) => Promise<void>;
  onKickMember: (teamId: string, memberUid: string) => Promise<void>;
  onLeaveTeam: (teamId: string) => Promise<void>;
  onDeleteTeam: (teamId: string) => Promise<void>;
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
 * Thin container owning form/sheet state and delegating markup to `V3TeamDetailScreen`.
 * ZERO legacy `Regenerate Code` control.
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
  onDeleteTeam,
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
  const [deleteOpen, setDeleteOpen] = useState(false);

  const normalizedUserEmail = normalizeEmail(currentUserEmail);

  const isSelfMember = (m: TeamMember): boolean => {
    if (currentUserUid && m.memberUid === currentUserUid) return true;
    if (normalizedUserEmail && normalizeEmail(m.email) === normalizedUserEmail) return true;
    return false;
  };

  const handleInviteSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const cleaned = normalizeEmail(inviteEmail);
    if (!cleaned) {
      setInviteErr(t(locale, 'teams.errorEmail'));
      return;
    }
    setInviteErr(null);
    void onInviteMember(detail.team.id, cleaned);
    setInviteEmail('');
  };

  return (
    <V3TeamDetailScreen
      locale={locale}
      detail={detail}
      currentUserUid={currentUserUid}
      currentUserEmail={currentUserEmail}
      loading={loading}
      busy={busy}
      error={error}
      editTeamOpen={editTeamOpen}
      inviteEmail={inviteEmail}
      inviteErr={inviteErr}
      editingMember={editingMember}
      kickTarget={kickTarget}
      leaveOpen={leaveOpen}
      deleteOpen={deleteOpen}
      isSelfMember={isSelfMember}
      onBack={onBack}
      onOpenEditTeam={() => setEditTeamOpen(true)}
      onCloseEditTeam={() => setEditTeamOpen(false)}
      onUpdateTeam={onUpdateTeam}
      onInviteEmailChange={(val) => {
        setInviteEmail(val);
        if (inviteErr) setInviteErr(null);
      }}
      onInviteSubmit={handleInviteSubmit}
      onCancelInvitation={onCancelInvitation}
      onOpenMember={(member, isSelf) => setEditingMember({ member, isSelf })}
      onCloseMember={() => setEditingMember(null)}
      onSaveMember={async (patch) => {
        if (!detail || !editingMember) return;
        if (editingMember.isSelf) {
          await onUpdateMyProfile(detail.team.id, {
            displayName: patch.displayName,
            callerIdentity: patch.callerIdentity,
          });
        } else {
          await onUpdateMemberProfile(detail.team.id, editingMember.member.memberUid, patch);
        }
        setEditingMember(null);
      }}
      onRequestKick={(m) => setKickTarget(m)}
      onCancelKick={() => setKickTarget(null)}
      onConfirmKick={onKickMember}
      onOpenLeave={() => setLeaveOpen(true)}
      onCancelLeave={() => setLeaveOpen(false)}
      onConfirmLeave={onLeaveTeam}
      onOpenDelete={() => setDeleteOpen(true)}
      onCancelDelete={() => setDeleteOpen(false)}
      onConfirmDelete={onDeleteTeam}
      onOpenTeamQueue={onOpenTeamQueue}
      onOpenTeamQueueOptions={onOpenTeamQueueOptions}
      onOpenTeamQueueQr={onOpenTeamQueueQr}
      onCloseTeamQueue={onCloseTeamQueue}
      onOpenNewTeamQueue={onOpenNewTeamQueue}
      onAddSubQueue={onAddSubQueue}
      onOpenSubQueueOptions={onOpenSubQueueOptions}
      onOpenSubQueueQr={onOpenSubQueueQr}
    />
  );
}
