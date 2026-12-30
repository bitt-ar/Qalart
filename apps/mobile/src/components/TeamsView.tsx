'use client';

import {
  TEAM_LIMITS,
  type CreateTeamInput,
  type LocaleCode,
  type Team,
  type TeamInvitation,
  type UpdateTeamInput,
} from '@qalart/shared';
import { useEffect, useRef, useState } from 'react';
import { V3TeamFormSheet, V3TeamsScreen } from '@/v3/screens/teams';
import { type QalartIconName } from './QalartArt';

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
 * Thin container owning tab/sheet state and delegating markup to `V3TeamsScreen`.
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

  useEffect(() => {
    if (!userPickedTabRef.current && teams.length === 0 && invitations.length > 0) {
      setActiveTab('invites');
    }
  }, [invitations.length, teams.length]);

  return (
    <V3TeamsScreen
      locale={locale}
      teams={teams}
      invitations={invitations}
      ownedCount={ownedCount}
      maxOwned={maxOwned}
      activeTeamId={activeTeamId}
      activeTab={activeTab}
      loading={loading}
      busy={busy}
      notice={notice}
      error={error}
      createOpen={createOpen}
      onBack={onBack}
      onSelectTab={(next) => {
        userPickedTabRef.current = true;
        setActiveTab(next);
      }}
      onOpenCreate={() => setCreateOpen(true)}
      onCloseCreate={() => setCreateOpen(false)}
      onOpenTeam={onOpenTeam}
      onCreateTeam={onCreateTeam}
      onAcceptInvitation={onAcceptInvitation}
      onRejectInvitation={onRejectInvitation}
    />
  );
}

/**
 * Re-exported Create/Edit Team Sheet backed by `V3TeamFormSheet`.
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
  return (
    <V3TeamFormSheet
      open
      locale={locale}
      mode={mode}
      initialTeam={initialTeam}
      busy={busy}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
}
