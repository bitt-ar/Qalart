import {
  DEFAULT_TEAM_MEMBER_PERMISSIONS,
  TEAM_PERMISSION_DENIED_CODE,
  type MainQueue,
  type Team,
  type TeamMemberPermissions,
} from '@qalart/shared';
import { D1AdapterError } from './d1-adapter';

export interface QueueAccess {
  isOwner: boolean;
  can: TeamMemberPermissions;
}

const OWNER_ACCESS: QueueAccess = {
  isOwner: true,
  can: { editOrders: true, removeGuests: true, manageQueue: true, manageSubQueues: true, addGuests: true },
};

/**
 * What the signed-in operator may do on one queue. Unknown teams (solo queues, or a
 * team the cached list has not matched yet) fall back to the owner: the server is the
 * real guard, so an unknown must not lock a real owner out.
 */
export function queueAccess(
  queue: Pick<MainQueue, 'teamId'> | null | undefined,
  teams: readonly Team[],
  detailTeam?: Team | null,
): QueueAccess {
  const teamId = queue?.teamId;
  if (!teamId) return OWNER_ACCESS;
  const team =
    teams.find((t) => t.id === teamId) ??
    (detailTeam && detailTeam.id === teamId ? detailTeam : undefined);
  if (!team || team.role === 'owner') return OWNER_ACCESS;
  return {
    isOwner: false,
    can: team.permissions ?? DEFAULT_TEAM_MEMBER_PERMISSIONS,
  };
}

/** A 403 that means "you are no longer in this team" — never a permission refusal. */
export function isTeamEviction(err: unknown): boolean {
  return (
    err instanceof D1AdapterError &&
    err.status === 403 &&
    err.code !== TEAM_PERMISSION_DENIED_CODE
  );
}

/** A 403 that means the team owner has not granted this action. */
export function isPermissionDenied(err: unknown): boolean {
  return (
    err instanceof D1AdapterError &&
    err.status === 403 &&
    err.code === TEAM_PERMISSION_DENIED_CODE
  );
}
